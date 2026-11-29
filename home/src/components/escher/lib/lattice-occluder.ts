/**
 * Analytic hidden-line visibility for the infinite
 * cubic lattice, replacing stored occluder geometry with arithmetic.
 *
 * A point lies inside a lattice member iff at least two of its three
 * coordinates are within half a beam of a grid plane - the lattice is
 * three families of infinite square rods (along x, y and z), one rod
 * at every pair of lattice lines. A visibility ray is tested per
 * family by marching its 2D projection across the lateral lattice
 * (2D-DDA) and slab-testing the rods at the corners of each crossed
 * cell: exact for the unbounded lattice, O(1) memory, nothing to
 * rebuild as the camera moves between bays.
 *
 * Solidity mirrors exactly what the generator drew, frozen at build
 * time (both read the same `lattice` config):
 * - rods block only in bays whose midpoint lies within boxLimit of the
 *   build camera - the generator's own boxedAt() rule, bay for bay;
 *   beyond those, members are drawn as single hairlines, which must
 *   neither occlude nor self-occlude their own centerlines,
 * - rods thinned away by the ladder rule do not exist at all, and
 *   condensing ones block with a proportionally narrower slab,
 * - the coplanarity margin shrinks every rod slightly, so lines lying
 *   exactly on a face (box edges, flush joints) stay visible,
 * - the rods containing the camera never block - the backface rule:
 *   from inside a member you see through it.
 */

import type { Vec3 } from "./camera";
import type { Occludes } from "./types";

const LAT: readonly (readonly [number, number])[] = [
  [1, 2],
  [0, 2],
  [0, 1]
]; // lateral axes per rod family (rods along x, y, z)

/** The carried ladder's thresholds, in pixels, at the projection's focal length. */
export interface Thinning {
  focal: number;
  ringPx: number;
  framePx: number;
  strokeMinPx: number;
}

/** The lattice as one build drew it: what both the vector export and this occluder read. */
export interface LatticeConfig {
  spacing: number | readonly number[];
  beam: number;
  margin?: number;
  boxLimit: number;
  camBuild: Vec3;
  tubeR?: number;
  thin: Thinning | null;
}

/** A rod's ink, 0 to 1: rod family f (along x, y or z), at lattice indices i, j across it. */
export type Alpha = (f: number, i: number, j: number) => number;

/**
 * The keep (thinning) rule, one pure function of the lattice config so
 * VectorLattice (the vector exporter) and this occluder can never
 * disagree. A rod within tubeR bays of the camera's corridor axis is
 * one of that corridor's ring frames and survives by its station along
 * the corridor; everything farther off-axis stays (the full field
 * bounds visibility by real occlusion there).
 *
 * Stations thin against a harmonic LADDER of rungs - the ideal kept
 * radii of the classic schedule, equally spaced on paper by the ring
 * gap (over the member's own ink width) - evaluated as a continuous
 * field of the camera position: rung k sits where the ladder
 * coordinate k(m) = integral dm/s*(m) from the keep-all boundary
 * reaches k, with s*(m) = need*m^2 / (C - need*m) the local station
 * stride (the integral has a closed form). Rungs are therefore fixed
 * radii on the page; the lattice's stations flow through them, and
 * each rung is drawn by whichever station is nearest, cross-fading to
 * its successor over ~a third of a bay of travel as they hand off.
 *
 * The rule returns an OPACITY, not a bool, and the handoff cross-fade
 * CONSERVES INK: the ramp is linear in the rung distance and the two
 * stations flanking a rung always sum to exactly one ring's worth, so
 * a handoff can never read as a doubled frame (both partners full) or
 * a dropped one (both faded) - at the crossover each carries half.
 * The nearest station to a rung always carries at least half the ink
 * and is at full ink outside the handoff window, so a still is always
 * a valid, evenly spaced ladder - thinning can never read as a
 * missing frame - while in motion nothing pops: handoffs are local,
 * ink-conserving cross-fades, and each rung crosses between carriers
 * at its own moment. The two simpler schemes both fail here: a
 * camera-bay-anchored schedule re-phases its whole tail at every bay
 * crossing (frames flicking a few sections away), and a
 * world-anchored divisibility ruler never re-phases but tears 2x
 * holes at its level boundaries (frames gone missing). The corridor
 * still closes bluntly (alpha 0) where even infinite skipping cannot
 * buy the ring gap back, or where a frame would print below framePx -
 * cutoffs that are sub-stroke by construction.
 *
 * Drawing honors alpha as stroke opacity (pen plots ignore it - a pen
 * is binary). Occlusion must not switch at a threshold - a near ring
 * suddenly blocking would erase everything behind its beam band in one
 * frame - so a condensing member occludes with a GROWING cross-section
 * instead: nothing until half-condensed, then a sliver that widens to
 * the full beam as alpha reaches 1, sweeping the hidden-line erasure
 * in sub-stroke steps (see _rodBlocks).
 */
export const makeThinning = (cfg: LatticeConfig): Alpha => {
  const thin = cfg.thin;
  if (!thin) return () => 1;
  const s: readonly number[] = typeof cfg.spacing === "number" ? [cfg.spacing, cfg.spacing, cfg.spacing] : cfg.spacing;
  const cam = [cfg.camBuild.x, cfg.camBuild.y, cfg.camBuild.z];
  const tubeR = cfg.tubeR ?? 1;
  const FADE = 0.35; // handoff cross-fade width, in station spacings
  const memo = new Map<number, number>(); // per-build: the rule is pure in (f, i, j)
  // per corridor axis: ring radius ~ C/m, ink width ~ K/m, the ladder
  // k(m) in closed form and its keep-all boundary m0 (s*(m0) = 1).
  // The integrand splits where the ink term K/m meets the stroke
  // floor (m = mx).
  const ax: { C: number; K: number; r: number; ladder: (m: number) => number; m0: number; k0: number }[] = [];
  for (let w = 0; w < 3; w++) {
    const sLat = Math.min(s[LAT[w][0]], s[LAT[w][1]]);
    const C = (thin.focal * sLat) / (2 * s[w]);
    const K = (cfg.beam * thin.focal) / s[w];
    const r = thin.ringPx;
    const N = r + thin.strokeMinPx; // asymptotic need
    const mx = K > 1e-9 ? K / thin.strokeMinPx : 0;
    const kNear = (m: number) => (C / K) * (Math.log(m) - Math.log(r * m + K)) - Math.log(m);
    const kFar = (m: number) => -C / (N * m) - Math.log(m);
    const ladder = mx > 0 ? (m: number) => (m < mx ? kNear(m) : kFar(m) - kFar(mx) + kNear(mx)) : kFar;
    // s*(m0) = 1: r m^2 + (K + r) m - (C - K) = 0 while the ink term
    // rules; N m^2 + N m - C = 0 past mx
    let m0 = mx > 0 ? (-(K + r) + Math.sqrt((K + r) * (K + r) + 4 * r * Math.max(0, C - K))) / (2 * r) : 0;
    if (m0 >= mx) m0 = (-N + Math.sqrt(N * N + 4 * N * C)) / (2 * N);
    ax.push({ C, K, r, ladder, m0, k0: ladder(Math.max(m0, 1e-6)) });
  }
  const rule: Alpha = (f, i, j) => {
    const a = LAT[f][0];
    const b = LAT[f][1];
    const u = Math.abs(i - cam[a] / s[a]);
    const v = Math.abs(j - cam[b] / s[b]);
    if (Math.min(u, v) > tubeR) return 1;
    const m = Math.max(u, v);
    const A = ax[u >= v ? a : b];
    if (m <= 1 || m <= A.m0) return 1; // the keep-everything field
    if (A.C / m < thin.framePx) return 0; // frame smaller than a pen can draw
    const need = A.r + Math.max(thin.strokeMinPx, A.K / m);
    const denom = A.C - need * m;
    if (denom <= 0) return 0; // no spacing buys the ring gap back: closed
    const stride = (need * m * m) / denom;
    let phase = A.ladder(m) - A.k0;
    phase -= Math.round(phase); // signed distance to the nearest rung
    const x = Math.abs(phase) * stride; // ... in station spacings
    // linear, ink-conserving ramp: the two stations flanking a rung
    // (x and 1-x) always sum to exactly 1
    const ramp = (0.5 + FADE / 2 - x) / FADE;
    return ramp >= 1 ? 1 : ramp <= 0 ? 0 : ramp;
  };
  return (f, i, j) => {
    if (i < -8192 || i > 8191 || j < -8192 || j > 8191) return rule(f, i, j);
    const key = f * 0x10000000 + (i + 8192) * 0x4000 + (j + 8192);
    let alpha = memo.get(key);
    if (alpha === undefined) {
      alpha = rule(f, i, j);
      memo.set(key, alpha);
    }
    return alpha;
  };
};

export class LatticeOccluder implements Occludes {
  s: readonly number[];
  margin: number;
  h: number;
  minFeature: number;
  bx: number;
  by: number;
  bz: number;
  _b: number[];
  bl2: number;
  tCapLen: number;
  _grow: Alpha;
  cx: number;
  cy: number;
  cz: number;
  _c: number[];
  _d: number[];
  _exclI: number[];
  _exclJ: number[];
  _lastF: number;
  _lastI: number;
  _lastJ: number;

  constructor(cfg: LatticeConfig) {
    const sp = cfg.spacing;
    this.s = typeof sp === "number" ? [sp, sp, sp] : sp; // per-axis bay spacing
    this.margin = cfg.margin ?? 0.05;
    this.h = Math.max(0, cfg.beam / 2 - this.margin);
    this.minFeature = cfg.beam;
    this.bx = cfg.camBuild.x;
    this.by = cfg.camBuild.y;
    this.bz = cfg.camBuild.z;
    this._b = [this.bx, this.by, this.bz];
    this.bl2 = cfg.boxLimit * cfg.boxLimit;
    // march horizon: nothing is solid past boxLimit; two spacings of
    // slack cover a boxed bay's far corner plus render-camera drift
    this.tCapLen = cfg.boxLimit + 2 * Math.max(this.s[0], this.s[1], this.s[2]);
    // a condensing station occludes with a growing cross-section, and
    // occlusion lives STRICTLY INSIDE drawn ink: nothing blocks below
    // half ink, then the slab widens from a sliver to the full beam as
    // alpha completes. Blocking sooner than the ink paints a white
    // silhouette with no border; the price is that a mid-handoff pair
    // goes briefly translucent - a half-ink ring you can see through,
    // which is coherent - and the erasure still sweeps in gradually,
    // never pops. (Since the GPU rearchitecture this rule runs only at
    // export time, at the exact frame camera, so there is no live
    // re-phasing to guard against - the same math simply keeps plotted
    // frames evenly spaced on paper.)
    const alphaOf = makeThinning(cfg);
    this._grow = (f, i, j) => {
      const alpha = alphaOf(f, i, j);
      return alpha <= 0.5 ? 0 : alpha >= 1 ? 1 : 2 * alpha - 1;
    };
    this.cx = 0;
    this.cy = 0;
    this.cz = 0;
    this._c = [0, 0, 0];
    this._d = [0, 0, 0];
    this._exclI = [2e9, 2e9, 2e9];
    this._exclJ = [2e9, 2e9, 2e9];
    this._lastF = -1; // ray coherence: the rod that blocked the previous sample
    this._lastI = 0;
    this._lastJ = 0;
  }

  setCamera(pos: Vec3): void {
    this.cx = pos.x;
    this.cy = pos.y;
    this.cz = pos.z;
    this._c[0] = pos.x;
    this._c[1] = pos.y;
    this._c[2] = pos.z;
    this._lastF = -1;
    for (let f = 0; f < 3; f++) {
      const su = this.s[LAT[f][0]];
      const sv = this.s[LAT[f][1]];
      const cu = this._c[LAT[f][0]];
      const cv = this._c[LAT[f][1]];
      const i = Math.round(cu / su);
      const j = Math.round(cv / sv);
      const inside = Math.abs(cu - i * su) < this.h && Math.abs(cv - j * sv) < this.h;
      this._exclI[f] = inside ? i : 2e9;
      this._exclJ[f] = inside ? j : 2e9;
    }
  }

  /** Does the ray pass through this rod's solid (near, kept) part? */
  _rodBlocks(f: number, i: number, j: number, t0: number, tCap: number): boolean {
    if (i === this._exclI[f] && j === this._exclJ[f]) return false;
    const g = this._grow(f, i, j);
    if (g <= 0) return false;
    const hw = this.h * g; // condensing rods block with a narrower slab
    const a = LAT[f][0];
    const b = LAT[f][1];
    const cu = this._c[a];
    const cv = this._c[b];
    const du = this._d[a];
    const dv = this._d[b];
    let lo = t0;
    let hi = tCap;
    const U = i * this.s[a];
    if (du > -1e-12 && du < 1e-12) {
      if (cu < U - hw || cu > U + hw) return false;
    } else {
      let ta = (U - hw - cu) / du;
      let tb = (U + hw - cu) / du;
      if (ta > tb) {
        const t = ta;
        ta = tb;
        tb = t;
      }
      if (ta > lo) lo = ta;
      if (tb < hi) hi = tb;
      if (lo >= hi) return false;
    }
    const V = j * this.s[b];
    if (dv > -1e-12 && dv < 1e-12) {
      if (cv < V - hw || cv > V + hw) return false;
    } else {
      let ta = (V - hw - cv) / dv;
      let tb = (V + hw - cv) / dv;
      if (ta > tb) {
        const t = ta;
        ta = tb;
        tb = t;
      }
      if (ta > lo) lo = ta;
      if (tb < hi) hi = tb;
      if (lo >= hi) return false;
    }
    // solid only in bays drawn as boxes - bay midpoint within boxLimit
    // of the build camera, the same rule the generator's boxedAt()
    // applies - so what occludes is exactly what carries ink, with no
    // seam at the box->hairline shell. The bays the ray crosses inside
    // the slab ([kLo, kHi]) intersect the bays close enough to be boxed
    // ([kMin, kMax]) iff some crossed bay is solid.
    const ea = U - this._b[a];
    const eb = V - this._b[b];
    const lat2 = ea * ea + eb * eb;
    if (lat2 >= this.bl2) return false;
    const sf = this.s[f];
    const w0 = this._c[f] + this._d[f] * lo;
    const w1 = this._c[f] + this._d[f] * hi;
    const kLo = Math.floor(Math.min(w0, w1) / sf);
    const kHi = Math.floor(Math.max(w0, w1) / sf);
    const span = Math.sqrt(this.bl2 - lat2);
    const bf = this._b[f];
    const kMin = Math.floor((bf - span) / sf - 0.5) + 1;
    const kMax = Math.ceil((bf + span) / sf - 0.5) - 1;
    if (Math.max(kLo, kMin) > Math.min(kHi, kMax)) return false;
    this._lastF = f;
    this._lastI = i;
    this._lastJ = j;
    return true;
  }

  /** 2D-DDA across one family's lateral lattice, rod-testing cell corners */
  _family(f: number, t0: number, tCap: number): boolean {
    const a = LAT[f][0];
    const b = LAT[f][1];
    const su = this.s[a];
    const sv = this.s[b];
    const cu = this._c[a];
    const cv = this._c[b];
    const du = this._d[a];
    const dv = this._d[b];
    let iu = Math.floor((cu + du * t0) / su);
    let iv = Math.floor((cv + dv * t0) / sv);
    if (this._rodBlocks(f, iu, iv, t0, tCap)) return true;
    if (this._rodBlocks(f, iu + 1, iv, t0, tCap)) return true;
    if (this._rodBlocks(f, iu, iv + 1, t0, tCap)) return true;
    if (this._rodBlocks(f, iu + 1, iv + 1, t0, tCap)) return true;
    let stepU = 0;
    let tMaxU = Infinity;
    let tDeltaU = Infinity;
    if (du > 1e-12) {
      stepU = 1;
      tMaxU = ((iu + 1) * su - cu) / du;
      tDeltaU = su / du;
    } else if (du < -1e-12) {
      stepU = -1;
      tMaxU = (iu * su - cu) / du;
      tDeltaU = -su / du;
    }
    let stepV = 0;
    let tMaxV = Infinity;
    let tDeltaV = Infinity;
    if (dv > 1e-12) {
      stepV = 1;
      tMaxV = ((iv + 1) * sv - cv) / dv;
      tDeltaV = sv / dv;
    } else if (dv < -1e-12) {
      stepV = -1;
      tMaxV = (iv * sv - cv) / dv;
      tDeltaV = -sv / dv;
    }
    // each step tests only the leading edge's two corner rods; a rod can
    // block only if its lattice point is a corner of a crossed cell
    for (;;) {
      if (tMaxU <= tMaxV) {
        if (tMaxU >= tCap) return false;
        iu += stepU;
        tMaxU += tDeltaU;
        const edge = stepU > 0 ? iu + 1 : iu;
        if (this._rodBlocks(f, edge, iv, t0, tCap)) return true;
        if (this._rodBlocks(f, edge, iv + 1, t0, tCap)) return true;
      } else {
        if (tMaxV >= tCap) return false;
        iv += stepV;
        tMaxV += tDeltaV;
        const edge = stepV > 0 ? iv + 1 : iv;
        if (this._rodBlocks(f, iu, edge, t0, tCap)) return true;
        if (this._rodBlocks(f, iu + 1, edge, t0, tCap)) return true;
      }
    }
  }

  isHidden(wx: number, wy: number, wz: number): boolean {
    if (this.h <= 0) return false;
    const dx = wx - this.cx;
    const dy = wy - this.cy;
    const dz = wz - this.cz;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len < 1e-9) return false;
    this._d[0] = dx;
    this._d[1] = dy;
    this._d[2] = dz;
    const t0 = this.margin / len;
    const tCap = Math.min(1 - this.margin / len, this.tCapLen / len);
    if (tCap <= t0) return false;
    if (this._lastF >= 0 && this._rodBlocks(this._lastF, this._lastI, this._lastJ, t0, tCap)) return true;
    return this._family(0, t0, tCap) || this._family(1, t0, tCap) || this._family(2, t0, tCap);
  }
}
