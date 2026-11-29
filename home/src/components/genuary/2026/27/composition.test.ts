import { describe, expect, test } from "bun:test";
import { cubeField, seedField } from "./composition";

const SIZE = 1024;
const seeded = (field: Float32Array) => {
  const at: [number, number][] = [];
  for (let i = 0; i < SIZE * SIZE; i++) if (field[i * 4 + 1] > 0) at.push([i % SIZE, Math.floor(i / SIZE)]);
  return at;
};

describe("Day 27's starts", () => {
  test("January's seeds: the first chemical everywhere, and five dots of the second, at the middle and around it", () => {
    const field = seedField(SIZE, SIZE);
    expect(field[0]).toBe(1);
    expect(seeded(field)).toEqual([
      [307, 307],
      [716, 307],
      [512, 512],
      [307, 716],
      [716, 716]
    ]);
  });

  test("the cube template fills a hexagon of side 0.15 about the middle: three rhombi meeting at the centre", () => {
    const at = seeded(cubeField(SIZE, SIZE));
    const hexagon = ((3 * Math.sqrt(3)) / 2) * 0.15 ** 2 * SIZE * SIZE;
    expect(at.length / hexagon).toBeCloseTo(1, 2);
    const [cx, cy] = at.reduce(([x, y], [u, v]) => [x + u / at.length, y + v / at.length], [0, 0]);
    expect(cx).toBeCloseTo(512, -1);
    expect(cy).toBeCloseTo(512, -1);
    expect(Math.max(...at.map(([x, y]) => Math.hypot(x - 512, y - 512)))).toBeLessThan(0.15 * SIZE + 2);
  });
});
