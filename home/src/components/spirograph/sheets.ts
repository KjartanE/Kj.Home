import { HEAVY_RULE } from "@/lib/ruling";

/*
 * Where the Stage's sheets put their cells: square, whole pairs of heavy squares (48px) across, laid edge to edge
 * from the heavy crossing at the Stage's centre (the pin), so every cell's sides fall on heavy rules.
 */

/** Cell sizes, largest first: every one is whole pairs of heavy squares, so half a cell is whole heavy squares. */
const CELL_SIZES = [288, 240, 192, 144, 96, 48];
/** At least one heavy square of Paper is left around a sheet. */
const MARGIN = HEAVY_RULE;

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
export function variationsLayout(width: number, height: number, pinX: number, pinY: number): SheetLayout {
  const room = Math.min(width, height);
  const cell =
    CELL_SIZES.find((size) => 3 * size <= room - 2 * MARGIN) ??
    CELL_SIZES.find((size) => 3 * size <= room) ??
    CELL_SIZES[CELL_SIZES.length - 1];
  const left = pinX - 1.5 * cell;
  const top = pinY - 1.5 * cell;
  const cells = Array.from({ length: 9 }, (_, index) => ({
    x: left + (index % 3) * cell,
    y: top + Math.floor(index / 3) * cell
  }));
  return { cell, cells, height, top };
}

/**
 * The catalogue sheet: `count` cells in rows, centred across on the pin, at the largest of 192, 144 and 96px that
 * fits two across. Centred down too when every row fits; otherwise from the first heavy rule a square down, to scroll.
 */
export function catalogueLayout(width: number, height: number, pinX: number, pinY: number, count: number): SheetLayout {
  const room = width - 2 * MARGIN;
  const cell = [192, 144, 96].find((size) => Math.floor(room / size) >= 2) ?? 96;
  const columns = Math.max(1, Math.min(count, Math.floor(room / cell)));
  const rows = Math.ceil(count / columns);
  const left = pinX - (columns * cell) / 2;
  const fits = rows * cell <= height - 2 * MARGIN;
  const top = fits ? pinY - (rows * cell) / 2 : pinY - Math.floor((pinY - MARGIN) / HEAVY_RULE) * HEAVY_RULE;
  const cells = Array.from({ length: count }, (_, index) => ({
    x: left + (index % columns) * cell,
    y: top + Math.floor(index / columns) * cell
  }));
  return { cell, cells, height: Math.max(height, top + rows * cell + MARGIN), top };
}
