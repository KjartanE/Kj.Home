import { describe, expect, test } from "bun:test";
import {
  cAdd,
  cDiv,
  cfe,
  cLog2Abs,
  cMul,
  exponentOf,
  fe,
  feAdd,
  feMul,
  log2Abs,
  pow2,
  scaledParts,
  toNumber
} from "./floatexp";

describe("floatexp", () => {
  test("powers of two are exact across the whole float64 range", () => {
    for (const k of [-1074, -1060, -1022, -500, -1, 0, 1, 52, 500, 1023]) {
      expect(pow2(k)).toBe(2 ** k);
    }
    expect(pow2(1024)).toBe(Infinity);
    expect(pow2(-1075)).toBe(0);
  });

  test("the exponent is exact next to powers of two, where log2 rounds", () => {
    const below = 1 - 2 ** -53;
    expect(exponentOf(below)).toBe(-1);
    expect(exponentOf(1)).toBe(0);
    expect(exponentOf(-3.999999999)).toBe(1);
    expect(exponentOf(2 ** -1074)).toBe(-1074);
    expect(exponentOf(1.5 * 2 ** -1030)).toBe(-1030);
  });

  test("values keep float64 precision far outside float64's range", () => {
    const tiny = fe(1.25, -5000);
    const product = feMul(tiny, fe(3, 0));
    expect(product.m).toBe(1.875);
    expect(product.e).toBe(-4999);
    expect(log2Abs(tiny)).toBeCloseTo(-5000 + Math.log2(1.25), 10);
    expect(toNumber(tiny)).toBe(0);
    expect(toNumber(fe(1.5, 10))).toBe(1536);
  });

  test("adding values of very different size keeps the larger one exactly", () => {
    const big = fe(1.5, 100);
    const small = fe(1.5, -2000);
    expect(feAdd(big, small)).toEqual(big);
    expect(feAdd(small, fe(0))).toEqual(small);
    expect(toNumber(feAdd(fe(3), fe(-1)))).toBe(2);
  });

  test("complex arithmetic matches plain arithmetic in range", () => {
    const a = cfe(3, -4, 0);
    const b = cfe(0.5, 2, 0);
    const p = cMul(a, b);
    expect(p.re * 2 ** p.e).toBeCloseTo(3 * 0.5 + 4 * 2, 12);
    expect(p.im * 2 ** p.e).toBeCloseTo(3 * 2 - 4 * 0.5, 12);
    const q = cDiv(p, b);
    expect(q.re * 2 ** q.e).toBeCloseTo(3, 12);
    expect(q.im * 2 ** q.e).toBeCloseTo(-4, 12);
    const s = cAdd(a, cfe(1, 1, -3000));
    expect(s.re * 2 ** s.e).toBe(3);
    expect(cLog2Abs(a)).toBeCloseTo(Math.log2(5), 12);
  });

  test("complex values are normalised with the larger part in [1, 2)", () => {
    const z = cfe(0.001, -12, 7);
    expect(Math.max(Math.abs(z.re), Math.abs(z.im))).toBeGreaterThanOrEqual(1);
    expect(Math.max(Math.abs(z.re), Math.abs(z.im))).toBeLessThan(2);
    expect(z.im * 2 ** z.e).toBe(-12 * 2 ** 7);
  });

  test("scaling into a unit far from float64's range keeps zero as zero and small values exact", () => {
    expect(scaledParts(cfe(0, 0, 0), -3319)).toEqual([0, 0]);
    expect(scaledParts(cfe(1.5, -1, -3320), -3319)).toEqual([0.75, -0.5]);
    expect(scaledParts(cfe(1, 0, 10), 0)).toEqual([1024, 0]);
  });
});
