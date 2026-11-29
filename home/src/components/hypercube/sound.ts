import type { Plane } from "./tesseract";

/*
 * Sound turning the tesseract, as the plotter sketch heard it (`Hyper_Cube/lib/audio.js`): the spectrum split into six
 * bands, each band's level turning its own plane, and the harmonics of the strongest low note nudging the planes in
 * turn.
 */

/** The six bands, low to high, in hertz, and the plane each turns. */
export const BANDS: readonly { name: string; from: number; to: number; plane: Plane }[] = [
  { name: "bass", from: 20, to: 250, plane: "XY" },
  { name: "low mid", from: 250, to: 500, plane: "XZ" },
  { name: "mid", from: 500, to: 2000, plane: "XW" },
  { name: "high mid", from: 2000, to: 4000, plane: "YZ" },
  { name: "treble", from: 4000, to: 8000, plane: "YW" },
  { name: "high", from: 8000, to: 20000, plane: "ZW" }
];

/** How much of a band's last level carries into the next frame's (the source's 0.8, at 60 frames a second). */
const CARRY_PER_FRAME = 0.8;
const FRAME_SECONDS = 1 / 60;

/** The analyser the source set up: 2048-point FFT, smoothed, -90 to -10 dB. */
export const ANALYSER = { fftSize: 2048, smoothingTimeConstant: 0.85, minDecibels: -90, maxDecibels: -10 };

/** A band's level each frame, 0 to 1, smoothed over time. */
export type Levels = number[];

/** Each band's mean level in one frame of byte frequency data (0–255 a bin) at `sampleRate`. */
export function bandLevels(spectrum: Uint8Array, sampleRate: number): number[] {
  const binWidth = sampleRate / 2 / spectrum.length;
  return BANDS.map(({ from, to }) => {
    let sum = 0;
    let count = 0;
    for (let bin = Math.ceil(from / binWidth); bin < spectrum.length && bin * binWidth <= to; bin++) {
      sum += spectrum[bin] / 255;
      count++;
    }
    return count > 0 ? sum / count : 0;
  });
}

/** The smoothed levels after `seconds` more of sound at `now`: the source's per-frame smoothing, made per second. */
export function smooth(previous: Levels, now: number[], seconds: number): Levels {
  const carry = CARRY_PER_FRAME ** (seconds / FRAME_SECONDS);
  return now.map((level, band) => carry * (previous[band] ?? 0) + (1 - carry) * level);
}

/** The strongest bin in the lower quarter of the spectrum, from bin 10, and its level (0–255). */
function loudestLow(spectrum: Uint8Array): { bin: number; level: number } {
  let level = 0;
  let bin = 0;
  for (let at = 10; at < spectrum.length / 4; at++) {
    if (spectrum[at] > level) {
      level = spectrum[at];
      bin = at;
    }
  }
  return { bin, level };
}

/** A note needs more than this level (0–255) in its loudest low bin to count as one. */
const NOTE_LEVEL = 50;

/**
 * How much each plane's turn is nudged by the harmonics of the strongest low note, if there is one: 1 + half of each
 * harmonic's level (2nd to 16th, those over 5%), the planes taking them in turn.
 */
export function harmonicNudges(spectrum: Uint8Array): number[] {
  const nudges = BANDS.map(() => 1);
  const note = loudestLow(spectrum);
  if (note.level <= NOTE_LEVEL) return nudges;
  let index = 0;
  for (let harmonic = 2; harmonic <= 16; harmonic++) {
    const bin = note.bin * harmonic;
    if (bin >= spectrum.length) break;
    const level = spectrum[bin] / 255;
    if (level > 0.05) {
      nudges[index % nudges.length] *= 1 + level * 0.5;
      index++;
    }
  }
  return nudges;
}

/** The fundamental heard, in hertz, or null when nothing is loud enough to be a note. */
export function fundamentalOf(spectrum: Uint8Array, sampleRate: number): number | null {
  const note = loudestLow(spectrum);
  return note.level > NOTE_LEVEL ? (note.bin * sampleRate) / 2 / spectrum.length : null;
}

/**
 * Radians a second each plane turns for these levels and nudges: a full level turns its plane 1.2 radians a second at
 * speed 1 (the source's 0.02 a frame).
 */
export function soundTurn(levels: Levels, nudges: number[], speed: number): Partial<Record<Plane, number>> {
  const rates: Partial<Record<Plane, number>> = {};
  BANDS.forEach(({ plane }, band) => {
    rates[plane] = (levels[band] ?? 0) * (nudges[band] ?? 1) * 0.02 * 60 * speed;
  });
  return rates;
}
