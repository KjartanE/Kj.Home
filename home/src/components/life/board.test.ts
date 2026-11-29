import { describe, expect, test } from "bun:test";
import { CELL_SIZES, DEFAULT_CELL_SIZE, heavyRuleNear, nearestCellSize } from "./board";

describe("pinning the board to the Paper", () => {
  test("in the frame at 1440 × 900 it is the Stage's centre, a heavy crossing", () => {
    // The frame's inside starts at (313, 25) on the page and is 1103 × 815; its centre pixel is (551, 407).
    expect(heavyRuleNear(313, 1103)).toBe(551);
    expect(heavyRuleNear(25, 815)).toBe(407);
  });

  test("anywhere else it is the heavy rule nearest the middle", () => {
    for (let start = 0; start < 60; start += 7) {
      for (let length = 100; length < 1200; length += 37) {
        const pin = heavyRuleNear(start, length);
        expect((start + pin) % 24).toBe(0);
        expect(Math.abs(pin - Math.floor(length / 2))).toBeLessThanOrEqual(12);
      }
    }
  });
});

describe("cell sizes", () => {
  test("every size puts each cell edge on a light rule, or each light rule on a cell edge", () => {
    for (const size of CELL_SIZES) expect(size % 8 === 0 || 8 % size === 0).toBe(true);
  });

  test("sizes from a light square up put each heavy rule on a cell edge too", () => {
    for (const size of CELL_SIZES.filter((size) => size >= 8)) expect(24 % size).toBe(0);
  });

  test("anything else snaps to the nearest size by ratio", () => {
    expect(nearestCellSize(8)).toBe(8);
    expect(nearestCellSize(10)).toBe(8);
    expect(nearestCellSize(60)).toBe(24);
    expect(nearestCellSize(3)).toBe(4);
    expect(nearestCellSize(0.5)).toBe(1);
    expect(nearestCellSize(Number.NaN)).toBe(DEFAULT_CELL_SIZE);
    expect(nearestCellSize(-4)).toBe(DEFAULT_CELL_SIZE);
  });
});
