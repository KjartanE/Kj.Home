import { describe, expect, test } from "bun:test";
import { createRandom } from "@/components/genuary/2026/lib/random";
import { advance, createWorld, extractEdges, STEPS_PER_LOOP, type Segment } from "./composition";

/** A wall from (x1, y1) to (x2, y2), unlit. */
const wall = (x1: number, y1: number, x2: number, y2: number): Segment => ({
  x1,
  y1,
  x2,
  y2,
  illumination: 0,
  lastHue: 50
});

describe("Day 06's light", () => {
  test("light leaves the centre at the loop's four moments: 24, 42, 82 and 244 rays", () => {
    const world = createWorld([], createRandom(6), 1024, 1024);
    const emitted: number[] = [];
    for (let i = 0; i < STEPS_PER_LOOP; i++) {
      const before = world.rays.length;
      advance(world, i / STEPS_PER_LOOP);
      if (world.rays.length > before) emitted.push(world.rays.length - before);
    }
    expect(emitted).toEqual([24, 42, 82, 244]);
  });

  test("a ray glances off a wall: it turns back, and the wall lights up in its colour", () => {
    const world = createWorld([wall(600, 0, 600, 1024)], createRandom(6), 1024, 1024);
    // Only the first burst, at 0.1 of the loop, then let it fly.
    for (let i = 0; i <= 0.1 * STEPS_PER_LOOP; i++) advance(world, i / STEPS_PER_LOOP);
    const rightward = world.rays.filter((ray) => ray.vx > 4)[0];
    for (let i = 0; i < 40; i++) advance(world, 0.15);
    expect(rightward.vx).toBeLessThan(0);
    expect(rightward.x).toBeLessThan(600);
    expect(world.segments[0].illumination).toBeGreaterThan(0);
    // Lit in the colour of the last ray to meet it, one of those that bounced.
    expect(world.rays.filter((ray) => ray.bounces > 0).map((ray) => ray.hue)).toContain(world.segments[0].lastHue);
  });

  test("lit walls fade, a little every step", () => {
    const world = createWorld([{ ...wall(0, 0, 0, 8), illumination: 1 }], createRandom(6), 1024, 1024);
    advance(world, 0.05);
    expect(world.segments[0].illumination).toBeCloseTo(0.994, 12);
  });
});

describe("Day 06's edges", () => {
  test("are traced wherever the brightness changes, on an 8 px grid: around a bright square", () => {
    const size = 64;
    const data = new Uint8ClampedArray(size * size * 4);
    for (let y = 16; y < 48; y++) for (let x = 16; x < 48; x++) data.set([255, 255, 255, 255], (y * size + x) * 4);
    const segments = extractEdges({ data, width: size, height: size });
    // The square's sides, four cells long each: vertical walls left and right, horizontal walls above and below.
    expect(segments.filter((s) => s.x1 === s.x2)).toHaveLength(8);
    expect(segments.filter((s) => s.y1 === s.y2)).toHaveLength(8);
  });
});

describe("a visitor's light", () => {
  test("a click sends a ring of rays out from where it lands", async () => {
    const { shine } = await import("./composition");
    const world = createWorld([], createRandom(6), 1024, 1024);
    shine(world, 100, 200);
    expect(world.rays.length).toBe(42);
    expect(world.rays.every((ray) => ray.x === 100 && ray.y === 200)).toBe(true);
  });
});
