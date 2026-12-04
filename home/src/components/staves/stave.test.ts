import { describe, expect, test } from "bun:test";
import type { Complexity } from "./grammar";
import { NOTES } from "./notes";
import {
  drawPage,
  drawStave,
  FIRST_NUMBER,
  FORM_NAMES,
  readStaveNumber,
  roman,
  type StaveChoice,
  type StaveDrawing,
  type SymmetryName
} from "./stave";

const choice = (overrides: Partial<StaveChoice>): StaveChoice => ({
  number: FIRST_NUMBER,
  form: "by number",
  symmetry: "by number",
  complexity: 3,
  writing: true,
  look: "drafted",
  ...overrides
});

const COMPLEXITIES: readonly Complexity[] = [1, 2, 3, 4, 5];

/** Every point the pen passes through, and every ring's centre. */
function points({ lines, rings }: StaveDrawing): [number, number][] {
  const out: [number, number][] = [];
  for (const line of lines) for (let i = 0; i < line.length; i += 2) out.push([line[i], line[i + 1]]);
  for (const { x, y } of rings) out.push([x, y]);
  return out;
}

/** True when every point has a partner at `image(point)`, to within a thousandth of a unit. */
function closedUnder(drawing: StaveDrawing, image: (x: number, y: number) => [number, number]): boolean {
  const key = (x: number, y: number) => `${Math.round(x * 1000)},${Math.round(y * 1000)}`;
  const seen = new Set(points(drawing).map(([x, y]) => key(x, y)));
  return points(drawing).every(([x, y]) => {
    const [ix, iy] = image(x, y);
    const kx = Math.round(ix * 1000),
      ky = Math.round(iy * 1000);
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) if (seen.has(`${kx + dx},${ky + dy}`)) return true;
    return false;
  });
}

describe("a stave", () => {
  test("is the same every time its number is drawn, and another number draws another", () => {
    const once = drawStave(choice({ number: 42 }));
    expect(drawStave(choice({ number: 42 }))).toEqual(once);
    expect(drawStave(choice({ number: 43 })).lines).not.toEqual(once.lines);
  });

  test("draws every form at every complexity, about 240 units across and centred", () => {
    for (const form of FORM_NAMES)
      for (const complexity of COMPLEXITIES)
        for (let number = 31; number < 41; number++) {
          const { lines, box } = drawStave(choice({ number, form, complexity }));
          expect(lines.length).toBeGreaterThan(3);
          expect(box.maxX - box.minX).toBeGreaterThan(120);
          expect(Math.max(-box.minX, box.maxX, -box.minY, box.maxY)).toBeLessThan(220);
        }
  });

  test("is its own mirror image under mirror symmetry, and its own half turn under rotational", () => {
    const cases: [SymmetryName, (x: number, y: number) => [number, number]][] = [
      ["mirror", (x, y) => [-x, y]],
      ["rotational", (x, y) => [-x, -y]]
    ];
    for (const [symmetry, image] of cases)
      for (const form of FORM_NAMES)
        for (const complexity of COMPLEXITIES)
          for (let number = 31; number < 37; number++) {
            // The writing spells nothing and isn't mirrored, so it is left out here.
            const drawing = drawStave(choice({ number, form, symmetry, complexity, writing: false }));
            if (!closedUnder(drawing, image)) throw new Error(`No. ${number}, ${form}, ${symmetry}, ${complexity}`);
          }
  });

  test("grows more parts with its complexity", () => {
    const parts = (complexity: Complexity) => {
      let sum = 0;
      for (let number = 31; number < 61; number++) {
        const { lines, rings } = drawStave(choice({ number, complexity }));
        sum += lines.length + rings.length;
      }
      return sum;
    };
    const counts = COMPLEXITIES.map(parts);
    for (let i = 1; i < counts.length; i++) expect(counts[i]).toBeGreaterThan(counts[i - 1]);
  });

  test("drawn by hand, wobbles the same way every time, its rings turned to lines", () => {
    const drawn = drawStave(choice({ number: 77, form: "wheel", look: "drawn" }));
    expect(drawn.rings).toHaveLength(0);
    expect(drawStave(choice({ number: 77, form: "wheel", look: "drawn" }))).toEqual(drawn);
    const drafted = drawStave(choice({ number: 77, form: "wheel" }));
    expect(drawn.form).toBe(drafted.form);
  });

  test("keeps its number's form and symmetry whatever its complexity", () => {
    const at = (complexity: Complexity) => drawStave(choice({ number: 99, complexity }));
    for (const complexity of COMPLEXITIES) {
      expect(at(complexity).form).toBe(at(3).form);
      expect(at(complexity).symmetry).toBe(at(3).symmetry);
    }
  });
});

describe("a page", () => {
  test("rules four staves from the number on into cells, two by two or one above another", () => {
    const across = drawPage(choice({ number: 40 }), true);
    expect(across.cells.map(({ number }) => number)).toEqual([40, 41, 42, 43]);
    expect(across.box).toEqual({ minX: 0, minY: 0, maxX: 600, maxY: 600 });
    const down = drawPage(choice({ number: 40 }), false);
    expect(down.box).toEqual({ minX: 0, minY: 0, maxX: 300, maxY: 1200 });
    // Every stave stays inside its own cell.
    for (const line of across.lines)
      for (let i = 0; i < line.length; i += 2) {
        expect(line[i]).toBeGreaterThanOrEqual(0);
        expect(line[i]).toBeLessThanOrEqual(600);
      }
  });
});

describe("numbers", () => {
  test("are written in Roman numerals, as Huld numbers its staves", () => {
    expect(roman(31)).toBe("XXXI");
    expect(roman(1849)).toBe("MDCCCXLIX");
    expect(roman(3999)).toBe("MMMCMXCIX");
  });

  test("read back from numerals or digits, but not from numerals written oddly", () => {
    expect(readStaveNumber("xlii")).toBe(42);
    expect(readStaveNumber("No. XLII")).toBe(42);
    expect(readStaveNumber(" 42 ")).toBe(42);
    expect(readStaveNumber("IIII")).toBeNull();
    expect(readStaveNumber("VX")).toBeNull();
    expect(readStaveNumber("stave")).toBeNull();
  });
});

test("every Note fits in 90 characters", () => {
  for (const note of NOTES) expect(note.length).toBeLessThanOrEqual(90);
});
