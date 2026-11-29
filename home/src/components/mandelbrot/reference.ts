import { type ComplexExp, cAdd, cDiv, cfe, cLog2Abs, cMul, exponentOf, pow2 } from "./floatexp";
import { fromNumber, toComplexExp } from "./fixed";

/**
 * The reference orbit: z ← z² + c iterated exactly in BigInt fixed point at one point C, so every
 * pixel only has to track its small difference from it on the GPU. C is the nucleus of a nearby
 * minibrot when Newton's method finds one (its orbit returns to 0 every period and never escapes),
 * otherwise the view centre.
 *
 * The computations are generators that yield their progress every few thousand iterations, so the
 * same code can run straight through (`drain`) or in time slices inside a worker.
 */

export type OrbitKind = "periodic" | "escaped" | "full";

export interface ReferenceOrbit {
  /** The reference point C as fixed point with `bits` fraction bits. */
  cx: bigint;
  cy: bigint;
  bits: number;
  /** Z_0 … Z_{length-1} as complex floatexp triples (re, im, e) with max(|re|, |im|) in [1, 2). */
  z: Float64Array;
  length: number;
  /**
   * periodic: C is a nucleus and Z_{length-1} ≈ 0, so the orbit repeats from Z_0.
   * escaped: |Z_{length-1}| > 2.
   * full: it reached the requested length without escaping.
   */
  kind: OrbitKind;
  /** The nucleus's period, or 0. */
  period: number;
  /**
   * For a nucleus: the minibrot's complex size, so that it looks like the whole set mapped by
   * c = C + size·c′ (Robert Munafo's / Claude Heiland-Allen's estimate). Null otherwise.
   */
  size: ComplexExp | null;
  /** For a nucleus: whether its component is a cardioid (a minibrot) or a disk (a satellite bulb). */
  shape: "cardioid" | "circle" | null;
}

export interface OrbitResult {
  z: Float64Array;
  length: number;
  escaped: boolean;
  /** The iteration (≥ 1, before escape) where |Z| was smallest: the period of the atom domain C is in. */
  atomPeriod: number;
}

/** Progress events: iterations done so far within the current pass. */
export type Steps<T> = Generator<number, T, void>;

const YIELD_EVERY = 4096;

/** Runs a computation straight through. */
export function drain<T>(steps: Steps<T>): T {
  for (;;) {
    const next = steps.next();
    if (next.done) return next.value;
  }
}

/**
 * Writes (re + i·im) / 2^bits into out[k], out[k+1], out[k+2] as a normalised complex floatexp and
 * returns log2 of its magnitude. `window` is BigInt(bits − 60); values of magnitude ≥ 2^-7 (nearly
 * all of them) take the allocation-free fast path.
 */
function writeComplex(out: Float64Array, k: number, re: bigint, im: bigint, bits: number, window: bigint): number {
  let a = Number(re >> window);
  let b = Number(im >> window);
  let big = Math.max(Math.abs(a), Math.abs(b));
  let e: number;
  if (big >= 2 ** 53) {
    e = -60;
  } else {
    const v = toComplexExp(re, im, bits);
    if (v.re === 0 && v.im === 0) {
      out[k] = 0;
      out[k + 1] = 0;
      out[k + 2] = 0;
      return -Infinity;
    }
    a = v.re;
    b = v.im;
    e = v.e;
    big = Math.max(Math.abs(a), Math.abs(b));
  }
  const shift = exponentOf(big);
  const scale = pow2(-shift);
  a *= scale;
  b *= scale;
  e += shift;
  out[k] = a;
  out[k + 1] = b;
  out[k + 2] = e;
  return e + 0.5 * Math.log2(a * a + b * b);
}

/**
 * Iterates z ← z² + C from z = 0 for up to `maxLength` entries (Z_0 … Z_{maxLength-1}), stopping
 * after the first entry with |Z| > 2.
 */
export function* orbitSteps(cx: bigint, cy: bigint, bits: number, maxLength: number): Steps<OrbitResult> {
  const B = BigInt(bits);
  const B1 = BigInt(bits - 1);
  const window = BigInt(bits - 60);
  const z = new Float64Array(maxLength * 3);
  let zr = 0n;
  let zi = 0n;
  let length = maxLength;
  let escaped = false;
  let smallest = Infinity;
  let atomPeriod = 0;
  for (let n = 1; n < maxLength; n++) {
    const zr2 = (zr * zr) >> B;
    const zi2 = (zi * zi) >> B;
    const zri = (zr * zi) >> B1;
    zr = zr2 - zi2 + cx;
    zi = zri + cy;
    const log2Abs = writeComplex(z, n * 3, zr, zi, bits, window);
    if (log2Abs > 1) {
      length = n + 1;
      escaped = true;
      break;
    }
    if (log2Abs < smallest) {
      smallest = log2Abs;
      atomPeriod = n;
    }
    if (n % YIELD_EVERY === 0) yield n;
  }
  return { z: length === maxLength ? z : z.slice(0, length * 3), length, escaped, atomPeriod };
}

export interface NucleusSearch {
  /** The view's half-width as log2 (log2 of 2/zoom). */
  viewLog2Radius: number;
  /** Give up after this many Newton steps. */
  maxSteps?: number;
  /** Accept a nucleus at most 2^acceptLog2Radii view radii from the start (default 2: four radii). */
  acceptLog2Radii?: number;
}

/**
 * Newton's method on z_P(c) = 0 from (c0x, c0y): z in exact fixed point, dz/dc in floatexp.
 * Returns the nucleus once a step is 2^-64 of the view radius, or null if it wanders further than
 * the accept radius, stalls, or runs out of steps.
 */
export function* nucleusSteps(
  c0x: bigint,
  c0y: bigint,
  bits: number,
  period: number,
  search: NucleusSearch
): Steps<{ cx: bigint; cy: bigint } | null> {
  const B = BigInt(bits);
  const B1 = BigInt(bits - 1);
  const window = BigInt(bits - 60);
  const maxSteps = search.maxSteps ?? 64;
  const acceptLog2 = search.viewLog2Radius + (search.acceptLog2Radii ?? 2);
  const convergedLog2 = search.viewLog2Radius - 64;
  const scratch = new Float64Array(3);
  let cx = c0x;
  let cy = c0y;
  let done = 0;
  for (let step = 0; step < maxSteps; step++) {
    let zr = 0n;
    let zi = 0n;
    // dz/dc as (dr + i·di) · 2^de; dz_1 = 1 because z_0 = 0.
    let dr = 0;
    let di = 0;
    let de = 0;
    for (let i = 0; i < period; i++) {
      if (i === 0) {
        dr = 1;
        di = 0;
        de = 0;
      } else {
        // dz ← 2·z·dz + 1, using z before this step's update.
        writeComplex(scratch, 0, zr, zi, bits, window);
        const tr = 2 * (scratch[0] * dr - scratch[1] * di);
        const ti = 2 * (scratch[0] * di + scratch[1] * dr);
        const te = scratch[2] + de;
        const e = Math.max(te, 0);
        let nr = tr * pow2(te - e) + pow2(-e);
        let ni = ti * pow2(te - e);
        const big = Math.max(Math.abs(nr), Math.abs(ni));
        if (big === 0) return null;
        const shift = exponentOf(big);
        const scale = pow2(-shift);
        nr *= scale;
        ni *= scale;
        dr = nr;
        di = ni;
        de = e + shift;
      }
      const zr2 = (zr * zr) >> B;
      const zi2 = (zi * zi) >> B;
      const zri = (zr * zi) >> B1;
      zr = zr2 - zi2 + cx;
      zi = zri + cy;
      if (++done % YIELD_EVERY === 0) yield done;
    }
    // Newton step: c ← c − z_P / z_P'.
    const zP: ComplexExp = toComplexExp(zr, zi, bits);
    const delta = cDiv(zP, { re: dr, im: di, e: de });
    if (!Number.isFinite(delta.re) || !Number.isFinite(delta.im)) return null;
    cx -= fromNumber(delta.re, bits + delta.e);
    cy -= fromNumber(delta.im, bits + delta.e);
    const drift = toComplexExp(cx - c0x, cy - c0y, bits);
    if (cLog2Abs(drift) > acceptLog2) return null;
    // Quadratic convergence (linear at 53 bits a step once the float64 derivative limits it) makes
    // the last steps cheap: stop 64 bits past the view's scale, or when the fixed point runs out.
    const stepLog2 = cLog2Abs(delta);
    if (stepLog2 < convergedLog2 || stepLog2 < -bits + 8) return { cx, cy };
  }
  return null;
}

/**
 * The smallest k ≥ 1 dividing `period` where the orbit is back at zero as closely as at the full
 * period: Newton on z_P can land on a nucleus whose true period is a proper divisor of P. At such
 * a nucleus |Z_k| ≈ |Z_P| (both are the derivative times the nucleus's tiny error); any other k is
 * far from zero.
 */
export function truePeriod(z: Float64Array, period: number): number {
  const log2Abs = (k: number) => {
    const re = z[k * 3];
    const im = z[k * 3 + 1];
    return re === 0 && im === 0 ? -Infinity : z[k * 3 + 2] + 0.5 * Math.log2(re * re + im * im);
  };
  const zero = log2Abs(period) + 32;
  for (let k = 1; k < period; k++) {
    if (period % k === 0 && log2Abs(k) <= zero) return k;
  }
  return period;
}

export interface ReferenceRequest {
  /** The view centre as fixed point. */
  cx: bigint;
  cy: bigint;
  bits: number;
  zoomLog2: number;
  /** Iterations the pixels may run. */
  budget: number;
  /** The most orbit entries a reference may store (texture capacity). */
  maxLength: number;
}

/** Views shallower than this use the centre: there the seek only drifts. */
export const NUCLEUS_ZOOM_LOG2 = Math.log2(1000);

/**
 * Picks and computes the reference for a view: the nearest minibrot's nucleus when Newton finds one
 * within four view radii, otherwise the view centre. `newton` runs the nucleus search, given a
 * generator; it returns null to give up (for example when a time budget runs out).
 */
export function* referenceSteps(
  request: ReferenceRequest,
  newton: (search: Steps<{ cx: bigint; cy: bigint } | null>) => Steps<{ cx: bigint; cy: bigint } | null> = (s) => s
): Steps<ReferenceOrbit> {
  const { cx, cy, bits, zoomLog2, budget, maxLength } = request;
  const centre = yield* orbitSteps(cx, cy, bits, Math.min(budget + 1, maxLength));
  const period = centre.atomPeriod;
  if (zoomLog2 >= NUCLEUS_ZOOM_LOG2 && period > 0 && period + 1 <= maxLength) {
    const nucleus = yield* newton(nucleusSteps(cx, cy, bits, period, { viewLog2Radius: 1 - zoomLog2 }));
    if (nucleus) {
      const orbit = yield* orbitSteps(nucleus.cx, nucleus.cy, bits, period + 1);
      if (!orbit.escaped && orbit.length === period + 1) {
        const p = truePeriod(orbit.z, period);
        const z = p === period ? orbit.z : orbit.z.slice(0, (p + 1) * 3);
        const size = minibrotSize(z, p);
        const shape = minibrotShape(z, p);
        return { cx: nucleus.cx, cy: nucleus.cy, bits, z, length: p + 1, kind: "periodic", period: p, size, shape };
      }
    }
  }
  return {
    cx,
    cy,
    bits,
    z: centre.z,
    length: centre.length,
    kind: centre.escaped ? "escaped" : "full",
    period: 0,
    size: null,
    shape: null
  };
}

/**
 * The complex size of the minibrot whose nucleus has this orbit: with λ = Π 2Z_k and β = Σ 1/λ_k
 * over k = 1 … P−1, size = 1 / (β·λ²). Null when it can't be estimated (period 1 is the whole set).
 */
export function minibrotSize(z: Float64Array, period: number): ComplexExp | null {
  if (period < 2) return null;
  let l = cfe(1, 0);
  let b = cfe(1, 0);
  const one = cfe(1, 0);
  for (let k = 1; k < period; k++) {
    l = cMul(cfe(2 * z[k * 3], 2 * z[k * 3 + 1], z[k * 3 + 2]), l);
    if (l.re === 0 && l.im === 0) return null;
    b = cAdd(b, cDiv(one, l));
  }
  const size = cDiv(one, cMul(b, cMul(l, l)));
  return Number.isFinite(size.re) && Number.isFinite(size.im) ? size : null;
}

/** Wraps a search so it gives up (returns null) once `deadline` (a performance.now() time) passes. */
export function* withDeadline<T>(steps: Steps<T | null>, deadline: number): Steps<T | null> {
  for (;;) {
    const next = steps.next();
    if (next.done) return next.value;
    if (performance.now() > deadline) return null;
    yield next.value;
  }
}

/** Fraction bits for a view at this zoom: 64 bits of headroom past the pixel scale, in 64-bit steps. */
export function bitsForZoom(zoomLog2: number): number {
  return Math.max(128, Math.ceil((Math.max(zoomLog2, 0) + 64) / 64) * 64);
}

/**
 * Whether the component with this nucleus orbit is cardioid-shaped (a minibrot) or a disk (a bulb
 * attached to a lower-period component), from the shape estimate in Heiland-Allen's
 * mandelbrot-numerics: e ≈ 0 for a cardioid, e ≈ 1 for a circle.
 */
export function minibrotShape(z: Float64Array, period: number): "cardioid" | "circle" {
  if (period < 2) return "cardioid";
  const two = cfe(2, 0);
  const one = cfe(1, 0);
  let dc = cfe(1, 0);
  let dz = cfe(1, 0);
  let dcdc = cfe(0, 0);
  let dcdz = cfe(0, 0);
  for (let i = 1; i < period; i++) {
    const zi = cfe(z[i * 3], z[i * 3 + 1], z[i * 3 + 2]);
    const nextDcdc = cMul(two, cAdd(cMul(zi, dcdc), cMul(dc, dc)));
    const nextDcdz = cMul(two, cAdd(cMul(zi, dcdz), cMul(dc, dz)));
    dc = cAdd(cMul(two, cMul(zi, dc)), one);
    dz = cMul(two, cMul(zi, dz));
    dcdc = nextDcdc;
    dcdz = nextDcdz;
  }
  const e = cDiv(cAdd(cDiv(dcdc, cMul(two, dc)), cDiv(dcdz, dz)), cMul(dc, dz));
  // e is negated in the original; compare |−e| with |−e − 1|, i.e. |e| with |e + 1|.
  const re = e.re * pow2(e.e);
  const im = e.im * pow2(e.e);
  return re * re + im * im < (re + 1) * (re + 1) + im * im ? "cardioid" : "circle";
}
