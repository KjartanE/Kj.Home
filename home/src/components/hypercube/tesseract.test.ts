import { describe, expect, test } from "bun:test";
import { bandLevels, harmonicNudges, smooth, soundTurn } from "./sound";
import { CORNERS, EDGES, edgeStyle, nearness, OPENING, place, SQUARE, turnBy, turnCorners } from "./tesseract";

describe("the tesseract", () => {
  test("has 16 corners and 32 edges, each joining corners that differ in one coordinate", () => {
    expect(CORNERS).toHaveLength(16);
    expect(EDGES).toHaveLength(32);
    for (const [i, j] of EDGES) {
      const differing = CORNERS[i].filter((value, axis) => value !== CORNERS[j][axis]);
      expect(differing).toHaveLength(1);
    }
  });

  test("turning keeps every edge two long", () => {
    const turned = turnCorners(OPENING);
    for (const [i, j] of EDGES) {
      let squared = 0;
      for (let axis = 0; axis < 4; axis++) squared += (turned[i * 4 + axis] - turned[j * 4 + axis]) ** 2;
      expect(Math.sqrt(squared)).toBeCloseTo(2, 12);
    }
  });

  test("square on, the cube at w = 1 is drawn larger round the one at w = -1, centred", () => {
    const placed = place(turnCorners(SQUARE), 100, 0, 0);
    const outer = placed.filter((corner) => corner.w > 0);
    const inner = placed.filter((corner) => corner.w < 0);
    const reach = (corners: typeof placed) => Math.max(...corners.map((corner) => Math.abs(corner.x)));
    expect(reach(outer)).toBeGreaterThan(reach(inner) * 2);
    expect(placed.reduce((sum, corner) => sum + corner.x, 0)).toBeCloseTo(0, 9);
  });

  test("a turn in XW swaps x and w a quarter turn on", () => {
    const turned = turnCorners(turnBy(SQUARE, { XW: Math.PI / 2 }));
    // Corner 1 is (1, -1, -1, -1): its x goes to w.
    expect(turned[4 + 3]).toBeCloseTo(1, 12);
    expect(turned[4 + 0]).toBeCloseTo(1, 12);
  });
});

describe("weight by depth", () => {
  test("nearer in the fourth dimension is heavier, darker and solid; the far end dashed", () => {
    const far = edgeStyle(nearness(-1.2));
    const near = edgeStyle(nearness(1.2));
    expect(near.width).toBeGreaterThan(far.width);
    expect(near.alpha).toBe(1);
    expect([near.dashed, far.dashed]).toEqual([false, true]);
  });
});

describe("sound", () => {
  const sampleRate = 48000;
  const spectrum = (bins: Record<number, number>) => {
    const data = new Uint8Array(1024);
    for (const [bin, level] of Object.entries(bins)) data[Number(bin)] = level;
    return data;
  };

  test("a low note lights the bass band alone", () => {
    // 23.4 Hz a bin: bin 4 is 94 Hz.
    const levels = bandLevels(spectrum({ 4: 255, 5: 255, 6: 255 }), sampleRate);
    expect(levels[0]).toBeGreaterThan(0);
    expect(levels.slice(1).every((level) => level === 0)).toBe(true);
  });

  test("smoothing reaches a steady level and doesn't depend on the frame rate", () => {
    const fast = Array.from({ length: 120 }).reduce<number[]>(
      (levels) => smooth(levels, [1, 0, 0, 0, 0, 0], 1 / 120),
      []
    );
    const slow = Array.from({ length: 30 }).reduce<number[]>(
      (levels) => smooth(levels, [1, 0, 0, 0, 0, 0], 1 / 30),
      []
    );
    expect(fast[0]).toBeCloseTo(slow[0], 9);
    expect(fast[0]).toBeGreaterThan(0.99);
  });

  test("harmonics of a loud note nudge the planes; silence nudges none", () => {
    expect(harmonicNudges(spectrum({}))).toEqual([1, 1, 1, 1, 1, 1]);
    const nudges = harmonicNudges(spectrum({ 20: 200, 40: 120, 60: 100 }));
    expect(nudges[0]).toBeGreaterThan(1);
    expect(nudges[1]).toBeGreaterThan(1);
    expect(nudges[2]).toBe(1);
  });

  test("a full level turns its plane 1.2 radians a second at speed 1", () => {
    expect(soundTurn([1, 0, 0, 0, 0, 0], [1, 1, 1, 1, 1, 1], 1).XY).toBeCloseTo(1.2, 12);
  });
});
