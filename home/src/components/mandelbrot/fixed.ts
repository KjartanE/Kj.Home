import { type ComplexExp, type FloatExp, cfe, exponentOf, fe, pow2 } from "./floatexp";

/**
 * Fixed-point coordinates: a BigInt n standing for n / 2^bits. Coordinates on the complex plane
 * stay within a few units of 0, so a fixed point with enough fraction bits holds any zoom exactly.
 */

/** |n|'s bit length (0 for 0). */
export function bitLength(n: bigint): number {
  if (n === 0n) return 0;
  const hex = (n < 0n ? -n : n).toString(16);
  return (hex.length - 1) * 4 + (32 - Math.clz32(parseInt(hex[0], 16)));
}

/** The float64 x as fixed point, exactly when x has no bits below 2^-bits (truncated otherwise). */
export function fromNumber(x: number, bits: number): bigint {
  if (x === 0 || !Number.isFinite(x)) return 0n;
  const e = exponentOf(x);
  // x = mantissa · 2^(e - 52) with an integer mantissa below 2^53 (scaled in two steps for tiny x).
  const k = 52 - e;
  const mantissa = BigInt(k > 1000 ? x * pow2(1000) * pow2(k - 1000) : x * pow2(k));
  const shift = bits + e - 52;
  return shift >= 0 ? mantissa << BigInt(shift) : mantissa >> BigInt(-shift);
}

/** A double-double [hi, lo] as fixed point. */
export function fromDD(value: readonly [number, number], bits: number): bigint {
  return fromNumber(value[0], bits) + fromNumber(value[1], bits);
}

/** A floatexp as fixed point (truncated below 2^-bits). */
export function fromFloatExp(x: FloatExp, bits: number): bigint {
  return x.m === 0 ? 0n : fromNumber(x.m, bits + x.e);
}

const SIXTY = 60;

/** n / 2^bits as a floatexp, to full float64 precision at any magnitude. */
export function toFloatExp(n: bigint, bits: number): FloatExp {
  if (n === 0n) return { m: 0, e: 0 };
  // Fast path: anything above 2^-7 keeps 53 significant bits in a 60-bit window below the point.
  if (bits >= SIXTY) {
    const top = Number(n >> BigInt(bits - SIXTY));
    if (Math.abs(top) >= 2 ** 53) return fe(top, -SIXTY);
  }
  const shift = Math.max(bitLength(n) - SIXTY, 0);
  const top = shift > 0 ? Number(n >> BigInt(shift)) : Number(n);
  return fe(top, shift - bits);
}

/** (re + i·im) / 2^bits as a complex floatexp with a shared exponent. */
export function toComplexExp(re: bigint, im: bigint, bits: number): ComplexExp {
  const a = toFloatExp(re, bits);
  const b = toFloatExp(im, bits);
  if (a.m === 0) return cfe(0, b.m, b.e);
  if (b.m === 0) return cfe(a.m, 0, a.e);
  const e = Math.max(a.e, b.e);
  return cfe(a.m * pow2(a.e - e), b.m * pow2(b.e - e), e);
}

/** n / 2^bits as a plain number (0 or ±Infinity outside float64's range). */
export function toNumber(n: bigint, bits: number): number {
  const x = toFloatExp(n, bits);
  return x.m === 0 ? 0 : x.m * pow2(x.e);
}

/** Changes the number of fraction bits (exact when growing, truncating when shrinking). */
export function rescale(n: bigint, from: number, to: number): bigint {
  if (to === from) return n;
  return to > from ? n << BigInt(to - from) : n >> BigInt(from - to);
}

/** A plain decimal number: optional minus, digits, optional fraction ("-0.74364388703715870"). */
const DECIMAL = /^(-?)(\d+)(?:\.(\d+))?$/;

/** Parses a decimal string to fixed point (rounded to nearest), or null if it isn't one. */
export function parseDecimal(text: string, bits: number): bigint | null {
  const match = DECIMAL.exec(text.trim());
  if (!match) return null;
  const [, sign, whole, fraction = ""] = match;
  const scale = 10n ** BigInt(fraction.length);
  const numerator = BigInt(whole + fraction) << BigInt(bits);
  const value = (numerator + scale / 2n) / scale;
  return sign ? -value : value;
}

/** Formats fixed point as a decimal string with enough digits to parse back to the same value. */
export function formatDecimal(n: bigint, bits: number): string {
  const negative = n < 0n;
  const abs = negative ? -n : n;
  const whole = abs >> BigInt(bits);
  const fractionBits = abs - (whole << BigInt(bits));
  // ⌈bits·log10 2⌉ + 1 digits pin the value down to below half a unit in the last bit.
  const digits = Math.ceil(bits * Math.log10(2)) + 1;
  const scaled = (fractionBits * 10n ** BigInt(digits) + (1n << BigInt(bits - 1))) >> BigInt(bits);
  let fraction = scaled.toString().padStart(digits, "0").replace(/0+$/, "");
  let wholeText = whole.toString();
  if (scaled >= 10n ** BigInt(digits)) {
    // Rounding carried into the whole part.
    wholeText = (whole + 1n).toString();
    fraction = "";
  }
  const text = fraction ? `${wholeText}.${fraction}` : wholeText;
  return negative && n !== 0n ? `-${text}` : text;
}

/** x·2^log2Scale as fixed point, for a float64 x and any (non-integer) scale. */
export function scaledToFixed(x: number, log2Scale: number, bits: number): bigint {
  const whole = Math.floor(log2Scale);
  return fromNumber(x * 2 ** (log2Scale - whole), bits + whole);
}

/** n / 2^bits rounded to exactly `decimals` digits after the point: "-0.7436", "2.0000". */
export function formatDecimalDigits(n: bigint, bits: number, decimals: number): string {
  const negative = n < 0n;
  const abs = negative ? -n : n;
  const scale = 10n ** BigInt(decimals);
  const scaled = (abs * scale + (1n << BigInt(bits - 1))) >> BigInt(bits);
  const whole = scaled / scale;
  const text = decimals > 0 ? `${whole}.${(scaled % scale).toString().padStart(decimals, "0")}` : `${whole}`;
  return negative && scaled !== 0n ? `-${text}` : text;
}
