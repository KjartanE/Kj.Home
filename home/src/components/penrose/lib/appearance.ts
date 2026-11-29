import { generation, tilesOf, type Generation, type Tiles } from "./tiling";

/*
 * What every edge and rhomb of the drawing shows: ink, a construction line, or nothing. The finest generation drawn at a
 * place is in ink and the coarser ones under it stay as construction lines. The pen sets how fine the drawing is
 * everywhere; the visitor's hand makes places finer or coarser than that, as a whole number of generations per rhomb.
 */

/** A rhomb the drawing doesn't show. */
export const HIDDEN = 0;
/** A rhomb drawn over by finer ones: its edges stay as construction lines. */
export const CONSTRUCTION = 1;
/** A rhomb in ink: the finest drawn where it lies. */
export const INK = 2;

/** How much of the line's colour each shows: construction lines are a tint of it over the Paper. */
export const COVERAGE = [0, 0.25, 1] as const;

/** Generations 1 to `max` in one numbering: edges in the pen's order, rhombs generation by generation. */
export interface Sheet {
  max: number;
  generations: Generation[];
  tiles: Tiles[];
  /** Where each generation's edges begin in the sheet's numbering, then how many there are in all: max + 1 numbers. */
  edgeStarts: number[];
  /** Where each generation's rhombs begin in the sheet's numbering, then how many there are in all: max + 1 numbers. */
  tileStarts: number[];
  /** Each rhomb's generation, from 1. */
  tileGeneration: Uint8Array;
  /** Every thick rhomb, as its number in the sheet: the ones that are hatched. */
  thick: Int32Array;
}

const sheets = new Map<number, Sheet>();

/** Generations 1 to `max` as one sheet. */
export function sheetOf(max: number): Sheet {
  const cached = sheets.get(max);
  if (cached) return cached;

  const generations: Generation[] = [];
  const tiles: Tiles[] = [];
  const edgeStarts = [0];
  const tileStarts = [0];
  for (let n = 1; n <= max; n++) {
    generations.push(generation(n));
    tiles.push(tilesOf(n));
    edgeStarts.push(edgeStarts[n - 1] + generations[n - 1].edges);
    tileStarts.push(tileStarts[n - 1] + tiles[n - 1].count);
  }
  const tileGeneration = new Uint8Array(tileStarts[max]);
  const thick: number[] = [];
  tiles.forEach(({ count, thick: isThick }, index) => {
    tileGeneration.fill(index + 1, tileStarts[index], tileStarts[index] + count);
    for (let tile = 0; tile < count; tile++) if (isThick[tile]) thick.push(tileStarts[index] + tile);
  });

  const sheet = { max, generations, tiles, edgeStarts, tileStarts, tileGeneration, thick: new Int32Array(thick) };
  sheets.set(max, sheet);
  return sheet;
}

/**
 * What each rhomb shows when the drawing is `base` generations fine, `offsets` (one per rhomb, in the sheet's numbering)
 * making places finer or coarser. Base 0 is a blank sheet.
 *
 * A rhomb is refined where the drawing there is finer than its own generation. Rhombs don't nest, so whether one shows
 * comes from its parents: it shows when a parent shows and is refined, so a refined rhomb's children always cover it and
 * a seam never leaves a hole. A rhomb with no parent (generation 1, and a few at the rim) shows when its own place is at
 * least as fine as it. However coarse the hand makes a place, generation 1 still shows there.
 */
export function statesAt(sheet: Sheet, offsets: ArrayLike<number>, base: number, into?: Uint8Array): Uint8Array {
  const states = into ?? new Uint8Array(sheet.tileStarts[sheet.max]);
  for (let n = 1; n <= sheet.max; n++) {
    const { count, parents } = sheet.tiles[n - 1];
    const start = sheet.tileStarts[n - 1];
    const parentStart = n > 1 ? sheet.tileStarts[n - 2] : 0;
    for (let tile = 0; tile < count; tile++) {
      const index = start + tile;
      const depth = base < 1 ? 0 : Math.min(Math.max(base + offsets[index], 1), sheet.max);
      const first = parents[tile * 2];
      const second = parents[tile * 2 + 1];
      const shows =
        first < 0
          ? depth >= n
          : states[parentStart + first] === CONSTRUCTION ||
            (second >= 0 && states[parentStart + second] === CONSTRUCTION);
      states[index] = !shows ? HIDDEN : depth > n ? CONSTRUCTION : INK;
    }
  }
  return states;
}

/**
 * What the drawing shows while the pen draws generation `generation`, for each edge (in the pen's order) and each thick
 * rhomb's hatching (in `sheet.thick`'s order). The pen's generation is a crossfade from the drawing one generation
 * coarser (`c0`) to the drawing at its own (`c1`), except where only the pen puts something down: those edges and
 * rhombs show `cp` once the pen has drawn them, and nothing before.
 */
export interface Coverage {
  edges: { c0: Float32Array; c1: Float32Array; cp: Float32Array };
  hatch: { c0: Float32Array; c1: Float32Array; cp: Float32Array };
}

/** The coverage while the pen draws `generation` (1 or more), with the hand's `offsets`. */
export function coverageAt(sheet: Sheet, offsets: ArrayLike<number>, generation: number, into?: Coverage): Coverage {
  const edgeCount = sheet.edgeStarts[sheet.max];
  const coverage = into ?? {
    edges: { c0: new Float32Array(edgeCount), c1: new Float32Array(edgeCount), cp: new Float32Array(edgeCount) },
    hatch: {
      c0: new Float32Array(sheet.thick.length),
      c1: new Float32Array(sheet.thick.length),
      cp: new Float32Array(sheet.thick.length)
    }
  };
  const before = statesAt(sheet, offsets, generation - 1);
  const after = statesAt(sheet, offsets, generation);

  const { c0, c1, cp } = coverage.edges;
  for (let n = 1; n <= sheet.max; n++) {
    const { edgeTiles } = sheet.tiles[n - 1];
    const tileStart = sheet.tileStarts[n - 1];
    const edgeStart = sheet.edgeStarts[n - 1];
    const edges = sheet.generations[n - 1].edges;
    for (let edge = 0; edge < edges; edge++) {
      const first = tileStart + edgeTiles[edge * 2];
      const second = edgeTiles[edge * 2 + 1] < 0 ? first : tileStart + edgeTiles[edge * 2 + 1];
      const was = Math.max(COVERAGE[before[first]], COVERAGE[before[second]]);
      const is = Math.max(COVERAGE[after[first]], COVERAGE[after[second]]);
      const owned = n === generation && was === 0 && is > 0;
      c0[edgeStart + edge] = was;
      c1[edgeStart + edge] = owned ? was : is;
      cp[edgeStart + edge] = owned ? is : 0;
    }
  }

  const hatch = coverage.hatch;
  sheet.thick.forEach((tile, index) => {
    const was = before[tile] === INK ? 1 : 0;
    const is = after[tile] === INK ? 1 : 0;
    const owned = sheet.tileGeneration[tile] === generation && before[tile] === HIDDEN && after[tile] !== HIDDEN;
    hatch.c0[index] = was;
    hatch.c1[index] = owned ? was : is;
    hatch.cp[index] = owned ? is : 0;
  });
  return coverage;
}

/**
 * What one edge or rhomb shows, as the drawing's shader works it out: the crossfade at `fade` (0 to 1), or, where only the
 * pen puts it down, `cp` once the pen has drawn `drawn` edges past its `index` (the stroke the pen is partway along uses
 * -1, so it always shows).
 */
export function shown(c0: number, c1: number, cp: number, index: number, drawn: number, fade: number): number {
  return Math.max(c0 + (c1 - c0) * fade, index < drawn ? cp : 0);
}

/** GLSL for `shown`, for the drawing's shaders: `shown(c0, c1, cp, index)` with uniforms `drawn` and `fade`. */
export const SHOWN_GLSL = /* glsl */ `
  uniform float drawn;
  uniform float fade;

  float shown(float c0, float c1, float cp, float index) {
    return max(mix(c0, c1, fade), cp * step(index + 0.5, drawn));
  }
`;
