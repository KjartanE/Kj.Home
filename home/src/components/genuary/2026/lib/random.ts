import { createNoise3D, createNoise4D } from "simplex-noise";

/*
 * A seeded random source with the parts of canvas-sketch-util's `random` the 2026 Days used. January seeded its
 * random afresh on every run and kept no seeds, so its sequences can't be matched; a seed here makes a port draw the
 * same each time it opens, and the same again on resize.
 */

export interface Random {
  /** A number from 0 up to 1. */
  value(): number;
  /** A number from `min` up to `max`, or from 0 up to `min` given one. */
  range(min: number, max?: number): number;
  /** A whole number from `min` up to `max`, or from 0 up to `min` given one. */
  rangeFloor(min: number, max?: number): number;
  pick<T>(items: readonly T[]): T;
  /** True half the time. */
  boolean(): boolean;
  /** A shuffled copy, as canvas-sketch-util shuffled: from the end, each item swapped with one at random before it. */
  shuffle<T>(items: readonly T[]): T[];
  /** Simplex noise, -1 to 1, from a table shuffled by this source when first asked for. */
  noise3D(x: number, y: number, z: number): number;
  noise4D(x: number, y: number, z: number, w: number): number;
}

/** mulberry32: a small, fast, well-mixed 32-bit generator. */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A random source that gives the same sequence for the same `seed`. */
export function createRandom(seed: number): Random {
  const value = mulberry32(seed);
  const range = (min: number, max?: number) => (max === undefined ? value() * min : value() * (max - min) + min);
  const rangeFloor = (min: number, max?: number) => Math.floor(range(min, max));
  // Each noise is made on first use, its table shuffled by this source.
  let noise3D: ((x: number, y: number, z: number) => number) | null = null;
  let noise4D: ((x: number, y: number, z: number, w: number) => number) | null = null;
  return {
    value,
    range,
    rangeFloor,
    pick: <T>(items: readonly T[]) => items[rangeFloor(0, items.length)],
    boolean: () => value() > 0.5,
    shuffle: <T>(items: readonly T[]) => {
      const shuffled = items.slice();
      for (let len = shuffled.length; len;) {
        const rand = Math.floor(value() * len--);
        [shuffled[len], shuffled[rand]] = [shuffled[rand], shuffled[len]];
      }
      return shuffled;
    },
    noise3D: (x, y, z) => (noise3D ??= createNoise3D(value))(x, y, z),
    noise4D: (x, y, z, w) => (noise4D ??= createNoise4D(value))(x, y, z, w)
  };
}

/** A seed to start a new sequence from: a whole number up to a million, as canvas-sketch-util made them. */
export function randomSeed(): number {
  return Math.floor(Math.random() * 1_000_000);
}
