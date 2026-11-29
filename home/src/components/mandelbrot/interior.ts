import { type FloatExp, pow2 } from "./floatexp";

/**
 * Inside the reference minibrot, decided in its own coordinates c′ = δc / size: there it looks like
 * the whole set, so the main cardioid and period-2 bulb tests apply, each shrunk by this factor to
 * allow for the minibrot not being an exact copy.
 */
export const MINIBROT_MARGIN = 1.15;

/** 1/size as a float32 mantissa pair and an exponent: c′ = (d · inv)·2^(E + exp). */
export interface MinibrotFrame {
  invRe: number;
  invIm: number;
  exp: number;
  /** A satellite bulb: a disk of radius ½ about c′ = 0 instead of a cardioid. */
  circle: boolean;
}
import { toFloatExp } from "./fixed";

/**
 * The main cardioid and period-2 bulb tests, exact at any depth. Both are polynomials in c:
 *   cardioid  f = q(q + u) − y²/4  with u = x − ¼, q = u² + y²   (inside when f < 0)
 *   bulb      g = (x + 1)² + y² − 1/16                          (inside when g < 0)
 * Evaluating them in float32 at a deep pixel cancels catastrophically, so they are re-expanded about
 * the reference C, exactly in fixed point: p(δ) = Σ c_ij·δx^i·δy^j. The pixel then only supplies its
 * small offset δ = 2^E·d.
 */

/** Monomials (power of δx, power of δy), lowest degree first. */
export const CARDIOID_TERMS: readonly (readonly [number, number])[] = [
  [0, 0],
  [1, 0],
  [0, 1],
  [2, 0],
  [1, 1],
  [0, 2],
  [3, 0],
  [2, 1],
  [1, 2],
  [0, 3],
  [4, 0],
  [3, 1],
  [2, 2],
  [1, 3],
  [0, 4]
];
export const BULB_TERMS: readonly (readonly [number, number])[] = [
  [0, 0],
  [1, 0],
  [0, 1],
  [2, 0],
  [1, 1],
  [0, 2]
];

export interface InteriorPolynomials {
  cardioid: FloatExp[];
  bulb: FloatExp[];
}

const BINOMIAL = [[1], [1, 1], [1, 2, 1], [1, 3, 3, 1], [1, 4, 6, 4, 1]];

/** A monomial coefficient · (u^p · y^q) / 2^shift. */
type Monomial = readonly [coefficient: bigint, shift: number, p: number, q: number];

function expand(
  u: bigint,
  y: bigint,
  bits: number,
  monomials: readonly Monomial[],
  terms: typeof CARDIOID_TERMS
): FloatExp[] {
  const B = BigInt(bits);
  const one = 1n << B;
  const powers = (x: bigint) => {
    const out = [one];
    for (let k = 1; k <= 4; k++) out.push((out[k - 1] * x) >> B);
    return out;
  };
  const up = powers(u);
  const yp = powers(y);
  return terms.map(([i, j]) => {
    let sum = 0n;
    for (const [coefficient, shift, p, q] of monomials) {
      if (i > p || j > q) continue;
      const scale = coefficient * BigInt(BINOMIAL[p][i] * BINOMIAL[q][j]);
      sum += (scale * ((up[p - i] * yp[q - j]) >> B)) >> BigInt(shift);
    }
    return toFloatExp(sum, bits);
  });
}

/** The two polynomials re-expanded about the reference (refX, refY), fixed point with `bits` fraction bits. */
export function interiorPolynomials(refX: bigint, refY: bigint, bits: number): InteriorPolynomials {
  const B = BigInt(bits);
  const u = refX - (1n << (B - 2n));
  const v = refX + (1n << B);
  const cardioid: Monomial[] = [
    [1n, 0, 4, 0],
    [2n, 0, 2, 2],
    [1n, 0, 0, 4],
    [1n, 0, 3, 0],
    [1n, 0, 1, 2],
    [-1n, 2, 0, 2]
  ];
  const bulb: Monomial[] = [
    [1n, 0, 2, 0],
    [1n, 0, 0, 2],
    [-1n, 4, 0, 0]
  ];
  return { cardioid: expand(u, refY, bits, cardioid, CARDIOID_TERMS), bulb: expand(v, refY, bits, bulb, BULB_TERMS) };
}

/** Largest magnitude the constant term is clamped to: its sign is all that matters past this. */
const CLAMP = 1e30;

/**
 * Per-frame coefficients for the shader: p(δ)·2^−E = Σ c_ij·2^((i+j−1)·E)·d^(i,j), with δ = 2^E·d.
 * Writes the 15 cardioid then the 6 bulb coefficients into `out` as float32 values.
 */
export function interiorUniforms(polys: InteriorPolynomials, frameExp: number, out: Float32Array): void {
  const write = (c: FloatExp, degree: number, index: number) => {
    if (c.m === 0) {
      out[index] = 0;
      return;
    }
    const e = c.e + (degree - 1) * frameExp;
    const value = e > 120 ? Math.sign(c.m) * CLAMP : e < -149 ? 0 : c.m * pow2(e);
    out[index] = Math.fround(Math.max(-CLAMP, Math.min(CLAMP, value)));
  };
  CARDIOID_TERMS.forEach(([i, j], k) => write(polys.cardioid[k], i + j, k));
  BULB_TERMS.forEach(([i, j], k) => write(polys.bulb[k], i + j, CARDIOID_TERMS.length + k));
}

export const INTERIOR_UNIFORMS = CARDIOID_TERMS.length + BULB_TERMS.length;

/** Relative margin a value must clear before its sign is trusted after float32 evaluation. */
export const INTERIOR_MARGIN = 1e-4;

/** The shader's test, for the oracle: is the pixel at d (in units of 2^E) inside the reference minibrot? */
export function insideMinibrot(
  mini: MinibrotFrame,
  E: number,
  dx: number,
  dy: number,
  round: (x: number) => number
): boolean {
  const k = E + mini.exp;
  // A view more than 2^60 times the minibrot's size can't hold any of it.
  if (k > 60) return false;
  const scale = round((k < -126 ? 0 : 2 ** k) * MINIBROT_MARGIN);
  const x = round(round(round(dx * mini.invRe) - round(dy * mini.invIm)) * scale);
  const y = round(round(round(dx * mini.invIm) + round(dy * mini.invRe)) * scale);
  if (mini.circle) return round(round(x * x) + round(y * y)) < 0.25;
  const u = round(x - 0.25);
  const q = round(round(u * u) + round(y * y));
  if (round(q * round(q + u)) < round(0.25 * round(y * y))) return true;
  // The period-2 bulb, shrunk about its own centre.
  const v = round(x / MINIBROT_MARGIN + 1);
  const w = round(y / MINIBROT_MARGIN);
  return round(round(v * v) + round(w * w)) < round(0.0625 / (MINIBROT_MARGIN * MINIBROT_MARGIN));
}

/** The shader's test, for the oracle: is the pixel at d (in units of 2^E) inside the cardioid or bulb? */
export function insideMainComponents(
  coefficients: Float32Array,
  dx: number,
  dy: number,
  round: (x: number) => number
): boolean {
  const test = (offset: number, terms: typeof CARDIOID_TERMS) => {
    let value = 0;
    let magnitude = 0;
    terms.forEach(([i, j], k) => {
      const term = round(round(coefficients[offset + k] * round(dx ** i)) * round(dy ** j));
      value = round(value + term);
      magnitude = round(magnitude + Math.abs(term));
    });
    return value < -INTERIOR_MARGIN * magnitude;
  };
  return test(0, CARDIOID_TERMS) || test(CARDIOID_TERMS.length, BULB_TERMS);
}
