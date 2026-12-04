import { describe, expect, test } from "bun:test";
import { PLOTTER } from "@/lib/gcode";
import { placeOnStage } from "./paint";
import { asciiOnly, staveGCode, stavePolylines } from "./plot";
import { drawPage, drawStave, type StaveChoice } from "./stave";
import { staveSvg } from "./svg";

const CHOICE: StaveChoice = {
  number: 51,
  form: "hall",
  symmetry: "mirror",
  complexity: 3,
  writing: true,
  look: "drafted"
};
const HALL = drawStave(CHOICE);

describe("the saves", () => {
  test("plot every line and every ring", () => {
    expect(stavePolylines(HALL)).toHaveLength(HALL.lines.length + HALL.rings.length);
  });

  test("write G-code in plain ASCII", () => {
    const text = staveGCode(HALL, PLOTTER, ["Stave No. LI", "Form: hall, symmetry: mirror, complexity 3"]);
    expect(text).toMatch(/^; Stave Book G-Code/);
    expect(/^[\x09\x0a\x20-\x7e]*$/.test(text)).toBe(true);
    expect(asciiOnly("Talbyrðingur þjófastafir æ")).toBe("Talbyrdhingur thjofastafir ae");
  });

  test("write an svg 200 mm on its longer side, in one layer", () => {
    const svg = staveSvg(HALL, "Stave Book, No. LI");
    expect(svg).toContain('inkscape:label="1 stave"');
    expect(svg).toContain("<title>Stave Book, No. LI</title>");
    expect(svg).toMatch(/width="200mm"|height="200mm"/);
  });
});

describe("on the Stage", () => {
  const frame = { width: 1000, height: 700, pinX: 504, pinY: 345.6 };

  test("centres a stave on the pin, inside the margin", () => {
    const placed = placeOnStage(HALL, frame, 57.6, false);
    expect([placed.x, placed.y]).toEqual([504, 345.6]);
    const { box } = HALL;
    expect(placed.x + box.minX * placed.scale).toBeGreaterThanOrEqual(57.6 - 1e-9);
    expect(placed.x + box.maxX * placed.scale).toBeLessThanOrEqual(1000 - 57.6 + 1e-9);
    expect(placed.y + box.maxY * placed.scale).toBeLessThanOrEqual(700 - 57.6 + 1e-9);
  });

  test("fits a page inside the margin", () => {
    const page = drawPage(CHOICE, true);
    const placed = placeOnStage(page, frame, 57.6, true);
    expect(placed.y).toBeGreaterThanOrEqual(57.6 - 1e-9);
    expect(placed.y + page.box.maxY * placed.scale).toBeLessThanOrEqual(700 - 57.6 + 1e-9);
    expect(placed.x).toBeGreaterThanOrEqual(57.6 - 1e-9);
  });
});
