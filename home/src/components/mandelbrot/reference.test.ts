import { describe, expect, test } from "bun:test";
import { fromDD, fromNumber, toNumber } from "./fixed";
import { bitsForZoom, drain, nucleusSteps, orbitSteps, referenceSteps } from "./reference";

const BITS = 256;
const B = BigInt(BITS);

/** z_p(c) on the real axis, exactly. */
function realIterate(c: bigint, p: number): bigint {
  let z = 0n;
  for (let i = 0; i < p; i++) z = ((z * z) >> B) + c;
  return z;
}

describe("reference orbit", () => {
  test("c = 1 escapes at the third iteration: 0, 1, 2, 5", () => {
    const orbit = drain(orbitSteps(fromNumber(1, BITS), 0n, BITS, 100));
    expect(orbit.escaped).toBe(true);
    expect(orbit.length).toBe(4);
    expect(orbit.z[3 * 2] * 2 ** orbit.z[3 * 2 + 2]).toBe(2);
    expect(orbit.z[3 * 3] * 2 ** orbit.z[3 * 3 + 2]).toBe(5);
  });

  test("matches double precision while double precision still holds", () => {
    const cr = -0.743643887037151;
    const ci = 0.13182590420533;
    const orbit = drain(orbitSteps(fromNumber(cr, BITS), fromNumber(ci, BITS), BITS, 40));
    let zr = 0;
    let zi = 0;
    for (let n = 1; n < 30; n++) {
      [zr, zi] = [zr * zr - zi * zi + cr, 2 * zr * zi + ci];
      const k = n * 3;
      expect(orbit.z[k] * 2 ** orbit.z[k + 2]).toBeCloseTo(zr, 10);
      expect(orbit.z[k + 1] * 2 ** orbit.z[k + 2]).toBeCloseTo(zi, 10);
    }
  });

  test("an interior point runs the full length; its closest return to 0 is at a multiple of the period", () => {
    const orbit = drain(orbitSteps(fromNumber(-1.7549, BITS), 0n, BITS, 3000));
    expect(orbit.escaped).toBe(false);
    expect(orbit.length).toBe(3000);
    expect(orbit.atomPeriod % 3).toBe(0);
  });

  test("a reference found through a multiple of the period is cut back to the true period", () => {
    const ref = drain(
      referenceSteps({
        cx: fromNumber(-1.7549, BITS),
        cy: 0n,
        bits: BITS,
        zoomLog2: 14,
        budget: 3000,
        maxLength: 1 << 20
      })
    );
    expect(ref.kind).toBe("periodic");
    expect(ref.period).toBe(3);
    expect(ref.length).toBe(4);
  });

  test("Newton finds the real nuclei of periods 2, 3 and 4", () => {
    for (const [start, period] of [
      [-1.02, 2],
      [-1.7549, 3],
      [-1.3108, 4]
    ] as const) {
      const nucleus = drain(
        nucleusSteps(fromNumber(start, BITS), 0n, BITS, period, { viewLog2Radius: -4, maxSteps: 64 })
      );
      expect(nucleus).not.toBeNull();
      // z_p(nucleus) = 0, to well past the view's scale.
      const residual = realIterate(nucleus!.cx, period);
      expect(Math.abs(toNumber(residual, BITS))).toBeLessThan(2 ** -60);
      expect(nucleus!.cy).toBe(0n);
    }
  });

  test("the period-3 nucleus is the real root of c³ + 2c² + c + 1", () => {
    const n = drain(nucleusSteps(fromNumber(-1.75, BITS), 0n, BITS, 3, { viewLog2Radius: -4 }))!.cx;
    // The root to full precision, by Newton on the polynomial itself with its exact derivative.
    const one = 1n << B;
    let root = fromNumber(-1.75, BITS);
    for (let i = 0; i < 12; i++) {
      const r2 = (root * root) >> B;
      const f = ((r2 * root) >> B) + 2n * r2 + root + one;
      const df = 3n * r2 + 4n * root + one;
      root -= (f << B) / df;
    }
    expect(Math.abs(toNumber(n - root, BITS))).toBeLessThan(2 ** -66);
    expect(toNumber(n, BITS)).toBeCloseTo(-1.7548776662466927, 15);
  });

  test("Newton gives up rather than wander outside the view", () => {
    // Period 3 from far up the imaginary axis, with a tiny view: the nucleus is much more than four radii away.
    const result = drain(
      nucleusSteps(fromNumber(-1.7, BITS), fromNumber(0.05, BITS), BITS, 3, { viewLog2Radius: -30 })
    );
    expect(result).toBeNull();
  });

  test("a deep view near a minibrot gets that minibrot's nucleus as a periodic reference", () => {
    // The period-998 minibrot near the seahorse point at zoom 1.28e15.
    const bits = bitsForZoom(50.2);
    const cx = fromDD([-0.7436438870371589, 1.9729206737018573e-17], bits);
    const cy = fromDD([0.1318259042053123, 4.123825771614906e-18], bits);
    const ref = drain(referenceSteps({ cx, cy, bits, zoomLog2: 50.2, budget: 100912, maxLength: 1 << 20 }));
    expect(ref.kind).toBe("periodic");
    expect(ref.period).toBe(998);
    expect(ref.length).toBe(999);
    // The DD nucleus from the old code was right to about 1e-30.
    expect(Math.abs(toNumber(ref.cx - cx, bits))).toBeLessThan(1e-29);
    expect(Math.abs(toNumber(ref.cy - cy, bits))).toBeLessThan(1e-29);
    // Z_P returns to zero, far below the pixel scale (2^-60 or so here).
    const last = ref.z[998 * 3 + 2];
    expect(last).toBeLessThan(-100);
  });

  test("a shallow view uses its centre", () => {
    const ref = drain(
      referenceSteps({ cx: fromNumber(-0.5, 128), cy: 0n, bits: 128, zoomLog2: 2, budget: 600, maxLength: 1 << 20 })
    );
    expect(ref.kind).toBe("full");
    expect(ref.length).toBe(601);
    expect(ref.cx).toBe(fromNumber(-0.5, 128));
  });

  test("bits grow with zoom in 64-bit steps", () => {
    expect(bitsForZoom(0)).toBe(128);
    expect(bitsForZoom(93)).toBe(192);
    expect(bitsForZoom(1000)).toBe(1088);
  });
});
