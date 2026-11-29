import { describe, expect, test } from "bun:test";
import { createRandom } from "@/components/genuary/2026/lib/random";
import { attractionAt, createParticles, STEPS_PER_SECOND, step, LOOP } from "./composition";

describe("Day 05's pull toward the word", () => {
  test("none for the first tenth, easing in to full by 0.6, held to 0.8, let go by the loop's end", () => {
    expect(attractionAt(0.05)).toBe(0);
    // Halfway through the easing in: easeInOutCubic(0.5) is 0.5.
    expect(attractionAt(0.35)).toBeCloseTo(0.5, 12);
    expect(attractionAt(0.7)).toBe(1);
    // Halfway through letting go.
    expect(attractionAt(0.9)).toBeCloseTo(0.5, 12);
    expect(attractionAt(0.999)).toBeCloseTo(0, 6);
  });
});

describe("Day 05's particles", () => {
  // A stand-in for the word: a band across the middle.
  const targets = Array.from({ length: 400 }, (_, i) => ({
    x: 424 + (i % 100) * 12,
    y: 964 + Math.floor(i / 100) * 40
  }));

  /** Runs the particles from the start to `playhead` of the loop, as the port does, a step at a time. */
  function runTo(playhead: number) {
    const random = createRandom(5);
    const particles = createParticles(targets, random, 2000, 2048, 2048);
    const steps = Math.round(playhead * LOOP * STEPS_PER_SECOND);
    for (let i = 0; i < steps; i++) step(particles, i / (LOOP * STEPS_PER_SECOND), random);
    const distances = particles.map((p) => Math.hypot(p.targetX - p.x, p.targetY - p.y));
    return distances.reduce((sum, d) => sum + d, 0) / distances.length;
  }

  test("they start scattered across the canvas", () => {
    expect(runTo(0)).toBeGreaterThan(300);
  });

  test("by the hold they have gathered on the word", () => {
    expect(runTo(0.75)).toBeLessThan(20);
  });

  test("by the loop's end they have drifted back out", () => {
    expect(runTo(0.99)).toBeGreaterThan(200);
  });
});
