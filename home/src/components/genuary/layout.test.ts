import { describe, expect, test } from "bun:test";
import { heavyRuleNear } from "@/lib/ruling";
import { coverLayout, livePlateBox, picturePlateBox } from "./layout";

/** The heavy rules at a 16px rem, as these screens are measured. */
const HEAVY = 24;

/**
 * The Stage's inside, where the sheet is laid, as measured in the frame: it starts at (313, 25) on the page, a pixel
 * inside the frame's heavy-rule sides, and is 48k − 1 across and down. The pin is the heavy crossing nearest its middle.
 */
function stage(width: number, height: number) {
  return {
    left: 313,
    top: 25,
    width,
    height,
    pinX: heavyRuleNear(313, width, HEAVY),
    pinY: heavyRuleNear(25, height, HEAVY)
  };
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
    const layout = coverLayout(s.width, s.height, s.pinX, s.pinY, 31, HEAVY);
    expect(layout.cell).toBe(144);
    expect(layout.scrolls).toBe(false);
    expect(layout.cells[6].y).toBe(layout.cells[0].y);
    expect(layout.cells[7].y).toBe(layout.cells[0].y + 144);
  });

  for (const [name, s] of Object.entries(SCREENS)) {
    test(`at ${name}, every cell edge is on a heavy rule, with a square of Paper around`, () => {
      const layout = coverLayout(s.width, s.height, s.pinX, s.pinY, 31, HEAVY);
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
    const layout = coverLayout(s.width, s.height, s.pinX, s.pinY, 31, HEAVY);
    const right = Math.max(...layout.cells.map((c) => c.x)) + layout.cell;
    expect(layout.cells[0].x + right).toBe(2 * s.pinX);
  });

  test("on a phone's Stage, 96px cells scroll in rows from a heavy rule a square down", () => {
    const layout = coverLayout(364, 430, heavyRuleNear(13, 364, HEAVY), heavyRuleNear(95, 430, HEAVY), 31, HEAVY);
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
      coverLayout(s.width, s.height, s.pinX, s.pinY, 31, HEAVY).cell
    ]);
    expect(Object.fromEntries(sizes)).toEqual({ "1440×900": 144, "1366×768": 120, "1280×800": 96, "1920×1080": 192 });
  });
});

describe("picturePlateBox", () => {
  test("a square still sits at its natural size, less a part pair, centred on the crossing, on the rules", () => {
    const s = SCREENS["1440×900"];
    const plate = picturePlateBox(s.width, s.height, s.pinX, s.pinY, 600, 600, HEAVY);
    expect([plate.width, plate.height]).toEqual([576, 576]);
    expect(plate.x + plate.width / 2).toBe(s.pinX);
    onRules(s, plate.x, plate.y, plate.width, plate.height);
  });

  test("a wide or tall picture keeps its shape to within a pair of heavy squares", () => {
    const s = SCREENS["1440×900"];
    expect(picturePlateBox(s.width, s.height, s.pinX, s.pinY, 600, 300, HEAVY)).toMatchObject({
      width: 576,
      height: 288
    });
    expect(picturePlateBox(s.width, s.height, s.pinX, s.pinY, 450, 600, HEAVY)).toMatchObject({
      width: 432,
      height: 576
    });
  });

  test("a picture bigger than the Stage shrinks to fit inside it with Paper around", () => {
    const s = SCREENS["1366×768"];
    const plate = picturePlateBox(s.width, s.height, s.pinX, s.pinY, 2048, 2048, HEAVY);
    expect(plate.height).toBeLessThanOrEqual(s.height - 47);
    expect(plate.height % 48).toBe(0);
    onRules(s, plate.x, plate.y, plate.width, plate.height);
  });
});

describe("livePlateBox", () => {
  test("a live Day's plate is as large as the Stage allows, less a heavy square of Paper, whatever size it was drawn at", () => {
    const s = SCREENS["1440×900"];
    // A 600px picture's plate here is 576px; a port isn't held to a size of its own.
    expect(livePlateBox(s.width, s.height, s.pinX, s.pinY, 2048, 2048, HEAVY)).toMatchObject({
      width: 768,
      height: 768
    });
    expect(livePlateBox(s.width, s.height, s.pinX, s.pinY, 300, 300, HEAVY)).toMatchObject({ width: 768, height: 768 });
  });

  test("it keeps the shape of the canvas the Day was drawn on", () => {
    const s = SCREENS["1440×900"];
    expect(livePlateBox(s.width, s.height, s.pinX, s.pinY, 1200, 600, HEAVY)).toMatchObject({
      width: 1056,
      height: 528
    });
  });

  for (const [name, side] of [
    ["1440×900", 768],
    ["1366×768", 672],
    ["1280×800", 672],
    ["1920×1080", 960]
  ] as const) {
    test(`at ${name}, a square canvas's plate is ${side}px, centred on the crossing, its sides on heavy rules`, () => {
      const s = SCREENS[name];
      const plate = livePlateBox(s.width, s.height, s.pinX, s.pinY, 2048, 2048, HEAVY);
      expect([plate.width, plate.height]).toEqual([side, side]);
      expect(plate.x + plate.width / 2).toBe(s.pinX);
      expect(plate.y + plate.height / 2).toBe(s.pinY);
      onRules(s, plate.x, plate.y, plate.width, plate.height);
    });
  }
});

/**
 * The Stage's inside in the frame of a window `windowWidth` by `windowHeight`, where a rem is `rem` pixels: a pixel
 * inside the frame, whose top and left sides are on the heavy rules a margin's square past the Rail's 12 squares and
 * the page's top, and which spans whole pairs of heavy squares. At 120% these all fall on fractions of a pixel.
 */
function frame(windowWidth: number, windowHeight: number, rem: number) {
  const heavy = 1.5 * rem;
  const pair = 2 * heavy;
  const left = 13 * heavy + 1;
  const top = heavy + 1;
  const width = Math.floor((windowWidth - 14 * heavy) / pair) * pair - 1;
  const height = (Math.floor(windowHeight / pair) - 1) * pair - 1;
  return {
    left,
    top,
    width,
    height,
    heavy,
    pinX: heavyRuleNear(left, width, heavy),
    pinY: heavyRuleNear(top, height, heavy)
  };
}

/** Every edge sits on a heavy rule of the page, to float precision. */
function onFractionalRules(s: ReturnType<typeof frame>, x: number, y: number, width: number, height: number) {
  for (const edge of [s.left + x, s.left + x + width, s.top + y, s.top + y + height]) {
    const squares = edge / s.heavy;
    expect(Math.abs(squares - Math.round(squares))).toBeLessThan(1e-6);
  }
}

describe("at 120%, where a heavy square is 28.8px", () => {
  test("the frame's numbers match the 100% screens above at a 16px rem", () => {
    const s = frame(1440, 900, 16);
    expect([s.left, s.top, s.width, s.height, s.pinX, s.pinY]).toEqual([313, 25, 1103, 815, 551, 407]);
  });

  for (const [width, height] of [
    [1280, 800],
    [1440, 900],
    [1920, 1080],
    [2560, 1440]
  ]) {
    const s = frame(width, height, 19.2);

    test(`at ${width}×${height}, the cover's cells are on heavy rules, centred on the crossing, with Paper around`, () => {
      const layout = coverLayout(s.width, s.height, s.pinX, s.pinY, 31, s.heavy);
      expect(layout.scrolls).toBe(false);
      const right = Math.max(...layout.cells.map((cell) => cell.x)) + layout.cell;
      expect(layout.cells[0].x + right).toBeCloseTo(2 * s.pinX, 9);
      for (const { x, y } of layout.cells) {
        onFractionalRules(s, x, y, layout.cell, layout.cell);
        expect(x).toBeGreaterThanOrEqual(s.heavy - 1 - 1e-9);
        expect(x + layout.cell).toBeLessThanOrEqual(s.width - s.heavy + 1 + 1e-9);
      }
    });

    test(`at ${width}×${height}, a square port's plate takes all but a heavy square of Paper, on heavy rules`, () => {
      const plate = livePlateBox(s.width, s.height, s.pinX, s.pinY, 2048, 2048, s.heavy);
      const pairs = Math.round((s.height + 1) / (2 * s.heavy)) - 1;
      expect(plate.height).toBeCloseTo(pairs * 2 * s.heavy, 9);
      expect(plate.x + plate.width / 2).toBeCloseTo(s.pinX, 9);
      expect(plate.y + plate.height / 2).toBeCloseTo(s.pinY, 9);
      onFractionalRules(s, plate.x, plate.y, plate.width, plate.height);
    });
  }

  test("a picture is drawn at 120% of its natural size, as a browser zoomed to 120% shows it", () => {
    const s = frame(1920, 1200, 19.2);
    const plate = picturePlateBox(s.width, s.height, s.pinX, s.pinY, 600, 600, s.heavy);
    expect(plate.width).toBeCloseTo(1.2 * 576, 9);
    onFractionalRules(s, plate.x, plate.y, plate.width, plate.height);
  });
});
