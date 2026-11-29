/**
 * Sound for the audio Sketches (Waveform, Butterchurn): the visitor's mic or a shared browser tab,
 * one at a time, as a stereo node to hang analysers on. Nothing here plays sound or asks for the camera.
 */

export type AudioSource = "mic" | "tab";

/** Every source, in the order the Chrome offers them. */
export const AUDIO_SOURCES: readonly AudioSource[] = ["mic", "tab"];

/** The one line of help under `listen to: mic · tab audio` where every source can be captured. */
const TAB_AUDIO_HINT = "tab audio: share a browser tab and tick 'share audio'";

/** Music, not a call: no echo cancelling (it removes sound this computer is playing), noise suppression or gain riding. */
const RAW_AUDIO: MediaTrackConstraints = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };

/** Everything that differs between the two sources. */
interface SourceSpec {
  /** How the source is written in the Chrome: `listen to: mic · tab audio`. */
  readonly label: string;
  /**
   * Whether this browser can capture the source here at all, checked without asking the visitor for anything.
   * Where it can't, the Chrome offers the source disabled, and `unsupported` says why.
   */
  readonly supported: (devices: MediaDevices) => boolean;
  /** The line that says this browser can't capture the source here. */
  readonly unsupported: string;
  /** The status line while the browser asks. */
  readonly waiting: string;
  /** The status line when the capture arrives without any sound in it. */
  readonly silent: string;
  /** Asks the browser for the stream. */
  readonly request: (devices: MediaDevices) => Promise<MediaStream>;
  /** The status line for a refused request, by the error's name. */
  readonly refusals: Readonly<Record<string, string>>;
  /** The status line for any other failure. */
  readonly failed: string;
}

const SOURCES: Record<AudioSource, SourceSpec> = {
  mic: {
    label: "mic",
    supported: (devices) => typeof devices.getUserMedia === "function",
    unsupported: "this browser can't use the mic here",
    waiting: "waiting for the mic…",
    silent: "the mic sent no audio",
    request: (devices) => devices.getUserMedia({ audio: RAW_AUDIO }),
    refusals: {
      NotAllowedError: "mic access wasn't allowed",
      SecurityError: "mic access wasn't allowed",
      NotFoundError: "no microphone found",
      OverconstrainedError: "no microphone found",
      NotReadableError: "the mic is busy or unavailable",
      AbortError: "the mic is busy or unavailable"
    },
    failed: "couldn't start the mic"
  },
  tab: {
    label: "tab audio",
    // Firefox and Safari share a picture but never its sound: the share arrives with no audio track, only after
    // the visitor has picked a window or screen to show. Nothing says so directly, but `suppressLocalAudioPlayback`,
    // a constraint on a shared tab's sound, is listed only by the browsers that capture it (Chromium, since 109).
    supported: (devices) =>
      typeof devices.getDisplayMedia === "function" &&
      "suppressLocalAudioPlayback" in devices.getSupportedConstraints(),
    unsupported: "this browser can't share tab audio",
    waiting: "waiting for a tab to share…",
    silent: "that share had no audio: pick a tab and tick 'share audio'",
    // Chrome only shares a tab's sound together with its picture; the picture is stopped as soon as it arrives.
    request: (devices) => devices.getDisplayMedia({ audio: { ...RAW_AUDIO, channelCount: 2 }, video: true }),
    refusals: {
      NotAllowedError: "tab sharing was cancelled",
      NotSupportedError: "this browser can't share tab audio",
      TypeError: "this browser can't share tab audio",
      NotReadableError: "couldn't capture that tab",
      AbortError: "couldn't capture that tab"
    },
    failed: "couldn't start tab audio"
  }
};

/** How each source is written in the Chrome: `listen to: mic · tab audio`. */
export const SOURCE_LABELS: Record<AudioSource, string> = { mic: SOURCES.mic.label, tab: SOURCES.tab.label };

/** The browser's media devices: missing outside a secure context, and before there is a browser. */
function mediaDevices(): MediaDevices | undefined {
  return typeof navigator === "undefined" ? undefined : navigator.mediaDevices;
}

function canCapture(source: AudioSource, devices: MediaDevices | undefined): devices is MediaDevices {
  return devices !== undefined && SOURCES[source].supported(devices);
}

/** Which sources this browser can capture here, checked without asking the visitor for anything. */
export type SourceSupport = Readonly<Record<AudioSource, boolean>>;

export function sourceSupport(): SourceSupport {
  const devices = mediaDevices();
  return { mic: canCapture("mic", devices), tab: canCapture("tab", devices) };
}

/** The one line of help under `listen to: mic · tab audio`: why a source can't be captured here, else how to share a tab's sound. */
export function listenHint(support: SourceSupport): string {
  const missing = AUDIO_SOURCES.filter((source) => !support[source]);
  if (missing.length === 0) return TAB_AUDIO_HINT;
  return missing.length === 1 ? SOURCES[missing[0]].unsupported : "this browser can't capture sound here";
}

/** Captured sound, live until the next start or stop. */
export interface Capture {
  readonly source: AudioSource;
  readonly context: AudioContext;
  /** The sound as two channels (a mono mic feeds both). Connect analysers here, never the speakers. */
  readonly output: AudioNode;
}

/** What an AudioInput is doing, with the status line (if any) the Rail should show for it. */
export type AudioInputState =
  | { readonly phase: "idle"; readonly status: string | null }
  | { readonly phase: "starting"; readonly source: AudioSource; readonly status: string }
  | { readonly phase: "live"; readonly source: AudioSource; readonly capture: Capture; readonly status: null };

function describeFailure(source: AudioSource, error: unknown): string {
  // Media errors are DOMExceptions, which are Errors in every browser that has these APIs.
  const name = error instanceof Error ? error.name : "";
  const spec = SOURCES[source];
  return Object.hasOwn(spec.refusals, name) ? spec.refusals[name] : spec.failed;
}

function closeContext(context: AudioContext): void {
  if (context.state !== "closed") context.close().catch(() => {});
}

/** One start: its AudioContext from the click on, then its stream and nodes once the browser hands them over. */
interface Attempt {
  readonly context: AudioContext;
  stream: MediaStream | null;
  readonly nodes: AudioNode[];
  onEnded: (() => void) | null;
}

const IDLE: AudioInputState = { phase: "idle", status: null };

/**
 * A Sketch's sound input: idle, waiting for the browser, or live on one source. Every start ends the
 * previous capture first, and a stream that arrives after it was overtaken (another start, a stop,
 * the Sketch closing) is stopped on arrival. Exposes `subscribe`/`getState` for `useSyncExternalStore`.
 *
 * Create one per Sketch instance and `dispose()` it on unmount. It stays usable after that, so a
 * StrictMode remount can reuse it.
 */
export class AudioInput {
  private state: AudioInputState = IDLE;
  private attempt: Attempt | null = null;
  private readonly listeners = new Set<() => void>();

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly getState = (): AudioInputState => this.state;

  /** Ends whatever is running and listens to `source`. Call it from a click: browsers insist. */
  async start(source: AudioSource): Promise<void> {
    this.end();
    const spec = SOURCES[source];
    const devices = mediaDevices();
    if (!canCapture(source, devices)) {
      this.set({ phase: "idle", status: spec.unsupported });
      return;
    }

    let context: AudioContext;
    try {
      // Made before anything is awaited, while the click still counts, so autoplay rules let it run.
      context = new AudioContext();
    } catch {
      this.set({ phase: "idle", status: "this browser can't analyse audio" });
      return;
    }
    if (context.state === "suspended") context.resume().catch(() => {});
    const attempt: Attempt = { context, stream: null, nodes: [], onEnded: null };
    this.attempt = attempt;
    this.set({ phase: "starting", source, status: spec.waiting });

    let stream: MediaStream;
    try {
      stream = await spec.request(devices);
    } catch (error) {
      if (this.attempt === attempt) this.stop(describeFailure(source, error));
      return;
    }
    if (this.attempt !== attempt) {
      // Overtaken while the browser was asking: nobody wants this stream any more.
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    attempt.stream = stream;

    for (const track of stream.getVideoTracks()) {
      track.stop();
      stream.removeTrack(track);
    }
    const tracks = stream.getAudioTracks();
    if (tracks.length === 0) {
      this.stop(spec.silent);
      return;
    }

    let output: GainNode;
    try {
      const input = context.createMediaStreamSource(stream);
      // Two channels whatever comes in: a mono mic is copied to both instead of leaving the right one silent.
      output = context.createGain();
      output.channelCount = 2;
      output.channelCountMode = "explicit";
      output.channelInterpretation = "speakers";
      input.connect(output);
      attempt.nodes.push(input, output);
    } catch {
      this.stop(`couldn't read the ${spec.label}`);
      return;
    }

    // The visitor can end it from outside: Chrome's "stop sharing" bar, an unplugged mic.
    const onEnded = () => {
      if (this.attempt === attempt) this.stop(`${spec.label} stopped`);
    };
    tracks.forEach((track) => track.addEventListener("ended", onEnded));
    attempt.onEnded = onEnded;
    if (context.state === "suspended") context.resume().catch(() => {});

    this.set({ phase: "live", source, capture: { source, context, output }, status: null });
  }

  /** Stops all tracks and closes the AudioContext. `status`, if given, becomes the Rail's status line. */
  stop(status: string | null = null): void {
    this.end();
    this.set(status === null ? IDLE : { phase: "idle", status });
  }

  /** Teardown on unmount: the same as `stop()`, including for a start still waiting on the browser. */
  dispose(): void {
    this.stop();
  }

  private end(): void {
    const attempt = this.attempt;
    if (!attempt) return;
    this.attempt = null;
    for (const track of attempt.stream?.getTracks() ?? []) {
      if (attempt.onEnded) track.removeEventListener("ended", attempt.onEnded);
      track.stop();
    }
    attempt.nodes.forEach((node) => node.disconnect());
    closeContext(attempt.context);
  }

  private set(state: AudioInputState): void {
    if (state === this.state) return;
    this.state = state;
    this.listeners.forEach((listener) => listener());
  }
}
