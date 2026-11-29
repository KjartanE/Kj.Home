import { describe, expect, test } from "bun:test";
import { createRandom } from "@/components/genuary/2026/lib/random";
import { createWorld, GRID_H, GRID_W, stepWorld, trailColours } from "./composition";

const worldOf = (seed: number) => {
  const random = createRandom(seed);
  return createWorld(() => random.value());
};
const sum = (grid: Float32Array) => grid.reduce((total, value) => total + value, 0);

describe("Day 29's mould", () => {
  test("it starts with fifteen thousand agents strewn over the grid, patient zero alone at the middle with the mutation", () => {
    const { agents } = worldOf(29);
    expect(agents).toHaveLength(15000);
    expect(agents[0]).toMatchObject({ x: GRID_W / 2, y: GRID_H / 2, type: 1 });
    expect(agents.slice(1).every((a) => a.type === 0)).toBe(true);
    for (const a of agents) {
      expect(a.x).toBeGreaterThanOrEqual(0);
      expect(a.x).toBeLessThan(GRID_W);
    }
  });

  test("each step the trail spreads without loss, keeps 0.6 of itself, and every agent leaves its own: 0.7 normal, 0.4 mutant", () => {
    const world = worldOf(29);
    stepWorld(world);
    expect(sum(world.density)).toBeCloseTo(0.7 * 14999, 0);
    expect(sum(world.densityMutant)).toBeCloseTo(0.4, 6);
    const [normal, mutant] = [sum(world.density), sum(world.densityMutant)];
    stepWorld(world);
    const carriers = world.agents.filter((a) => a.type === 1).length;
    expect(sum(world.density)).toBeCloseTo(0.6 * normal + 0.7 * (15000 - carriers), 0);
    expect(sum(world.densityMutant)).toBeCloseTo(0.6 * mutant + 0.4 * carriers, 4);
  });

  // January's blue (70, 100, 220) and orange (255, 160, 50), at the brightness a lone full cell gets: 0.15 + 0.85 × 0.7.
  test("a cell of only the normal trail is January's blue, one of only the mutant its orange", () => {
    const world = worldOf(29);
    world.density[0] = 1;
    world.densityMutant[1] = 1;
    const colours = trailColours(world);
    expect([...colours.slice(0, 4)]).toEqual([52, 74, 163, 255]);
    expect([...colours.slice(4, 8)]).toEqual([189, 119, 37, 255]);
  });
});
