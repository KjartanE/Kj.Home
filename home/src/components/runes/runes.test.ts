import { describe, expect, test } from "bun:test";
import { PLOTTER } from "@/lib/gcode";
import { ALPHABETS, FAMILIES, idOf, spell, type Alphabet } from "./alphabets";
import { CELL_WIDTH, setCompared, setMessage, setTable } from "./layout";
import { NOTES } from "./notes";
import { parsePenPath } from "./pen-path";
import { pageGCode, pagePolylines, pageSvg } from "./saves";

/** A small alphabet to test with: a stroke for each of its keys, and no þ, æ, c, x or z. */
const BOX: Alphabet = {
  no: 1,
  page: 1,
  name: "Test",
  family: "cipher",
  keys: ["a", "b", "d", "e", "h", "i", "k", "o", "r", "s", "t", "uv"],
  glyphs: Object.fromEntries(
    ["a", "b", "d", "e", "h", "i", "k", "o", "r", "s", "t", "uv"].map((key, i) => [key, `M0 0 L8 ${i}`])
  )
};

const letters = (cells: ReturnType<typeof spell>) =>
  cells
    .map((cell) => (cell.kind === "glyph" ? cell.letter : cell.kind === "space" ? " " : `[${cell.letter}]`))
    .join("");

describe("pen paths", () => {
  test("draw lines, curves, closed strokes, circles, ellipses and dots", () => {
    const box = parsePenPath("M0.5 3 H7.5 V11 H0.5 Z");
    expect(box.lines).toHaveLength(1);
    expect(Array.from(box.lines[0])).toEqual([0.5, 3, 7.5, 3, 7.5, 11, 0.5, 11, 0.5, 3]);
    const curve = parsePenPath("M0 0 Q4 0 4 4 C4 8 0 8 0 12");
    expect(curve.lines[0].length).toBe(2 + 12 * 2 + 12 * 2);
    expect(curve.lines[0].slice(-2)).toEqual(Float64Array.from([0, 12]));
    const marks = parsePenPath("O4 6 2 E4 6 3 2 D4 1");
    expect(marks.rings).toEqual([{ x: 4, y: 6, r: 2 }]);
    expect(marks.lines).toHaveLength(1);
    expect(marks.dots).toEqual([{ x: 4, y: 1 }]);
    // Pairs after M carry on as lines.
    expect(Array.from(parsePenPath("M0 0 8 0 8 12").lines[0])).toEqual([0, 0, 8, 0, 8, 12]);
  });

  test("refuse what isn't one", () => {
    expect(() => parsePenPath("L1 2")).toThrow();
    expect(() => parsePenPath("M1")).toThrow();
    expect(() => parsePenPath("M0 0 W3 4")).toThrow();
  });
});

describe("spelling", () => {
  test("lower-cases, folds accents and writes a lacking letter as another", () => {
    // þ → th, æ → ae, ð → d, z → s, x → ks, v → the u/v column, accents dropped.
    expect(letters(spell(BOX, "Þór ræðir"))).toBe("thor raedir");
    expect(spell(BOX, "Þ").map((cell) => (cell.kind === "glyph" ? cell.key : ""))).toEqual(["t", "h"]);
    expect(spell(BOX, "zax").map((cell) => (cell.kind === "glyph" ? cell.key : ""))).toEqual(["s", "a", "k", "s"]);
    expect(spell(BOX, "v")[0]).toEqual({ kind: "glyph", key: "uv", letter: "v" });
    expect(letters(spell(BOX, "Árós"))).toBe("aros");
  });

  test("marks what it can't write, leaves out what isn't a letter, and keeps one space between words", () => {
    expect(letters(spell(BOX, "  ég  fór, 1860!  "))).toBe("e[g] [f]or");
  });
});

describe("the page", () => {
  test("wraps a message between words, and breaks a word longer than a row", () => {
    const setting = setMessage(BOX, "the bird is here", 9, true);
    // "the bird" (8 cells) then "is here" (7 cells): two rows, one glyph per letter.
    expect(setting.glyphs).toHaveLength(13);
    const rows = new Set(setting.glyphs.map(({ y }) => y));
    expect(rows.size).toBe(2);
    expect(setting.width).toBe(8 * CELL_WIDTH);
    const long = setMessage(BOX, "abdehiktoabdehikt", 6, false);
    expect(new Set(long.glyphs.map(({ y }) => y)).size).toBe(3);
  });

  test("compares a message row by row, and sets Huld's table under its keys", () => {
    const compared = setCompared([BOX, BOX, BOX], "toast", 20, false);
    expect(compared.glyphs).toHaveLength(15);
    expect(compared.lettering.map(({ text }) => text)).toEqual(["1", "1", "1"]);
    const table = setTable([BOX, BOX], BOX.keys);
    expect(table.glyphs).toHaveLength(BOX.keys.length * 2);
    expect(table.lettering.slice(0, BOX.keys.length).map(({ text }) => text)).toEqual(BOX.keys);
  });
});

describe("the bank", () => {
  test("names every alphabet once by page and number, in the book's order", () => {
    const ids = ALPHABETS.map(idOf);
    expect(new Set(ids).size).toBe(ids.length);
    for (let i = 1; i < ALPHABETS.length; i++) {
      const [a, b] = [ALPHABETS[i - 1], ALPHABETS[i]];
      expect(a.page < b.page || (a.page === b.page && a.no < b.no)).toBe(true);
    }
  });

  test("has a family, keys and a glyph that parses for each key it writes", () => {
    expect(ALPHABETS.length).toBeGreaterThan(0);
    for (const alphabet of ALPHABETS) {
      expect(FAMILIES).toContain(alphabet.family);
      for (const [key, path] of Object.entries(alphabet.glyphs)) {
        expect(alphabet.keys).toContain(key);
        expect(() => parsePenPath(path)).not.toThrow();
      }
    }
  });
});

describe("the saves", () => {
  const setting = setMessage(BOX, "the bird", 20, true);

  test("plot every stroke, a dot as two rings", () => {
    const withDot: Alphabet = { ...BOX, glyphs: { ...BOX.glyphs, a: "M0 0 L8 12 D4 2 O4 6 1" } };
    const dotted = setMessage(withDot, "a", 4, false);
    expect(pagePolylines(dotted)).toHaveLength(1 + 1 + 2);
    expect(pagePolylines(setting)).toHaveLength(7);
  });

  test("write G-code in plain ASCII and an svg with the lettering in a layer of its own", () => {
    const text = pageGCode(setting, PLOTTER, ["Huld No. 137, Kistúrúnir, p. 30", "Writes: þór"]);
    expect(text).toMatch(/^; Letters and Runes G-Code/);
    expect(/^[\x09\x0a\x20-\x7e]*$/.test(text)).toBe(true);
    const svg = pageSvg(setting, "Letters and Runes");
    expect(svg).toContain('inkscape:label="1 glyphs"');
    expect(svg).toContain('inkscape:label="2 lettering"');
    expect(svg).toMatch(/width="200mm"|height="200mm"/);
  });
});

test("every Note fits in 90 characters", () => {
  for (const note of NOTES) expect(note.length).toBeLessThanOrEqual(90);
});
