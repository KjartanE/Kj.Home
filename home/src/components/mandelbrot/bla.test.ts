import { describe, expect, test } from "bun:test";
import { NO_RADIUS, buildBla } from "./bla";
import { fromNumber } from "./fixed";
import { drain, orbitSteps } from "./reference";

const BITS = 192;

function seahorseOrbit(length: number) {
  return drain(orbitSteps(fromNumber(-0.743643887037151, BITS), fromNumber(0.13182590420533, BITS), BITS, length));
}

const value = (re: number, im: number, e: number) => [re * 2 ** e, im * 2 ** e];

describe("bivariate linear approximation", () => {
  test("levels hold floor((length − 2) / 2^l) entries each", () => {
    const orbit = seahorseOrbit(1001);
    const table = buildBla(orbit.z, orbit.length, -40);
    expect(table.levels).toBe(9);
    for (let l = 1; l <= table.levels; l++) expect(table.count[l]).toBe(Math.floor(999 / 2 ** l));
    expect(table.start[2]).toBe(table.count[1]);
  });

  test("a merged entry is the composition of its single steps", () => {
    const orbit = seahorseOrbit(1001);
    const table = buildBla(orbit.z, orbit.length, -40);
    for (const [l, j] of [
      [1, 0],
      [3, 2],
      [5, 7]
    ]) {
      // Compose z ← 2Z_m·z + c over m = 1 + j·2^l … (j+1)·2^l: z_end = A·z_start + B·c.
      let [ar, ai, br, bi] = [1, 0, 0, 0];
      for (let m = 1 + j * 2 ** l; m <= (j + 1) * 2 ** l; m++) {
        const [zr, zi] = value(orbit.z[m * 3], orbit.z[m * 3 + 1], orbit.z[m * 3 + 2]);
        [ar, ai] = [2 * (zr * ar - zi * ai), 2 * (zr * ai + zi * ar)];
        [br, bi] = [2 * (zr * br - zi * bi) + 1, 2 * (zr * bi + zi * br)];
      }
      const o = (table.start[l] + j) * 4;
      const [tar, tai] = value(table.a[o], table.a[o + 1], table.a[o + 2]);
      const [tbr, tbi] = value(table.b[o], table.b[o + 1], table.b[o + 2]);
      const scaleA = Math.hypot(ar, ai);
      const scaleB = Math.hypot(br, bi);
      expect(Math.hypot(tar - ar, tai - ai) / scaleA).toBeLessThan(1e-6);
      expect(Math.hypot(tbr - br, tbi - bi) / scaleB).toBeLessThan(1e-6);
    }
  });

  test("radii shrink as blocks grow, and a wider image shrinks them further", () => {
    const orbit = seahorseOrbit(1001);
    const narrow = buildBla(orbit.z, orbit.length, -60);
    const wide = buildBla(orbit.z, orbit.length, -30);
    for (let l = 2; l <= narrow.levels; l++) {
      for (let j = 0; j < narrow.count[l]; j++) {
        const parent = narrow.a[(narrow.start[l] + j) * 4 + 3];
        const firstChild = narrow.a[(narrow.start[l - 1] + 2 * j) * 4 + 3];
        expect(parent).toBeLessThanOrEqual(firstChild);
      }
    }
    expect(wide.maxLog2RAll).toBeLessThanOrEqual(narrow.maxLog2RAll);
  });

  test("the whole-set view's reference (c = 0, Z ≡ 0) builds a table with no usable radius and no NaN", () => {
    const orbit = drain(orbitSteps(0n, 0n, BITS, 513));
    const table = buildBla(orbit.z, orbit.length, 1);
    expect(table.levels).toBeGreaterThan(0);
    expect(table.maxLog2RAll).toBe(NO_RADIUS);
    expect([...table.a.subarray(0, table.entries * 4)].some(Number.isNaN)).toBe(false);
    expect([...table.b.subarray(0, table.entries * 4)].some(Number.isNaN)).toBe(false);
  });

  test("orbits too short for a single level get an empty table", () => {
    const orbit = drain(orbitSteps(fromNumber(1, BITS), 0n, BITS, 100));
    expect(orbit.length).toBe(4);
    expect(buildBla(orbit.z, orbit.length, -10).levels).toBe(1);
    const tiny = drain(orbitSteps(fromNumber(3, BITS), 0n, BITS, 100));
    expect(buildBla(tiny.z, tiny.length, -10).levels).toBe(0);
  });
});
