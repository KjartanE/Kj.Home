import { describe, expect, test } from "bun:test";
import { CONSTRUCTION, coverageAt, HIDDEN, INK, sheetOf, shown, statesAt, type Sheet } from "./appearance";

const sheet = sheetOf(7);
const tileCount = sheet.tileStarts[7];
const untouched = new Int8Array(tileCount);

/** Each rhomb's generation and centre, by its number in the sheet. */
function centreOf(tile: number): [number, number] {
  const n = sheet.tileGeneration[tile];
  const local = tile - sheet.tileStarts[n - 1];
  const { centres } = sheet.tiles[n - 1];
  return [centres[local * 2], centres[local * 2 + 1]];
}

/** Offsets of `amount` for every rhomb whose centre is within `radius` of (x, y). */
function disc(x: number, y: number, radius: number, amount: number, into = new Int8Array(tileCount)): Int8Array {
  for (let tile = 0; tile < tileCount; tile++) {
    const [cx, cy] = centreOf(tile);
    if (Math.hypot(cx - x, cy - y) <= radius) into[tile] += amount;
  }
  return into;
}

/** Every rhomb of the generation after that lists `tile` as a parent. */
function childrenOf(s: Sheet, tile: number): number[] {
  const n = s.tileGeneration[tile];
  if (n >= s.max) return [];
  const local = tile - s.tileStarts[n - 1];
  const { parents, count } = s.tiles[n];
  const children: number[] = [];
  for (let child = 0; child < count; child++) {
    if (parents[child * 2] === local || parents[child * 2 + 1] === local) children.push(s.tileStarts[n] + child);
  }
  return children;
}

function holds(corners: Float32Array, local: number, x: number, y: number): boolean {
  for (let corner = 0; corner < 4; corner++) {
    const ax = corners[local * 8 + corner * 2];
    const ay = corners[local * 8 + corner * 2 + 1];
    const bx = corners[local * 8 + ((corner + 1) % 4) * 2];
    const by = corners[local * 8 + ((corner + 1) % 4) * 2 + 1];
    if ((bx - ax) * (y - ay) - (by - ay) * (x - ax) < -1e-3 * Math.hypot(bx - ax, by - ay)) return false;
  }
  return true;
}

/** A pseudo-random sequence that is the same every run. */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 2 ** 32;
    return state / 2 ** 32;
  };
}

describe("a drawing nobody has touched", () => {
  test("is blank at base 0", () => {
    expect(statesAt(sheet, untouched, 0).every((state) => state === HIDDEN)).toBe(true);
  });

  test("inks its finest generation, keeps the coarser ones as construction lines and hides the finer", () => {
    for (let base = 1; base <= 7; base++) {
      const states = statesAt(sheet, untouched, base);
      for (let tile = 0; tile < tileCount; tile++) {
        const n = sheet.tileGeneration[tile];
        expect(states[tile]).toBe(n < base ? CONSTRUCTION : n === base ? INK : HIDDEN);
      }
    }
  });
});

describe("the hand making places finer or coarser", () => {
  const base = 5;

  test("a finer place inks the next generation and keeps this one as construction lines", () => {
    const states = statesAt(sheet, disc(0, 0, 30, 1), base);
    for (let tile = 0; tile < tileCount; tile++) {
      const [x, y] = centreOf(tile);
      const n = sheet.tileGeneration[tile];
      if (Math.hypot(x, y) < 20) expect(states[tile]).toBe(n < 6 ? CONSTRUCTION : n === 6 ? INK : HIDDEN);
      if (Math.hypot(x, y) > 40) expect(states[tile]).toBe(n < 5 ? CONSTRUCTION : n === 5 ? INK : HIDDEN);
    }
  });

  test("a coarser place inks the generation before and hides this one", () => {
    const states = statesAt(sheet, disc(0, 0, 30, -1), base);
    for (let tile = 0; tile < tileCount; tile++) {
      const [x, y] = centreOf(tile);
      const n = sheet.tileGeneration[tile];
      if (Math.hypot(x, y) < 20) expect(states[tile]).toBe(n < 4 ? CONSTRUCTION : n === 4 ? INK : HIDDEN);
    }
  });

  test("it never goes finer than the last generation, nor coarser than the first", () => {
    const finest = statesAt(sheet, disc(0, 0, 200, 3), 7);
    const coarsest = statesAt(sheet, disc(0, 0, 200, -6), 2);
    for (let tile = 0; tile < tileCount; tile++) {
      const n = sheet.tileGeneration[tile];
      expect(finest[tile]).toBe(n < 7 ? CONSTRUCTION : INK);
      expect(coarsest[tile]).toBe(n === 1 ? INK : HIDDEN);
    }
  });

  test("a rhomb next to a finer place keeps all four edges in ink", () => {
    const offsets = disc(0, 0, 30, 1);
    const coverage = coverageAt(sheet, offsets, base);
    const states = statesAt(sheet, offsets, base);
    const { edgeTiles } = sheet.tiles[base - 1];
    const tileStart = sheet.tileStarts[base - 1];
    let seams = 0;
    for (let edge = 0; edge < sheet.generations[base - 1].edges; edge++) {
      const [a, b] = [edgeTiles[edge * 2], edgeTiles[edge * 2 + 1]];
      if (b < 0) continue;
      const pair = [states[tileStart + a], states[tileStart + b]].sort();
      if (pair[0] !== CONSTRUCTION || pair[1] !== INK) continue;
      seams++;
      expect(coverage.edges.c1[sheet.edgeStarts[base - 1] + edge]).toBe(1);
    }
    expect(seams).toBeGreaterThan(0);
  });

  test("however it is shaped, a refined rhomb's children all show, so no place is left without ink", () => {
    const next = random(7);
    for (let trial = 0; trial < 4; trial++) {
      const offsets = new Int8Array(tileCount);
      for (let spot = 0; spot < 12; spot++) {
        disc((next() - 0.5) * 200, (next() - 0.5) * 200, 5 + next() * 40, next() < 0.5 ? 1 : -1, offsets);
      }
      const base = 2 + Math.floor(next() * 5);
      const states = statesAt(sheet, offsets, base);

      for (let tile = 0; tile < tileCount; tile++) {
        if (states[tile] !== CONSTRUCTION) continue;
        for (const child of childrenOf(sheet, tile)) expect(states[child]).not.toBe(HIDDEN);
      }

      // Points every generation covers are each under some rhomb in ink.
      let checked = 0;
      while (checked < 150) {
        const [x, y] = [(next() - 0.5) * 220, (next() - 0.5) * 220];
        const inside = sheet.tiles.every(({ corners, count }) => {
          for (let local = 0; local < count; local++) if (holds(corners, local, x, y)) return true;
          return false;
        });
        if (!inside) continue;
        checked++;
        const inked = sheet.tiles.some(({ corners, count }, index) => {
          for (let local = 0; local < count; local++) {
            if (states[sheet.tileStarts[index] + local] === INK && holds(corners, local, x, y)) return true;
          }
          return false;
        });
        expect(inked).toBe(true);
      }
    }
  });
});

describe("the pen drawing a generation", () => {
  test("only the pen puts its new generation down; the generation before fades to construction lines", () => {
    const generation = 3;
    const { edges } = coverageAt(sheet, untouched, generation);
    for (let n = 1; n <= 7; n++) {
      for (let edge = sheet.edgeStarts[n - 1]; edge < sheet.edgeStarts[n]; edge++) {
        const triple = [edges.c0[edge], edges.c1[edge], edges.cp[edge]];
        if (n === 1) expect(triple).toEqual([0.25, 0.25, 0]);
        else if (n === 2) expect(triple).toEqual([1, 0.25, 0]);
        else if (n === 3) expect(triple).toEqual([0, 0, 1]);
        else expect(triple).toEqual([0, 0, 0]);
      }
    }
  });

  test("its edges show once drawn, and the fade carries the rest from one generation to the next", () => {
    expect(shown(0, 0, 1, 10, 10, 1)).toBe(0);
    expect(shown(0, 0, 1, 10, 11, 0)).toBe(1);
    expect(shown(0, 0, 1, -1, 0, 0)).toBe(1);
    expect(shown(1, 0.25, 0, 0, 0, 0.5)).toBeCloseTo(0.625, 9);
  });

  test("a place the hand made finer runs a generation ahead of the pen", () => {
    const offsets = disc(0, 0, 30, 1);
    const { edges } = coverageAt(sheet, offsets, 3);
    const states = statesAt(sheet, offsets, 3);
    // Generation 4 shows in ink at the finer place without waiting for the pen.
    let ahead = 0;
    for (let tile = sheet.tileStarts[3]; tile < sheet.tileStarts[4]; tile++) if (states[tile] === INK) ahead++;
    expect(ahead).toBeGreaterThan(0);
    for (let edge = sheet.edgeStarts[3]; edge < sheet.edgeStarts[4]; edge++) expect(edges.cp[edge]).toBe(0);
  });

  test("hatching follows the rhombs in ink, and the pen's new rhombs hatch once it closes them", () => {
    const { hatch } = coverageAt(sheet, untouched, 2);
    sheet.thick.forEach((tile, index) => {
      const n = sheet.tileGeneration[tile];
      const triple = [hatch.c0[index], hatch.c1[index], hatch.cp[index]];
      expect(triple).toEqual(n === 1 ? [1, 0, 0] : n === 2 ? [0, 0, 1] : [0, 0, 0]);
    });
  });
});
