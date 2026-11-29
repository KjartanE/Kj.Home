import { describe, expect, test } from "bun:test";
import { createRandom } from "@/components/genuary/2026/lib/random";
import {
  buildGrid,
  coverTiles,
  GRID_SIZE,
  mirrorTileX,
  mirrorTileY,
  PATTERNS,
  randomTiles,
  rotateTile,
  type Tile
} from "./composition";

/** What a tile draws, whatever order its parts are listed in. */
const shape = (tile: Tile) =>
  JSON.stringify({
    arcs: tile.arcs.map(([a, b]) => `${Math.min(a, b)}${Math.max(a, b)}`).sort(),
    dots: [...tile.dots].sort(),
    bar: tile.bar ?? null,
    cross: tile.cross ?? false
  });

describe("Day 19's grid", () => {
  test("16 by 16 tiles, each one of the fifteen patterns", () => {
    const grid = buildGrid(randomTiles(createRandom(19)), "none");
    expect(grid).toHaveLength(GRID_SIZE);
    for (const row of grid) {
      expect(row).toHaveLength(GRID_SIZE);
      for (const tile of row) expect(PATTERNS.map((p) => p.name)).toContain(tile.name);
    }
  });

  test("mirrored across, the right half is the left half reflected, tile by tile", () => {
    const grid = buildGrid(randomTiles(createRandom(19)), "mirror-x");
    for (let y = 0; y < GRID_SIZE; y++)
      for (let x = 0; x < GRID_SIZE / 2; x++) expect(grid[y][GRID_SIZE - 1 - x]).toEqual(mirrorTileX(grid[y][x]));
  });

  test("mirrored both ways, the bottom half reflects the top and the right the left", () => {
    const grid = buildGrid(randomTiles(createRandom(19)), "mirror-both");
    for (let y = 0; y < GRID_SIZE / 2; y++)
      for (let x = 0; x < GRID_SIZE; x++) expect(grid[GRID_SIZE - 1 - y][x]).toEqual(mirrorTileY(grid[y][x]));
    for (let y = 0; y < GRID_SIZE; y++)
      for (let x = 0; x < GRID_SIZE / 2; x++) expect(grid[y][GRID_SIZE - 1 - x]).toEqual(mirrorTileX(grid[y][x]));
  });

  test("turned 4-fold, a quarter turn about the centre carries every tile onto itself turned a quarter", () => {
    const grid = buildGrid(randomTiles(createRandom(19)), "4-fold");
    for (let y = 0; y < GRID_SIZE; y++)
      for (let x = 0; x < GRID_SIZE; x++)
        expect(shape(grid[x][GRID_SIZE - 1 - y])).toBe(shape(rotateTile(grid[y][x], 1)));
  });

  // The still was read back tile by tile with no notion of symmetry; that it mirrors both ways checks the reading.
  test("the cover's tiles, read from its still, mirror both ways", () => {
    const grid = buildGrid(coverTiles, "none");
    for (let y = 0; y < GRID_SIZE; y++)
      for (let x = 0; x < GRID_SIZE; x++) {
        expect(shape(grid[y][GRID_SIZE - 1 - x])).toBe(shape(mirrorTileX(grid[y][x])));
        expect(shape(grid[GRID_SIZE - 1 - y][x])).toBe(shape(mirrorTileY(grid[y][x])));
      }
  });
});
