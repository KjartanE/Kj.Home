import { describe, expect, test } from "bun:test";
import { CONSTRUCTION, INK, sheetOf, statesAt } from "./appearance";
import { Brush } from "./brush";

const sheet = sheetOf(7);
const brush = new Brush(sheet);
const tileCount = sheet.tileStarts[7];

function centreOf(tile: number): [number, number] {
  const n = sheet.tileGeneration[tile];
  const local = tile - sheet.tileStarts[n - 1];
  return [sheet.tiles[n - 1].centres[local * 2], sheet.tiles[n - 1].centres[local * 2 + 1]];
}

/** The first rhomb of generation `n` in ink near the centre of the patch. */
function inkTileOf(states: Uint8Array, n: number): number {
  for (let tile = sheet.tileStarts[n - 1]; tile < sheet.tileStarts[n]; tile++) {
    const [x, y] = centreOf(tile);
    if (states[tile] === INK && Math.hypot(x, y) < 40) return tile;
  }
  throw new Error(`no generation ${n} rhomb in ink near the centre`);
}

describe("a stroke of the hand", () => {
  const base = 5;

  test("makes the rhomb under the pointer finer", () => {
    const offsets = new Int8Array(tileCount);
    const states = statesAt(sheet, offsets, base);
    const tile = inkTileOf(states, base);
    const [x, y] = centreOf(tile);

    const stroke = brush.begin(offsets, base, "finer", states);
    expect(brush.drawTo(stroke, offsets, x, y)).toBe(true);

    expect(statesAt(sheet, offsets, base)[tile]).toBe(CONSTRUCTION);
  });

  test("making it coarser inks its parent instead", () => {
    const offsets = new Int8Array(tileCount);
    const states = statesAt(sheet, offsets, base);
    const tile = inkTileOf(states, base);
    const [x, y] = centreOf(tile);
    const local = tile - sheet.tileStarts[base - 1];
    const parent = sheet.tileStarts[base - 2] + sheet.tiles[base - 1].parents[local * 2];

    brush.drawTo(brush.begin(offsets, base, "coarser", states), offsets, x, y);

    expect(statesAt(sheet, offsets, base)[parent]).toBe(INK);
  });

  test("goes only one generation, however often it passes over a place", () => {
    const offsets = new Int8Array(tileCount);
    const stroke = brush.begin(offsets, base, "finer", statesAt(sheet, offsets, base));
    for (let pass = 0; pass < 4; pass++) {
      brush.drawTo(stroke, offsets, -30, -10);
      brush.drawTo(stroke, offsets, 30, 10);
    }
    expect(Math.max(...offsets)).toBe(1);

    // The next stroke goes one further.
    const next = brush.begin(offsets, base, "finer", statesAt(sheet, offsets, base));
    brush.drawTo(next, offsets, 0, 0);
    expect(Math.max(...offsets)).toBe(2);
  });

  test("never goes past the finest generation or the first", () => {
    const finest = new Int8Array(tileCount);
    brush.drawTo(brush.begin(finest, 7, "finer", statesAt(sheet, finest, 7)), finest, 0, 0);
    expect(finest.every((offset) => offset === 0)).toBe(true);

    const first = new Int8Array(tileCount);
    brush.drawTo(brush.begin(first, 1, "coarser", statesAt(sheet, first, 1)), first, 0, 0);
    expect(first.every((offset) => offset === 0)).toBe(true);
  });

  test("still shows on a place made finer than the base can now reach", () => {
    // Two generations finer at 5 iterations, then 7: the place is at 7 either way.
    const offsets = new Int8Array(tileCount).fill(2);
    const states = statesAt(sheet, offsets, 7);
    brush.drawTo(brush.begin(offsets, 7, "coarser", states), offsets, 0, 0);

    const after = statesAt(sheet, offsets, 7);
    let coarser = 0;
    for (let tile = sheet.tileStarts[5]; tile < sheet.tileStarts[6]; tile++) if (after[tile] === INK) coarser++;
    expect(coarser).toBeGreaterThan(0);
  });

  test("covers all the way along a fast drag", () => {
    const offsets = new Int8Array(tileCount);
    const states = statesAt(sheet, offsets, base);
    const stroke = brush.begin(offsets, base, "finer", states);
    brush.drawTo(stroke, offsets, -60, 0);
    brush.drawTo(stroke, offsets, 60, 0);

    for (let tile = sheet.tileStarts[base - 1]; tile < sheet.tileStarts[base]; tile++) {
      const [x, y] = centreOf(tile);
      if (Math.abs(x) < 55 && Math.abs(y) < 0.5 * sheet.generations[base - 1].step) expect(offsets[tile]).toBe(1);
    }
  });

  test("reaches about one rhomb: its side to make it finer, its parent's to make it coarser", () => {
    const offsets = new Int8Array(tileCount);
    const states = statesAt(sheet, offsets, base);
    const [x, y] = centreOf(inkTileOf(states, base));
    const side = sheet.generations[base - 1].step;

    expect(brush.reachAt(states, x, y, "finer")).toBeCloseTo(side, 9);
    expect(brush.reachAt(states, x, y, "coarser")).toBeCloseTo(sheet.generations[base - 2].step, 6);
    expect(brush.reachAt(states, 500, 500, "finer")).toBeNull();
  });
});
