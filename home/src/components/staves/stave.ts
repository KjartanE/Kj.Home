import type { Box } from "@/lib/gcode";
import { FORMS, type FormName, type SymmetryName } from "./forms";
import { paletteFor, type Complexity, type Palette } from "./grammar";
import { scriptFor } from "./parts";
import { Pen, type Circle } from "./pen";
import { randomFor } from "./random";

/*
 * A stave from its number. Huld (ÍB 383 4to) numbers its thirty staves I to XXX; these go on from XXXI. The number
 * seeds every choice the settings leave free, so a number always draws the same stave. Sizes are in stave units: a
 * stave is about 240 across, centred on 0, 0.
 */

export const FIRST_NUMBER = 31;
/** The last number Roman numerals write without a bar over them. */
export const LAST_NUMBER = 3999;

export type { FormName, SymmetryName };
export type { Complexity };

export const FORM_NAMES: readonly FormName[] = ["wheel", "hall", "frame", "spine", "lattice"];
export const SYMMETRY_NAMES: readonly SymmetryName[] = ["mirror", "rotational", "positional"];

/** Clean lines, or a hand's: each line nudged sideways by slow noise. */
export type LookName = "drafted" | "drawn";
export const LOOK_NAMES: readonly LookName[] = ["drafted", "drawn"];

/** "by number": the setting is the number's to decide. */
export const FROM_NUMBER = "by number";

export interface StaveChoice {
  number: number;
  form: FormName | typeof FROM_NUMBER;
  symmetry: SymmetryName | typeof FROM_NUMBER;
  complexity: Complexity;
  writing: boolean;
  look: LookName;
}

export interface StaveDrawing {
  /** Polylines as flat x, y pairs. */
  lines: Float64Array[];
  rings: Circle[];
  box: Box;
  form: FormName;
  symmetry: SymmetryName;
  palette: Palette;
}

export function isForm(value: unknown): value is FormName {
  return FORM_NAMES.includes(value as FormName);
}

export function isSymmetry(value: unknown): value is SymmetryName {
  return SYMMETRY_NAMES.includes(value as SymmetryName);
}

export function isLook(value: unknown): value is LookName {
  return LOOK_NAMES.includes(value as LookName);
}

/** The stave `choice` names, drawn. */
export function drawStave(choice: StaveChoice): StaveDrawing {
  const { number, complexity, writing } = choice;
  const random = randomFor("stave", number);
  const form: FormName = isForm(choice.form)
    ? choice.form
    : random.weighted([
        ["wheel", 3.2],
        ["hall", 2.2],
        ["frame", 1.8],
        ["spine", 1.4],
        ["lattice", 0.8]
      ]);
  const symmetry: SymmetryName = isSymmetry(choice.symmetry)
    ? choice.symmetry
    : random.weighted([
        ["mirror", 3],
        ["rotational", 1.6],
        ["positional", 2]
      ]);
  const palette = paletteFor(randomFor("palette", number, complexity), complexity);
  const pen = new Pen();
  FORMS[form](pen, randomFor("form", number, form, symmetry, complexity), {
    seed: `${number}:${form}:${symmetry}:${complexity}`,
    complexity,
    symmetry,
    palette,
    writing,
    script: scriptFor(randomFor("script", number))
  });
  const drawn = { lines: pen.lines, rings: pen.rings };
  const { lines, rings } = choice.look === "drawn" ? byHand(drawn, number) : drawn;
  const flat = lines.map((line) => Float64Array.from(line));
  return { lines: flat, rings, box: boxOf(flat, rings), form, symmetry, palette };
}

/** The smallest box around every line and ring. */
export function boxOf(lines: readonly ArrayLike<number>[], rings: readonly Circle[]): Box {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const line of lines)
    for (let i = 0; i < line.length; i += 2) {
      minX = Math.min(minX, line[i]);
      maxX = Math.max(maxX, line[i]);
      minY = Math.min(minY, line[i + 1]);
      maxY = Math.max(maxY, line[i + 1]);
    }
  for (const { x, y, r } of rings) {
    minX = Math.min(minX, x - r);
    maxX = Math.max(maxX, x + r);
    minY = Math.min(minY, y - r);
    maxY = Math.max(maxY, y + r);
  }
  return Number.isFinite(minX) ? { minX, minY, maxX, maxY } : { minX: 0, minY: 0, maxX: 0, maxY: 0 };
}

/** How far a hand's line strays either side of where it means to go, in stave units. */
const WOBBLE = 0.55;

/**
 * The drawing as a hand would draw it: every line resampled every 3 units and nudged sideways by two slow waves, and
 * every ring likewise, so a ring becomes a line too.
 */
function byHand(
  drawing: { lines: number[][]; rings: Circle[] },
  number: number
): { lines: number[][]; rings: Circle[] } {
  const noise = (...keys: (string | number)[]) => {
    const random = randomFor("hand", number, ...keys);
    const k1 = random.range(0, 99),
      k2 = random.range(0, 99),
      f1 = random.range(0.07, 0.12),
      f2 = random.range(0.025, 0.04);
    return (d: number) => WOBBLE * (0.62 * Math.sin(d * f1 + k1) + 0.38 * Math.sin(d * f2 + k2));
  };
  const lines = drawing.lines.map((line, index) => {
    const wave = noise("line", index);
    const out: number[] = [];
    let walked = 0;
    for (let i = 0; i + 3 < line.length; i += 2) {
      const ax = line[i],
        ay = line[i + 1],
        bx = line[i + 2],
        by = line[i + 3];
      const length = Math.hypot(bx - ax, by - ay);
      if (length < 1e-9) continue;
      const nx = -(by - ay) / length,
        ny = (bx - ax) / length;
      const steps = Math.max(1, Math.ceil(length / 3));
      for (let k = out.length === 0 ? 0 : 1; k <= steps; k++) {
        const t = k / steps,
          w = wave(walked + length * t);
        out.push(ax + (bx - ax) * t + nx * w, ay + (by - ay) * t + ny * w);
      }
      walked += length;
    }
    return out.length >= 4 ? out : line;
  });
  drawing.rings.forEach(({ x, y, r }, index) => {
    const wave = noise("ring", index);
    const steps = Math.max(16, Math.ceil(r * 1.6));
    const out: number[] = [];
    for (let k = 0; k <= steps; k++) {
      const angle = (2 * Math.PI * k) / steps,
        rr = r + wave(angle * r) * 0.6;
      out.push(x + rr * Math.cos(angle), y + rr * Math.sin(angle));
    }
    lines.push(out);
  });
  return { lines, rings: [] };
}

const ROMAN: readonly (readonly [number, string])[] = [
  [1000, "M"],
  [900, "CM"],
  [500, "D"],
  [400, "CD"],
  [100, "C"],
  [90, "XC"],
  [50, "L"],
  [40, "XL"],
  [10, "X"],
  [9, "IX"],
  [5, "V"],
  [4, "IV"],
  [1, "I"]
];

/** `number` in Roman numerals, as Huld numbers its staves. */
export function roman(number: number): string {
  let left = Math.round(number);
  let out = "";
  for (const [value, letters] of ROMAN)
    while (left >= value) {
      out += letters;
      left -= value;
    }
  return out;
}

/** A stave's number typed as Roman numerals or digits, or null if it is neither. */
export function readStaveNumber(text: string): number | null {
  const typed = text
    .trim()
    .toUpperCase()
    .replace(/^NO\.?\s*/, "");
  if (/^\d+$/.test(typed)) return Number(typed);
  if (!/^[MDCLXVI]+$/.test(typed)) return null;
  const values: Record<string, number> = { M: 1000, D: 500, C: 100, L: 50, X: 10, V: 5, I: 1 };
  let total = 0;
  for (let i = 0; i < typed.length; i++) {
    const value = values[typed[i]];
    const next = i + 1 < typed.length ? values[typed[i + 1]] : 0;
    total += value < next ? -value : value;
  }
  // Only numerals written the usual way: IIII or VX read as nothing.
  return roman(total) === typed ? total : null;
}

/**
 * Four staves from `choice`'s number on, ruled into cells as Huld's stave pages are: two by two on a wide Stage, one
 * above another on a tall one. Each is fitted to its cell; the cells' rules are drawn too.
 */
export function drawPage(choice: StaveChoice, across: boolean): StaveDrawing & { cells: CellPlace[] } {
  const cell = 300;
  const cols = across ? 2 : 1;
  const rows = across ? 2 : 4;
  const lines: Float64Array[] = [];
  const rings: Circle[] = [];
  const cells: CellPlace[] = [];
  let first: StaveDrawing | null = null;
  for (let i = 0; i < 4; i++) {
    const number = Math.min(LAST_NUMBER, choice.number + i);
    const stave = drawStave({ ...choice, number });
    first ??= stave;
    const { box } = stave;
    const scale = Math.min((cell * 0.8) / (box.maxX - box.minX || 1), (cell * 0.72) / (box.maxY - box.minY || 1));
    const cx = (i % cols) * cell + cell / 2,
      cy = Math.floor(i / cols) * cell + cell / 2 + cell * 0.04;
    const ox = cx - ((box.minX + box.maxX) / 2) * scale,
      oy = cy - ((box.minY + box.maxY) / 2) * scale;
    for (const line of stave.lines) {
      const moved = new Float64Array(line.length);
      for (let k = 0; k < line.length; k += 2) {
        moved[k] = line[k] * scale + ox;
        moved[k + 1] = line[k + 1] * scale + oy;
      }
      lines.push(moved);
    }
    for (const ring of stave.rings) rings.push({ x: ring.x * scale + ox, y: ring.y * scale + oy, r: ring.r * scale });
    cells.push({ number, x: (i % cols) * cell, y: Math.floor(i / cols) * cell, size: cell });
  }
  // The cells' rules: the outer frame and the lines between.
  const W = cols * cell,
    H = rows * cell;
  lines.push(Float64Array.from([0, 0, W, 0, W, H, 0, H, 0, 0]));
  for (let c = 1; c < cols; c++) lines.push(Float64Array.from([c * cell, 0, c * cell, H]));
  for (let r = 1; r < rows; r++) lines.push(Float64Array.from([0, r * cell, W, r * cell]));
  const drawn = first as StaveDrawing;
  return {
    lines,
    rings,
    box: { minX: 0, minY: 0, maxX: W, maxY: H },
    form: drawn.form,
    symmetry: drawn.symmetry,
    palette: drawn.palette,
    cells
  };
}

/** Where a page's cell is, in the page's units, and the stave in it. */
export interface CellPlace {
  number: number;
  x: number;
  y: number;
  size: number;
}
