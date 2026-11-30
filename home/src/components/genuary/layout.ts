import { wholeSquares } from "@/lib/ruling";

/*
 * Where a Genuary sheet puts things on the Stage. Everything is measured in heavy squares (`heavy` pixels apart) from
 * the heavy crossing nearest the Stage's centre (the pin), and centred on it, so every side drawn in ink falls on a
 * heavy rule. A side half a span from the pin lands on a rule when the span is whole pairs of heavy squares, or an
 * even number of whole heavy squares.
 */

/** Cover cells, largest first, in whole heavy squares: 12 (288px) down to 4 (96px). */
const CELL_SQUARES = [12, 11, 10, 9, 8, 7, 6, 5, 4];
const SMALLEST_CELL = 4;

/** At least a heavy square of Paper is left around, counting the frame's own pixel as the Stage frame does. */
function roomAround(heavy: number): number {
  return 2 * heavy - 1;
}

export interface Cell {
  x: number;
  y: number;
}

export interface CoverLayout {
  /** A cell's side, in CSS pixels. */
  cell: number;
  /** Each cell's top-left corner, in day order. */
  cells: Cell[];
  /** How tall the sheet is: more than the Stage when it scrolls, with a heavy square below the last row. */
  height: number;
  /** Where the first row starts: where a scrolled row comes to rest. */
  top: number;
  scrolls: boolean;
}

/** Whether `count` spans of `squares` heavy squares, centred on the pin, put both their ends on heavy rules. */
function centresOnRules(count: number, squares: number): boolean {
  return (count * squares) % 2 === 0;
}

function place(count: number, columns: number, cell: number, left: number, top: number): Cell[] {
  return Array.from({ length: count }, (_, index) => ({
    x: left + (index % columns) * cell,
    y: top + Math.floor(index / columns) * cell
  }));
}

/**
 * A cover sheet: `count` cells, as large as lets every one fit on the Stage with a heavy square of Paper around,
 * centred on the pin across and down. On a Stage too small for even 4-square cells, those run in rows from the first
 * heavy rule a square down, centred across, and the sheet scrolls.
 */
export function coverLayout(
  width: number,
  height: number,
  pinX: number,
  pinY: number,
  count: number,
  heavy: number
): CoverLayout {
  const room = roomAround(heavy);
  for (const squares of CELL_SQUARES) {
    const cell = squares * heavy;
    let columns = Math.min(count, wholeSquares(width - room, cell));
    if (columns < 1) continue;
    if (!centresOnRules(columns, squares)) columns -= 1;
    if (columns < 1) continue;
    let rows = Math.ceil(count / columns);
    // An odd number of rows of a single heavy square's odd multiple centres between rules: add an empty row.
    if (!centresOnRules(rows, squares)) rows += 1;
    if (rows * squares > wholeSquares(height - room, heavy)) continue;
    const left = pinX - ((columns * squares) / 2) * heavy;
    const top = pinY - ((rows * squares) / 2) * heavy;
    return { cell, cells: place(count, columns, cell, left, top), height, top, scrolls: false };
  }
  const cell = SMALLEST_CELL * heavy;
  let columns = Math.max(1, Math.min(count, wholeSquares(width - room, cell)));
  if (!centresOnRules(columns, SMALLEST_CELL)) columns = Math.max(1, columns - 1);
  const rows = Math.ceil(count / columns);
  const left = pinX - ((columns * SMALLEST_CELL) / 2) * heavy;
  const top = pinY - wholeSquares(pinY - heavy, heavy) * heavy;
  return {
    cell,
    cells: place(count, columns, cell, left, top),
    height: Math.max(height, top + rows * cell + heavy),
    top,
    scrolls: true
  };
}

export interface PlateBox {
  x: number;
  y: number;
  /** Between its inked sides: the plate is drawn 1px wider and taller, its right and bottom sides on these. */
  width: number;
  height: number;
}

/**
 * A plate of the shape `shapeWidth` by `shapeHeight`, scaled by no more than `largest`, fitted inside the Stage with a
 * heavy square of Paper around, each side then shrunk to whole pairs of heavy squares and centred on the pin.
 */
function fitPlate(
  width: number,
  height: number,
  pinX: number,
  pinY: number,
  shapeWidth: number,
  shapeHeight: number,
  largest: number,
  heavy: number
): PlateBox {
  const pair = 2 * heavy;
  const room = roomAround(heavy);
  const scale = Math.min(largest, (width - room) / shapeWidth, (height - room) / shapeHeight);
  const w = Math.max(1, wholeSquares(shapeWidth * scale, pair)) * pair;
  const h = Math.max(1, wholeSquares(shapeHeight * scale, pair)) * pair;
  return { x: pinX - w / 2, y: pinY - h / 2, width: w, height: h };
}

/**
 * A picture's plate: the picture's shape, no bigger than its natural size as the site draws it, fitted inside the Stage
 * with a heavy square of Paper around, each side then shrunk to whole pairs of heavy squares and centred on the pin.
 * The picture is fitted inside it, so a plate of another shape leaves a strip of Paper inside its rule. The site draws
 * a picture's pixel as it draws a pixel of its own measures, a 24th of a heavy square: 1.2 CSS pixels at 120%.
 */
export function picturePlateBox(
  width: number,
  height: number,
  pinX: number,
  pinY: number,
  pictureWidth: number,
  pictureHeight: number,
  heavy: number
): PlateBox {
  return fitPlate(width, height, pinX, pinY, pictureWidth, pictureHeight, heavy / 24, heavy);
}

/**
 * The plate a Day runs live on: the shape of the canvas it was drawn on in January (`Live.dimensions`), as large as the
 * Stage allows with a heavy square of Paper around, since its port draws afresh at any size. Its sides fall on heavy
 * rules as a picture's plate's do; the port fills it.
 */
export function livePlateBox(
  width: number,
  height: number,
  pinX: number,
  pinY: number,
  shapeWidth: number,
  shapeHeight: number,
  heavy: number
): PlateBox {
  return fitPlate(width, height, pinX, pinY, shapeWidth, shapeHeight, Infinity, heavy);
}
