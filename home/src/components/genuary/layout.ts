import { HEAVY_RULE } from "@/lib/ruling";

/*
 * Where a Genuary sheet puts things on the Stage. Everything is measured in heavy squares from the heavy crossing
 * nearest the Stage's centre (the pin), and centred on it, so every side drawn in ink falls on a heavy rule. A side
 * half a span from the pin lands on a rule when the span is whole pairs of heavy squares, or an even number of
 * whole heavy squares.
 */

/** At least a heavy square of Paper is left around, counting the frame's own pixel as the Stage frame does. */
const ROOM = 2 * HEAVY_RULE - 1;
const SMALLEST_CELL = 96;
/**
 * Cover cells, largest first, whole heavy squares from 288px down to 96px. A list rather than a loop that steps by
 * HEAVY_RULE: Turbopack's dev build (Next 16.4) leaves an imported name in a for loop's update clause unbound.
 */
const CELL_SIZES = Array.from({ length: (288 - SMALLEST_CELL) / HEAVY_RULE + 1 }, (_, i) => 288 - i * HEAVY_RULE);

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

/** Whether `count` spans of `size`, centred on the pin, put both their ends on heavy rules. */
function centresOnRules(count: number, size: number): boolean {
  return ((count * size) / 2) % HEAVY_RULE === 0;
}

function place(count: number, columns: number, cell: number, left: number, top: number): Cell[] {
  return Array.from({ length: count }, (_, index) => ({
    x: left + (index % columns) * cell,
    y: top + Math.floor(index / columns) * cell
  }));
}

/**
 * A cover sheet: `count` cells, as large as lets every one fit on the Stage with a heavy square of Paper around,
 * centred on the pin across and down. On a Stage too small for even 96px cells, 96px cells run in rows from the first
 * heavy rule a square down, centred across, and the sheet scrolls.
 */
export function coverLayout(width: number, height: number, pinX: number, pinY: number, count: number): CoverLayout {
  for (const cell of CELL_SIZES) {
    let columns = Math.min(count, Math.floor((width - ROOM) / cell));
    if (columns < 1) continue;
    if (!centresOnRules(columns, cell)) columns -= 1;
    if (columns < 1) continue;
    let rows = Math.ceil(count / columns);
    // An odd number of rows of a single heavy square's odd multiple centres between rules: add an empty row.
    if (!centresOnRules(rows, cell)) rows += 1;
    if (rows * cell > height - ROOM) continue;
    const left = pinX - (columns * cell) / 2;
    const top = pinY - (rows * cell) / 2;
    return { cell, cells: place(count, columns, cell, left, top), height, top, scrolls: false };
  }
  const cell = SMALLEST_CELL;
  let columns = Math.max(1, Math.min(count, Math.floor((width - ROOM) / cell)));
  if (!centresOnRules(columns, cell)) columns = Math.max(1, columns - 1);
  const rows = Math.ceil(count / columns);
  const left = pinX - (columns * cell) / 2;
  const top = pinY - Math.floor((pinY - HEAVY_RULE) / HEAVY_RULE) * HEAVY_RULE;
  return {
    cell,
    cells: place(count, columns, cell, left, top),
    height: Math.max(height, top + rows * cell + HEAVY_RULE),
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
  largest: number
): PlateBox {
  const pair = 2 * HEAVY_RULE;
  const scale = Math.min(largest, (width - ROOM) / shapeWidth, (height - ROOM) / shapeHeight);
  const w = Math.max(pair, Math.floor((shapeWidth * scale) / pair) * pair);
  const h = Math.max(pair, Math.floor((shapeHeight * scale) / pair) * pair);
  return { x: pinX - w / 2, y: pinY - h / 2, width: w, height: h };
}

/**
 * A picture's plate: the picture's shape, no bigger than its natural size, fitted inside the Stage with a heavy square
 * of Paper around, each side then shrunk to whole pairs of heavy squares and centred on the pin. The picture is
 * fitted inside it, so a plate of another shape leaves a strip of Paper inside its rule.
 */
export function picturePlateBox(
  width: number,
  height: number,
  pinX: number,
  pinY: number,
  pictureWidth: number,
  pictureHeight: number
): PlateBox {
  return fitPlate(width, height, pinX, pinY, pictureWidth, pictureHeight, 1);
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
  shapeHeight: number
): PlateBox {
  return fitPlate(width, height, pinX, pinY, shapeWidth, shapeHeight, Infinity);
}
