import { describe, expect, test } from "bun:test";
import { fromNumber } from "./fixed";
import { pow2 } from "./floatexp";
import {
  BULB_TERMS,
  CARDIOID_TERMS,
  INTERIOR_UNIFORMS,
  insideMainComponents,
  interiorPolynomials,
  interiorUniforms
} from "./interior";

const BITS = 512;
const B = BigInt(BITS);
const mul = (a: bigint, b: bigint) => (a * b) >> B;

/** The cardioid function at c, exactly (sign is what matters). */
function cardioidExact(x: bigint, y: bigint): bigint {
  const u = x - (1n << (B - 2n));
  const q = mul(u, u) + mul(y, y);
  return mul(q, q + u) - (mul(y, y) >> 2n);
}

function bulbExact(x: bigint, y: bigint): bigint {
  const v = x + (1n << B);
  return mul(v, v) + mul(y, y) - (1n << (B - 4n));
}

/** Evaluates an expansion at δ = 2^E·d in float64 (CPU check of the coefficients). */
function evaluate(
  coefficients: { m: number; e: number }[],
  terms: typeof CARDIOID_TERMS,
  E: number,
  dx: number,
  dy: number
) {
  let value = 0;
  terms.forEach(([i, j], k) => {
    const c = coefficients[k];
    value += c.m * pow2(c.e + (i + j - 1) * E) * dx ** i * dy ** j;
  });
  return value; // p(δ) · 2^-E
}

describe("interior test", () => {
  test("the expansion keeps the exact sign 1e-40 from the main cardioid's edge", () => {
    // A reference within 2^-180 of the boundary: bisect along a ray between an inside and an outside point.
    const t = 2.0;
    const bx = Math.cos(t) / 2 - Math.cos(2 * t) / 4;
    const by = Math.sin(t) / 2 - Math.sin(2 * t) / 4;
    let inX = fromNumber(bx * 0.9, BITS);
    let inY = fromNumber(by * 0.9, BITS);
    let outX = fromNumber(bx * 1.1, BITS);
    let outY = fromNumber(by * 1.1, BITS);
    for (let i = 0; i < 180; i++) {
      const midX = (inX + outX) >> 1n;
      const midY = (inY + outY) >> 1n;
      if (cardioidExact(midX, midY) < 0n) [inX, inY] = [midX, midY];
      else [outX, outY] = [midX, midY];
    }
    const polys = interiorPolynomials(inX, inY, BITS);
    const E = -133; // a frame about 1e-40 across: d in [-1, 1]
    let inside = 0;
    let outside = 0;
    for (let i = -8; i <= 8; i++) {
      for (let j = -8; j <= 8; j++) {
        const dx = i / 8;
        const dy = j / 8;
        const exact = cardioidExact(inX + fromNumber(dx * 2 ** E, BITS), inY + fromNumber(dy * 2 ** E, BITS));
        if (exact === 0n) continue;
        const approx = evaluate(polys.cardioid, CARDIOID_TERMS, E, dx, dy);
        expect(Math.sign(approx)).toBe(exact < 0n ? -1 : 1);
        if (exact < 0n) inside++;
        else outside++;
      }
    }
    // The edge runs through the frame: both sides are tested.
    expect(inside).toBeGreaterThan(50);
    expect(outside).toBeGreaterThan(50);
  });

  test("the bulb expansion matches too", () => {
    const cx = fromNumber(-1.25 + 1e-12, BITS);
    const cy = fromNumber(1e-9, BITS);
    const polys = interiorPolynomials(cx, cy, BITS);
    const E = -60;
    for (let i = -5; i <= 5; i++) {
      for (let j = -5; j <= 5; j++) {
        const dx = i * 2 ** 21;
        const dy = j * 2 ** 21;
        const exact = bulbExact(cx + fromNumber(dx * 2 ** E, BITS), cy + fromNumber(dy * 2 ** E, BITS));
        const approx = evaluate(polys.bulb, BULB_TERMS, E, dx, dy);
        expect(Math.sign(approx)).toBe(exact < 0n ? -1 : 1);
      }
    }
  });

  test("the shader's float32 test says inside only when it is sure", () => {
    const polys = interiorPolynomials(fromNumber(-0.1, BITS), fromNumber(0.1, BITS), BITS);
    const uniforms = new Float32Array(INTERIOR_UNIFORMS);
    const round = (x: number) => Math.fround(x);
    interiorUniforms(polys, 1, uniforms);
    // At zoom 1 (E = 1): d = 0 is c itself, well inside; d = (1, 0) is c + 2, far outside.
    expect(insideMainComponents(uniforms, 0, 0, round)).toBe(true);
    expect(insideMainComponents(uniforms, 1, 0, round)).toBe(false);
    // The period-2 bulb's centre, −1: d = (−0.45, −0.05) from −0.1 + 0.1i.
    expect(insideMainComponents(uniforms, -0.45, -0.05, round)).toBe(true);
  });

  test("deep frames clamp the constant term so its sign still decides", () => {
    // A reference well inside the cardioid, at a zoom where f₀·2^−E overflows float32.
    const polys = interiorPolynomials(fromNumber(-0.1, BITS), 0n, BITS);
    const uniforms = new Float32Array(INTERIOR_UNIFORMS);
    interiorUniforms(polys, -400, uniforms);
    expect(uniforms[0]).toBe(Math.fround(-1e30));
    expect(insideMainComponents(uniforms, 1.5, -1.5, (x) => Math.fround(x))).toBe(true);
  });
});

describe("reference minibrot interior test", () => {
  /** Exact: does c stay bounded for maxIter iterations? */
  function staysBounded(cx: bigint, cy: bigint, bits: number, maxIter: number): boolean {
    const Bb = BigInt(bits);
    const B1 = BigInt(bits - 1);
    const four = 4n << Bb;
    let zr = 0n;
    let zi = 0n;
    for (let n = 0; n < maxIter; n++) {
      const zr2 = (zr * zr) >> Bb;
      const zi2 = (zi * zi) >> Bb;
      if (zr2 + zi2 > four) return false;
      const zri = (zr * zi) >> B1;
      zr = zr2 - zi2 + cx;
      zi = zri + cy;
    }
    return true;
  }

  // Each component, a grid across the region where its own copy of the whole set would be, and an
  // iteration count to check with: everything the test calls interior must stay bounded.
  for (const [name, startRe, startIm, period, iterations] of [
    ["period-3 minibrot (the airplane)", -1.7549, 0, 3, 3000],
    ["period-4 satellite bulb", -1.3108, 0, 4, 3000],
    ["period-3 bulb on the main cardioid", -0.1226, 0.7449, 3, 3000],
    ["period-998 minibrot in seahorse valley", -0.7436438870371589, 0.1318259042053123, 998, 30000]
  ] as const) {
    test(`${name}: everything called interior stays bounded`, { timeout: 120_000 }, async () => {
      const { drain, nucleusSteps, orbitSteps, minibrotShape, minibrotSize } = await import("./reference");
      const { minibrotFrame, frameExponent } = await import("./frame");
      const { insideMinibrot } = await import("./interior");
      const bits = 256;
      const nucleus = drain(
        nucleusSteps(fromNumber(startRe, bits), fromNumber(startIm, bits), bits, period, {
          viewLog2Radius: period > 100 ? -48 : -3
        })
      )!;
      const orbit = drain(orbitSteps(nucleus.cx, nucleus.cy, bits, period + 1));
      const size = minibrotSize(orbit.z, period)!;
      const shape = minibrotShape(orbit.z, period);
      const sizeAbs = Math.hypot(size.re, size.im) * 2 ** size.e;
      const zoomLog2 = Math.log2(0.8 / sizeAbs);
      const E = frameExponent(zoomLog2);
      const mini = minibrotFrame({ cx: 0n, cy: 0n, bits, length: period + 1, kind: "periodic", period, size, shape })!;
      const round = (x: number) => Math.fround(x);
      let inside = 0;
      for (let i = 0; i < 28; i++) {
        for (let j = 0; j < 20; j++) {
          // c′ across [−2, 0.6] × [−1.2, 1.2] in the component's own coordinates; δc = size·c′.
          const cr = -2 + (2.6 * i) / 27;
          const ci = -1.2 + (2.4 * j) / 19;
          const sr = size.re * 2 ** size.e;
          const si = size.im * 2 ** size.e;
          const dcr = sr * cr - si * ci;
          const dci = sr * ci + si * cr;
          if (!insideMinibrot(mini, E, round(dcr * 2 ** -E), round(dci * 2 ** -E), round)) continue;
          inside++;
          expect(
            staysBounded(nucleus.cx + fromNumber(dcr, bits), nucleus.cy + fromNumber(dci, bits), bits, iterations)
          ).toBe(true);
        }
      }
      expect(inside).toBeGreaterThan(10);
    });
  }
});
