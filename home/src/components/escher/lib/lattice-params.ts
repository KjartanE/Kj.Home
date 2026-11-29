import type { Camera3D, Vec3 } from "./camera";
import type { Projection } from "./projection";

/*
 * The one source of truth shared by the GPU lattice renderer and the vector export
 * (`MC_Escher/lib/LatticeParams.js`). Everything the shader needs is worked out here, in float64, and shipped as
 * uniforms; the GLSL never derives again what exists on this side.
 *
 * The camera's position is wrapped into one lattice cell before upload: the lattice is periodic, so the integer part
 * of the pose can't be seen, and the shader's float32 precision stays the same however long a flight has run.
 */

/** Lateral axes per rod family (rods along x, y, z). */
export const LATA = [1, 0, 0] as const;
export const LATB = [2, 2, 1] as const;

/** The lattice and its style, as the shader takes them. */
export interface LatticeStyle {
  spacing: readonly [number, number, number];
  beam: number;
  /** Stroke width on screen, CSS px. */
  lineWidthPx: number;
  /** Projected bay pitch (px) where ink has faded to nothing, and where it is at full strength. */
  fadeLoPx: number;
  fadeHiPx: number;
  /** The shader's paper and ink, 0–1 RGB. */
  paper: readonly [number, number, number];
  ink: readonly [number, number, number];
}

/** The camera's position reduced to the unit cell: pos − s·floor(pos/s), per axis. */
export function wrapPos(pos: Vec3, s: readonly number[]): [number, number, number] {
  return [
    pos.x - s[0] * Math.floor(pos.x / s[0]),
    pos.y - s[1] * Math.floor(pos.y / s[1]),
    pos.z - s[2] * Math.floor(pos.z / s[2])
  ];
}

/** The whole cell the wrap dropped, per axis: adds wrapped lattice indices back into absolute ones. */
export function cellIndex(pos: Vec3, s: readonly number[]): [number, number, number] {
  return [Math.floor(pos.x / s[0]), Math.floor(pos.y / s[1]), Math.floor(pos.z / s[2])];
}

export type Uniforms = Record<string, number | readonly number[]>;

export interface UniformOptions {
  /** Scales the style's pixel thresholds (stroke, fade). */
  dpr?: number;
  /** Scales the lens's pixel quantities (centre, focal, rim), for a projection in CSS px drawn in device px. */
  projScale?: number;
  samples?: number;
  debug?: number;
}

/** The full uniform set for one frame. */
export function uniformsFor(
  projection: Projection,
  camera: Camera3D,
  style: LatticeStyle,
  options: UniformOptions = {}
): Uniforms {
  const dpr = options.dpr ?? 1;
  const ps = options.projScale ?? 1;
  const s = style.spacing;
  const h = style.beam / 2;
  const w = wrapPos(camera.pos, s);
  const b = camera.basis();

  // The rod containing the camera never occludes.
  const exclI = [3e9, 3e9, 3e9];
  const exclJ = [3e9, 3e9, 3e9];
  for (let f = 0; f < 3; f++) {
    const su = s[LATA[f]];
    const sv = s[LATB[f]];
    const cu = w[LATA[f]];
    const cv = w[LATB[f]];
    const i = Math.round(cu / su);
    const j = Math.round(cv / sv);
    if (Math.abs(cu - i * su) < h && Math.abs(cv - j * sv) < h) {
      exclI[f] = i;
      exclJ[f] = j;
    }
  }

  // Canvas radius of the projectable cap, r(thetaMax).
  const rEdge = (projection.focal * Math.tan(projection.k * projection.thetaMax)) / projection.k;

  return {
    // gl_FragCoord has y up.
    uCenterGl: [projection.cx * ps, (projection.height - projection.cy) * ps],
    uFocal: projection.focal * ps,
    uK: projection.k,
    uREdge: rEdge * ps,
    uRight: [b.right.x, b.right.y, b.right.z],
    uUp: [b.up.x, b.up.y, b.up.z],
    uFwd: [b.fwd.x, b.fwd.y, b.fwd.z],
    uCamPos: w,
    uSpacing: [s[0], s[1], s[2]],
    uHalf: h,
    uLineWPx: style.lineWidthPx * dpr,
    uFadeLoPx: style.fadeLoPx * dpr,
    uFadeHiPx: style.fadeHiPx * dpr,
    uPaper: style.paper,
    uInk: style.ink,
    uExclI: exclI,
    uExclJ: exclJ,
    uSamples: options.samples ?? 2,
    uDebug: options.debug ?? 0
  };
}

/**
 * The beam as the shader caps it (0.49 of the smallest spacing), so beams never fuse into solid walls; applying the
 * same cap here keeps vector exports in step.
 */
export function effectiveBeam(spacing: readonly number[], beam: number): number {
  return Math.min(beam, 0.49 * Math.min(spacing[0], spacing[1], spacing[2]));
}

/** Fade edges in lo ≤ hi order: GLSL's smoothstep is undefined otherwise. */
export function orderedFades(lo: number, hi: number): { lo: number; hi: number } {
  return { lo: Math.min(lo, hi), hi: Math.max(lo, hi) };
}
