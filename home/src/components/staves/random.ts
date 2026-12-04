/*
 * Seeded draws: a stave's every free choice comes from a stream keyed by what it is for (the stave's number, the
 * part, its place), so the same number always draws the same stave, and changing one part leaves the others be.
 */

export interface Random {
  /** A number in [0, 1). */
  next(): number;
  range(lo: number, hi: number): number;
  /** A whole number from `lo` to `hi`, both included. */
  int(lo: number, hi: number): number;
  pick<T>(items: readonly T[]): T;
  chance(p: number): boolean;
  /** One of `table`'s values, each as likely as its weight. Weights of 0 are never drawn. */
  weighted<T>(table: readonly (readonly [T, number])[]): T;
  /** `n` different values from `table`, drawn as `weighted` draws them. */
  some<T>(table: readonly (readonly [T, number])[], n: number): T[];
}

/** FNV-1a, then a final mix so nearby keys land far apart. */
function hash(text: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 2246822507) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 3266489909) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/** A stream of draws for `keys`: mulberry32 seeded from their hash. */
export function randomFor(...keys: readonly (string | number)[]): Random {
  let state = hash(keys.join("·"));
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const weighted = <T>(table: readonly (readonly [T, number])[]): T => {
    const live = table.filter(([, weight]) => weight > 0);
    let x = next() * live.reduce((sum, [, weight]) => sum + weight, 0);
    for (const [value, weight] of live) if ((x -= weight) < 0) return value;
    return live[live.length - 1][0];
  };
  return {
    next,
    range: (lo, hi) => lo + (hi - lo) * next(),
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: (items) => items[Math.floor(next() * items.length)],
    chance: (p) => next() < p,
    weighted,
    some(table, n) {
      const left = [...table];
      const out = [];
      while (out.length < n && left.length > 0) {
        const value = weighted(left);
        out.push(value);
        left.splice(
          left.findIndex(([key]) => key === value),
          1
        );
      }
      return out;
    }
  };
}
