import { describe, expect, test } from "bun:test";
import {
  bitLength,
  formatDecimal,
  fromDD,
  fromFloatExp,
  fromNumber,
  parseDecimal,
  rescale,
  scaledToFixed,
  toComplexExp,
  toFloatExp,
  toNumber
} from "./fixed";
import { fe } from "./floatexp";

describe("fixed point", () => {
  test("bit length", () => {
    expect(bitLength(0n)).toBe(0);
    expect(bitLength(1n)).toBe(1);
    expect(bitLength(-255n)).toBe(8);
    expect(bitLength(1n << 1000n)).toBe(1001);
  });

  test("float64 values convert exactly, including tiny ones", () => {
    const bits = 1200;
    for (const x of [1, -0.743643887037151, 0.13182590420533, 2 ** -1000 * 1.75, -3.5e-200]) {
      expect(toNumber(fromNumber(x, bits), bits)).toBe(x);
    }
  });

  test("a double-double keeps both parts", () => {
    const bits = 256;
    const value = fromDD([-0.7436438870371591, 6.713236493331208e-18], bits);
    expect(value).toBe(fromNumber(-0.7436438870371591, bits) + fromNumber(6.713236493331208e-18, bits));
    expect(toNumber(value - fromNumber(-0.7436438870371591, bits), bits)).toBe(6.713236493331208e-18);
  });

  test("conversion to floatexp keeps 53 significant bits at any magnitude", () => {
    const bits = 4096;
    // 3^200 / 2^3000: a value far below float64's range with a long mantissa.
    const n = 3n ** 200n;
    const x = toFloatExp(n, 3000);
    const expectedLog2 = 200 * Math.log2(3) - 3000;
    expect(x.e + Math.log2(x.m)).toBeCloseTo(expectedLog2, 9);
    // Round trip through floatexp loses nothing beyond the mantissa's 53 bits.
    const back = fromFloatExp(x, bits);
    const original = n << BigInt(bits - 3000);
    const error = back > original ? back - original : original - back;
    expect(bitLength(error)).toBeLessThan(bitLength(original) - 52);
  });

  test("fast and slow conversion paths agree", () => {
    const bits = 1000;
    for (const x of [1.999, -0.0078125, 0.0078124, 1e-30, -1.1e-200]) {
      const n = fromNumber(x, bits);
      const v = toFloatExp(n, bits);
      expect(v.m * 2 ** v.e).toBe(x);
    }
  });

  test("complex conversion shares one exponent", () => {
    const bits = 200;
    const z = toComplexExp(fromNumber(1e-40, bits), fromNumber(-3, bits), bits);
    expect(z.im * 2 ** z.e).toBe(-3);
    expect(z.re * 2 ** z.e).toBeCloseTo(1e-40, 50);
  });

  test("rescaling", () => {
    expect(rescale(5n, 2, 6)).toBe(80n);
    expect(rescale(80n, 6, 2)).toBe(5n);
    expect(fromFloatExp(fe(1.5, -3), 10)).toBe(192n);
  });
});

describe("decimal text", () => {
  test("round trips at any precision", () => {
    for (const bits of [128, 1088, 3456]) {
      for (const text of [
        "0",
        "-0.7436438870371587034730781677246",
        "0.1318259042053305",
        "1",
        "-2.25",
        "1e-3".replace("1e-3", "0.001")
      ]) {
        const value = parseDecimal(text, bits)!;
        expect(parseDecimal(formatDecimal(value, bits), bits)).toBe(value);
      }
      const deep = (1n << BigInt(bits)) / 3n - 12345n;
      expect(parseDecimal(formatDecimal(deep, bits), bits)).toBe(deep);
      expect(parseDecimal(formatDecimal(-deep, bits), bits)).toBe(-deep);
    }
  });

  test("rejects anything that isn't a plain decimal", () => {
    for (const text of ["", "abc", "1e5", "--1", "0x10", "1.", ".5", "Infinity", "1,5"])
      expect(parseDecimal(text, 128)).toBeNull();
  });

  test("formats simple values plainly", () => {
    expect(formatDecimal(parseDecimal("-0.5", 128)!, 128)).toBe("-0.5");
    expect(formatDecimal(0n, 128)).toBe("0");
    expect(formatDecimal(parseDecimal("2", 64)!, 64)).toBe("2");
  });

  test("scaled values land exactly", () => {
    expect(scaledToFixed(3, -2, 10)).toBe(768n);
    expect(toNumber(scaledToFixed(1.5, -1000.5, 1200), 1200)).toBeCloseTo(1.5 * 2 ** -1000.5, 300);
  });
});
