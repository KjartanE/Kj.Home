import { describe, expect, test } from "bun:test";
import { createRandom } from "@/components/genuary/2026/lib/random";
import { blocksAt, GRID_SIZE, generateBlocks, LOOP } from "./composition";

describe("Day 14's blocks", () => {
  test("everything fits perfectly: every packing covers the 8 by 8 grid, each cell exactly once", () => {
    for (let seed = 0; seed < 50; seed++) {
      const cover = Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(0));
      for (const block of generateBlocks(createRandom(seed)))
        for (let dy = 0; dy < block.height; dy++)
          for (let dx = 0; dx < block.width; dx++) cover[block.y + dy][block.x + dx]++;
      expect(cover.flat().every((count) => count === 1)).toBe(true);
    }
  });

  test("each block slides in from the side of the grid nearest it", () => {
    for (const block of generateBlocks(createRandom(3))) {
      const dx = block.x + block.width / 2 - GRID_SIZE / 2;
      const dy = block.y + block.height / 2 - GRID_SIZE / 2;
      const side = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0;
      if (Math.abs(Math.abs(dx) - Math.abs(dy)) > 1e-9) expect(block.direction).toBe(side);
    }
  });

  test("a loop starts empty, is packed by 0.6 of the way through, and the next loop packs anew", () => {
    const offStage = (blocks: { x: number; y: number }[]) =>
      blocks.filter((b) => b.x < 0 || b.y < 0 || b.x >= 2048 || b.y >= 2048).length;
    expect(offStage(blocksAt(0, 1))).toBeGreaterThan(0);
    expect(offStage(blocksAt(0.62 * LOOP, 1))).toBe(0);
    expect(blocksAt(LOOP + 0.62 * LOOP, 1)).not.toEqual(blocksAt(0.62 * LOOP, 1));
  });
});
