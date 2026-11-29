import { describe, expect, test } from "bun:test";
import { drawSystem, generationsLimit, MAX_SEGMENTS, MAX_SYMBOLS, polylines, sizeOf, symbolCounts } from "./engine";
import { SYSTEMS, systemNamed, type LSystem } from "./systems";

/** The word after `generations` rewrites, built the slow way, as the plotter sketch built it. */
function rewrite(system: LSystem, generations: number): string {
  let word = system.axiom;
  for (let n = 0; n < generations; n++) {
    let next = "";
    for (const symbol of word) next += system.rules[symbol] ?? symbol;
    word = next;
  }
  return word;
}

const koch = systemNamed("koch");

describe("symbolCounts", () => {
  test("agree with the word built in full, for every system", () => {
    for (const system of SYSTEMS) {
      const word = rewrite(system, 3);
      const counts = symbolCounts(system, 3);
      for (const [symbol, count] of counts) {
        expect([system.name, symbol, count]).toEqual([system.name, symbol, word.split(symbol).length - 1]);
      }
      expect([...counts.values()].reduce((a, b) => a + b, 0)).toBe(word.length);
    }
  });

  test("an empty rule drops its symbol, and a symbol with no rule stays", () => {
    const system: LSystem = { ...koch, axiom: "AB", rules: { B: "" } };
    expect(symbolCounts(system, 1)).toEqual(new Map([["A", 1]]));
  });
});

describe("drawSystem", () => {
  test("draws one line per drawing symbol in the word", () => {
    for (const system of SYSTEMS) {
      const word = rewrite(system, 2);
      const drawn = [...word].filter((symbol) => (system.draw as readonly string[]).includes(symbol)).length;
      expect([system.name, drawSystem(system, 2, system.angle).segments]).toEqual([system.name, drawn]);
      expect(sizeOf(system, 2).segments).toBe(drawn);
    }
  });

  test("Koch's curve at 60 degrees runs from its start to three times its first line's length away", () => {
    const flat = { ...koch, heading: 0 };
    const drawing = drawSystem(flat, 2, 60);
    expect(drawing.segments).toBe(16);
    // One unbroken line: no brackets.
    expect(drawing.starts).toEqual(new Uint32Array([0]));
    const end = drawing.xy.length - 2;
    expect(drawing.xy[end]).toBeCloseTo(9, 9);
    expect(drawing.xy[end + 1]).toBeCloseTo(0, 9);
    // `+` turns anticlockwise on the screen, where y runs down: the bumps rise to negative y.
    expect(drawing.box.minY).toBeCloseTo(-Math.sqrt(3) * 1.5, 9);
    expect(drawing.box.maxY).toBeCloseTo(0, 9);
  });

  test("a branch is its own polyline, starting where the turtle stood", () => {
    const branch: LSystem = {
      name: "test",
      title: "test",
      axiom: "F[+F]F",
      rules: {},
      angle: 90,
      generations: 0,
      heading: 0,
      draw: ["F"]
    };
    const drawing = drawSystem(branch, 0, 90);
    const runs = polylines(drawing).map((run) => Array.from(run, (value) => Math.round(value * 1e9) / 1e9 + 0));
    // F, then the branch up from (1, 0), then F on from (1, 0) after it closes.
    expect(runs).toEqual([
      [0, 0, 1, 0],
      [1, 0, 1, -1],
      [1, 0, 2, 0]
    ]);
  });

  test("measures the box around every point", () => {
    const drawing = drawSystem(systemNamed("dragon"), 9, 90);
    let minX = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < drawing.xy.length; i += 2) {
      minX = Math.min(minX, drawing.xy[i]);
      maxY = Math.max(maxY, drawing.xy[i + 1]);
    }
    expect(drawing.box.minX).toBe(minX);
    expect(drawing.box.maxY).toBe(maxY);
  });
});

describe("generationsLimit", () => {
  test("keeps every system within the budget, and opens each where the plotter sketch did", () => {
    for (const system of SYSTEMS) {
      const limit = generationsLimit(system);
      const size = sizeOf(system, limit);
      expect(size.segments).toBeLessThanOrEqual(MAX_SEGMENTS);
      expect(size.symbols).toBeLessThanOrEqual(MAX_SYMBOLS);
      expect([system.name, limit >= system.generations]).toEqual([system.name, true]);
    }
  });

  test("stops the fractal tree, nine branches a line, at five generations", () => {
    expect(generationsLimit(systemNamed("tree"))).toBe(5);
  });
});
