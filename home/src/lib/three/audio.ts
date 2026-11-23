/**
 * Sound for the audio Sketches (Waveform, Butterchurn): the visitor's mic or a shared browser tab,
 * one at a time, as a stereo node to hang analysers on. Nothing here plays sound or asks for the camera.
 */

export type AudioSource = "mic" | "tab";

/** Every source, in the order the Chrome offers them. */
export const AUDIO_SOURCES: readonly AudioSource[] = ["mic", "tab"];

/** How each source is written in the Chrome: `listen to: mic · tab audio`. */
export const SOURCE_LABELS: Record<AudioSource, string> = { mic: "mic", tab: "tab audio" };

/** The one line of help under `listen to: mic · tab audio`. */
export const TAB_AUDIO_HINT = "tab audio: share a browser tab and tick 'share audio'";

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

/** Music, not a call: no echo cancelling (it removes sound this computer is playing), noise suppression or gain riding. */
const RAW_AUDIO: MediaTrackConstraints = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };

const NO_TAB_AUDIO = "that share had no audio: pick a tab and tick 'share audio'";

/** A failure that already reads as a status line. */
class CaptureError extends Error {}

function requestStream(source: AudioSource): Promise<MediaStream> {
  const devices = typeof navigator === "undefined" ? undefined : navigator.mediaDevices;
  if (source === "mic") {
    if (!devices?.getUserMedia) return Promise.reject(new CaptureError("this browser can't use the mic here"));
    return devices.getUserMedia({ audio: RAW_AUDIO });
  }
  if (!devices?.getDisplayMedia) return Promise.reject(new CaptureError("this browser can't share tab audio"));
  // Chrome only shares a tab's sound together with its picture; the picture is stopped as soon as it arrives.
  return devices.getDisplayMedia({ audio: { ...RAW_AUDIO, channelCount: 2 }, video: true });
}

function describeFailure(source: AudioSource, error: unknown): string {
  if (error instanceof CaptureError) return error.message;
  // Media errors are DOMExceptions, which are Errors in every browser that has these APIs.
  const name = error instanceof Error ? error.name : "";
  if (source === "mic") {
    if (name === "NotAllowedError" || name === "SecurityError") return "mic access wasn't allowed";
    if (name === "NotFoundError" || name === "OverconstrainedError") return "no microphone found";
    if (name === "NotReadableError" || name === "AbortError") return "the mic is busy or unavailable";
    return "couldn't start the mic";
  }
  if (name === "NotAllowedError") return "tab sharing was cancelled";
  if (name === "NotSupportedError" || name === "TypeError") return "this browser can't share tab audio";
  if (name === "NotReadableError" || name === "AbortError") return "couldn't capture that tab";
  return "couldn't start tab audio";
}

function closeContext(context: AudioContext): void {
  if (context.state !== "closed") context.close().catch(() => {});
}

/** One start: its AudioContext from the click on, then its stream and nodes once the browser hands them over. */
interface Session {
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
  private session: Session | null = null;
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

    let context: AudioContext;
    try {
      // Made before anything is awaited, while the click still counts, so autoplay rules let it run.
      context = new AudioContext();
    } catch {
      this.set({ phase: "idle", status: "this browser can't analyse audio" });
      return;
    }
    if (context.state === "suspended") context.resume().catch(() => {});
    const session: Session = { context, stream: null, nodes: [], onEnded: null };
    this.session = session;
    this.set({
      phase: "starting",
      source,
      status: source === "mic" ? "waiting for the mic…" : "waiting for a tab to share…"
    });

    let stream: MediaStream;
    try {
      stream = await requestStream(source);
    } catch (error) {
      if (this.session === session) this.stop(describeFailure(source, error));
      return;
    }
    if (this.session !== session) {
      // Overtaken while the browser was asking: nobody wants this stream any more.
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    session.stream = stream;

    for (const track of stream.getVideoTracks()) {
      track.stop();
      stream.removeTrack(track);
    }
    const tracks = stream.getAudioTracks();
    if (tracks.length === 0) {
      this.stop(source === "tab" ? NO_TAB_AUDIO : "the mic sent no audio");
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
      session.nodes.push(input, output);
    } catch {
      this.stop(`couldn't read the ${SOURCE_LABELS[source]}`);
      return;
    }

    // The visitor can end it from outside: Chrome's "stop sharing" bar, an unplugged mic.
    const onEnded = () => {
      if (this.session === session) this.stop(`${SOURCE_LABELS[source]} stopped`);
    };
    tracks.forEach((track) => track.addEventListener("ended", onEnded));
    session.onEnded = onEnded;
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
    const session = this.session;
    if (!session) return;
    this.session = null;
    for (const track of session.stream?.getTracks() ?? []) {
      if (session.onEnded) track.removeEventListener("ended", session.onEnded);
      track.stop();
    }
    session.nodes.forEach((node) => node.disconnect());
    closeContext(session.context);
  }

  private set(state: AudioInputState): void {
    if (state === this.state) return;
    this.state = state;
    this.listeners.forEach((listener) => listener());
  }
}
