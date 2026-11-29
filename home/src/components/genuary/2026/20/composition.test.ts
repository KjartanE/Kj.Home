import { describe, expect, test } from "bun:test";
import { calculatePoints, generateGCode, getAnimProgress, JANUARY, PRESETS } from "./composition";

const near = (a: { x: number; y: number }, x: number, y: number) => {
  expect(a.x).toBeCloseTo(x, 6);
  expect(a.y).toBeCloseTo(y, 6);
};

describe("Day 20's line", () => {
  test("January's three arms start the pen 570 out, and with whole speeds the line closes on itself", () => {
    const points = calculatePoints(JANUARY);
    expect(points).toHaveLength(10_001);
    near(points[0], 570, 0);
    near(points[points.length - 1], 570, 0);
  });

  test("each drift acts once per rotation: turned 90°, pushed out 10, grown by half", () => {
    const one = { ...JANUARY, rotations: 1 };
    near(calculatePoints({ ...one, phaseOffset: 90 }).at(-1)!, 0, 570);
    near(calculatePoints({ ...one, radialOffset: 10 }).at(-1)!, 580, 0);
    near(calculatePoints({ ...JANUARY, rotations: 2, scaleOffset: 0.5 }).at(-1)!, 1140, 0);
  });

  test("a preset lays its arms over the rest: the Classic Spirograph has two", () => {
    const classic = calculatePoints({ ...JANUARY, ...PRESETS["Classic Spirograph"] });
    expect(classic).toHaveLength(14_001);
    near(classic[0], 460, 0);
  });
});

describe("Day 20's loop", () => {
  test("it draws over the loop less its hold, then holds whole", () => {
    expect(getAnimProgress(JANUARY, 0.35)).toBeCloseTo(0.5, 9);
    expect(getAnimProgress(JANUARY, 0.7)).toBe(1);
    expect(getAnimProgress(JANUARY, 0.99)).toBe(1);
  });

  test("on Loop, January's hold falls back to the start", () => {
    expect(getAnimProgress({ ...JANUARY, animLoopMode: "Loop" }, 0.9)).toBe(0);
  });
});

describe("Day 20's G-code", () => {
  const { text, points } = generateGCode(JANUARY, new Date("2026-01-20T18:20:47Z"));
  const lines = text.split("\n");

  test("it heads the file with the pattern and the machine, as January did", () => {
    expect(lines.slice(0, 8)).toEqual([
      "; Spirograph G-Code",
      "; Generated: 2026-01-20T18:20:47.000Z",
      ";",
      "; Pattern Settings:",
      "; Arm 1: R=300, Speed=1",
      "; Arm 2: R=180, Speed=-5",
      "; Arm 3: R=90, Speed=13",
      "; Rotations: 10"
    ]);
    expect(lines).toContain("; Total Points: 2001 (from 10001)");
    expect(points).toBe(2001);
  });

  test("every move lies on the 200 mm bed, inside its 10 mm margin, and the pen ends up", () => {
    const moves = lines.flatMap((line) => {
      const match = /^G1 X(-?[\d.]+) Y(-?[\d.]+)$/.exec(line);
      return match ? [[Number(match[1]), Number(match[2])]] : [];
    });
    expect(moves).toHaveLength(2000);
    for (const [x, y] of moves) {
      expect(x).toBeGreaterThanOrEqual(10 - 1e-3);
      expect(x).toBeLessThanOrEqual(190 + 1e-3);
      expect(y).toBeGreaterThanOrEqual(10 - 1e-3);
      expect(y).toBeLessThanOrEqual(190 + 1e-3);
    }
    expect(lines).toContain("G1 Z3 F3000 ; Pen up");
  });
});
