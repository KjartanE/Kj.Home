import { describe, expect, test } from "bun:test";
import { Camera3D } from "./camera";
import { LatticeOccluder } from "./lattice-occluder";
import { Occluder } from "./occluder";
import { Projection } from "./projection";
import { Renderer, type PathPoint } from "./renderer";
import { SCENE_NAMES, SCENES, boxQuads } from "./scenes";
import { clipSegment, toSvg } from "./svg";
import type { Quad } from "./types";

/** Projects world points through a camera at the origin looking down +z. */
function projector(curvature: number) {
  const projection = new Projection(800, 600);
  projection.setCurvature(curvature);
  const camera = new Camera3D();
  const basis = camera.basis();
  return (x: number, y: number, z: number): PathPoint | null => {
    const v = camera.toCam(x, y, z, basis);
    const s = projection.project(v);
    if (s) s.d = Math.hypot(v.x, v.y, v.z);
    return s;
  };
}

describe("projection", () => {
  test("classical perspective keeps a straight line straight", () => {
    const line = new Renderer().build([[-300, 100, 200, 300, 100, 200]], projector(0))[0];
    const [a, b] = [line[0], line[line.length - 1]];
    for (const point of line) {
      const cross = (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x);
      expect(Math.abs(cross) / Math.hypot(b.x - a.x, b.y - a.y)).toBeLessThan(0.5);
    }
  });

  test("stereographic bends a straight line into a circular arc", () => {
    const line = new Renderer().build([[-600, 150, 200, 600, 150, 200]], projector(0.5))[0];
    // The circle through three of its points holds every other one within a pixel.
    const [p, q, r] = [line[0], line[Math.floor(line.length / 2)], line[line.length - 1]];
    const d = 2 * (p.x * (q.y - r.y) + q.x * (r.y - p.y) + r.x * (p.y - q.y));
    const ux =
      ((p.x ** 2 + p.y ** 2) * (q.y - r.y) +
        (q.x ** 2 + q.y ** 2) * (r.y - p.y) +
        (r.x ** 2 + r.y ** 2) * (p.y - q.y)) /
      d;
    const uy =
      ((p.x ** 2 + p.y ** 2) * (r.x - q.x) +
        (q.x ** 2 + q.y ** 2) * (p.x - r.x) +
        (r.x ** 2 + r.y ** 2) * (q.x - p.x)) /
      d;
    const radius = Math.hypot(p.x - ux, p.y - uy);
    for (const point of line) expect(Math.abs(Math.hypot(point.x - ux, point.y - uy) - radius)).toBeLessThan(1);
    // And it is bent: the middle stands off the chord.
    const sag = Math.abs((r.x - p.x) * (q.y - p.y) - (r.y - p.y) * (q.x - p.x)) / Math.hypot(r.x - p.x, r.y - p.y);
    expect(sag).toBeGreaterThan(10);
  });

  test("keeps the field of view across curvatures: the view's edge lands on the canvas's edge", () => {
    for (const curvature of [0, 0.5, 0.9]) {
      const projection = new Projection(800, 600);
      projection.setCurvature(curvature);
      projection.setFov(100);
      const half = (50 * Math.PI) / 180;
      const edge = projection.project({ x: Math.sin(half), y: 0, z: Math.cos(half) });
      expect(edge?.x).toBeCloseTo(800, 6);
    }
  });
});

describe("hidden lines", () => {
  const box: Quad[] = [];
  boxQuads(-50, -50, 300, 50, 50, 400, box);
  const occluder = new Occluder(box, { x: 0, y: 0, z: 0 });

  test("a point behind a solid is hidden; one beside it or in front isn't", () => {
    expect(occluder.isHidden(0, 0, 600)).toBe(true);
    expect(occluder.isHidden(300, 0, 600)).toBe(false);
    expect(occluder.isHidden(0, 0, 200)).toBe(false);
  });

  test("a line passing behind the box is cut where the box hides it", () => {
    const pieces = new Renderer().build([[-400, 0, 600, 400, 0, 600]], projector(0), occluder);
    expect(pieces.length).toBe(2);
  });

  test("from inside one of the lattice's rods, it doesn't hide the view", () => {
    const lattice = new LatticeOccluder({
      spacing: [90, 90, 90],
      beam: 7,
      boxLimit: 10_000,
      camBuild: { x: 0, y: 0, z: 0 },
      thin: null
    });
    // At the origin the camera is inside the rods along x, y and z.
    lattice.setCamera({ x: 0, y: 0, z: 0 });
    expect(lattice.isHidden(0, 0, 40)).toBe(false);
    // From the middle of a bay, the rod along z at (90, 0) hides what is straight behind it.
    lattice.setCamera({ x: 45, y: 45, z: 45 });
    expect(lattice.isHidden(135, -45, 45)).toBe(true);
  });
});

describe("scenes", () => {
  test("every scene builds with its defaults, with lines to draw (the endless lattice keeps none)", () => {
    for (const name of SCENE_NAMES) {
      const params = Object.fromEntries(SCENES[name].params.map(({ key, value }) => [key, value]));
      const scene = SCENES[name].build(params, true);
      expect([name, scene.segments.length > 0]).toEqual([name, name !== "Cubic Lattice"]);
    }
  });
});

describe("svg", () => {
  test("clips to the page and fits the drawing inside A3's margins", () => {
    expect(clipSegment(-10, 5, 10, 5, 0, 0, 10, 10)).toEqual([0, 5, 10, 5]);
    const svg = toSvg(
      [
        [
          { x: 0, y: 0 },
          { x: 800, y: 600 }
        ]
      ],
      800,
      600
    );
    expect(svg).toContain('width="420mm" height="297mm"');
    const numbers = [...svg.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
    for (const [x, y] of numbers) {
      expect(x).toBeGreaterThanOrEqual(15);
      expect(x).toBeLessThanOrEqual(405);
      expect(y).toBeGreaterThanOrEqual(15);
      expect(y).toBeLessThanOrEqual(282);
    }
  });

  test("an endless view plots in depth bands, a line split where it crosses one", () => {
    const line = [
      { x: 0, y: 0, d: 100 },
      { x: 100, y: 0, d: 300 }
    ];
    const svg = toSvg([line], 800, 600, [
      { max: 200, width: 0.45 },
      { max: Infinity, width: 0.2 }
    ]);
    expect(svg.match(/<path/g)).toHaveLength(2);
  });
});
