import { INK, type Sheet } from "./appearance";
import { holds } from "./tiling";

/*
 * The visitor's hand: a stroke across the drawing makes the rhombs under it one generation finer (or coarser), however
 * often it passes over them. It works on the hand's offsets, one whole generation per rhomb (see `appearance.ts`).
 */

/** Which way a stroke takes the rhombs under it. */
export type BrushMode = "finer" | "coarser";

/** The way a shift-drag or right-drag takes the rhombs: the other one. */
export function otherWay(mode: BrushMode): BrushMode {
  return mode === "finer" ? "coarser" : "finer";
}

const PHI = (1 + Math.sqrt(5)) / 2;
/** Every point of a rhomb lies within this many sides of its centre: a thin rhomb's sharp corners are the furthest, at 0.951. */
const REACH = 0.96;

/** One stroke of the hand, from pointerdown to pointerup. */
export interface Stroke {
  mode: BrushMode;
  /** The base the stroke works against: the drawing's iterations. */
  base: number;
  /** The offsets when the stroke began, each brought within what the base can show. */
  start: Int8Array;
  /** What each rhomb showed when the stroke began (from `statesAt`): its reach is measured from these. */
  states: Uint8Array;
  /** Where the stroke last stamped, or null before its first stamp. */
  last: { x: number; y: number } | null;
}

/** Finds the rhombs a stroke reaches, through a grid of each generation's centres. */
export class Brush {
  private readonly sheet: Sheet;
  /** Per generation: its rhombs (numbered in the sheet) by the grid cell their centre is in, cells one side wide. */
  private readonly grids: Map<number, number[]>[] = [];

  constructor(sheet: Sheet) {
    this.sheet = sheet;
    sheet.tiles.forEach(({ centres, count }, index) => {
      const cell = sheet.generations[index].step;
      const grid = new Map<number, number[]>();
      for (let tile = 0; tile < count; tile++) {
        const key = cellKey(Math.floor(centres[tile * 2] / cell), Math.floor(centres[tile * 2 + 1] / cell));
        const list = grid.get(key);
        if (list) list.push(sheet.tileStarts[index] + tile);
        else grid.set(key, [sheet.tileStarts[index] + tile]);
      }
      this.grids.push(grid);
    });
  }

  /** Calls `visit` with every rhomb of generation `n` whose centre is within `radius` of (x, y). */
  near(n: number, x: number, y: number, radius: number, visit: (tile: number) => void): void {
    const { centres } = this.sheet.tiles[n - 1];
    const start = this.sheet.tileStarts[n - 1];
    const cell = this.sheet.generations[n - 1].step;
    const grid = this.grids[n - 1];
    for (let cx = Math.floor((x - radius) / cell); cx <= Math.floor((x + radius) / cell); cx++) {
      for (let cy = Math.floor((y - radius) / cell); cy <= Math.floor((y + radius) / cell); cy++) {
        for (const tile of grid.get(cellKey(cx, cy)) ?? []) {
          const local = tile - start;
          if (Math.hypot(centres[local * 2] - x, centres[local * 2 + 1] - y) <= radius) visit(tile);
        }
      }
    }
  }

  /** The finest rhomb `states` shows in ink under (x, y), as its number in the sheet, or -1 where none is. */
  inkTileAt(states: Uint8Array, x: number, y: number): number {
    for (let n = this.sheet.max; n >= 1; n--) {
      const { corners } = this.sheet.tiles[n - 1];
      const start = this.sheet.tileStarts[n - 1];
      let found = -1;
      this.near(n, x, y, REACH * this.sheet.generations[n - 1].step, (tile) => {
        if (found < 0 && states[tile] === INK && holds(corners, tile - start, x, y)) found = tile;
      });
      if (found >= 0) return found;
    }
    return -1;
  }

  /**
   * How far a stamp at (x, y) reaches, in world units, or null where nothing is in ink: far enough to take in the
   * centre of the rhomb under it to make it finer, or of that rhomb's parent to make it coarser.
   */
  reachAt(states: Uint8Array, x: number, y: number, mode: BrushMode): number | null {
    const tile = this.inkTileAt(states, x, y);
    if (tile < 0) return null;
    const side = this.sheet.generations[this.sheet.tileGeneration[tile] - 1].step;
    return mode === "finer" ? side : side * PHI;
  }

  /** Starts a stroke against `base`. `offsets` are the hand's now; `states` what the drawing shows now. */
  begin(offsets: Int8Array, base: number, mode: BrushMode, states: Uint8Array): Stroke {
    const start = new Int8Array(offsets.length);
    for (let tile = 0; tile < offsets.length; tile++) {
      start[tile] = Math.min(Math.max(offsets[tile], 1 - base), this.sheet.max - base);
    }
    return { mode, base, start, states: states.slice(), last: null };
  }

  /**
   * Draws the stroke on from where it last stamped to (x, y), stamping often enough that nothing between is missed,
   * and changes `offsets`. Returns whether any changed.
   */
  drawTo(stroke: Stroke, offsets: Int8Array, x: number, y: number): boolean {
    const from = stroke.last ?? { x, y };
    stroke.last = { x, y };
    const length = Math.hypot(x - from.x, y - from.y);
    let changed = false;
    let travelled = 0;
    for (;;) {
      const t = length === 0 ? 1 : travelled / length;
      const px = from.x + (x - from.x) * t;
      const py = from.y + (y - from.y) * t;
      const reach = this.reachAt(stroke.states, px, py, stroke.mode);
      if (reach !== null) changed = this.stamp(stroke, offsets, px, py, reach) || changed;
      if (t >= 1) break;
      // Half the reach at a time, and never so little that a long stroke over blank Paper takes forever.
      travelled = Math.min(
        length,
        travelled + Math.max((reach ?? 0) / 2, this.sheet.generations[this.sheet.max - 1].step / 2)
      );
    }
    return changed;
  }

  /** Takes every rhomb whose centre is within `reach` of (x, y) one generation the stroke's way, as far as it may go. */
  private stamp(stroke: Stroke, offsets: Int8Array, x: number, y: number, reach: number): boolean {
    const cap = this.sheet.max - stroke.base;
    const floor = 1 - stroke.base;
    let changed = false;
    for (let n = 1; n <= this.sheet.max; n++) {
      this.near(n, x, y, reach, (tile) => {
        if (stroke.mode === "finer") {
          const target = Math.min(stroke.start[tile] + 1, cap);
          if (offsets[tile] < target) {
            offsets[tile] = target;
            changed = true;
          }
        } else {
          const target = Math.max(stroke.start[tile] - 1, floor);
          if (offsets[tile] > target) {
            offsets[tile] = target;
            changed = true;
          }
        }
      });
    }
    return changed;
  }
}

function cellKey(cx: number, cy: number): number {
  return (cx + 1024) * 2048 + (cy + 1024);
}
