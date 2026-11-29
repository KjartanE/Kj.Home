/**
 * Numbers with an extended exponent: a float64 mantissa times a power of two kept as a separate
 * integer, so magnitudes far below 1e-308 (or above 1e308) stay exact to float64 precision.
 * Deep zooms need this on the CPU for reference values near zero, BLA coefficients and radii.
 *
 * Complex values share one exponent: `re · 2^e + i · im · 2^e`, normalised so the larger part's
 * magnitude is in [1, 2) (or both parts are 0 with e = 0).
 */

const f64 = new Float64Array(1);
const u32 = new Uint32Array(f64.buffer);
// Typed arrays use the platform's byte order; every platform a browser runs on is little-endian.
const HI = 1;

/** Exactly 2^k for an integer k, 0 below the smallest subnormal and Infinity above the largest float64. */
export function pow2(k: number): number {
  if (k > 1023) return Infinity;
  if (k >= -1022) {
    u32[0] = 0;
    u32[HI] = (k + 1023) << 20;
    return f64[0];
  }
  return k < -1074 ? 0 : 2 ** k;
}

/** floor(log2 |x|) for finite x ≠ 0, read from the bits (exact, unlike Math.log2 near powers of two). */
export function exponentOf(x: number): number {
  f64[0] = x;
  const biased = (u32[HI] >>> 20) & 0x7ff;
  if (biased !== 0) return biased - 1023;
  // Subnormal: scale into the normal range first.
  f64[0] = x * 2 ** 64;
  return ((u32[HI] >>> 20) & 0x7ff) - 1023 - 64;
}

/** A real floatexp: value = m · 2^e with |m| in [1, 2), or m = 0 and e = 0. */
export interface FloatExp {
  m: number;
  e: number;
}

export function fe(m: number, e = 0): FloatExp {
  if (m === 0 || !Number.isFinite(m)) return { m: m === 0 ? 0 : m, e: 0 };
  const k = exponentOf(m);
  return { m: m * pow2(-k), e: e + k };
}

/** log2 |x|, -Infinity for 0. */
export function log2Abs(x: FloatExp): number {
  return x.m === 0 ? -Infinity : x.e + Math.log2(Math.abs(x.m));
}

export function feMul(a: FloatExp, b: FloatExp): FloatExp {
  return fe(a.m * b.m, a.e + b.e);
}

export function feAdd(a: FloatExp, b: FloatExp): FloatExp {
  if (a.m === 0) return b;
  if (b.m === 0) return a;
  const e = Math.max(a.e, b.e);
  return fe(a.m * pow2(a.e - e) + b.m * pow2(b.e - e), e);
}

/** The value as a plain number: Infinity or 0 outside float64's range. */
export function toNumber(x: FloatExp): number {
  if (x.m === 0) return 0;
  // Split the scaling so 2^e never overflows on its own when the product is still representable.
  const half = Math.trunc(x.e / 2);
  return x.m * pow2(half) * pow2(x.e - half);
}

/** A complex floatexp with a shared exponent: (re + i·im) · 2^e, max(|re|, |im|) in [1, 2). */
export interface ComplexExp {
  re: number;
  im: number;
  e: number;
}

export function cfe(re: number, im: number, e = 0): ComplexExp {
  const big = Math.max(Math.abs(re), Math.abs(im));
  if (big === 0 || !Number.isFinite(big)) return { re, im, e: big === 0 ? 0 : e };
  const k = exponentOf(big);
  const s = pow2(-k);
  return { re: re * s, im: im * s, e: e + k };
}

export function cMul(a: ComplexExp, b: ComplexExp): ComplexExp {
  return cfe(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re, a.e + b.e);
}

export function cAdd(a: ComplexExp, b: ComplexExp): ComplexExp {
  if (a.re === 0 && a.im === 0) return b;
  if (b.re === 0 && b.im === 0) return a;
  const e = Math.max(a.e, b.e);
  const sa = pow2(a.e - e);
  const sb = pow2(b.e - e);
  return cfe(a.re * sa + b.re * sb, a.im * sa + b.im * sb, e);
}

export function cDiv(a: ComplexExp, b: ComplexExp): ComplexExp {
  const d = b.re * b.re + b.im * b.im;
  return cfe((a.re * b.re + a.im * b.im) / d, (a.im * b.re - a.re * b.im) / d, a.e - b.e);
}

/** log2 |z|, -Infinity for 0. */
export function cLog2Abs(z: ComplexExp): number {
  return z.re === 0 && z.im === 0 ? -Infinity : z.e + Math.log2(Math.hypot(z.re, z.im));
}

/** |z| as a real floatexp. */
export function cAbs(z: ComplexExp): FloatExp {
  return fe(Math.hypot(z.re, z.im), z.e);
}

/**
 * z's parts as plain numbers in units of 2^unitLog2 (z / 2^unitLog2), with 0 staying 0: the
 * scale factor alone can overflow (2^3000) even when the result is small, so it is applied in two
 * halves, and never multiplied into a zero.
 */
export function scaledParts(z: ComplexExp, unitLog2: number): [number, number] {
  if (z.re === 0 && z.im === 0) return [0, 0];
  const k = z.e - unitLog2;
  const half = Math.trunc(k / 2);
  const a = pow2(half);
  const b = pow2(k - half);
  return [z.re * a * b, z.im * a * b];
}
