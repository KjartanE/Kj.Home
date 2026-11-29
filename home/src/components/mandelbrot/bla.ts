import { exponentOf, pow2 } from "./floatexp";

/**
 * Bivariate linear approximation (Zhuoran; radii after Heiland-Allen, "Deep zoom theory and practice
 * (again)", 2022). While a pixel's difference z from the reference is tiny, 2^l perturbation steps
 * starting at reference iteration m collapse into one linear map z ← A·z + B·δc, valid while
 * |z| < r. The table holds one entry per aligned block: level l, entry j covers iterations
 * [1 + j·2^l, 1 + (j+1)·2^l). Iteration 0 is skipped because Z_0 = 0 gives every block through it
 * a zero radius. Single steps (level 0) aren't stored: the shader does those directly.
 *
 * Coefficients are complex floatexps, radii log2, so the table works at any depth.
 */

/** Measured against exact iteration: 2^-20 keeps errors within the image's own sub-pixel chaos while skipping a third more than 2^-24 (float32 precision). */
export const LOG2_EPSILON = -20;
/** Stored in place of log2(0) so textures never hold infinities; no |z| is ever below it. */
export const NO_RADIUS = -1e30;
export const BLA_TEX_WIDTH = 4096;

export interface BlaTable {
  /** Stored levels are 1 … levels (0 when the orbit is too short for any). */
  levels: number;
  /** Per level l (index l; index 0 unused): first entry's index, entry count, largest log2 radius. */
  start: Int32Array;
  count: Int32Array;
  maxLog2R: Float32Array;
  /** Largest log2 radius over every level, NO_RADIUS if none. */
  maxLog2RAll: number;
  entries: number;
  /** 4 floats per entry: (Â.re, Â.im, a, log2 r) with A = Â·2^a, max(|Â.re|, |Â.im|) in [1, 2). */
  a: Float32Array;
  /** 4 floats per entry: (B̂.re, B̂.im, b, 0) with B = B̂·2^b. */
  b: Float32Array;
  /** log2 of the largest |δc| the radii allow for. */
  log2CMax: number;
}

export const MAX_BLA_LEVELS = 24;

// Working layout per entry in float64: A (re, im, e), B (re, im, e), log2 r.
const W = 7;

function normalise(out: Float64Array, k: number, re: number, im: number, e: number): void {
  const big = Math.max(Math.abs(re), Math.abs(im));
  if (big === 0 || !Number.isFinite(big)) {
    out[k] = big === 0 ? 0 : re;
    out[k + 1] = big === 0 ? 0 : im;
    out[k + 2] = big === 0 ? 0 : e;
    return;
  }
  const shift = exponentOf(big);
  const scale = pow2(-shift);
  out[k] = re * scale;
  out[k + 1] = im * scale;
  out[k + 2] = e + shift;
}

function log2Abs(re: number, im: number, e: number): number {
  return re === 0 && im === 0 ? -Infinity : e + 0.5 * Math.log2(re * re + im * im);
}

/** log2(2^a − 2^b) for a > b (−Infinity if a ≤ b). */
function log2Diff(a: number, b: number): number {
  if (!(a > b)) return -Infinity;
  return b === -Infinity ? a : a + Math.log2(1 - 2 ** (b - a));
}

/** Writes the single step at reference iteration m (A = 2Z_m, B = 1) into out[k…]. */
function single(out: Float64Array, k: number, z: Float64Array, m: number, log2CMax: number, log2Epsilon: number): void {
  const zr = z[m * 3];
  const zi = z[m * 3 + 1];
  const ze = z[m * 3 + 2];
  normalise(out, k, zr, zi, ze + 1);
  out[k + 3] = 1;
  out[k + 4] = 0;
  out[k + 5] = 0;
  // r = max(0, ε·(|Z|/2 − |c|) / (2|Z| + 1)), worked in log2.
  const lz = log2Abs(zr, zi, ze);
  const numerator = log2Diff(lz - 1, log2CMax);
  if (numerator === -Infinity) {
    out[k + 6] = -Infinity;
    return;
  }
  const denominator = lz > 60 ? lz + 1 : lz < -60 ? 0 : Math.log2(2 * 2 ** lz + 1);
  out[k + 6] = log2Epsilon + numerator - denominator;
}

/** Writes x then y merged into out[k…]: A = A_y·A_x, B = A_y·B_x + B_y, r = min(r_x, (r_y − |B_x|·|c|)/|A_x|). */
function merge(
  out: Float64Array,
  k: number,
  x: Float64Array,
  kx: number,
  y: Float64Array,
  ky: number,
  log2CMax: number
): void {
  const axr = x[kx];
  const axi = x[kx + 1];
  const axe = x[kx + 2];
  const bxr = x[kx + 3];
  const bxi = x[kx + 4];
  const bxe = x[kx + 5];
  const ayr = y[ky];
  const ayi = y[ky + 1];
  const aye = y[ky + 2];
  const byr = y[ky + 3];
  const byi = y[ky + 4];
  const bye = y[ky + 5];
  normalise(out, k, ayr * axr - ayi * axi, ayr * axi + ayi * axr, aye + axe);
  // A_y·B_x + B_y with exponents aligned to the larger.
  const pr = ayr * bxr - ayi * bxi;
  const pi = ayr * bxi + ayi * bxr;
  const pe = aye + bxe;
  const pZero = pr === 0 && pi === 0;
  const yZero = byr === 0 && byi === 0;
  const e = pZero ? bye : yZero ? pe : Math.max(pe, bye);
  const sp = pZero ? 0 : pow2(pe - e);
  const sy = yZero ? 0 : pow2(bye - e);
  normalise(out, k + 3, pr * sp + byr * sy, pi * sp + byi * sy, e);
  // Radius.
  const rx = x[kx + 6];
  const ry = y[ky + 6];
  const remaining = log2Diff(ry, log2Abs(bxr, bxi, bxe) + log2CMax);
  const lax = log2Abs(axr, axi, axe);
  let r: number;
  if (remaining === -Infinity) r = -Infinity;
  else if (lax === -Infinity) r = rx;
  else r = Math.min(rx, remaining - lax);
  out[k + 6] = r;
}

function pack(table: BlaTable, index: number, src: Float64Array, k: number): void {
  let ar = Math.fround(src[k]);
  let ai = Math.fround(src[k + 1]);
  let ae = src[k + 2];
  if (Math.max(Math.abs(ar), Math.abs(ai)) >= 2) {
    ar /= 2;
    ai /= 2;
    ae += 1;
  }
  let br = Math.fround(src[k + 3]);
  let bi = Math.fround(src[k + 4]);
  let be = src[k + 5];
  if (Math.max(Math.abs(br), Math.abs(bi)) >= 2) {
    br /= 2;
    bi /= 2;
    be += 1;
  }
  const r = src[k + 6];
  const o = index * 4;
  table.a[o] = ar;
  table.a[o + 1] = ai;
  table.a[o + 2] = ae;
  table.a[o + 3] = r === -Infinity ? NO_RADIUS : r;
  table.b[o] = br;
  table.b[o + 1] = bi;
  table.b[o + 2] = be;
}

/** Builds the table for an orbit (complex floatexp triples, as `reference.ts` writes them). */
export function buildBla(z: Float64Array, length: number, log2CMax: number, log2Epsilon = LOG2_EPSILON): BlaTable {
  const counts: number[] = [0];
  for (let l = 1; l <= MAX_BLA_LEVELS; l++) {
    const c = Math.floor((length - 2) / 2 ** l);
    if (c < 1) break;
    counts.push(c);
  }
  const levels = counts.length - 1;
  const start = new Int32Array(MAX_BLA_LEVELS + 1);
  const count = new Int32Array(MAX_BLA_LEVELS + 1);
  const maxLog2R = new Float32Array(MAX_BLA_LEVELS + 1).fill(NO_RADIUS);
  let entries = 0;
  for (let l = 1; l <= levels; l++) {
    start[l] = entries;
    count[l] = counts[l];
    entries += counts[l];
  }
  const texels = Math.max(1, Math.ceil(entries / BLA_TEX_WIDTH)) * BLA_TEX_WIDTH;
  const table: BlaTable = {
    levels,
    start,
    count,
    maxLog2R,
    maxLog2RAll: NO_RADIUS,
    entries,
    a: new Float32Array(texels * 4),
    b: new Float32Array(texels * 4),
    log2CMax
  };
  if (levels === 0) return table;

  const pair = new Float64Array(2 * W);
  let previous = new Float64Array(counts[1] * W);
  // Level 1: each entry merges the single steps at m = 1 + 2j and 2 + 2j.
  for (let j = 0; j < counts[1]; j++) {
    single(pair, 0, z, 1 + 2 * j, log2CMax, log2Epsilon);
    single(pair, W, z, 2 + 2 * j, log2CMax, log2Epsilon);
    merge(previous, j * W, pair, 0, pair, W, log2CMax);
  }
  let all = -Infinity;
  for (let l = 1; l <= levels; l++) {
    const n = counts[l];
    if (l > 1) {
      const current = new Float64Array(n * W);
      for (let j = 0; j < n; j++) merge(current, j * W, previous, 2 * j * W, previous, (2 * j + 1) * W, log2CMax);
      previous = current;
    }
    let best = -Infinity;
    for (let j = 0; j < n; j++) {
      pack(table, start[l] + j, previous, j * W);
      const r = previous[j * W + 6];
      if (r > best) best = r;
    }
    maxLog2R[l] = best === -Infinity ? NO_RADIUS : best;
    all = Math.max(all, best);
  }
  table.maxLog2RAll = all === -Infinity ? NO_RADIUS : all;
  return table;
}
