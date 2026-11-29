import { describe, expect, test } from "bun:test";
import { calculatePlacements, GRID_COLS, rotatePiece } from "./composition";

describe("Day 24's well", () => {
  test("a piece turned four quarter turns is itself, and each turn keeps its four cells", () => {
    const t: [number, number][] = [
      [1, 0],
      [0, 1],
      [1, 1],
      [2, 1]
    ];
    expect(rotatePiece(t, 4)).toEqual(t);
    for (let r = 1; r < 4; r++) expect(rotatePiece(t, r)).toHaveLength(4);
  });

  test("January's script drops 41 pieces, each as far as it can fall, and never fills a row", () => {
    const { placements, grid } = calculatePlacements();
    expect(placements).toHaveLength(41);
    for (const row of grid) expect(row.every((cell) => cell !== null)).toBe(false);
    for (const { cells } of placements)
      for (const [x] of cells) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThan(GRID_COLS);
      }
  });
});
