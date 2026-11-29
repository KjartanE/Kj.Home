import { describe, expect, test } from "bun:test";
import { CANVAS_SIDE, composition, DEFAULTS, type Point, type Tile } from "./composition";

/** A tile's corners to a millionth, as January's drawing was recorded from its canvas-sketch code. */
function corners(tile: Tile): number[][] {
  return tile.points.map((point) => point.map((value) => Math.round(value * 1e6) / 1e6));
}

describe("Day 01's composition", () => {
  test("at January's settings it is January's drawing: 420 tiles, laid back to front", () => {
    const tiles = composition(DEFAULTS);
    expect(tiles).toHaveLength(420);
    // The first: the top cube's first glider, up and to the right, in the cube's own white.
    expect(corners(tiles[0])).toEqual([
      [1110.60254, 674],
      [1197.205081, 724],
      [1197.205081, 824],
      [1110.60254, 774]
    ]);
    expect(tiles[0].fill).toBe("#ffffff");
    // Its chain's twelfth glider has faded to black, past the canvas's right edge.
    expect(corners(tiles[22])).toEqual([
      [2063.230485, 1224],
      [2149.833025, 1274],
      [2149.833025, 1374],
      [2063.230485, 1324]
    ]);
    expect(tiles[22].fill).toBe("#000000");
    // The last: the bottom plus's last glider, a tenth of the way to black.
    expect(corners(tiles[419])).toEqual([
      [1024, 1799],
      [1024, 1749],
      [1067.30127, 1724],
      [1067.30127, 1774]
    ]);
    expect(tiles[419].fill).toBe("#e6e6e6");
  });

  test("gliders sets how many run in each chain from the small cubes and pluses, twice as many from the big cubes", () => {
    // With none, only the six cubes' three faces each and the two pluses, a rhombus and four gliders each.
    const bare = 2 * 3 + 4 * 3 + 2 * (1 + 4 * 2);
    expect(composition({ ...DEFAULTS, gliders: 0 })).toHaveLength(bare);
    // Each glider is two tiles: the big cubes' three chains of six, the small cubes' three of three, the pluses' four of three.
    expect(composition({ ...DEFAULTS, gliders: 3 })).toHaveLength(bare + 2 * (2 * 3 * 6) + 2 * (4 * 3 * 3 + 2 * 4 * 3));
  });

  test("in another colour it is the same tiles, in shades running from that colour down to black", () => {
    const white = composition(DEFAULTS);
    const orange = composition({ ...DEFAULTS, colour: "#ff6b35" });
    expect(orange.map((tile) => tile.points)).toEqual(white.map((tile) => tile.points));
    // The top cube's first glider is the colour itself; its twelfth has faded to black.
    expect(orange[0].fill).toBe("#ff6b35");
    expect(orange[22].fill).toBe("#000000");
    // The plus's gliders are a tenth of the way to black: 255, 107 and 53 times 0.9, rounded.
    expect(orange[419].fill).toBe("#e66030");
  });

  test("however many gliders, each chain still fades all the way", () => {
    const tiles = composition({ ...DEFAULTS, gliders: 3 });
    // The top cube's first chain: six gliders, white to black.
    expect(tiles[0].fill).toBe("#ffffff");
    expect(tiles[11].fill).toBe("#000000");
  });
});

describe("whatever the settings", () => {
  const drawings = [DEFAULTS, { colour: "#ff6b35", gliders: 0 }, { colour: "#3366ff", gliders: 12 }].map(composition);

  const distance = (p: Point, q: Point) => Math.hypot(p[0] - q[0], p[1] - q[1]);

  test("every tile is the one shape: a rhombus with 60° and 120° corners, its side 50, or 100 on the big cubes", () => {
    for (const tiles of drawings)
      for (const tile of tiles) {
        const [a, b, c, d] = tile.points;
        const side = distance(a, b);
        expect([50, 100]).toContain(Math.round(side * 1e6) / 1e6);
        for (const [p, q] of [
          [b, c],
          [c, d],
          [d, a]
        ])
          expect(distance(p, q)).toBeCloseTo(side, 9);
        // Corners of 60° and 120°: the diagonals are one side and √3 sides long.
        expect(distance(b, d)).toBeCloseTo(side, 9);
        expect(distance(a, c)).toBeCloseTo(side * Math.sqrt(3), 9);
      }
  });

  test("the drawing is mirror symmetric across and down the middle of the canvas", () => {
    const key = (tile: Tile, x: (value: number) => number, y: (value: number) => number) =>
      tile.points
        .map(([px, py]) => `${Math.round(x(px) * 1e6) / 1e6},${Math.round(y(py) * 1e6) / 1e6}`)
        .sort()
        .join(" ") + tile.fill;
    const same = (value: number) => value;
    const mirror = (value: number) => CANVAS_SIDE - value;
    for (const tiles of drawings) {
      const keys = new Set(tiles.map((tile) => key(tile, same, same)));
      for (const tile of tiles) {
        expect(keys.has(key(tile, mirror, same))).toBe(true);
        expect(keys.has(key(tile, same, mirror))).toBe(true);
      }
    }
  });
});
