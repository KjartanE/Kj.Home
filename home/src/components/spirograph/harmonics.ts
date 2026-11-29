import type { Arm, Pattern } from "./types";

/*
 * What the arms' speeds say about the curve. The pen is at Σ r·e^(i(s·θ + φ)) after θ radians of the first arm's
 * clock, one rotation being 2π, so with whole-number speeds:
 * - moving the clock on by 2π/n turns every arm by the same angle, so turns the whole curve, when every speed
 *   leaves the same remainder mod n: n is the gcd of the differences between the speeds. The curve turns by
 *   2π·s/n each time, so it maps onto itself n / gcd(s, n) ways (speeds 2 · −4 are 1 · −2 drawn twice: 3-fold);
 * - a phase drift of d° a rotation turns every arm d/360 more each rotation, the same as adding d/360 to every
 *   speed, and the pen is back where it started, heading the same way, once every arm has made whole turns.
 */

/** The arms that draw: arms 1 and 2, and 3 and 4 when they are on. */
export function getActiveArms(p: Pattern): Arm[] {
  const arms: Arm[] = [
    { radius: p.arm1Radius, speed: p.arm1Speed, phase: p.arm1Phase },
    { radius: p.arm2Radius, speed: p.arm2Speed, phase: p.arm2Phase }
  ];
  if (p.arm3Enabled) arms.push({ radius: p.arm3Radius, speed: p.arm3Speed, phase: p.arm3Phase });
  if (p.arm4Enabled) arms.push({ radius: p.arm4Radius, speed: p.arm4Speed, phase: p.arm4Phase });
  return arms;
}

export function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y) [x, y] = [y, x % y];
  return x;
}

/**
 * The curve's rotational symmetry: it maps onto itself turned by 1/n of a circle. 0 when every arm turns at one
 * speed, so the arms add up to a single circle; 1 when nothing but a whole turn maps it onto itself.
 */
export function symmetry(p: Pattern): number {
  const speeds = getActiveArms(p).map((arm) => Math.round(arm.speed));
  const n = speeds.reduce((g, speed) => gcd(g, speed - speeds[0]), 0);
  return n === 0 ? 0 : n / gcd(speeds[0], n);
}

/** `6-fold`, `circle`, or `none` for a curve only a whole turn maps onto itself. */
export function formatSymmetry(n: number): string {
  if (n === 0) return "circle";
  if (n === 1) return "none";
  return `${n}-fold`;
}

/** The phase drift in tenths of a degree, the step it is set in. */
function driftTenths(p: Pattern): number {
  return Math.round(p.phaseOffset * 10);
}

/**
 * How many rotations the pen takes to be back where it started, heading the same way: a whole number, or a
 * fraction when the speeds share a factor and the curve is drawn more than once a rotation (1/2 for speeds 2 · −4).
 * Null when a radial or scale drift makes it spiral and it never closes.
 */
export function closingRotations(p: Pattern): number | null {
  if (p.radialOffset !== 0 || p.scaleOffset !== 0) return null;
  const tenths = driftTenths(p);
  // Each arm turns (3600·s + tenths) / 3600 times a rotation; all are whole after 3600 / gcd(…) rotations.
  const step = getActiveArms(p).reduce((g, arm) => gcd(g, 3600 * Math.round(arm.speed) + tenths), 0);
  return step === 0 ? 1 : 3600 / step;
}

/**
 * The rotations the pen draws: the setting, but no more than the curve takes to close, since past that it would
 * only go over the same line again (on paper, the pen would plot it again).
 */
export function drawnRotations(p: Pattern): number {
  const closes = closingRotations(p);
  return closes === null ? p.rotations : Math.min(p.rotations, closes);
}

/** The whole rotations that draw the curve closed, for setting `rotations` to: none when it never closes. */
export function closedRotations(p: Pattern): number | null {
  const closes = closingRotations(p);
  return closes === null ? null : Math.max(1, Math.ceil(closes - 1e-9));
}

/** `1 rotation`, `72 rotations`, `1/2 rotation`, `720/7 rotations`. */
export function formatRotations(rotations: number): string {
  if (Number.isInteger(rotations)) return `${rotations} rotation${rotations === 1 ? "" : "s"}`;
  // A closing number that isn't whole is 3600 / a whole number: print it as that fraction, in lowest terms.
  const over = Math.round(3600 / rotations);
  const common = gcd(3600, over);
  const top = 3600 / common;
  const bottom = over / common;
  return `${top}/${bottom} rotation${top > bottom ? "s" : ""}`;
}
