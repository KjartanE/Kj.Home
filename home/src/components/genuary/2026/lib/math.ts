/*
 * The math helpers the 2026 Days took from canvas-sketch-util (`canvas-sketch-util/math`), with the same formulas, so
 * a port computes what its January sketch did.
 */

const EPSILON = Number.EPSILON;

/** `value` held between `min` and `max` (either way round). */
export function clamp(value: number, min: number, max: number): number {
  return min < max ? (value < min ? min : value > max ? max : value) : value < max ? max : value > min ? min : value;
}

/** `t` of the way from `min` to `max`. */
export function lerp(min: number, max: number, t: number): number {
  return min * (1 - t) + max * t;
}

/** How far `t` is from `min` to `max`, as a share; 0 when they are the same. */
export function inverseLerp(min: number, max: number, t: number): number {
  return Math.abs(min - max) < EPSILON ? 0 : (t - min) / (max - min);
}

/** `value` from one range to another, held to the new range if `clampResult`. */
export function mapRange(
  value: number,
  inputMin: number,
  inputMax: number,
  outputMin: number,
  outputMax: number,
  clampResult = false
): number {
  if (Math.abs(inputMin - inputMax) < EPSILON) return outputMin;
  const out = ((value - inputMin) / (inputMax - inputMin)) * (outputMax - outputMin) + outputMin;
  if (!clampResult) return out;
  return outputMax < outputMin
    ? out < outputMax
      ? outputMax
      : out > outputMin
        ? outputMin
        : out
    : out > outputMax
      ? outputMax
      : out < outputMin
        ? outputMin
        : out;
}
