import { describe, expect, test } from "bun:test";
import { analyse, facetColours, hatch, samplePoints, selectAccents, triangulate, type Raster } from "./pipeline";

/** A dark photo with a white square in the middle, `size` pixels a side. */
function squarePhoto(size: number): Raster {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const inside = x >= size / 4 && x < (3 * size) / 4 && y >= size / 4 && y < (3 * size) / 4;
      data.set(inside ? [240, 240, 240, 255] : [20, 30, 40, 255], (y * size + x) * 4);
    }
  }
  return { width: size, height: size, data };
}

const photo = squarePhoto(64);
const fields = analyse(photo, { softness: 2, gamma: 1 });
const points = samplePoints(fields, { count: 400, bias: 0.8, border: 8, seed: 1337 }).points;
const mesh = triangulate(points, 400, 400, fields, { passes: 2, detail: 0.08, minArea: 50 });

describe("analyse", () => {
  test("finds the square's edges and its light", () => {
    const at = (values: Float32Array, x: number, y: number) => values[y * fields.width + x];
    expect(at(fields.edge, 16, 32)).toBeGreaterThan(0.5);
    expect(at(fields.edge, 32, 32)).toBeLessThan(0.1);
    expect(at(fields.lum, 32, 32)).toBeGreaterThan(0.9);
    expect(at(fields.lum, 4, 4)).toBeLessThan(0.15);
  });
});

describe("samplePoints", () => {
  test("lays the same points for the same seed, the frame's corners first", () => {
    const again = samplePoints(fields, { count: 400, bias: 0.8, border: 8, seed: 1337 }).points;
    expect(again).toEqual(points);
    expect(Array.from(points.slice(0, 8))).toEqual([0, 0, 1, 0, 1, 1, 0, 1]);
  });

  test("draws points towards the edges as the bias rises", () => {
    const nearEdges = (bias: number) => {
      const { points: laid } = samplePoints(fields, { count: 600, bias, border: 0, seed: 9 });
      let near = 0;
      for (let i = 8; i < laid.length; i += 2) {
        const [u, v] = [laid[i], laid[i + 1]];
        const fromSide = Math.min(Math.abs(u - 0.25), Math.abs(u - 0.75), Math.abs(v - 0.25), Math.abs(v - 0.75));
        if (fromSide < 0.06) near++;
      }
      return near;
    };
    expect(nearEdges(1)).toBeGreaterThan(nearEdges(0) * 1.5);
  });
});

describe("triangulate", () => {
  test("covers the whole frame with facets", () => {
    let total = 0;
    for (const { a, b, c } of mesh.facets) {
      const { coords } = mesh;
      total +=
        0.5 *
        Math.abs(
          (coords[2 * b] - coords[2 * a]) * (coords[2 * c + 1] - coords[2 * a + 1]) -
            (coords[2 * c] - coords[2 * a]) * (coords[2 * b + 1] - coords[2 * a + 1])
        );
    }
    expect(total).toBeCloseTo(400 * 400, 3);
  });

  test("splits busy facets: refining adds points", () => {
    const plain = triangulate(points, 400, 400, fields, { passes: 0, detail: 0.08, minArea: 50 });
    expect(mesh.coords.length).toBeGreaterThan(plain.coords.length);
  });

  test("lists each edge once: Euler's count for a triangulated rectangle", () => {
    // V - E + F = 1 for a planar triangulation of a disc.
    expect(mesh.coords.length / 2 - mesh.edges.length / 2 + mesh.facets.length).toBe(1);
  });

  test("takes each facet's colour from the photo under it", () => {
    const colours = facetColours(mesh, photo, 400, 400);
    const centre = mesh.facets.findIndex((facet) => facet.lum > 0.9);
    expect(colours[centre * 3]).toBeGreaterThan(200);
  });
});

describe("hatch", () => {
  const settings = { angle: 45, closest: 3, widest: 24, gamma: 1, lightest: 0.95, crossBelow: 0, invert: false };

  /** Section lines a thousand square units inside the square's middle, and out on the dark ground. */
  const density = (segments: Float32Array) => {
    let inside = 0;
    let outside = 0;
    for (let i = 0; i < segments.length; i += 4) {
      const mx = (segments[i] + segments[i + 2]) / 2;
      const my = (segments[i + 1] + segments[i + 3]) / 2;
      if (mx > 130 && mx < 270 && my > 130 && my < 270) inside++;
      else if (mx < 80 || mx > 320 || my < 80 || my > 320) outside++;
    }
    return { inside: (inside / (140 * 140)) * 1000, outside: (outside / (400 * 400 - 240 * 240)) * 1000 };
  };

  test("shades the dark ground and leaves the light square bare", () => {
    const { inside, outside } = density(hatch(mesh, { ...settings, lightest: 0.9 }).segments);
    expect(inside).toBe(0);
    expect(outside).toBeGreaterThan(0);
  });

  test("inverted, the light square gets the most lines", () => {
    const { inside, outside } = density(hatch(mesh, { ...settings, invert: true }).segments);
    expect(inside).toBeGreaterThan(outside * 3);
  });

  test("cross-hatches the darkest facets too", () => {
    const plain = hatch(mesh, settings).segments.length;
    expect(hatch(mesh, { ...settings, crossBelow: 0.5 }).segments.length).toBeGreaterThan(plain);
  });
});

describe("selectAccents", () => {
  test("flags about the share asked for", () => {
    const flags = selectAccents(mesh, "edges", 0.1);
    const flagged = flags.reduce((sum, flag) => sum + flag, 0);
    expect(flagged / mesh.facets.length).toBeGreaterThan(0.08);
    expect(flagged / mesh.facets.length).toBeLessThan(0.2);
  });
});
