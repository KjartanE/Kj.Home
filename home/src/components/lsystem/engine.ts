import type { LSystem } from "./systems";

/*
 * Rewriting and drawing an L-system. The word is never built: the turtle walks the rules depth first, reading each
 * symbol where the rewriting would have put it, so a drawing of half a million lines needs no string of millions of
 * symbols. Counting what a generation holds is done on symbol counts alone, which is how the Sketch knows how far a
 * system can grow before it would draw too much.
 */

/** The most lines a drawing may have: more would take too long to draw on the Stage and to plot. */
export const MAX_SEGMENTS = 500_000;
/** The most symbols the turtle may read in one drawing, lines and turns and the rest. */
export const MAX_SYMBOLS = 5_000_000;
/** The most generations any system is rewritten. */
export const MAX_GENERATIONS = 10;

/** How many of each symbol the word holds after rewriting the axiom `generations` times. */
export function symbolCounts(system: LSystem, generations: number): Map<string, number> {
  let counts = new Map<string, number>();
  for (const symbol of system.axiom) counts.set(symbol, (counts.get(symbol) ?? 0) + 1);
  for (let n = 0; n < generations; n++) {
    const next = new Map<string, number>();
    for (const [symbol, count] of counts) {
      const rule = system.rules[symbol];
      // A symbol with no rule stays as it is; one whose rule is empty is dropped.
      for (const produced of rule ?? symbol) next.set(produced, (next.get(produced) ?? 0) + count);
    }
    counts = next;
  }
  return counts;
}

/** What a generation holds: the lines the turtle draws, and every symbol it reads. */
export function sizeOf(system: LSystem, generations: number): { segments: number; symbols: number } {
  let segments = 0;
  let symbols = 0;
  for (const [symbol, count] of symbolCounts(system, generations)) {
    symbols += count;
    if (system.draw.includes(symbol)) segments += count;
  }
  return { segments, symbols };
}

/** The most generations `system` can be drawn at within the budget: at least 1, at most `MAX_GENERATIONS`. */
export function generationsLimit(system: LSystem): number {
  let limit = 1;
  for (let n = 2; n <= MAX_GENERATIONS; n++) {
    const size = sizeOf(system, n);
    if (size.segments > MAX_SEGMENTS || size.symbols > MAX_SYMBOLS) break;
    limit = n;
  }
  return limit;
}

/** An axis-aligned box. */
export interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/**
 * A drawing: the turtle's unbroken runs of lines, as polylines. `xy` holds every point as x, y pairs in steps of one
 * (y runs down, as on the screen); polyline `i` is points `starts[i]` up to `starts[i + 1]` (or the end).
 */
export interface Drawing {
  xy: Float64Array;
  starts: Uint32Array;
  /** Points in `xy`. */
  points: number;
  /** Lines drawn. */
  segments: number;
  /** The box around every point; all zeros for a drawing with nothing in it. */
  box: Box;
}

/** A growable list of numbers backed by a typed array. */
class Numbers<T extends Float64Array | Uint32Array> {
  length = 0;
  constructor(
    public array: T,
    private readonly make: (size: number) => T
  ) {}
  push(value: number) {
    if (this.length === this.array.length) {
      const grown = this.make(this.array.length * 2);
      grown.set(this.array);
      this.array = grown;
    }
    this.array[this.length++] = value;
  }
  done(): T {
    return this.array.slice(0, this.length) as T;
  }
}

/**
 * The drawing `system` makes after `generations` rewrites, turning `angle` degrees at each `+` or `-`. A `+` turns
 * anticlockwise on the screen, as the plotter sketch did. Each `[` or `]` ends the run of lines the turtle was drawing,
 * so a branch is its own polyline: the pen lifts there when plotted.
 */
export function drawSystem(system: LSystem, generations: number, angle: number): Drawing {
  const xy = new Numbers(new Float64Array(1024), (size) => new Float64Array(size));
  const starts = new Numbers(new Uint32Array(64), (size) => new Uint32Array(size));
  const draws = new Set(system.draw);
  const stack: number[] = [];

  let x = 0;
  let y = 0;
  let heading = system.heading;
  let drawing = false;
  let segments = 0;
  let minX = 0;
  let minY = 0;
  let maxX = 0;
  let maxY = 0;

  const point = (px: number, py: number) => {
    xy.push(px);
    xy.push(py);
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
  };

  const read = (symbol: string) => {
    if (draws.has(symbol)) {
      if (!drawing) {
        starts.push(xy.length / 2);
        point(x, y);
        drawing = true;
      }
      const radians = (heading * Math.PI) / 180;
      x += Math.cos(radians);
      y += Math.sin(radians);
      point(x, y);
      segments++;
    } else if (symbol === "+") {
      heading -= angle;
    } else if (symbol === "-") {
      heading += angle;
    } else if (symbol === "[") {
      stack.push(x, y, heading);
      drawing = false;
    } else if (symbol === "]") {
      if (stack.length >= 3) {
        heading = stack.pop()!;
        y = stack.pop()!;
        x = stack.pop()!;
      }
      drawing = false;
    }
  };

  // Depth first through the rules: a symbol rewritten `depth` more times, read where the word would hold it.
  const walk = (symbol: string, depth: number) => {
    const rule = depth > 0 ? system.rules[symbol] : undefined;
    if (rule === undefined) {
      read(symbol);
      return;
    }
    for (const produced of rule) walk(produced, depth - 1);
  };
  for (const symbol of system.axiom) walk(symbol, generations);

  const points = xy.length / 2;
  return {
    xy: xy.done(),
    starts: starts.done(),
    points,
    segments,
    box: points > 0 ? { minX, minY, maxX, maxY } : { minX: 0, minY: 0, maxX: 0, maxY: 0 }
  };
}

/** Each polyline of `drawing` as its own run of x, y pairs. */
export function polylines(drawing: Drawing): Float64Array[] {
  const runs: Float64Array[] = [];
  for (let i = 0; i < drawing.starts.length; i++) {
    const from = drawing.starts[i];
    const to = i + 1 < drawing.starts.length ? drawing.starts[i + 1] : drawing.points;
    runs.push(drawing.xy.subarray(from * 2, to * 2));
  }
  return runs;
}
