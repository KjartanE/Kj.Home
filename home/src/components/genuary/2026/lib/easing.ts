/*
 * The easings the 2026 Days used, from January's `my-sketches/lib/easing.js`: curves after the twelve principles of
 * animation. Each takes progress `t`, 0 to 1, and returns how far along to be, which some overshoot. Ported as written.
 */

/** Springy motion with overshoot and oscillation (squash and stretch). */
export function elastic(t: number, amplitude = 1, period = 0.65): number {
  if (t === 0 || t === 1) return t;
  const eased = t * t * (3 - 2 * t);
  const decay = Math.pow(2, -5 * eased);
  const s = (period / (2 * Math.PI)) * Math.asin(1 / amplitude);
  const wave = Math.sin(((eased - s) * (2 * Math.PI)) / period);
  return 1 + amplitude * decay * wave;
}

/** Exaggerated squash and stretch with several bounces. */
export function rubber(t: number, bounces = 3): number {
  const decay = Math.pow(1 - t, 2);
  const wave = Math.sin(t * Math.PI * bounces);
  return t + decay * wave * 0.3;
}

/** Pulls back before moving forward, as before a jump (anticipation). */
export function anticipate(t: number, windup = 0.2): number {
  return t * t * ((windup + 1) * t - windup);
}

/** Overshoots, then oscillates to rest like a spring (follow-through). */
export function settle(t: number, oscillations = 2, overshootAmount = 0.15): number {
  const decay = 1 - Math.pow(1 - t, 3);
  return decay + Math.sin(t * Math.PI * oscillations) * overshootAmount * Math.pow(1 - t, 2);
}

/** Starts fast and slows to a stop (ease out). */
export function slowOut(t: number, power = 2): number {
  return 1 - Math.pow(1 - t, power);
}

/** Starts and ends slowly, fast through the middle (ease in and out). */
export function slowInOut(t: number, power = 2): number {
  return t < 0.5 ? Math.pow(2 * t, power) / 2 : 1 - Math.pow(2 * (1 - t), power) / 2;
}

/** Ken Perlin's smootherstep. */
export function smoother(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/** A ball's bounces. */
export function bounce(t: number): number {
  if (t < 0.363636) return 7.5625 * t * t;
  if (t < 0.727273) {
    const t2 = t - 0.545454;
    return 7.5625 * t2 * t2 + 0.75;
  }
  if (t < 0.909091) {
    const t2 = t - 0.818182;
    return 7.5625 * t2 * t2 + 0.9375;
  }
  const t2 = t - 0.954545;
  return 7.5625 * t2 * t2 + 0.984375;
}

/** A walk cycle: steady, with a bounce in every step. */
export function cartoonWalk(t: number, stepsPerCycle = 2): number {
  const stepPhase = (t * stepsPerCycle) % 1;
  return t + 0.1 * Math.sin(stepPhase * Math.PI * 2) * (1 - Math.abs(stepPhase - 0.5) * 2);
}

/** Organic pulsing: a slower breath in, a quicker breath out. */
export function breathe(t: number): number {
  const inhale = 0.6;
  return t < inhale ? slowInOut(t / inhale, 2) : 1 - slowOut((t - inhale) / (1 - inhale), 1.5);
}

/** Progress at `time` through cycles of `duration` seconds, running forward, then back. */
export function pingPong(time: number, duration: number): number {
  const cycle = Math.floor(time / duration);
  const t = (time % duration) / duration;
  return cycle % 2 === 0 ? t : 1 - t;
}
