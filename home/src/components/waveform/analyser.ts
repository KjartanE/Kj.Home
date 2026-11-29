import type { Capture } from "@/lib/audio";

/** How far each frame moves toward the new samples (0–1); lower is smoother. */
const SMOOTHING = 0.3;

/**
 * Left and right analysers on a capture, read the way the Waveform draws them: each channel's
 * waveform as a smoothed line, and the right channel's spectrum as a row of points.
 * Positions are xyz triples with x across -1…1; where they go on the canvas is the scene's to decide.
 */
export class StereoAnalyser {
  /** Points per line and in the spectrum. */
  readonly points: number;
  private readonly splitter: ChannelSplitterNode;
  private readonly left: AnalyserNode;
  private readonly right: AnalyserNode;
  private readonly samples: [Float32Array, Float32Array];
  private readonly previous: [Float32Array, Float32Array];
  private readonly spectrum: Float32Array;
  private primed = false;

  constructor(
    private readonly capture: Capture,
    fftSize: number
  ) {
    const { context } = capture;
    this.splitter = context.createChannelSplitter(2);
    this.left = context.createAnalyser();
    this.right = context.createAnalyser();
    for (const analyser of [this.left, this.right]) {
      analyser.fftSize = fftSize;
      analyser.smoothingTimeConstant = 0.4;
      analyser.minDecibels = -70;
      analyser.maxDecibels = -30;
    }
    capture.output.connect(this.splitter);
    this.splitter.connect(this.left, 0);
    this.splitter.connect(this.right, 1);

    this.points = this.left.frequencyBinCount;
    this.samples = [new Float32Array(this.points), new Float32Array(this.points)];
    this.previous = [new Float32Array(this.points), new Float32Array(this.points)];
    this.spectrum = new Float32Array(this.points);
  }

  /** Writes the latest waveform of each channel into its line: y is the sample, -1…1 at full scale. */
  readLines(left: Float32Array, right: Float32Array): void {
    this.left.getFloatTimeDomainData(this.samples[0]);
    this.right.getFloatTimeDomainData(this.samples[1]);
    if (!this.primed) {
      this.previous[0].set(this.samples[0]);
      this.previous[1].set(this.samples[1]);
      this.primed = true;
    }
    writeLine(this.samples[0], this.previous[0], left);
    writeLine(this.samples[1], this.previous[1], right);
  }

  /**
   * Writes the right channel's spectrum into the points: y is each bin's level, its decibels mapped onto 0…1.
   * Only the right one: the original wrote both channels into the same points, so the right one was all that ever showed.
   */
  readSpectrum(positions: Float32Array): void {
    this.right.getFloatFrequencyData(this.spectrum);
    const count = this.spectrum.length;
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (i / count) * 2 - 1;
      positions[i * 3 + 1] = Math.max(0, Math.min(1, (this.spectrum[i] + 100) / 100));
      positions[i * 3 + 2] = 0;
    }
  }

  dispose(): void {
    try {
      this.capture.output.disconnect(this.splitter);
    } catch {
      // Already apart.
    }
    this.splitter.disconnect();
  }
}

function writeLine(samples: Float32Array, previous: Float32Array, positions: Float32Array): void {
  const count = samples.length;
  for (let i = 0; i < count; i++) {
    const value = previous[i] + (samples[i] - previous[i]) * SMOOTHING;
    positions[i * 3] = (i / count) * 2 - 1;
    positions[i * 3 + 1] = value;
    positions[i * 3 + 2] = 0;
    previous[i] = value;
  }
}
