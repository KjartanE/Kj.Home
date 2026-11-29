/**
 * The stateless vector tracer for the endless lattice
 * (the plotter/SVG backend of the GPU rearchitecture).
 *
 * Where the old cubicLattice flood breadth-first searched bay windows
 * to guess what is visible, this asks the renderer itself: the GPU ID
 * pass (GpuLattice.renderIdBuffer) rasterizes the exact same traversal
 * the live view uses at 2x supersample and returns, per pixel, the
 * rod-bay it sees. The unique set of those rod-bays IS the visible
 * set - complete by construction (anything pen-relevant subtends more
 * than a supersampled pixel), including distant beams seen through
 * corridors that any outward search would truncate. It also guarantees
 * compositional parity between the live view and the plot: same rods
 * in both, from the same math.
 *
 * Emission then follows the proven cubicLattice rules verbatim
 * (Scene.js:590-755, minus the flood and its occluder probes):
 *  - the carried harmonic ladder decides each rod's ink (makeThinning
 *    evaluated at the LIVE camera - offline there is no re-phasing to
 *    fear, and the ladder is what keeps corridor frames evenly spaced
 *    on paper; see LatticeOccluder.js:34-79 for why a naive rule fails)
 *  - bays merge into spans, bridging gaps of a few hidden bays (exact
 *    hidden-line removal trims the bridged stretch later)
 *  - spans end-extend toward the vanishing point while a bay still
 *    resolves (>= ~2px), so strokes end on an occluder or the true
 *    vanishing point, never mid-air
 *  - near bays emit as boxes (12 edges), far bays as centerlines, with
 *    the box shell shared with LatticeOccluder via the lattice config
 *
 * Everything is a pure function of (camera, lens, params) - no state
 * survives between calls.
 */
import type { Camera3D } from "./camera";
import type { GpuLattice } from "./gpu/gpu-lattice";
import { makeThinning, type LatticeConfig, type Thinning } from "./lattice-occluder";
import { cellIndex, LATA, LATB, uniformsFor, type LatticeStyle } from "./lattice-params";
import type { Projection } from "./projection";
import { boxEdges, type Scene } from "./scenes";
import type { Segment } from "./types";

/** The export's view: the box shell's reach, the ladder's thresholds, and the projector bays are measured with. */
export interface Lod {
  boxLimit: number;
  thin: Thinning | null;
  project: (x: number, y: number, z: number) => { x: number; y: number } | null;
}

export interface LatticeScene extends Scene {
  lattice: LatticeConfig | null;
  stats: { rods: number; cells: number; idPixels?: number };
}

interface Enumerate {
  gpu: GpuLattice | null;
  projection: Projection;
  camera: Camera3D;
  spacing: readonly [number, number, number];
  beam: number;
  lod: Lod | null;
}

const SS = 2; // ID-pass supersample over canvas px

/**
 * Build the endless-lattice scene for the current view.
 *   gpu        - a GpuLattice instance
 *   projection - the app Projection (CSS px sizing)
 *   camera     - the app Camera3D (absolute float64 position)
 *   spacing    - per-axis bay spacing, beam - rod thickness
 *   lod        - the endlessLod() view config: { boxLimit, thin, project }
 * Returns { segments, quads, lattice, stats } - the same scene shape
 * cubicLattice produced, feeding the existing Renderer/LatticeOccluder/
 * SvgExporter unchanged.
 */
export const enumerate = ({ gpu, projection, camera, spacing, beam, lod }: Enumerate): LatticeScene => {
  const sv = spacing;
  const h = beam / 2;
  const empty: LatticeScene = { segments: [], quads: [], lattice: null, stats: { rods: 0, cells: 0 } };
  if (!gpu || !lod) return empty;

  // ---- ID pass: the exact visible rod-bay set ----
  // The traversal horizon must reach the ladder's own cutoff (frames
  // smaller than framePx carry no ink), so the pass uses framePx as its
  // horizon threshold and the pen's stroke floor as the fattening width.
  const thin = lod.thin || { framePx: 1.2, strokeMinPx: 1.2 };
  const prm: LatticeStyle = {
    spacing: sv,
    beam,
    lineWidthPx: thin.strokeMinPx,
    fadeLoPx: Math.max(0.6, thin.framePx),
    fadeHiPx: 10,
    paper: [1, 1, 1],
    ink: [0, 0, 0]
  };
  const uni = uniformsFor(projection, camera, prm, { projScale: SS, dpr: SS, samples: 1 });
  const rr = gpu.renderIdBuffer(uni, Math.round(projection.width * SS), Math.round(projection.height * SS));
  if (!rr) return empty;

  // unique rod-bays, translated from the wrapped frame back to absolute
  // lattice indices (the wrap dropped the camera's integer cell)
  const cell = cellIndex(camera.pos, sv);
  const rodMap = new Map<number, Set<number>>(); // rodKey -> Set of bay indices
  const { data, w, h: hh } = rr;
  const n = w * hh;
  let cells = 0;
  for (let px = 0; px < n; px++) {
    const f = data[px * 4];
    if (f > 2) continue;
    const i = data[px * 4 + 1] - 32768 + cell[LATA[f]];
    const j = data[px * 4 + 2] - 32768 + cell[LATB[f]];
    const k = data[px * 4 + 3] - 32768 + cell[f];
    const key = (f * 8192 + (i + 4096)) * 8192 + (j + 4096);
    let bays = rodMap.get(key);
    if (!bays) {
      rodMap.set(key, (bays = new Set()));
    }
    if (!bays.has(k)) {
      bays.add(k);
      cells++;
    }
  }

  // ---- emission: the cubicLattice rules on the seeded set ----
  const lattice: LatticeConfig = {
    spacing: sv,
    beam,
    margin: 0.05,
    boxLimit: lod.boxLimit,
    camBuild: { x: camera.pos.x, y: camera.pos.y, z: camera.pos.z },
    tubeR: 1,
    thin: lod.thin || null
  };
  const alphaOf = makeThinning(lattice);
  const cam = [camera.pos.x, camera.pos.y, camera.pos.z];
  const bl2 = lod.boxLimit * lod.boxLimit;
  const boxy = h > 0.005;
  const segments: Segment[] = [];

  for (const [key, kset] of rodMap) {
    const j = (key % 8192) - 4096;
    const fi = Math.floor(key / 8192);
    const i = (fi % 8192) - 4096;
    const f = Math.floor(fi / 8192);
    const alpha = alphaOf(f, i, j);
    if (alpha <= 0) continue; // thinned away entirely: neither drawn nor solid
    const a = LATA[f];
    const b = LATB[f];
    const bays = [...kset].sort((x, y) => x - y);
    const boxDist2 = (k: number) => {
      const p = [0, 0, 0];
      p[f] = (k + 0.5) * sv[f];
      p[a] = i * sv[a];
      p[b] = j * sv[b];
      const dx = p[0] - cam[0];
      const dy = p[1] - cam[1];
      const dz = p[2] - cam[2];
      return dx * dx + dy * dy + dz * dz;
    };
    const boxed = (k: number) => boxy && boxDist2(k) < bl2;
    const axisPt = (k: number) => {
      const p = [0, 0, 0];
      p[f] = k * sv[f];
      p[a] = i * sv[a];
      p[b] = j * sv[b];
      return p;
    };
    const bayPx = (k: number) => {
      if (!lod.project) return 0;
      const p0 = axisPt(k);
      const p1 = axisPt(k + 1);
      const q0 = lod.project(p0[0], p0[1], p0[2]);
      const q1 = lod.project(p1[0], p1[1], p1[2]);
      if (!q0 || !q1) return 0;
      return Math.hypot(q0.x - q1.x, q0.y - q1.y);
    };
    // group seen bays into spans, bridging blind gaps of a few bays
    // (their slivers are hidden-line removal's to trim)
    const spans: [number, number][] = [];
    for (const k of bays) {
      const sp = spans[spans.length - 1];
      if (sp && k - sp[1] <= 4) sp[1] = k;
      else spans.push([k, k]);
    }
    if (!spans.length) continue;
    const flushRun = (k0: number, k1: number, isBoxed: boolean) => {
      if (k1 <= k0) return;
      const min = [0, 0, 0];
      const max = [0, 0, 0];
      min[f] = k0 * sv[f];
      max[f] = k1 * sv[f];
      const from = segments.length;
      if (isBoxed) {
        min[a] = i * sv[a] - h;
        max[a] = i * sv[a] + h;
        min[b] = j * sv[b] - h;
        max[b] = j * sv[b] + h;
        boxEdges(min[0], min[1], min[2], max[0], max[1], max[2], segments);
      } else {
        min[a] = max[a] = i * sv[a];
        min[b] = max[b] = j * sv[b];
        segments.push([min[0], min[1], min[2], max[0], max[1], max[2]]);
      }
      // a condensing station's segments carry its opacity (7th element)
      if (alpha < 1) for (let q = from; q < segments.length; q++) segments[q].push(alpha);
    };
    // spans end-extend while their continuation still resolves
    // (>= ~2px per bay): far ends run to the ladder cutoff at the
    // vanishing point (up to 40 bays); near ends get a small margin so
    // the hidden-line cut lands on the occluder instead of mid-air
    let emittedUpTo = -Infinity;
    for (const sp of spans) {
      let lo = sp[0];
      let hi = sp[1];
      let ext = 0;
      let cap = bayPx(lo - 1) <= bayPx(lo) ? 40 : 2;
      while (ext < cap && lo - 1 >= emittedUpTo && bayPx(lo - 1) >= 2) {
        lo--;
        ext++;
      }
      ext = 0;
      cap = bayPx(hi + 2) <= bayPx(hi + 1) ? 40 : 2;
      while (ext < cap && bayPx(hi + 1) >= 2) {
        hi++;
        ext++;
      }
      lo = Math.max(lo, emittedUpTo);
      if (hi < lo) continue;
      emittedUpTo = hi + 1;
      let runStart = lo;
      let runBoxed = boxed(lo);
      for (let k = lo + 1; k <= hi; k++) {
        const bx = boxed(k);
        if (bx !== runBoxed) {
          flushRun(runStart, k, runBoxed);
          runStart = k;
          runBoxed = bx;
        }
      }
      flushRun(runStart, hi + 1, runBoxed);
    }
  }

  return {
    segments,
    quads: [],
    lattice,
    stats: { rods: rodMap.size, cells, idPixels: n }
  };
};
