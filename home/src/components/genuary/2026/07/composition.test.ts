import { describe, expect, test } from "bun:test";
import { createRandom } from "@/components/genuary/2026/lib/random";
import { addAgent, AGENT_TYPES, createWorld, GRID_SIZE, stepWorld, type Bit } from "./composition";

const ALL_ON: Bit[] = [1, 1, 1, 1, 1, 1, 1, 1];
const ALL_OFF: Bit[] = [0, 0, 0, 0, 0, 0, 0, 0];
const ONE_ON: Bit[] = [1, 0, 0, 0, 0, 0, 0, 0];

describe("Day 07's operations, cell and its eight neighbours", () => {
  test("XOR flips the cell", () => {
    expect(AGENT_TYPES.XOR.operate(0, ALL_OFF)).toBe(1);
    expect(AGENT_TYPES.XOR.operate(1, ALL_ON)).toBe(0);
  });
  test("AND is on only when every neighbour is; NAND the opposite", () => {
    expect([ALL_ON, ONE_ON, ALL_OFF].map((n) => AGENT_TYPES.AND.operate(0, n))).toEqual([1, 0, 0]);
    expect([ALL_ON, ONE_ON, ALL_OFF].map((n) => AGENT_TYPES.NAND.operate(0, n))).toEqual([0, 1, 1]);
  });
  test("OR is on when any neighbour is; NOR the opposite", () => {
    expect([ALL_ON, ONE_ON, ALL_OFF].map((n) => AGENT_TYPES.OR.operate(0, n))).toEqual([1, 1, 0]);
    expect([ALL_ON, ONE_ON, ALL_OFF].map((n) => AGENT_TYPES.NOR.operate(0, n))).toEqual([0, 0, 1]);
  });
  test("XNOR is on when an even number of neighbours are", () => {
    expect([ALL_ON, ONE_ON, ALL_OFF].map((n) => AGENT_TYPES.XNOR.operate(1, n))).toEqual([1, 0, 1]);
  });
});

describe("Day 07's agents", () => {
  test("six, one of each operation, each painting the cell it stands on in its colour", () => {
    const world = createWorld(createRandom(7));
    expect(world.agents.map((agent) => agent.type.name)).toEqual(["XOR", "AND", "OR", "NAND", "NOR", "XNOR"]);
    stepWorld(world, 0);
    for (const agent of world.agents) expect(world.grid[agent.y][agent.x].color).toBe(agent.type.color);
  });

  test("they walk the grid and wrap around its edges", () => {
    const world = createWorld(createRandom(7));
    for (let i = 0; i < 2000; i++) stepWorld(world, i * 0.05);
    for (const agent of world.agents) {
      expect(agent.x).toBeGreaterThanOrEqual(0);
      expect(agent.x).toBeLessThan(GRID_SIZE);
      expect(agent.y).toBeGreaterThanOrEqual(0);
      expect(agent.y).toBeLessThan(GRID_SIZE);
    }
    // Some cells far from where they started have been painted by now.
    expect(world.grid.flat().filter((cell) => cell.color).length).toBeGreaterThan(200);
  });

  test("a visitor's click adds the next operation's agent where it lands", () => {
    const world = createWorld(createRandom(7));
    addAgent(world, 10, 20);
    const added = world.agents[world.agents.length - 1];
    expect([added.x, added.y, added.type.name]).toEqual([10, 20, "XOR"]);
  });
});
