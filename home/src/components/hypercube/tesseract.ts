/*
 * A tesseract, as the pen plotter sketch turned it (`esper-tiles/Pen_Plotter/Hyper_Cube/lib/hypercube.js`): sixteen
 * corners at (±1, ±1, ±1, ±1), joined where they differ in one coordinate, turned in the six planes of four
 * dimensions one after another (XY, XZ, XW, YZ, YW, ZW), then brought into three by growing each corner with its
 * fourth coordinate (1 + 0.4w) and dropping it.
 */

export const PLANES = ["XY", "XZ", "XW", "YZ", "YW", "ZW"] as const;
export type Plane = (typeof PLANES)[number];

/** How far the tesseract is turned in each plane, in radians. */
export type Turn = Record<Plane, number>;

/** The axes each plane turns, as indices into (x, y, z, w). */
const AXES: Record<Plane, [number, number]> = {
  XY: [0, 1],
  XZ: [0, 2],
  XW: [0, 3],
  YZ: [1, 2],
  YW: [1, 3],
  ZW: [2, 3]
};

/** How it opens: turned a little in every plane, so all sixteen corners stand apart. */
export const OPENING: Turn = { XY: 0.35, XZ: 0.5, XW: 0.6, YZ: 0.15, YW: 0.3, ZW: 0.2 };

/** Square on: no turn at all, a cube inside a cube. */
export const SQUARE: Turn = { XY: 0, XZ: 0, XW: 0, YZ: 0, YW: 0, ZW: 0 };

/** The sixteen corners, corner i at (±1, ±1, ±1, ±1) by the bits of i. */
export const CORNERS: readonly (readonly [number, number, number, number])[] = Array.from({ length: 16 }, (_, i) => [
  i & 1 ? 1 : -1,
  i & 2 ? 1 : -1,
  i & 4 ? 1 : -1,
  i & 8 ? 1 : -1
]);

/** The 32 edges, as pairs of corners that differ in exactly one coordinate. */
export const EDGES: readonly (readonly [number, number])[] = (() => {
  const edges: [number, number][] = [];
  for (let i = 0; i < 16; i++) {
    for (let j = i + 1; j < 16; j++) {
      const bits = i ^ j;
      if ((bits & (bits - 1)) === 0) edges.push([i, j]);
    }
  }
  return edges;
})();

/** A turn plus `by`, plane by plane. */
export function turnBy(turn: Turn, by: Partial<Turn>): Turn {
  const next = { ...turn };
  for (const plane of PLANES) next[plane] += by[plane] ?? 0;
  return next;
}

/** Each corner turned in the six planes in order: x, y, z, w for each. */
export function turnCorners(turn: Turn): Float64Array {
  const out = new Float64Array(16 * 4);
  const trig = PLANES.map((plane) => [Math.cos(turn[plane]), Math.sin(turn[plane])] as const);
  CORNERS.forEach((corner, i) => {
    const p = [...corner];
    PLANES.forEach((plane, k) => {
      const [a, b] = AXES[plane];
      const [c, s] = trig[k];
      const pa = p[a] * c - p[b] * s;
      const pb = p[a] * s + p[b] * c;
      p[a] = pa;
      p[b] = pb;
    });
    out.set(p, i * 4);
  });
  return out;
}

/** How far a camera stands from the centre, in the tesseract's units: about as far as the plotter sketch's. */
const CAMERA = 6;

/** A corner on the Stage: where it lands, and its fourth coordinate after turning. */
export interface Placed {
  x: number;
  y: number;
  w: number;
}

/**
 * The turned corners on a Stage, centred on (`cx`, `cy`), a unit `size` pixels: each grown by 1 + 0.4w, then seen
 * in perspective from in front (z towards the viewer, y down the Stage).
 */
export function place(turned: Float64Array, size: number, cx: number, cy: number): Placed[] {
  const placed: Placed[] = [];
  for (let i = 0; i < 16; i++) {
    const w = turned[i * 4 + 3];
    const grow = 1 + w * 0.4;
    const z = turned[i * 4 + 2] * grow;
    const f = CAMERA / (CAMERA - z);
    placed.push({ x: cx + turned[i * 4] * grow * size * f, y: cy + turned[i * 4 + 1] * grow * size * f, w });
  }
  return placed;
}

/**
 * How near a corner or edge is in the fourth dimension, 0 (far) to 1 (near), from its w (an edge: the mean of its
 * ends'). Turned corners' w lies within ±2, but rarely beyond ±1.2, where the scale saturates.
 */
export function nearness(w: number): number {
  return Math.min(1, Math.max(0, (w + 1.2) / 2.4));
}

/** An edge as it is drawn: its weight, its ink's share, and whether it is dashed, by how near it is. */
export function edgeStyle(near: number): { width: number; alpha: number; dashed: boolean } {
  return { width: 0.6 + 1.9 * near, alpha: 0.35 + 0.65 * near, dashed: near < 0.25 };
}

/** A corner's open dot: larger the nearer it is. */
export function cornerRadius(near: number): number {
  return 2 + 3 * near;
}
