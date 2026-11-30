import { wholeSquares } from "@/lib/ruling";

/*
 * Where the Stage's sheets put their cells: square, whole pairs of heavy squares (`heavy` pixels apart) across, laid
 * edge to edge from the heavy crossing at the Stage's centre (the pin), so every cell's sides fall on heavy rules.
 */

/** Cell sizes in heavy squares, largest first: every one is whole pairs, so half a cell is whole heavy squares. */
const CELL_SQUARES = [12, 10, 8, 6, 4, 2];
/** The catalogue's cell sizes: 8, 6 and 4 heavy squares (192, 144 and 96px). */
const CATALOGUE_SQUARES = [8, 6, 4];

export interface SheetLayout {
  /** A cell's side, in CSS pixels. */
  cell: number;
  /** Each cell's top-left corner, in reading order. */
  cells: { x: number; y: number }[];
  /** How tall the sheet is, with a heavy square below it: more than the Stage when it scrolls. */
  height: number;
  /** Where the first row starts: where a scrolled row comes to rest. */
  top: number;
}

/**
 * The variations sheet: 3 × 3, the middle cell centred on the pin, as large as fits with a heavy square of Paper
 * around it; on a small Stage, the margin goes before the cells shrink.
 */
export function variationsLayout(
  width: number,
  height: number,
  pinX: number,
  pinY: number,
  heavy: number
): SheetLayout {
  const room = Math.min(width, height);
  const fits = (squares: number, space: number) => 3 * squares <= wholeSquares(space, heavy);
  const squares =
    CELL_SQUARES.find((size) => fits(size, room - 2 * heavy)) ??
    CELL_SQUARES.find((size) => fits(size, room)) ??
    CELL_SQUARES[CELL_SQUARES.length - 1];
  const cell = squares * heavy;
  const left = pinX - 1.5 * cell;
  const top = pinY - 1.5 * cell;
  const cells = Array.from({ length: 9 }, (_, index) => ({
    x: left + (index % 3) * cell,
    y: top + Math.floor(index / 3) * cell
  }));
  return { cell, cells, height, top };
}

/**
 * The catalogue sheet: `count` cells in rows, centred across on the pin, at the largest of 8, 6 and 4 heavy squares
 * that fits two across. Centred down too when every row fits; otherwise from the first heavy rule a square down, to
 * scroll.
 */
export function catalogueLayout(
  width: number,
  height: number,
  pinX: number,
  pinY: number,
  count: number,
  heavy: number
): SheetLayout {
  const room = width - 2 * heavy;
  const squares = CATALOGUE_SQUARES.find((size) => wholeSquares(room, size * heavy) >= 2) ?? 4;
  const cell = squares * heavy;
  const columns = Math.max(1, Math.min(count, wholeSquares(room, cell)));
  const rows = Math.ceil(count / columns);
  const left = pinX - ((columns * squares) / 2) * heavy;
  const fits = rows * squares <= wholeSquares(height - 2 * heavy, heavy);
  const top = fits ? pinY - ((rows * squares) / 2) * heavy : pinY - wholeSquares(pinY - heavy, heavy) * heavy;
  const cells = Array.from({ length: count }, (_, index) => ({
    x: left + (index % columns) * cell,
    y: top + Math.floor(index / columns) * cell
  }));
  return { cell, cells, height: Math.max(height, top + rows * cell + heavy), top };
}
