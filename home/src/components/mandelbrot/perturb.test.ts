import { describe, expect, test } from "bun:test";
import { buildBla } from "./bla";
import { fromDD, fromNumber, scaledToFixed } from "./fixed";
import { blaBoundLog2, frameExponent, frameInputs, type FrameView } from "./frame";
import { INTERIOR_UNIFORMS, interiorPolynomials, interiorUniforms } from "./interior";
import { packOrbit, perturbPixel } from "./perturb";
import { bitsForZoom, drain, referenceSteps } from "./reference";

/** Escape iteration by plain z ← z² + c in exact fixed point (maxIter if it never escapes). */
function exactEscape(cx: bigint, cy: bigint, bits: number, maxIter: number): number {
  const B = BigInt(bits);
  const B1 = BigInt(bits - 1);
  const four = 4n << B;
  let zr = 0n;
  let zi = 0n;
  for (let n = 1; n <= maxIter; n++) {
    const zr2 = (zr * zr) >> B;
    const zi2 = (zi * zi) >> B;
    const zri = (zr * zi) >> B1;
    zr = zr2 - zi2 + cx;
    zi = zri + cy;
    if (((zr * zr) >> B) + ((zi * zi) >> B) > four) return n;
  }
  return maxIter;
}

interface Comparison {
  pixels: number;
  /** Pixels whose escape iteration differs from exact iteration, per precision. */
  f64: number;
  f32: number;
  /** Pixels whose exact answer itself changes when c moves by a thousandth of a pixel. */
  nudge: number;
  actionsPerPixel: number;
  maxIter: number;
  kind: string;
}

/**
 * Renders a grid of pixels of a view (square, centre at (cx, cy), zoom 2^zoomLog2) with the oracle in
 * both precisions, and compares each with exact iteration. Pixel offsets are dyadic so the exact
 * points are exactly the oracle's.
 */
function compare(cx: bigint, cy: bigint, zoomLog2: number, budget: number, grid: number): Comparison {
  const bits = bitsForZoom(zoomLog2);
  const view: FrameView = { cx, cy, bits, zoomLog2, aspect: 1 };
  const ref = drain(referenceSteps({ cx, cy, bits, zoomLog2, budget, maxLength: 1 << 20 }));
  const bla = buildBla(ref.z, ref.length, blaBoundLog2(view, ref));
  const interior = new Float32Array(INTERIOR_UNIFORMS);
  interiorUniforms(interiorPolynomials(ref.cx, ref.cy, bits), frameExponent(zoomLog2), interior);
  const frame = frameInputs(view, ref, budget, bla.log2CMax, interior);
  const packed = new Float32Array(ref.length * 4);
  packOrbit(ref.z, ref.length, packed);
  // Pixel offsets are x·2^(1 − zoom): exact in fixed point at any depth (float64 underflows past 2^-1074).
  const at = (x: number) => scaledToFixed(x, 1 - zoomLog2, bits);
  // A thousandth of a pixel on a 1000-pixel-wide view: far below anything a pixel can show.
  const nudge = at(2e-6);
  const result: Comparison = {
    pixels: 0,
    f64: 0,
    f32: 0,
    nudge: 0,
    actionsPerPixel: 0,
    maxIter: frame.maxIter,
    kind: ref.kind
  };
  for (let i = 0; i < grid; i++) {
    for (let j = 0; j < grid; j++) {
      const x = Math.round((-0.9375 + (1.875 * i) / (grid - 1)) * 64) / 64;
      const y = Math.round((-0.9375 + (1.875 * j) / (grid - 1)) * 64) / 64;
      const px = cx + at(x);
      const py = cy + at(y);
      const truth = exactEscape(px, py, bits, frame.maxIter);
      const r64 = perturbPixel({ values: ref.z, stride: 3, length: ref.length }, bla, frame, x, y, "f64");
      const r32 = perturbPixel({ values: packed, stride: 4, length: ref.length }, bla, frame, x, y, "f32");
      expect(r32.n).toBeGreaterThanOrEqual(1);
      expect(r32.n).toBeLessThanOrEqual(frame.maxIter);
      result.pixels++;
      if (r64.n !== truth) result.f64++;
      if (r32.n !== truth) result.f32++;
      if (exactEscape(px + nudge, py + nudge, bits, frame.maxIter) !== truth) result.nudge++;
      result.actionsPerPixel += r32.actions / (grid * grid);
    }
  }
  return result;
}

/**
 * As accurate as the image allows: no more misses than moving each sample by a thousandth of a pixel
 * causes (the escape count is chaotic below pixel scale), give or take 5%.
 */
function expectWithinChaos(c: Comparison) {
  const slack = c.nudge + Math.max(2, Math.ceil(0.05 * c.pixels));
  expect(c.f64).toBeLessThanOrEqual(slack);
  expect(c.f32).toBeLessThanOrEqual(slack);
}

describe("per-pixel perturbation (shader oracle) against exact iteration", () => {
  test("the whole set", () => {
    const c = compare(0n, 0n, 0, 512, 16);
    expect(c.f64).toBe(0);
    expectWithinChaos(c);
  });

  test("a view centred outside |c| = 2, whose reference escapes at once", () => {
    const bits = bitsForZoom(2);
    const c = compare(fromNumber(2.25, bits), fromNumber(0.5, bits), 2, 512, 10);
    expect(c.kind).toBe("escaped");
    expect(c.f64).toBe(0);
    expectWithinChaos(c);
  });

  test("inside the main cardioid near its edge, with a reference that never escapes", () => {
    const bits = bitsForZoom(6);
    const c = compare(fromNumber(0.26, bits), fromNumber(0.01, bits), 6, 2000, 10);
    expectWithinChaos(c);
  });

  test("seahorse valley at 2^33", { timeout: 60_000 }, () => {
    const bits = bitsForZoom(33);
    const c = compare(fromNumber(-0.743643887037151, bits), fromNumber(0.13182590420533, bits), 33, 20000, 12);
    expect(c.kind).toBe("periodic");
    expectWithinChaos(c);
  });

  test("the period-998 minibrot at 2^50, which the old renderer painted all interior", { timeout: 60_000 }, () => {
    const bits = bitsForZoom(50);
    const cx = fromDD([-0.7436438870371589, 1.9729206737018573e-17], bits);
    const cy = fromDD([0.1318259042053123, 4.123825771614906e-18], bits);
    const c = compare(cx, cy, 50, 100512, 10);
    expect(c.kind).toBe("periodic");
    expectWithinChaos(c);
  });

  for (const zoomLog2 of [133, 400, 1000]) {
    test(`next to the Misiurewicz point i at 2^${zoomLog2}`, { timeout: 60_000 }, () => {
      const bits = bitsForZoom(zoomLog2);
      const offset = fromNumber(3 * 2 ** -(zoomLog2 + 3), bits);
      const c = compare(offset, (1n << BigInt(bits)) + 2n * offset, zoomLog2, 5000, 12);
      expectWithinChaos(c);
      expect(c.f32).toBe(0);
      // BLA skips nearly all of the hundreds of iterations each pixel needs.
      expect(c.actionsPerPixel).toBeLessThan(100);
    });
  }

  test("a view centred exactly on its reference at 2^3320 (about 1e1000)", { timeout: 120_000 }, () => {
    // The offset from the reference is exactly zero here: scaling it into the frame must not make NaN.
    const bits = bitsForZoom(3320);
    const c = compare(0n, 1n << BigInt(bits), 3320, 3000, 6);
    expect(c.f32).toBe(0);
    expect(c.actionsPerPixel).toBeLessThan(100);
  });
});
