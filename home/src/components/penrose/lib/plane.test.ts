import { describe, expect, test } from "bun:test";
import {
  clipSegment,
  deflate,
  depthFor,
  EDGE_PX,
  edgePx,
  hatchThick,
  PHI,
  rhombCounts,
  ROOT_EDGE,
  sun,
  THICK,
  THIN,
  trianglesIn,
  uniqueEdges,
  worldRect,
  type Triangle
} from "./plane";

function area(t: Triangle): number {
  return Math.abs((t.bx - t.ax) * (t.cy - t.ay) - (t.cx - t.ax) * (t.by - t.ay)) / 2;
}

function legs(t: Triangle): [number, number] {
  return [Math.hypot(t.bx - t.ax, t.by - t.ay), Math.hypot(t.cx - t.ax, t.cy - t.ay)];
}

/** Every triangle `depth` deflations below the sun, culling nothing. */
function everything(depth: number): Triangle[] {
  let triangles = sun();
  for (let n = 0; n < depth; n++) triangles = triangles.flatMap(deflate);
  return triangles;
}

describe("deflate", () => {
  test("keeps the area and shortens every leg by φ, apex angles and all", () => {
    for (const t of everything(3)) {
      const children = deflate(t);
      expect(children.reduce((sum, child) => sum + area(child), 0) / area(t)).toBeCloseTo(1, 9);
      const [leg] = legs(t);
      for (const child of children) {
        const [a, b] = legs(child);
        expect(a / leg).toBeCloseTo(1 / PHI, 9);
        expect(b / leg).toBeCloseTo(1 / PHI, 9);
        // Thin triangles are 36° at the apex, thick ones 108°.
        const apex =
          (Math.acos(
            ((child.bx - child.ax) * (child.cx - child.ax) + (child.by - child.ay) * (child.cy - child.ay)) / (a * b)
          ) *
            180) /
          Math.PI;
        expect(apex).toBeCloseTo(child.kind === THIN ? 36 : 108, 6);
      }
    }
  });

  test("tends to φ thick rhombs for every thin one", () => {
    const { thick, thin } = rhombCounts(everything(12));
    expect(thick / thin).toBeCloseTo(PHI, 3);
  });
});

describe("trianglesIn", () => {
  test("finds every triangle that reaches into the view, and few beyond it", () => {
    // Deep enough to be fine-grained, shallow enough to check against the whole sun.
    const depth = 9;
    const edge = ROOT_EDGE / PHI ** depth;
    const rect = { left: -3 * edge, top: -2 * edge, right: 4 * edge, bottom: 5 * edge };
    const found = trianglesIn(rect, depth);
    const touches = (t: Triangle) =>
      Math.max(t.ax, t.bx, t.cx) >= rect.left &&
      Math.min(t.ax, t.bx, t.cx) <= rect.right &&
      Math.max(t.ay, t.by, t.cy) >= rect.top &&
      Math.min(t.ay, t.by, t.cy) <= rect.bottom;
    const wanted = everything(depth).filter(touches);
    expect(wanted.length).toBeGreaterThan(10);
    const key = (t: Triangle) => [t.ax, t.ay, t.bx, t.by].map((v) => Math.round(v / edge / 1e-6)).join(",");
    const keys = new Set(found.map(key));
    for (const t of wanted) expect(keys.has(key(t))).toBe(true);
  });
});

describe("depthFor", () => {
  test("keeps the edges on screen inside the band at every zoom", () => {
    let depth = 0;
    for (let zoom = 1e-3; zoom <= 1e5; zoom *= 1.07) {
      depth = depthFor(depth, zoom, 1100, 800);
      const px = edgePx(depth, zoom);
      expect(px).toBeGreaterThanOrEqual(EDGE_PX.low);
      expect(px).toBeLessThanOrEqual(EDGE_PX.high);
    }
  });

  test("holds its depth while the edges stay in the band", () => {
    const depth = depthFor(0, 1, 1100, 800);
    expect(depthFor(depth, 1.3, 1100, 800)).toBe(depth);
    expect(depthFor(depth, 1 / 1.3, 1100, 800)).toBe(depth);
  });
});

describe("worldRect", () => {
  test("puts the view's point under the centre crossing", () => {
    const rect = worldRect({ x: 10, y: -5, zoom: 2 }, 400, 300, 192, 144);
    expect(rect).toEqual({ left: 10 - 96, top: -5 - 72, right: 10 + 104, bottom: -5 + 78 });
  });
});

describe("uniqueEdges", () => {
  test("draws each rhomb edge once: a rhomb's four, shared ones once", () => {
    const depth = 10;
    const edge = ROOT_EDGE / PHI ** depth;
    const triangles = trianglesIn({ left: -2 * edge, top: -2 * edge, right: 2 * edge, bottom: 2 * edge }, depth);
    const edges = uniqueEdges(triangles, edge);
    // Two legs a triangle, most of them shared: far fewer than twice the triangles.
    expect(edges.length / 4).toBeLessThan(triangles.length * 2);
    expect(edges.length / 4).toBeGreaterThan(triangles.length / 2);
    for (let i = 0; i < edges.length; i += 4) {
      expect(Math.hypot(edges[i + 2] - edges[i], edges[i + 3] - edges[i + 1]) / edge).toBeCloseTo(1, 6);
    }
  });
});

describe("hatchThick", () => {
  test("hatches only thick triangles, inside them, the lines `spacing` apart", () => {
    const thick: Triangle = { kind: THICK, ax: 0, ay: 0, bx: 10, by: 0, cx: 0, cy: 10 };
    const thin: Triangle = { ...thick, kind: THIN };
    const lines: number[][] = [];
    hatchThick([thick, thin], 45, 1, (...ends) => lines.push(ends));
    // Across the hatching is (y - x)/√2: from -7.07 to 7.07 over the triangle, so levels -7 to 7, the thin one none.
    expect(lines.length).toBe(15);
    for (const [x1, y1, x2, y2] of lines) {
      for (const [x, y] of [
        [x1, y1],
        [x2, y2]
      ]) {
        expect(x).toBeGreaterThanOrEqual(-1e-9);
        expect(y).toBeGreaterThanOrEqual(-1e-9);
        expect(x + y).toBeLessThanOrEqual(10 + 1e-9);
      }
      expect(y2 - y1).toBeCloseTo(x2 - x1, 9);
    }
  });
});

describe("clipSegment", () => {
  const rect = { left: 0, top: 0, right: 10, bottom: 10 };
  test("keeps what is inside, cuts what crosses, drops what misses", () => {
    expect(clipSegment(1, 1, 9, 9, rect)).toEqual([1, 1, 9, 9]);
    expect(clipSegment(-5, 5, 15, 5, rect)).toEqual([0, 5, 10, 5]);
    expect(clipSegment(-5, -5, -1, 20, rect)).toBeNull();
  });
});
