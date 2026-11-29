import { describe, expect, test } from "bun:test";
import {
  closedRotations,
  closingRotations,
  drawnRotations,
  formatRotations,
  formatSymmetry,
  symmetry
} from "./harmonics";
import { sampleCurve } from "./math";
import { DEFAULT_PARAMS, patternOf, type Pattern } from "./types";

/** A pattern from the first arms' speeds (and radii), the rest off, no drift. */
function arms(speeds: number[], changes: Partial<Pattern> = {}): Pattern {
  const radii = [300, 180, 90, 45];
  const p: Pattern = { ...patternOf(DEFAULT_PARAMS), arm3Enabled: speeds.length > 2, arm4Enabled: speeds.length > 3 };
  const keys = [
    ["arm1Speed", "arm1Radius"],
    ["arm2Speed", "arm2Radius"],
    ["arm3Speed", "arm3Radius"],
    ["arm4Speed", "arm4Radius"]
  ] as const;
  speeds.forEach((speed, index) => {
    p[keys[index][0]] = speed;
    p[keys[index][1]] = radii[index];
  });
  return { ...p, ...changes };
}

/** The largest distance between the curve turned by `turn` radians and the nearest point of the original. */
function misfit(p: Pattern, turn: number): number {
  // Fine enough that a point between two samples is well under a unit from either.
  const xy = sampleCurve(p, 1, 20000);
  let worst = 0;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  for (let i = 0; i < xy.length; i += 800) {
    const x = xy[i] * cos - xy[i + 1] * sin;
    const y = xy[i] * sin + xy[i + 1] * cos;
    let nearest = Infinity;
    for (let j = 0; j < xy.length; j += 2) nearest = Math.min(nearest, Math.hypot(xy[j] - x, xy[j + 1] - y));
    worst = Math.max(worst, nearest);
  }
  return worst;
}

describe("symmetry", () => {
  test("is the number of turns that map the curve onto itself", () => {
    expect(symmetry(arms([1, -5, 13]))).toBe(6);
    expect(symmetry(arms([1, -3]))).toBe(4);
    expect(symmetry(arms([1, 6]))).toBe(5);
    expect(symmetry(arms([1, -1]))).toBe(2);
    expect(symmetry(arms([2, 5]))).toBe(3);
  });

  test("speeds with a common factor draw the same curve more than once, with its own symmetry", () => {
    // 2 · −4 is 1 · −2 drawn twice: 3-fold, not the 6 the speeds' difference alone would say.
    expect(symmetry(arms([2, -4]))).toBe(3);
    expect(symmetry(arms([3, 9]))).toBe(2);
  });

  test("agrees with the drawing: turned by 1/n it lands on itself, and by less it doesn't", () => {
    for (const speeds of [
      [1, -5, 13],
      [2, -4],
      [1, 6],
      [2, 5, -7]
    ]) {
      const p = arms(speeds);
      const n = symmetry(p);
      expect(misfit(p, (2 * Math.PI) / n)).toBeLessThan(2);
      if (n > 1) expect(misfit(p, (2 * Math.PI) / (2 * n))).toBeGreaterThan(5);
    }
  });

  test("arms all at one speed add up to a circle", () => {
    expect(symmetry(arms([4, 4]))).toBe(0);
    expect(formatSymmetry(0)).toBe("circle");
    expect(formatSymmetry(1)).toBe("none");
    expect(formatSymmetry(6)).toBe("6-fold");
  });

  test("only counts the arms that are on", () => {
    expect(symmetry({ ...arms([1, -5, 13]), arm3Enabled: false })).toBe(6);
    expect(symmetry({ ...arms([1, -5, 14]) })).toBe(1);
  });
});

describe("closingRotations", () => {
  test("whole-number speeds close in one rotation, or a fraction when they share a factor", () => {
    expect(closingRotations(arms([1, -5, 13]))).toBe(1);
    expect(closingRotations(arms([2, -4]))).toBe(0.5);
    expect(closingRotations(arms([3, 9, -6]))).toBeCloseTo(1 / 3);
  });

  test("a phase drift closes once it has turned every arm a whole number of times", () => {
    expect(closingRotations(arms([1, -5, 13], { phaseOffset: 5 }))).toBe(72);
    expect(closingRotations(arms([1, -5], { phaseOffset: 60 }))).toBe(6);
    expect(closingRotations(arms([1, -5, 13], { phaseOffset: 0.5 }))).toBe(720);
    expect(closingRotations(arms([1, -5, 13], { phaseOffset: -5 }))).toBe(72);
  });

  test("and the drawing agrees: the pen is back at its start then, and not a rotation before", () => {
    const p = arms([1, -5, 13], { phaseOffset: 5 });
    const xy = sampleCurve(p, 72, 200);
    const end = xy.length - 2;
    expect(Math.hypot(xy[end] - xy[0], xy[end + 1] - xy[1])).toBeLessThan(1e-6);
    const before = sampleCurve(p, 71, 200);
    const last = before.length - 2;
    expect(Math.hypot(before[last] - xy[0], before[last + 1] - xy[1])).toBeGreaterThan(1);
  });

  test("radial or scale drift spirals, and never closes", () => {
    expect(closingRotations(arms([1, -5], { radialOffset: 2 }))).toBeNull();
    expect(closingRotations(arms([1, -5], { scaleOffset: 0.01 }))).toBeNull();
  });
});

describe("drawnRotations", () => {
  test("stops where the curve closes, so it is never drawn over itself", () => {
    expect(drawnRotations(arms([1, -5, 13], { rotations: 30 }))).toBe(1);
    expect(drawnRotations(arms([2, -4], { rotations: 3 }))).toBe(0.5);
    expect(drawnRotations(arms([1, -5, 13], { phaseOffset: 5, rotations: 100 }))).toBe(72);
  });

  test("draws as many as asked while the curve is still open, or spiralling", () => {
    expect(drawnRotations(arms([1, -5, 13], { phaseOffset: 5, rotations: 12 }))).toBe(12);
    expect(drawnRotations(arms([1, -5], { radialOffset: 2, rotations: 40 }))).toBe(40);
  });

  test("closedRotations is the whole number of rotations that draws the curve closed", () => {
    expect(closedRotations(arms([1, -5, 13], { phaseOffset: 5 }))).toBe(72);
    expect(closedRotations(arms([2, -4]))).toBe(1);
    expect(closedRotations(arms([1, -5], { radialOffset: 2 }))).toBeNull();
  });
});

describe("formatRotations", () => {
  test("names whole numbers and fractions", () => {
    expect(formatRotations(1)).toBe("1 rotation");
    expect(formatRotations(72)).toBe("72 rotations");
    expect(formatRotations(0.5)).toBe("1/2 rotation");
    expect(formatRotations(3600 / 35)).toBe("720/7 rotations");
  });
});
