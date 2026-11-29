import { getActiveArms } from "./harmonics";
import type { Pattern } from "./types";

export const TAU = Math.PI * 2;

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

// Symmetric sigmoid easing — y = x^n / (x^n + (1-x)^n). Matches the
// canvas-sketch "slowInOut" shape used in the original sketch.
export function slowInOut(x: number, n = 1.5): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const xn = Math.pow(x, n);
  return xn / (xn + Math.pow(1 - x, n));
}

export function lerpColor(c1: string, c2: string, t: number): string {
  const r1 = parseInt(c1.slice(1, 3), 16);
  const g1 = parseInt(c1.slice(3, 5), 16);
  const b1 = parseInt(c1.slice(5, 7), 16);
  const r2 = parseInt(c2.slice(1, 3), 16);
  const g2 = parseInt(c2.slice(3, 5), 16);
  const b2 = parseInt(c2.slice(5, 7), 16);
  return `rgb(${Math.round(lerp(r1, r2, t))}, ${Math.round(lerp(g1, g2, t))}, ${Math.round(lerp(b1, b2, t))})`;
}

/** Drift added on top of the pattern's own, as the motion sweeps it: degrees, units and a share a rotation. */
export interface ExtraDrift {
  phase: number;
  offset: number;
  scale: number;
}

const NO_EXTRA: ExtraDrift = { phase: 0, offset: 0, scale: 0 };

/**
 * How far the pen travels in a rotation, in lengths of all the arms together: 2π · Σ r·|s| / Σ r. Sampling in
 * proportion to it keeps segments the same length on screen however fast the arms turn.
 */
export function travelPerRotation(p: Pattern): number {
  const arms = getActiveArms(p);
  const reach = arms.reduce((sum, arm) => sum + arm.radius, 0);
  if (reach <= 0) return 0;
  return (TAU * arms.reduce((sum, arm) => sum + arm.radius * Math.abs(arm.speed), 0)) / reach;
}

/** Points a rotation for segments about 1.5px long when the arms' reach is 400px on screen, the Stage's usual size. */
const POINTS_PER_TRAVEL = 400 / 1.5;

/**
 * Points a rotation to sample `rotations` rotations at: enough for smooth curves on screen, at least 720, but no
 * more than `budget` points in all.
 */
export function screenDensity(p: Pattern, rotations: number, budget: number): number {
  const wanted = Math.max(720, Math.ceil(travelPerRotation(p) * POINTS_PER_TRAVEL));
  return Math.max(16, Math.min(wanted, Math.floor(budget / Math.max(rotations, 1e-9))));
}

/**
 * The curve as x, y pairs, [x0, y0, x1, y1, …], from the start through `rotations` rotations at `perRotation`
 * points a rotation (the last point lands exactly on the end).
 */
export function sampleCurve(p: Pattern, rotations: number, perRotation: number, extra = NO_EXTRA): Float64Array {
  const steps = Math.max(1, Math.round(rotations * perRotation));
  const xy = new Float64Array((steps + 1) * 2);

  const phasePerRotation = ((p.phaseOffset + extra.phase) * Math.PI) / 180;
  const radialPerRotation = p.radialOffset + extra.offset;
  const scalePerRotation = p.scaleOffset + extra.scale;
  const arms = getActiveArms(p);

  for (let i = 0; i <= steps; i++) {
    const rotation = (i / steps) * rotations;
    const angle = rotation * TAU;
    const phaseDrift = phasePerRotation * rotation;
    const scaleDrift = 1 + scalePerRotation * rotation;

    let x = 0;
    let y = 0;
    for (let j = 0; j < arms.length; j++) {
      const arm = arms[j];
      const armAngle = angle * arm.speed + arm.phase + phaseDrift;
      const armRadius = arm.radius * scaleDrift;
      x += armRadius * Math.cos(armAngle);
      y += armRadius * Math.sin(armAngle);
    }

    // The radial drift pushes the pen out along its own direction from the centre.
    const radialDrift = radialPerRotation * rotation;
    if (radialDrift !== 0) {
      const direction = Math.atan2(y, x);
      x += radialDrift * Math.cos(direction);
      y += radialDrift * Math.sin(direction);
    }

    xy[i * 2] = x;
    xy[i * 2 + 1] = y;
  }
  return xy;
}

export interface BBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export function computeBBox(xy: Float64Array): BBox {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < xy.length; i += 2) {
    const x = xy[i];
    const y = xy[i + 1];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  if (!isFinite(minX)) return { minX: -1, maxX: 1, minY: -1, maxY: 1 };
  return { minX, maxX, minY, maxY };
}

/** The scale that fits the curve, centred on the arms' hub, into a square `size` across, `margin` in from each side. */
export function fitScale(bbox: BBox, size: number, margin: number): number {
  const half = Math.max(Math.abs(bbox.minX), Math.abs(bbox.maxX), Math.abs(bbox.minY), Math.abs(bbox.maxY), 1e-9);
  return Math.max(0, size / 2 - margin) / half;
}
