import { describe, expect, test } from "bun:test";
import { cameraDistance, createMergedEdgeGeometry } from "./composition";

describe("Day 12's boxes", () => {
  test("a grid of wireframe boxes, every one but the centre's, twelve edges each, in one geometry", () => {
    const geometry = createMergedEdgeGeometry(3, 0.1, 0.008);
    const positions = geometry.getAttribute("position");
    expect(positions.count).toBe((27 - 1) * 24);
    // The first box sits at the grid's corner; its first edge runs along x across it.
    expect(Array.from(positions.array.slice(0, 6)).map((v) => Math.round(v * 1e6) / 1e6)).toEqual([
      -0.104, -0.104, -0.104, -0.096, -0.104, -0.104
    ]);
    // No edge passes through the centre: that box is drawn on its own, in pink.
    for (let i = 0; i < positions.count; i++)
      expect(
        Math.max(Math.abs(positions.getX(i)), Math.abs(positions.getY(i)), Math.abs(positions.getZ(i)))
      ).toBeGreaterThan(0.005);
  });

  test("the camera closes in on the centre, fast at first, never quite arriving", () => {
    const start = 51 * 0.1 * 2;
    expect(cameraDistance(0)).toBeCloseTo(start, 9);
    expect(cameraDistance(5)).toBeCloseTo(start * Math.exp(-1), 9);
    expect(cameraDistance(1000)).toBeGreaterThanOrEqual(0);
  });
});
