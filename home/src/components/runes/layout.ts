import { spell, type Alphabet, type Cell } from "./alphabets";

/*
 * Setting messages on a page, as Huld sets its alphabets: one glyph to a ruled cell. Sizes are in glyph units, a
 * glyph's cell being 8 wide and 12 tall; a page's origin is its top left.
 */

/** A column: a glyph's 8 units and a unit either side. */
export const CELL_WIDTH = 10;
/** A row: the glyph's 12 units, room under it for its key letter, and a gap. */
export const ROW_HEIGHT = 20;
/** Where a glyph's key letter sits, below the top of its row. */
const KEY_Y = 15.5;
/** The margin the compared rows' numbers stand in, in columns. */
const MARGIN_COLUMNS = 3;
/** The heading's band over the first row. */
const HEADING = 9;

export interface PlacedGlyph {
  /** Where the glyph's cell starts. */
  x: number;
  y: number;
  path: string;
}

/** Text on the page: a heading, a number in the margin, a key letter. */
export interface Lettering {
  x: number;
  y: number;
  text: string;
  /** Its height, in glyph units. */
  size: number;
  align: "left" | "center" | "right";
}

export interface Setting {
  glyphs: PlacedGlyph[];
  /** Where a letter the alphabet can't write stands: a dot on the line, as Huld marks an empty cell. */
  gaps: { x: number; y: number }[];
  lettering: Lettering[];
  width: number;
  height: number;
}

function heading(alphabet: Alphabet): string {
  return `No. ${alphabet.no} ${alphabet.name} · Huld p. ${alphabet.page}`;
}

/** `cells` broken into rows of at most `columns`, between words where a word fits. */
function wrap(cells: readonly Cell[], columns: number): Cell[][] {
  const words: Cell[][] = [];
  let word: Cell[] = [];
  for (const cell of cells) {
    if (cell.kind === "space") {
      if (word.length > 0) words.push(word);
      word = [];
    } else word.push(cell);
  }
  if (word.length > 0) words.push(word);
  const rows: Cell[][] = [];
  let row: Cell[] = [];
  for (const each of words) {
    let rest = each;
    if (row.length > 0 && row.length + 1 + rest.length <= columns) {
      row.push({ kind: "space" }, ...rest);
      continue;
    }
    if (row.length > 0) rows.push(row);
    row = [];
    // A word longer than a row is broken where the row ends.
    while (rest.length > columns) {
      rows.push(rest.slice(0, columns));
      rest = rest.slice(columns);
    }
    row = [...rest];
  }
  if (row.length > 0) rows.push(row);
  return rows;
}

function placeCells(
  alphabet: Alphabet,
  cells: readonly Cell[],
  x0: number,
  y: number,
  keys: boolean,
  setting: Setting
): void {
  cells.forEach((cell, i) => {
    const x = x0 + i * CELL_WIDTH + 1;
    if (cell.kind === "glyph") {
      setting.glyphs.push({ x, y, path: alphabet.glyphs[cell.key] });
      if (keys) setting.lettering.push({ x: x + 4, y: y + KEY_Y, text: cell.letter, size: 3.6, align: "center" });
    } else if (cell.kind === "missing") {
      setting.gaps.push({ x: x + 4, y: y + 11 });
      if (keys) setting.lettering.push({ x: x + 4, y: y + KEY_Y, text: cell.letter, size: 3.6, align: "center" });
    }
  });
}

/** `text` in `alphabet`, in rows of at most `columns` glyphs, under the alphabet's heading. */
export function setMessage(alphabet: Alphabet, text: string, columns: number, keys: boolean): Setting {
  const rows = wrap(spell(alphabet, text), Math.max(1, columns));
  const setting: Setting = { glyphs: [], gaps: [], lettering: [], width: 0, height: 0 };
  setting.lettering.push({ x: 1, y: 3, text: heading(alphabet), size: 3.6, align: "left" });
  rows.forEach((row, r) => placeCells(alphabet, row, 0, HEADING + r * ROW_HEIGHT, keys, setting));
  setting.width = Math.max(1, ...rows.map((row) => row.length)) * CELL_WIDTH;
  setting.height = HEADING + Math.max(1, rows.length) * ROW_HEIGHT;
  return setting;
}

/** `text` in each of `alphabets`, a row each and cut to `columns`, numbered down the margin as Huld's tables are. */
export function setCompared(alphabets: readonly Alphabet[], text: string, columns: number, keys: boolean): Setting {
  const setting: Setting = { glyphs: [], gaps: [], lettering: [], width: 0, height: 0 };
  const room = Math.max(1, columns - MARGIN_COLUMNS);
  let widest = 0;
  alphabets.forEach((alphabet, r) => {
    const y = r * ROW_HEIGHT;
    const cells = spell(alphabet, text).slice(0, room);
    while (cells.length > 0 && cells[cells.length - 1].kind === "space") cells.pop();
    setting.lettering.push({
      x: MARGIN_COLUMNS * CELL_WIDTH - 3,
      y: y + 6,
      text: String(alphabet.no),
      size: 3.6,
      align: "right"
    });
    placeCells(alphabet, cells, MARGIN_COLUMNS * CELL_WIDTH, y, keys, setting);
    widest = Math.max(widest, cells.length);
  });
  setting.width = (MARGIN_COLUMNS + widest) * CELL_WIDTH;
  setting.height = alphabets.length * ROW_HEIGHT;
  return setting;
}

/**
 * Huld's own table: `keys` across the head, and under them each of `alphabets`' glyph for that letter, a row each,
 * numbered down the margin.
 */
export function setTable(alphabets: readonly Alphabet[], keys: readonly string[]): Setting {
  const setting: Setting = { glyphs: [], gaps: [], lettering: [], width: 0, height: 0 };
  const x0 = MARGIN_COLUMNS * CELL_WIDTH;
  keys.forEach((key, i) =>
    setting.lettering.push({ x: x0 + i * CELL_WIDTH + 5, y: 3, text: key, size: 3.6, align: "center" })
  );
  alphabets.forEach((alphabet, r) => {
    const y = HEADING + r * ROW_HEIGHT;
    setting.lettering.push({ x: x0 - 3, y: y + 6, text: String(alphabet.no), size: 3.6, align: "right" });
    const cells: Cell[] = keys.map((key) => {
      const [cell] = spell(alphabet, key[0]);
      return cell ?? { kind: "missing", letter: key[0] };
    });
    placeCells(alphabet, cells, x0, y, false, setting);
  });
  setting.width = (MARGIN_COLUMNS + keys.length) * CELL_WIDTH;
  setting.height = HEADING + alphabets.length * ROW_HEIGHT;
  return setting;
}
