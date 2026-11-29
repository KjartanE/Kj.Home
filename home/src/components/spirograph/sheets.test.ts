import { describe, expect, test } from "bun:test";
import { catalogueLayout, variationsLayout } from "./sheets";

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
    const layout = variationsLayout(STAGE.width, STAGE.height, STAGE.pinX, STAGE.pinY);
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
      const { cell, cells } = variationsLayout(width, height, Math.floor(width / 2), Math.floor(height / 2));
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
    const layout = catalogueLayout(STAGE.width, STAGE.height, STAGE.pinX, STAGE.pinY, 7);
    expect(layout.cell).toBe(192);
    // Five across, two rows.
    expect(layout.cells[4].y).toBe(layout.cells[0].y);
    expect(layout.cells[5].y).toBe(layout.cells[0].y + 192);
    expect(layout.cells[0].x + 5 * 96).toBe(STAGE.pinX);
    expect(layout.cells[0].y + 192).toBe(STAGE.pinY);
    onRules(layout.cells, layout.cell);
  });

  test("more than fit start a heavy square down and scroll in whole rows", () => {
    const layout = catalogueLayout(STAGE.width, STAGE.height, STAGE.pinX, STAGE.pinY, 40);
    expect(layout.top).toBeGreaterThanOrEqual(24);
    expect(layout.top).toBeLessThan(48);
    expect(layout.height).toBe(layout.top + 8 * 192 + 24);
    onRules(layout.cells, layout.cell);
  });

  test("one entry is one centred cell; narrow screens still get two across", () => {
    const one = catalogueLayout(STAGE.width, STAGE.height, STAGE.pinX, STAGE.pinY, 1);
    expect(one.cells[0].x + one.cell / 2).toBe(STAGE.pinX);
    const narrow = catalogueLayout(366, 300, 183, 150, 6);
    expect(narrow.cell).toBe(144);
    expect(narrow.cells[1].y).toBe(narrow.cells[0].y);
    expect(narrow.cells[2].y).toBeGreaterThan(narrow.cells[0].y);
  });
});
