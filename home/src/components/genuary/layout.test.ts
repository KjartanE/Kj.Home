import { describe, expect, test } from "bun:test";
import { heavyRuleNear } from "@/lib/ruling";
import { coverLayout, livePlateBox, picturePlateBox } from "./layout";

/**
 * The Stage's inside, where the sheet is laid, as measured in the frame: it starts at (313, 25) on the page, a pixel
 * inside the frame's heavy-rule sides, and is 48k − 1 across and down. The pin is the heavy crossing nearest its middle.
 */
function stage(width: number, height: number) {
  return { left: 313, top: 25, width, height, pinX: heavyRuleNear(313, width), pinY: heavyRuleNear(25, height) };
}

const SCREENS = {
  "1440×900": stage(1103, 815),
  "1366×768": stage(1007, 719),
  "1280×800": stage(911, 719),
  "1920×1080": stage(1583, 1007)
};

/** Every edge sits on a heavy rule of the page. */
function onRules(stageBox: ReturnType<typeof stage>, x: number, y: number, width: number, height: number) {
  for (const edge of [stageBox.left + x, stageBox.left + x + width]) expect(edge % 24).toBe(0);
  for (const edge of [stageBox.top + y, stageBox.top + y + height]) expect(edge % 24).toBe(0);
}

describe("coverLayout", () => {
  test("all 31 days fit on a 1440×900 Stage in 144px cells, seven across", () => {
    const s = SCREENS["1440×900"];
    const layout = coverLayout(s.width, s.height, s.pinX, s.pinY, 31);
    expect(layout.cell).toBe(144);
    expect(layout.scrolls).toBe(false);
    expect(layout.cells[6].y).toBe(layout.cells[0].y);
    expect(layout.cells[7].y).toBe(layout.cells[0].y + 144);
  });

  for (const [name, s] of Object.entries(SCREENS)) {
    test(`at ${name}, every cell edge is on a heavy rule, with a square of Paper around`, () => {
      const layout = coverLayout(s.width, s.height, s.pinX, s.pinY, 31);
      expect(layout.scrolls).toBe(false);
      for (const { x, y } of layout.cells) {
        onRules(s, x, y, layout.cell, layout.cell);
        expect(x).toBeGreaterThanOrEqual(23);
        expect(y).toBeGreaterThanOrEqual(23);
        expect(x + layout.cell).toBeLessThanOrEqual(s.width - 23);
        expect(y + layout.cell).toBeLessThanOrEqual(s.height - 23);
      }
    });
  }

  test("the grid is centred on the pin", () => {
    const s = SCREENS["1366×768"];
    const layout = coverLayout(s.width, s.height, s.pinX, s.pinY, 31);
    const right = Math.max(...layout.cells.map((c) => c.x)) + layout.cell;
    expect(layout.cells[0].x + right).toBe(2 * s.pinX);
  });

  test("on a phone's Stage, 96px cells scroll in rows from a heavy rule a square down", () => {
    const layout = coverLayout(364, 430, heavyRuleNear(13, 364), heavyRuleNear(95, 430), 31);
    expect(layout.scrolls).toBe(true);
    expect(layout.cell).toBe(96);
    expect(layout.top).toBeGreaterThanOrEqual(24);
    expect(layout.top).toBeLessThan(48);
    const columns = layout.cells.filter((cell) => cell.y === layout.top).length;
    expect(layout.height).toBe(layout.top + Math.ceil(31 / columns) * 96 + 24);
  });

  test("bigger screens get bigger cells", () => {
    const sizes = Object.entries(SCREENS).map(([name, s]) => [
      name,
      coverLayout(s.width, s.height, s.pinX, s.pinY, 31).cell
    ]);
    expect(Object.fromEntries(sizes)).toEqual({ "1440×900": 144, "1366×768": 120, "1280×800": 96, "1920×1080": 192 });
  });
});

describe("picturePlateBox", () => {
  test("a square still sits at its natural size, less a part pair, centred on the crossing, on the rules", () => {
    const s = SCREENS["1440×900"];
    const plate = picturePlateBox(s.width, s.height, s.pinX, s.pinY, 600, 600);
    expect([plate.width, plate.height]).toEqual([576, 576]);
    expect(plate.x + plate.width / 2).toBe(s.pinX);
    onRules(s, plate.x, plate.y, plate.width, plate.height);
  });

  test("a wide or tall picture keeps its shape to within a pair of heavy squares", () => {
    const s = SCREENS["1440×900"];
    expect(picturePlateBox(s.width, s.height, s.pinX, s.pinY, 600, 300)).toMatchObject({ width: 576, height: 288 });
    expect(picturePlateBox(s.width, s.height, s.pinX, s.pinY, 450, 600)).toMatchObject({ width: 432, height: 576 });
  });

  test("a picture bigger than the Stage shrinks to fit inside it with Paper around", () => {
    const s = SCREENS["1366×768"];
    const plate = picturePlateBox(s.width, s.height, s.pinX, s.pinY, 2048, 2048);
    expect(plate.height).toBeLessThanOrEqual(s.height - 47);
    expect(plate.height % 48).toBe(0);
    onRules(s, plate.x, plate.y, plate.width, plate.height);
  });
});

describe("livePlateBox", () => {
  test("a live Day's plate is as large as the Stage allows, less a heavy square of Paper, whatever size it was drawn at", () => {
    const s = SCREENS["1440×900"];
    // A 600px picture's plate here is 576px; a port isn't held to a size of its own.
    expect(livePlateBox(s.width, s.height, s.pinX, s.pinY, 2048, 2048)).toMatchObject({ width: 768, height: 768 });
    expect(livePlateBox(s.width, s.height, s.pinX, s.pinY, 300, 300)).toMatchObject({ width: 768, height: 768 });
  });

  test("it keeps the shape of the canvas the Day was drawn on", () => {
    const s = SCREENS["1440×900"];
    expect(livePlateBox(s.width, s.height, s.pinX, s.pinY, 1200, 600)).toMatchObject({ width: 1056, height: 528 });
  });

  for (const [name, side] of [
    ["1440×900", 768],
    ["1366×768", 672],
    ["1280×800", 672],
    ["1920×1080", 960]
  ] as const) {
    test(`at ${name}, a square canvas's plate is ${side}px, centred on the crossing, its sides on heavy rules`, () => {
      const s = SCREENS[name];
      const plate = livePlateBox(s.width, s.height, s.pinX, s.pinY, 2048, 2048);
      expect([plate.width, plate.height]).toEqual([side, side]);
      expect(plate.x + plate.width / 2).toBe(s.pinX);
      expect(plate.y + plate.height / 2).toBe(s.pinY);
      onRules(s, plate.x, plate.y, plate.width, plate.height);
    });
  }
});
