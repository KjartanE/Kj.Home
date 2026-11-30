import { describe, expect, test } from "bun:test";
import { heavyRuleNear } from "@/lib/ruling";
import { catalogueLayout, variationsLayout } from "./sheets";

/** The heavy rules at a 16px rem, as the Stage below is measured. */
const HEAVY = 24;

/** In the frame at 1440 × 900 the Stage's inside starts at (313, 25) and is 1103 × 815, its centre crossing at (551, 407). */
const STAGE = { left: 313, top: 25, width: 1103, height: 815, pinX: 551, pinY: 407 };

/** Every cell edge is on a heavy rule of the page. */
function onRules(cells: { x: number; y: number }[], cell: number) {
  for (const { x, y } of cells) {
    for (const edge of [STAGE.left + x, STAGE.left + x + cell]) expect(edge % 24).toBe(0);
    for (const edge of [STAGE.top + y, STAGE.top + y + cell]) expect(edge % 24).toBe(0);
  }
}

describe("variationsLayout", () => {
  test("3 × 3 cells, the middle one centred on the Stage's centre crossing, every edge on a heavy rule", () => {
    const layout = variationsLayout(STAGE.width, STAGE.height, STAGE.pinX, STAGE.pinY, HEAVY);
    expect(layout.cell).toBe(240);
    expect(layout.cells).toHaveLength(9);
    const middle = layout.cells[4];
    expect(middle.x + layout.cell / 2).toBe(STAGE.pinX);
    expect(middle.y + layout.cell / 2).toBe(STAGE.pinY);
    onRules(layout.cells, layout.cell);
  });

  test("fits inside the Stage with a heavy square to spare, down to small screens", () => {
    for (const [width, height] of [
      [1103, 815],
      [700, 500],
      [366, 330],
      [200, 200]
    ]) {
      const { cell, cells } = variationsLayout(width, height, Math.floor(width / 2), Math.floor(height / 2), HEAVY);
      expect(cell % 48).toBe(0);
      if (width >= 200 && height >= 200) {
        expect(cells[0].x).toBeGreaterThanOrEqual(0);
        expect(cells[8].y + cell).toBeLessThanOrEqual(height);
      }
    }
  });
});

describe("catalogueLayout", () => {
  test("a few entries sit centred on the crossing, on the rules", () => {
    const layout = catalogueLayout(STAGE.width, STAGE.height, STAGE.pinX, STAGE.pinY, 7, HEAVY);
    expect(layout.cell).toBe(192);
    // Five across, two rows.
    expect(layout.cells[4].y).toBe(layout.cells[0].y);
    expect(layout.cells[5].y).toBe(layout.cells[0].y + 192);
    expect(layout.cells[0].x + 5 * 96).toBe(STAGE.pinX);
    expect(layout.cells[0].y + 192).toBe(STAGE.pinY);
    onRules(layout.cells, layout.cell);
  });

  test("more than fit start a heavy square down and scroll in whole rows", () => {
    const layout = catalogueLayout(STAGE.width, STAGE.height, STAGE.pinX, STAGE.pinY, 40, HEAVY);
    expect(layout.top).toBeGreaterThanOrEqual(24);
    expect(layout.top).toBeLessThan(48);
    expect(layout.height).toBe(layout.top + 8 * 192 + 24);
    onRules(layout.cells, layout.cell);
  });

  test("one entry is one centred cell; narrow screens still get two across", () => {
    const one = catalogueLayout(STAGE.width, STAGE.height, STAGE.pinX, STAGE.pinY, 1, HEAVY);
    expect(one.cells[0].x + one.cell / 2).toBe(STAGE.pinX);
    const narrow = catalogueLayout(366, 300, 183, 150, 6, HEAVY);
    expect(narrow.cell).toBe(144);
    expect(narrow.cells[1].y).toBe(narrow.cells[0].y);
    expect(narrow.cells[2].y).toBeGreaterThan(narrow.cells[0].y);
  });
});

describe("at 120%, where a heavy square is 28.8px", () => {
  // In the frame at 1920 × 1200 the Stage's inside starts a pixel past the heavy rules at (374.4, 28.8), 26 pairs of
  // heavy squares across and 19 down, less a pixel.
  const heavy = 28.8;
  const left = 13 * heavy + 1;
  const top = heavy + 1;
  const width = 26 * 2 * heavy - 1;
  const height = 19 * 2 * heavy - 1;
  const pinX = heavyRuleNear(left, width, heavy);
  const pinY = heavyRuleNear(top, height, heavy);

  /** Every cell edge is on a heavy rule of the page, to float precision. */
  function onRules(cells: { x: number; y: number }[], cell: number) {
    for (const { x, y } of cells) {
      for (const edge of [left + x, left + x + cell, top + y, top + y + cell]) {
        expect(Math.abs(edge / heavy - Math.round(edge / heavy))).toBeLessThan(1e-6);
      }
    }
  }

  test("the variations sit on the rules, the middle one centred on the crossing", () => {
    const layout = variationsLayout(width, height, pinX, pinY, heavy);
    expect(layout.cell).toBeCloseTo(10 * heavy, 9);
    expect(layout.cells[4].x + layout.cell / 2).toBeCloseTo(pinX, 9);
    onRules(layout.cells, layout.cell);
  });

  test("the catalogue sits on the rules, whether it fits or scrolls", () => {
    for (const count of [7, 40]) {
      const layout = catalogueLayout(width, height, pinX, pinY, count, heavy);
      expect(layout.cell).toBeCloseTo(8 * heavy, 9);
      onRules(layout.cells, layout.cell);
    }
  });
});
