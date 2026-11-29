import { describe, expect, test } from "bun:test";
import { createRandom } from "@/components/genuary/2026/lib/random";
import { createLine, JANUARY } from "./composition";

const randomOf = (seed: number) => {
  const random = createRandom(seed);
  return () => random.value();
};

describe("Day 25's line", () => {
  test("it starts as January's: twenty nodes on a circle of 10 about the middle", () => {
    const line = createLine(JANUARY, 1280, 720, randomOf(25));
    expect(line.nodes).toHaveLength(20);
    for (const { position } of line.nodes) expect(Math.hypot(position.x - 640, position.y - 360)).toBeCloseTo(10, 9);
  });

  test("a step splits every edge grown longer than the most an edge may be, with a node at its midpoint", () => {
    const line = createLine({ ...JANUARY, nodesStart: 4, rayStart: 100 }, 1280, 720, randomOf(25));
    line.run();
    expect(line.nodes).toHaveLength(8);
    for (let i = 1; i < 8; i += 2) {
      const [before, mid, after] = [line.nodes[i - 1], line.nodes[i], line.nodes[(i + 1) % 8]];
      expect(mid.position.x).toBeCloseTo((before.position.x + after.position.x) / 2, 9);
      expect(mid.position.y).toBeCloseTo((before.position.y + after.position.y) / 2, 9);
    }
  });

  test("it grows no further than its most nodes, and keeps moving", () => {
    const line = createLine({ ...JANUARY, maxNodes: 300 }, 1280, 720, randomOf(25));
    for (let i = 0; i < 200; i++) line.run();
    expect(line.nodes).toHaveLength(300);
    const before = line.nodes.map((node) => node.position.x);
    line.run();
    expect(line.nodes.map((node) => node.position.x)).not.toEqual(before);
  });
});
