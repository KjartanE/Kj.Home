/**
 * Scene - generators that build the 3D geometry the renderer draws.
 *
 * A scene is { segments, quads } plus an optional `lattice`:
 *   segments  [x0,y0,z0, x1,y1,z1] line segments to draw (world, y up)
 *   quads     rectangles { o, u, v } (origin corner plus two perpendicular
 *             edge vectors, with u x v pointing out of the solid) used for
 *             hidden-line removal when solid mode is on
 *   lattice   plain config for the analytic LatticeOccluder (the cubic
 *             scene occludes by formula and emits no quads at all)
 *
 * Lines that lie exactly on a face (a beam edge, a wall ruling) are kept
 * visible by the occluder's coplanarity margin, so segments carry no
 * bookkeeping about which faces they belong to.
 */

import type { Vec3 } from "./camera";
import type { LatticeConfig } from "./lattice-occluder";
import type { Quad, Segment } from "./types";

/** What a scene draws, what occludes in it, and (for the endless lattice) its config. */
export interface Scene {
  segments: Segment[];
  quads: Quad[];
  lattice?: LatticeConfig | null;
}

/** A scene's settings by key: counts and sizes. */
export type SceneParams = Record<string, number>;

const newScene = (): Scene => ({ segments: [], quads: [] });

/** Push the 6 outward-facing quads of an axis-aligned box */
export const boxQuads = (
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  quads: Quad[]
): void => {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const dz = z1 - z0;
  quads.push(
    { o: [x0, y0, z0], u: [0, 0, dz], v: [0, dy, 0] }, // x-min
    { o: [x1, y0, z0], u: [0, dy, 0], v: [0, 0, dz] }, // x-max
    { o: [x0, y0, z0], u: [dx, 0, 0], v: [0, 0, dz] }, // y-min
    { o: [x0, y1, z0], u: [0, 0, dz], v: [dx, 0, 0] }, // y-max
    { o: [x0, y0, z0], u: [0, dy, 0], v: [dx, 0, 0] }, // z-min
    { o: [x0, y0, z1], u: [dx, 0, 0], v: [0, dy, 0] } // z-max
  );
};

/** Push the 12 wireframe edges of an axis-aligned box */
export const boxEdges = (
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  segments: Segment[]
): void => {
  for (const y of [y0, y1]) for (const z of [z0, z1]) segments.push([x0, y, z, x1, y, z]);
  for (const x of [x0, x1]) for (const z of [z0, z1]) segments.push([x, y0, z, x, y1, z]);
  for (const x of [x0, x1]) for (const y of [y0, y1]) segments.push([x, y, z0, x, y, z1]);
};

/**
 * A solid structural member: 12 wireframe edges plus its occluding faces.
 * Collapses to a bare centerline (no faces) when the cross-section is
 * (near) zero.
 */
const solidBox = (minP: readonly number[], maxP: readonly number[], scene: Scene): void => {
  const [x0, y0, z0] = minP;
  const [x1, y1, z1] = maxP;
  const thin = 0.01;
  const slim = (x1 - x0 < thin ? 1 : 0) + (y1 - y0 < thin ? 1 : 0) + (z1 - z0 < thin ? 1 : 0);
  if (slim >= 2) {
    const mx = (x0 + x1) / 2;
    const my = (y0 + y1) / 2;
    const mz = (z0 + z1) / 2;
    const ex = x1 - x0;
    const ey = y1 - y0;
    const ez = z1 - z0;
    if (ex >= ey && ex >= ez) scene.segments.push([x0, my, mz, x1, my, mz]);
    else if (ey >= ez) scene.segments.push([mx, y0, mz, mx, y1, mz]);
    else scene.segments.push([mx, my, z0, mx, my, z1]);
    return;
  }
  boxQuads(x0, y0, z0, x1, y1, z1, scene.quads);
  boxEdges(x0, y0, z0, x1, y1, z1, scene.segments);
};

/**
 * The House of Stairs study: a rectangular lattice of columns, girders and
 * cross beams forming corridors that recede in z. Stand inside it.
 */
const scaffold = ({ colsX, levels, baysZ, spacingX, spacingY, spacingZ, beam }: SceneParams): Scene => {
  // The finite study. With "endless" on, the scene routes to the GPU /
  // VectorLattice endless-lattice backends instead of this builder.
  const scene = newScene();
  const xs: number[] = [];
  const ys: number[] = [];
  const zs: number[] = [];
  for (let i = 0; i < colsX; i++) xs.push((i - (colsX - 1) / 2) * spacingX);
  for (let j = 0; j < levels; j++) ys.push((j - (levels - 1) / 2) * spacingY);
  for (let k = 0; k <= baysZ; k++) zs.push(k * spacingZ);
  const h = beam / 2;
  const yBot = ys[0] - spacingY * 0.5;
  const yTop = ys[ys.length - 1] + spacingY * 0.5;
  const xFirst = xs[0] - h;
  const xLast = xs[xs.length - 1] + h;
  const zFirst = zs[0] - h;
  const zLast = zs[zs.length - 1] + h;

  // columns at every (x, z) intersection
  for (const x of xs) for (const z of zs) solidBox([x - h, yBot, z - h], [x + h, yTop, z + h], scene);
  // girders running the full depth of every lane, at every level,
  // flush with the outer faces of the end cross beams
  for (const x of xs) for (const y of ys) solidBox([x - h, y - h, zFirst], [x + h, y + h, zLast], scene);
  // cross beams at every station and level, flush with the outer
  // faces of the outer columns so they span the full width
  for (const y of ys) for (const z of zs) solidBox([xFirst, y - h, z - h], [xLast, y + h, z + h], scene);
  return scene;
};

/**
 * A staircase ascending in z, repeated rotated around the view axis -
 * with 4 copies you get stairs on the floor, both walls and the ceiling,
 * Relativity-style. In solid mode each flight is a thin stepped slab,
 * one rise thick: the top zigzag is the stairs, the underside zigzag is
 * the slab's belly, and one occluder box per step fills the space
 * between them.
 */
const stairTube = ({ steps, rise, run, width, radius, copies }: SceneParams, solid: boolean): Scene => {
  const scene = newScene();
  const half = width / 2;
  const yb = -radius;

  // top surface zigzag (rise first) and underside zigzag (run first);
  // together they outline the stepped slab from the side
  const top = [[yb, 0]];
  const under = [[yb, 0]];
  for (let i = 0; i < steps; i++) {
    top.push([yb + (i + 1) * rise, i * run]);
    top.push([yb + (i + 1) * rise, (i + 1) * run]);
    under.push([yb + i * rise, (i + 1) * run]);
    under.push([yb + (i + 1) * rise, (i + 1) * run]);
  }

  const segs: Segment[] = [];
  const profiles = solid ? [top, under] : [top];
  for (const prof of profiles) {
    for (let i = 0; i < prof.length - 1; i++) {
      const [ya, za] = prof[i];
      const [yb2, zb2] = prof[i + 1];
      segs.push([-half, ya, za, -half, yb2, zb2]);
      segs.push([half, ya, za, half, yb2, zb2]);
    }
  }
  // cross ties at every distinct profile vertex (profiles share corners)
  const tieSet = new Set<string>();
  for (const prof of profiles) for (const [yv, zv] of prof) tieSet.add(`${yv}|${zv}`);
  for (const key of tieSet) {
    const [yv, zv] = key.split("|").map(Number);
    segs.push([-half, yv, zv, half, yv, zv]);
  }

  const quads: Quad[] = [];
  if (solid) {
    for (let i = 0; i < steps; i++) {
      boxQuads(-half, yb + i * rise, i * run, half, yb + (i + 1) * rise, (i + 1) * run, quads);
    }
  }

  // repeat the flight rotated around the corridor (z) axis
  for (let c = 0; c < copies; c++) {
    const a = (2 * Math.PI * c) / copies;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const rotP = (x: number, yy: number, zz: number) => [x * ca - yy * sa, x * sa + yy * ca, zz];
    for (const s of segs) {
      const p = rotP(s[0], s[1], s[2]);
      const q = rotP(s[3], s[4], s[5]);
      scene.segments.push([p[0], p[1], p[2], q[0], q[1], q[2]]);
    }
    for (const f of quads) {
      scene.quads.push({
        o: rotP(f.o[0], f.o[1], f.o[2]),
        u: [f.u[0] * ca - f.u[1] * sa, f.u[0] * sa + f.u[1] * ca, f.u[2]],
        v: [f.v[0] * ca - f.v[1] * sa, f.v[0] * sa + f.v[1] * ca, f.v[2]]
      });
    }
  }
  return scene;
};

/**
 * A cubic room ruled with grid lines on all six faces - the empty
 * perspective grid itself, like Escher's preparatory grid sheets.
 * The walls occlude (from outside; from inside they are backfacing).
 */
const gridRoom = ({ size, divisions }: SceneParams): Scene => {
  const raw: Segment[] = [];
  const h = size / 2;
  for (let i = 0; i <= divisions; i++) {
    const c = -h + (i * size) / divisions;
    for (const w of [-h, h]) {
      raw.push([-h, c, w, h, c, w]); // z-walls, horizontal rulings
      raw.push([c, -h, w, c, h, w]); // z-walls, vertical rulings
      raw.push([w, c, -h, w, c, h]); // x-walls, horizontal rulings
      raw.push([w, -h, c, w, h, c]); // x-walls, vertical rulings
      raw.push([-h, w, c, h, w, c]); // floor/ceiling, x rulings
      raw.push([c, w, -h, c, w, h]); // floor/ceiling, z rulings
    }
  }
  // face borders coincide where walls meet - drop duplicates so the pen
  // does not draw the same line twice
  const seen = new Set();
  const scene = newScene();
  for (const s of raw) {
    const a = `${s[0]},${s[1]},${s[2]}`;
    const b = `${s[3]},${s[4]},${s[5]}`;
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (!seen.has(key)) {
      seen.add(key);
      scene.segments.push(s);
    }
  }
  boxQuads(-h, -h, -h, h, h, h, scene.quads);
  return scene;
};

/** The four scenes, in the Rail's order. */
export const SCENE_NAMES = ["Scaffold Study", "Cubic Lattice", "Stair Tube", "Grid Room"] as const;
export type SceneName = (typeof SCENE_NAMES)[number];

/**
 * Scene registry: builder, slider definitions and the camera pose that
 * "Reset view" returns to.
 */
/** A scene setting: its key in the scene's params, how the Rail names it, its range, and its default. */
export interface SceneParam {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  /** Kept whole: a count. */
  int?: boolean;
  /** Shapes only the finite study: the endless lattice tiles all of space. */
  finiteOnly?: boolean;
}

export interface SceneDef {
  build: (params: SceneParams, solid: boolean) => Scene;
  /** Where `home` puts the camera: its position, and its yaw and pitch in degrees. */
  camera: { pos: Vec3; yaw: number; pitch: number };
  params: SceneParam[];
}

export const SCENES: Record<SceneName, SceneDef> = {
  "Scaffold Study": {
    build: scaffold,
    // off the lattice planes: standing exactly in a beam plane reads as
    // an edge-on white band across the whole drawing
    camera: { pos: { x: 38, y: 47, z: 140 }, yaw: 0, pitch: 0 },
    // int: counts stay whole; continuous params carry fine steps so
    // slider moves glide (typed values are never quantized at all)
    // finiteOnly: the endless lattice tiles all of space, so the counts
    // only shape the finite study - the panel greys them out meanwhile
    params: [
      { key: "colsX", label: "Column rows", min: 2, max: 32, step: 1, value: 4, int: true, finiteOnly: true },
      { key: "levels", label: "Levels", min: 2, max: 32, step: 1, value: 4, int: true, finiteOnly: true },
      { key: "baysZ", label: "Depth bays", min: 2, max: 32, step: 1, value: 8, int: true, finiteOnly: true },
      { key: "spacingX", label: "Spacing X", min: 40, max: 200, step: 0.5, value: 90 },
      { key: "spacingY", label: "Spacing Y", min: 40, max: 200, step: 0.5, value: 110 },
      { key: "spacingZ", label: "Spacing Z", min: 40, max: 200, step: 0.5, value: 90 },
      { key: "beam", label: "Beam size", min: 0, max: 18, step: 0.05, value: 7 }
    ]
  },
  "Cubic Lattice": {
    // endless scenes build no retained geometry: the GPU shader renders
    // the live view and VectorLattice traces exports (see main.js)
    build: () => newScene(),
    camera: { pos: { x: 45, y: 45, z: 45 }, yaw: -32, pitch: -18 },
    params: [
      { key: "spacingX", label: "Spacing X", min: 40, max: 200, step: 0.5, value: 90 },
      { key: "spacingY", label: "Spacing Y", min: 40, max: 200, step: 0.5, value: 90 },
      { key: "spacingZ", label: "Spacing Z", min: 40, max: 200, step: 0.5, value: 90 },
      { key: "beam", label: "Beam size", min: 0, max: 18, step: 0.05, value: 7 }
    ]
  },
  "Stair Tube": {
    build: stairTube,
    camera: { pos: { x: 55, y: 60, z: 120 }, yaw: -18, pitch: -22 },
    params: [
      { key: "steps", label: "Steps", min: 4, max: 30, step: 1, value: 10, int: true },
      { key: "rise", label: "Rise", min: 8, max: 40, step: 0.5, value: 14 },
      { key: "run", label: "Run", min: 10, max: 60, step: 0.5, value: 40 },
      { key: "width", label: "Stair width", min: 40, max: 260, step: 1, value: 130 },
      { key: "radius", label: "Tube radius", min: 60, max: 320, step: 1, value: 220 },
      { key: "copies", label: "Copies", min: 1, max: 4, step: 1, value: 4, int: true }
    ]
  },
  "Grid Room": {
    build: gridRoom,
    camera: { pos: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0 },
    params: [
      { key: "size", label: "Room size", min: 200, max: 1600, step: 1, value: 900 },
      { key: "divisions", label: "Divisions", min: 4, max: 40, step: 1, value: 14, int: true }
    ]
  }
};
