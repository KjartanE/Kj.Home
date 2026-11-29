import { describe, expect, test } from "bun:test";
import { randomPattern, seededRandom, stepOverZero, variations, type Variation } from "./explore";
import { symmetry } from "./harmonics";
import { DEFAULT_PARAMS, PARAM_RANGES, patternOf, type Pattern } from "./types";

const START = patternOf(DEFAULT_PARAMS); // arms 1 · −5 · 13, one rotation

/** Each cell's single changed setting and which way it went. */
function steps(cells: (Variation | null)[], from: Pattern) {
  return cells.map((cell) => {
    if (!cell) return null;
    const [key, value] = Object.entries(cell.changes)[0] as [keyof Pattern, number];
    return { key, up: value > (from[key] as number) };
  });
}

describe("variations", () => {
  test("eight cells, each one step on one setting, opposite cells opposite steps of the same one", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const cells = variations(START, seed);
      expect(cells).toHaveLength(8);
      const moved = steps(cells, START);
      for (const [a, b] of [
        [1, 6],
        [4, 3],
        [2, 5],
        [0, 7]
      ]) {
        expect(moved[a]?.key).toBe(moved[b]?.key);
        expect(moved[a]?.up).toBe(true);
        expect(moved[b]?.up).toBe(false);
      }
      for (const cell of cells) expect(Object.keys(cell!.changes)).toHaveLength(1);
    }
  });

  test("speeds come first: up and down, and right and left, turn two of them", () => {
    const moved = steps(variations(START, 7), START);
    expect(moved[1]?.key).toMatch(/Speed$/);
    expect(moved[4]?.key).toMatch(/Speed$/);
  });

  test("the same seed puts the same knob in the same cell after taking a step, so a cell keeps walking one way", () => {
    let pattern = START;
    const first = variations(pattern, 3)[1]!;
    const key = Object.keys(first.changes)[0] as keyof Pattern;
    const values: number[] = [];
    for (let walk = 0; walk < 3; walk++) {
      const cell = variations(pattern, 3)[1]!;
      expect(Object.keys(cell.changes)[0]).toBe(key);
      pattern = { ...pattern, ...cell.changes };
      values.push(pattern[key] as number);
    }
    expect(values[1]).toBeGreaterThan(values[0]);
    expect(values[2]).toBeGreaterThan(values[1]);
  });

  test("a different seed can pick other knobs", () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 30; seed++) {
      for (const cell of variations(START, seed)) seen.add(Object.keys(cell!.changes)[0]);
    }
    // 3 speeds, 3 radii and arm 3's phase.
    expect(seen.size).toBe(7);
  });

  test("speeds step over 0, radii by about an eighth, phases by 15°", () => {
    const p: Pattern = { ...START, arm3Enabled: false };
    const all = Array.from({ length: 20 }, (_, seed) => variations(p, seed + 1)).flat();
    const arm1Down = all.find((cell) => cell?.changes.arm1Speed !== undefined && cell.changes.arm1Speed < 1);
    expect(arm1Down?.changes.arm1Speed).toBe(-1);
    expect(arm1Down?.label).toBe("arm 1 speed −1");
    const radiusUp = all.find((cell) => (cell?.changes.arm2Radius ?? 0) > 180);
    expect(radiusUp?.changes.arm2Radius).toBe(202);
    const withPhase = variations(START, 1)
      .concat(variations(START, 2), variations(START, 3), variations(START, 4))
      .find((cell) => cell?.changes.arm3Phase !== undefined);
    expect(Math.abs((withPhase!.changes.arm3Phase! * 180) / Math.PI)).toBeCloseTo(15);
  });

  test("the first two arms' phases are never offered (they only turn the drawing), drift only past one rotation", () => {
    for (let seed = 1; seed <= 30; seed++) {
      for (const cell of variations(START, seed)) {
        expect(Object.keys(cell!.changes)[0]).not.toMatch(/^arm[12]Phase$|Offset$/);
      }
    }
    const drifting = { ...START, rotations: 12 };
    const keys = new Set(
      Array.from({ length: 30 }, (_, seed) => variations(drifting, seed + 1))
        .flat()
        .map((cell) => Object.keys(cell!.changes)[0])
    );
    expect(keys.has("phaseOffset")).toBe(true);
    expect(keys.has("radialOffset")).toBe(true);
  });

  test("with four knobs or fewer, more takes bigger steps: 2, then 3, then 1 again", () => {
    const two: Pattern = { ...START, arm3Enabled: false };
    const arm2 = (round: number) =>
      variations(two, 5, round)
        .map((cell) => cell?.changes.arm2Speed)
        .filter((speed) => speed !== undefined)
        .sort((a, b) => a! - b!);
    expect(arm2(0)).toEqual([-6, -4]);
    expect(arm2(1)).toEqual([-7, -3]);
    expect(arm2(2)).toEqual([-8, -2]);
    expect(arm2(3)).toEqual([-6, -4]);
  });

  test("with more knobs than four, more picks others", () => {
    const keys = (round: number) => variations(START, 5, round).map((cell) => Object.keys(cell!.changes)[0]);
    const rounds = [0, 1, 2, 3, 4, 5].map((round) => keys(round).join());
    expect(new Set(rounds).size).toBeGreaterThan(1);
  });

  test("speeds step over 0 by whole numbers", () => {
    expect(stepOverZero(1, -1)).toBe(-1);
    expect(stepOverZero(-1, 1)).toBe(1);
    expect(stepOverZero(2, -2)).toBe(-1);
    expect(stepOverZero(-5, 3)).toBe(-2);
    expect(stepOverZero(0, -2)).toBe(-2);
    expect(stepOverZero(13, 1)).toBe(14);
  });

  test("a step out of range leaves its cell empty", () => {
    const p: Pattern = { ...START, arm1Radius: PARAM_RANGES.arm1Radius.max, arm3Enabled: false };
    const all = Array.from({ length: 20 }, (_, seed) => variations(p, seed + 1)).flat();
    expect(all.some((cell) => cell === null)).toBe(true);
    expect(all.every((cell) => cell === null || (cell.changes.arm1Radius ?? 0) <= 600)).toBe(true);
  });
});

describe("randomPattern", () => {
  test("closed, symmetric, each arm faster than the last, radii shrinking", () => {
    const random = seededRandom(42);
    for (let i = 0; i < 200; i++) {
      const p = randomPattern(random);
      expect(symmetry(p)).toBeGreaterThanOrEqual(3);
      expect([p.radialOffset, p.phaseOffset, p.scaleOffset, p.rotations]).toEqual([0, 0, 0, 1]);
      const speeds = [p.arm1Speed, p.arm2Speed, ...(p.arm3Enabled ? [p.arm3Speed] : [])];
      const radii = [p.arm1Radius, p.arm2Radius, ...(p.arm3Enabled ? [p.arm3Radius] : [])];
      for (let k = 1; k < speeds.length; k++) {
        expect(Math.abs(speeds[k])).toBeGreaterThan(Math.abs(speeds[k - 1]));
        expect(radii[k]).toBeLessThan(radii[k - 1]);
      }
      if (p.arm4Enabled) expect(p.arm3Enabled).toBe(true);
    }
  });

  test("the same seed gives the same pattern", () => {
    expect(randomPattern(seededRandom(9))).toEqual(randomPattern(seededRandom(9)));
  });
});
