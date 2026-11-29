import { describe, expect, test } from "bun:test";
import { distanceAfter, endOf, generation, grow, penAt, START_STEP, tilesOf } from "./tiling";

const PHI = (1 + Math.sqrt(5)) / 2;

function vertices(n: number): Set<string> {
  const { positions } = generation(n);
  const names = new Set<string>();
  for (let index = 0; index < positions.length; index += 3) {
    names.add(`${Math.round(positions[index] * 1000)},${Math.round(positions[index + 1] * 1000)}`);
  }
  return names;
}

describe("the tiling's generations", () => {
  test("each keeps its edges once: 15, 50, 135, 370 and 995 for the first five", () => {
    expect([1, 2, 3, 4, 5].map((n) => generation(n).edges)).toEqual([15, 50, 135, 370, 995]);
  });

  test("every edge is one step long, and each generation's step is the last one's over the golden ratio", () => {
    const { positions, edges, step } = generation(4);

    expect(step).toBeCloseTo(START_STEP / PHI ** 4, 9);
    for (let edge = 0; edge < edges; edge++) {
      const [x1, y1, , x2, y2] = positions.subarray(edge * 6, edge * 6 + 6);
      expect(Math.hypot(x2 - x1, y2 - y1)).toBeCloseTo(step, 3);
    }
  });

  test("each generation keeps every vertex of the one before, so it draws finer over it", () => {
    for (let n = 1; n < 6; n++) {
      const finer = vertices(n + 1);
      for (const vertex of vertices(n)) expect(finer.has(vertex)).toBe(true);
    }
  });

  test("every generation covers the same patch around the centre", () => {
    for (let n = 1; n <= 7; n++) {
      const { positions } = generation(n);
      let radius = 0;
      for (let index = 0; index < positions.length; index += 3) {
        radius = Math.max(radius, Math.hypot(positions[index], positions[index + 1]));
      }
      expect(radius / START_STEP).toBeGreaterThan(0.99);
      expect(radius / START_STEP).toBeLessThan(1.13);
    }
  });
});

describe("the pen growing generations one after another", () => {
  const growth = grow(3);
  const [first, second, third] = growth.generations;

  test("it starts on generation 1 with nothing drawn", () => {
    expect(penAt(growth, 0)).toEqual({ edges: 0, generation: 1, partial: 0, into: 0 });
  });

  test("it draws each edge over one step of travel", () => {
    const pen = penAt(growth, first.step * 2.5);

    expect(pen).toMatchObject({ edges: 2, generation: 1 });
    expect(pen.partial).toBeCloseTo(0.5, 9);
    expect(pen.into).toBeCloseTo(first.step * 2.5, 9);
  });

  test("once a generation is down it starts the next", () => {
    expect(penAt(growth, growth.starts[1])).toEqual({ edges: first.edges, generation: 2, partial: 0, into: 0 });
    expect(penAt(growth, growth.starts[1] + second.step * 3.5)).toMatchObject({
      edges: first.edges + 3,
      generation: 2
    });
  });

  test("at the end every edge is down and it stays on the last generation", () => {
    const all = first.edges + second.edges + third.edges;

    expect(penAt(growth, growth.starts[3])).toMatchObject({ edges: all, generation: 3, partial: 0 });
    expect(penAt(growth, growth.starts[3] * 2)).toMatchObject({ edges: all, generation: 3, partial: 0 });
  });
});

describe("the pen resting between generations", () => {
  const rest = 50;
  const growth = grow(3, rest);
  const [first, second, third] = growth.generations;
  const length = (index: number) => growth.generations[index].edges * growth.generations[index].step;

  test("it rests after each generation but the last", () => {
    expect(growth.starts[1]).toBeCloseTo(length(0) + rest, 9);
    expect(growth.starts[2]).toBeCloseTo(length(0) + length(1) + 2 * rest, 9);
    expect(endOf(growth)).toBeCloseTo(length(0) + length(1) + length(2) + 2 * rest, 9);
  });

  test("while it rests, the generation is all down, nothing is partway, and it is still that generation", () => {
    const resting = penAt(growth, length(0) + rest / 2);

    expect(resting).toMatchObject({ edges: first.edges, generation: 1, partial: 0 });
    expect(resting.into).toBeCloseTo(length(0) + rest / 2, 9);
  });

  test("the next generation begins once the rest is over", () => {
    expect(penAt(growth, growth.starts[1])).toEqual({ edges: first.edges, generation: 2, partial: 0, into: 0 });
    expect(penAt(growth, growth.starts[2] + third.step / 2)).toMatchObject({
      edges: first.edges + second.edges,
      generation: 3
    });
  });
});

describe("where the pen goes when the growth changes", () => {
  const rest = 50;
  const five = grow(5, rest);
  const six = grow(6, rest);
  const four = grow(4, rest);

  test("the first time, to the end: the drawing opens finished", () => {
    expect(distanceAfter(null, 0, five)).toBe(endOf(five));
  });

  test("a finished drawing that grows on starts the new generation at once, without resting first", () => {
    const distance = distanceAfter(five, endOf(five), six);

    expect(distance).toBe(six.starts[5]);
    expect(penAt(six, distance)).toMatchObject({ generation: 6, partial: 0, into: 0 });
  });

  test("a drawing still growing keeps its place", () => {
    const halfway = five.starts[2] + 10;

    expect(distanceAfter(five, halfway, six)).toBe(halfway);
    expect(distanceAfter(five, halfway, four)).toBe(halfway);
  });

  test("fewer generations finish it early", () => {
    expect(distanceAfter(five, endOf(five), four)).toBe(endOf(four));
  });
});

describe("the rhombs of each generation", () => {
  const thickCounts = [5, 10, 35, 100, 285, 790, 2135];
  const counts = [5, 20, 60, 170, 470, 1290, 3470];

  test("every face inside the patch is a rhomb: 5, 20, 60, 170, 470, 1290 and 3470 of them, thick ones among them", () => {
    expect([1, 2, 3, 4, 5, 6, 7].map((n) => tilesOf(n).count)).toEqual(counts);
    expect([1, 2, 3, 4, 5, 6, 7].map((n) => tilesOf(n).thick.reduce((sum, thick) => sum + thick, 0))).toEqual(
      thickCounts
    );
  });

  test("they fill the patch with no gaps: vertices − edges + rhombs is 1", () => {
    for (let n = 1; n <= 7; n++) {
      expect(vertices(n).size - generation(n).edges + tilesOf(n).count).toBe(1);
    }
  });

  test("each has four sides one step long, and the angles of a thick or a thin rhomb", () => {
    const { corners, thick, count } = tilesOf(5);
    const { step } = generation(5);
    for (let tile = 0; tile < count; tile++) {
      const at = (corner: number) => [corners[tile * 8 + (corner % 4) * 2], corners[tile * 8 + (corner % 4) * 2 + 1]];
      for (let corner = 0; corner < 4; corner++) {
        const [ax, ay] = at(corner);
        const [bx, by] = at(corner + 1);
        expect(Math.hypot(bx - ax, by - ay)).toBeCloseTo(step, 3);
      }
      const [ax, ay] = at(0);
      const [bx, by] = at(1);
      const [dx, dy] = at(3);
      const degrees = (Math.acos(((bx - ax) * (dx - ax) + (by - ay) * (dy - ay)) / step ** 2) * 180) / Math.PI;
      expect(thick[tile] ? [72, 108] : [36, 144]).toContainEqual(Math.round(degrees));
    }
  });

  test("every edge borders one rhomb or two, and a rhomb is closed by the last of its four edges", () => {
    for (let n = 1; n <= 6; n++) {
      const { edgeTiles, closedAt, count } = tilesOf(n);
      const last = new Array<number>(count).fill(-1);
      const sides = new Array<number>(count).fill(0);
      for (let edge = 0; edge < generation(n).edges; edge++) {
        expect(edgeTiles[edge * 2]).toBeGreaterThanOrEqual(0);
        for (const tile of [edgeTiles[edge * 2], edgeTiles[edge * 2 + 1]]) {
          if (tile < 0) continue;
          last[tile] = Math.max(last[tile], edge);
          sides[tile]++;
        }
      }
      expect(sides.every((side) => side === 4)).toBe(true);
      expect(Array.from(closedAt)).toEqual(last);
    }
  });

  test("a rhomb's parents in the generation before hold its centre, and only rhombs at the rim have none", () => {
    for (let n = 2; n <= 7; n++) {
      const { parents, centres, edgeTiles, count } = tilesOf(n);
      const coarser = tilesOf(n - 1);
      // The rim's rhombs and their neighbours: the coarser patch's rim is jagged differently, so its bays leave a few
      // rhombs just inside the finer rim outside every coarser one.
      const edges = generation(n).edges;
      const onRim = new Set<number>();
      for (let edge = 0; edge < edges; edge++) if (edgeTiles[edge * 2 + 1] < 0) onRim.add(edgeTiles[edge * 2]);
      const atRim = new Set(onRim);
      for (let edge = 0; edge < edges; edge++) {
        const [a, b] = [edgeTiles[edge * 2], edgeTiles[edge * 2 + 1]];
        if (b >= 0 && (onRim.has(a) || onRim.has(b))) atRim.add(a).add(b);
      }

      for (let tile = 0; tile < count; tile++) {
        const found = [parents[tile * 2], parents[tile * 2 + 1]].filter((parent) => parent >= 0);
        if (found.length === 0) expect(atRim.has(tile)).toBe(true);
        for (const parent of found) {
          // Within the parent's bounding box, at least.
          const xs = [0, 1, 2, 3].map((corner) => coarser.corners[parent * 8 + corner * 2]);
          const ys = [0, 1, 2, 3].map((corner) => coarser.corners[parent * 8 + corner * 2 + 1]);
          expect(centres[tile * 2]).toBeGreaterThanOrEqual(Math.min(...xs) - 1e-3);
          expect(centres[tile * 2]).toBeLessThanOrEqual(Math.max(...xs) + 1e-3);
          expect(centres[tile * 2 + 1]).toBeGreaterThanOrEqual(Math.min(...ys) - 1e-3);
          expect(centres[tile * 2 + 1]).toBeLessThanOrEqual(Math.max(...ys) + 1e-3);
        }
      }
    }
  });

  test("generation 1 has no parents", () => {
    expect(Array.from(tilesOf(1).parents).every((parent) => parent === -1)).toBe(true);
  });
});
