import Delaunator from "delaunator";

/*
 * A photo triangulated, as the pen plotter sketch did it (`esper-tiles/Pen_Plotter/Delaunay_Triangulation/lib/`):
 * grey and edge fields at a small size steer where points fall, Delaunay triangulates them, facets over busy parts of
 * the photo are split again, and each facet takes the photo's colour and tone. Hatching shades the facets with lines
 * a plotter can draw. Each stage only reruns when its own settings change.
 */

/** An image's pixels, RGBA. */
export interface Raster {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

/** The photo's grey (blurred) and edge strength, 0 to 1, at no more than 256 pixels a side. */
export interface Fields {
  width: number;
  height: number;
  lum: Float32Array;
  edge: Float32Array;
}

export interface FieldSettings {
  /** How far edges reach out, in analysis pixels, so points fall near edges as well as on them. */
  softness: number;
  /** Over 1 favours only the strongest edges; under 1 spreads the pull. */
  gamma: number;
}

/** Two passes of a sliding box: a cheap, near-Gaussian blur. */
function boxBlur(source: Float32Array, width: number, height: number, radius: number): Float32Array {
  if (radius <= 0) return source.slice();
  const pass = (src: Float32Array) => {
    const across = new Float32Array(src.length);
    const out = new Float32Array(src.length);
    const window = 2 * radius + 1;
    for (let y = 0; y < height; y++) {
      const row = y * width;
      let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += src[row + Math.min(Math.max(k, 0), width - 1)];
      for (let x = 0; x < width; x++) {
        across[row + x] = sum / window;
        sum += src[row + Math.min(x + radius + 1, width - 1)] - src[row + Math.max(x - radius, 0)];
      }
    }
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += across[Math.min(Math.max(k, 0), height - 1) * width + x];
      for (let y = 0; y < height; y++) {
        out[y * width + x] = sum / window;
        sum += across[Math.min(y + radius + 1, height - 1) * width + x] - across[Math.max(y - radius, 0) * width + x];
      }
    }
    return out;
  };
  return pass(pass(source));
}

function normalise(values: Float32Array): void {
  let most = 0;
  for (const value of values) if (value > most) most = value;
  if (most > 0) for (let i = 0; i < values.length; i++) values[i] /= most;
}

/** The fields of `small`, the photo at no more than 256 pixels a side. */
export function analyse(small: Raster, { softness, gamma }: FieldSettings): Fields {
  const { width, height, data } = small;
  const grey = new Float32Array(width * height);
  for (let i = 0; i < grey.length; i++) {
    grey[i] = (0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]) / 255;
  }
  const lum = boxBlur(grey, width, height, 1);
  const at = (x: number, y: number) =>
    lum[Math.min(Math.max(y, 0), height - 1) * width + Math.min(Math.max(x, 0), width - 1)];
  let edge: Float32Array = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const gx =
        -at(x - 1, y - 1) -
        2 * at(x - 1, y) -
        at(x - 1, y + 1) +
        at(x + 1, y - 1) +
        2 * at(x + 1, y) +
        at(x + 1, y + 1);
      const gy =
        -at(x - 1, y - 1) -
        2 * at(x, y - 1) -
        at(x + 1, y - 1) +
        at(x - 1, y + 1) +
        2 * at(x, y + 1) +
        at(x + 1, y + 1);
      edge[y * width + x] = Math.hypot(gx, gy);
    }
  }
  normalise(edge);
  const radius = Math.round(softness);
  if (radius > 0) {
    // Blurring lowers the peaks: normalise again, so the edge bias keeps its meaning.
    edge = boxBlur(edge, width, height, radius);
    normalise(edge);
  }
  if (gamma !== 1) for (let i = 0; i < edge.length; i++) edge[i] = edge[i] ** gamma;
  return { width, height, lum, edge };
}

/** A field's value at (u, v), each 0 to 1 across the photo: the nearest sample. */
function sample(fields: Fields, values: Float32Array, u: number, v: number): number {
  const x = Math.floor(Math.min(Math.max(u, 0), 1) * (fields.width - 1));
  const y = Math.floor(Math.min(Math.max(v, 0), 1) * (fields.height - 1));
  return values[y * fields.width + x];
}

/** Seeded random numbers in [0, 1) (mulberry32), so a seed always lays the same points. */
export function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface PointSettings {
  count: number;
  /** 0 scatters points evenly; 1 puts them only where the edges are. */
  bias: number;
  /** Points along each side of the frame, besides its corners. */
  border: number;
  seed: number;
}

/**
 * The points, as u, v pairs across the photo: the frame's corners and a jittered border first (so the mesh fills the
 * frame), then `count` more drawn towards the edges. Every attempt takes three numbers whether it lands or not, so a
 * seed lays the same points whatever the count.
 */
export function samplePoints(
  fields: Fields,
  { count, bias, border, seed }: PointSettings
): { points: Float64Array; capped: boolean } {
  const random = mulberry32(seed);
  const points = [0, 0, 1, 0, 1, 1, 0, 1];
  const along = Math.max(1, Math.round(border));
  for (const [x1, y1, x2, y2] of [
    [0, 0, 1, 0],
    [1, 0, 1, 1],
    [1, 1, 0, 1],
    [0, 1, 0, 0]
  ]) {
    for (let k = 0; k < along; k++) {
      // A little jitter breaks up the regular fans along the frame.
      const t = (k + 0.5) / along + ((random() - 0.5) * 0.5) / along;
      points.push(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t);
    }
  }
  const wanted = Math.round(count);
  let placed = 0;
  for (let attempt = 0; placed < wanted && attempt < 40 * wanted; attempt++) {
    const u = random();
    const v = random();
    const r = random();
    // A floor keeps the quiet parts of the photo populated and the loop finite.
    const weight = Math.max(0.02, 1 - bias + bias * sample(fields, fields.edge, u, v));
    if (r < weight) {
      points.push(u, v);
      placed++;
    }
  }
  return { points: Float64Array.from(points), capped: placed < wanted };
}

/** One facet: its corners (indices into the mesh's points), and the photo under it. */
export interface Facet {
  a: number;
  b: number;
  c: number;
  /** Mean grey, 0 (black) to 1 (white). */
  lum: number;
  /** How much the grey varies inside it. */
  spread: number;
  /** Mean edge strength. */
  edge: number;
}

export interface RefineSettings {
  /** How many times busy facets are split. */
  passes: number;
  /** A facet whose grey varies more than this is split. */
  detail: number;
  /** Facets smaller than this, in square drawing units, are never split. */
  minArea: number;
}

/** The most points refining may reach. */
export const MAX_POINTS = 15_000;

export interface Mesh {
  /** The points in drawing units, x, y pairs. */
  coords: Float64Array;
  facets: Facet[];
  /** Every edge once, as pairs of point indices. */
  edges: Uint32Array;
  /** Refining stopped at `MAX_POINTS`. */
  capped: boolean;
}

/** Seven fixed spots per facet, for cheap statistics. */
const STATS_AT = [
  [1 / 3, 1 / 3, 1 / 3],
  [0.6, 0.2, 0.2],
  [0.2, 0.6, 0.2],
  [0.2, 0.2, 0.6],
  [0.2, 0.4, 0.4],
  [0.4, 0.2, 0.4],
  [0.4, 0.4, 0.2]
] as const;

/**
 * The mesh over a `width` × `height` drawing: the points triangulated, then each pass splits every facet bigger than
 * the minimum whose grey varies more than `detail` at its centroid, and triangulates again.
 */
export function triangulate(
  points: Float64Array,
  width: number,
  height: number,
  fields: Fields,
  refine: RefineSettings
): Mesh {
  const coords: number[] = [];
  for (let i = 0; i < points.length; i += 2) coords.push(points[i] * width, points[i + 1] * height);

  const stats = (a: number, b: number, c: number) => {
    let sum = 0;
    let squares = 0;
    let edge = 0;
    for (const [wa, wb, wc] of STATS_AT) {
      const u = (wa * coords[2 * a] + wb * coords[2 * b] + wc * coords[2 * c]) / width;
      const v = (wa * coords[2 * a + 1] + wb * coords[2 * b + 1] + wc * coords[2 * c + 1]) / height;
      const lum = sample(fields, fields.lum, u, v);
      sum += lum;
      squares += lum * lum;
      edge += sample(fields, fields.edge, u, v);
    }
    const mean = sum / STATS_AT.length;
    return {
      lum: mean,
      spread: Math.sqrt(Math.max(squares / STATS_AT.length - mean * mean, 0)),
      edge: edge / STATS_AT.length
    };
  };
  const area = (a: number, b: number, c: number) =>
    0.5 *
    Math.abs(
      (coords[2 * b] - coords[2 * a]) * (coords[2 * c + 1] - coords[2 * a + 1]) -
        (coords[2 * c] - coords[2 * a]) * (coords[2 * b + 1] - coords[2 * a + 1])
    );

  let mesh = new Delaunator(coords);
  let capped = false;
  for (let pass = 0; pass < refine.passes; pass++) {
    const triangles = mesh.triangles;
    const inserts: number[] = [];
    for (let t = 0; t < triangles.length; t += 3) {
      const [a, b, c] = [triangles[t], triangles[t + 1], triangles[t + 2]];
      // The floor stops runaway splitting.
      if (area(a, b, c) < refine.minArea) continue;
      if (stats(a, b, c).spread > refine.detail) {
        inserts.push(
          (coords[2 * a] + coords[2 * b] + coords[2 * c]) / 3,
          (coords[2 * a + 1] + coords[2 * b + 1] + coords[2 * c + 1]) / 3
        );
      }
    }
    const room = MAX_POINTS - coords.length / 2;
    if (inserts.length / 2 > room) {
      inserts.length = Math.max(0, room) * 2;
      capped = true;
    }
    if (inserts.length === 0) break;
    coords.push(...inserts);
    // One triangulation a pass, never one per point.
    mesh = new Delaunator(coords);
    if (capped) break;
  }

  const triangles = mesh.triangles;
  const facets: Facet[] = [];
  for (let t = 0; t < triangles.length; t += 3) {
    const [a, b, c] = [triangles[t], triangles[t + 1], triangles[t + 2]];
    facets.push({ a, b, c, ...stats(a, b, c) });
  }
  // Each shared edge once, from the half-edge that comes after its twin.
  const halfedges = mesh.halfedges;
  const edges: number[] = [];
  for (let e = 0; e < triangles.length; e++) {
    if (halfedges[e] < e) edges.push(triangles[e], triangles[e % 3 === 2 ? e - 2 : e + 1]);
  }
  return { coords: Float64Array.from(coords), facets, edges: Uint32Array.from(edges), capped };
}

/** Five spots per facet for its colour, the centroid counted twice: calmer than one read on a noisy photo. */
const COLOUR_AT = [
  [1 / 3, 1 / 3, 1 / 3],
  [1 / 3, 1 / 3, 1 / 3],
  [0.5, 0.25, 0.25],
  [0.25, 0.5, 0.25],
  [0.25, 0.25, 0.5]
] as const;

/** Each facet's colour from the photo, r, g, b (0–255) for each. */
export function facetColours(mesh: Mesh, photo: Raster, width: number, height: number): Float32Array {
  const colours = new Float32Array(mesh.facets.length * 3);
  const { coords } = mesh;
  mesh.facets.forEach(({ a, b, c }, index) => {
    let red = 0;
    let green = 0;
    let blue = 0;
    for (const [wa, wb, wc] of COLOUR_AT) {
      const x = wa * coords[2 * a] + wb * coords[2 * b] + wc * coords[2 * c];
      const y = wa * coords[2 * a + 1] + wb * coords[2 * b + 1] + wc * coords[2 * c + 1];
      const px = Math.min(photo.width - 1, Math.max(0, Math.floor((x * photo.width) / width)));
      const py = Math.min(photo.height - 1, Math.max(0, Math.floor((y * photo.height) / height)));
      const at = 4 * (py * photo.width + px);
      red += photo.data[at];
      green += photo.data[at + 1];
      blue += photo.data[at + 2];
    }
    colours.set([red / COLOUR_AT.length, green / COLOUR_AT.length, blue / COLOUR_AT.length], index * 3);
  });
  return colours;
}

export interface HatchSettings {
  /** Degrees clockwise from across the screen. */
  angle: number;
  /** Line spacing in drawing units for the darkest facet and the lightest one hatched. */
  closest: number;
  widest: number;
  gamma: number;
  /** Facets lighter than this aren't hatched. */
  lightest: number;
  /** Facets darker than this are cross-hatched too; 0 cross-hatches none. */
  crossBelow: number;
  /**
   * Shade light facets instead of dark ones: on the dark Paper the lines are light, so the light parts of the photo get
   * the most of them and it doesn't come out as a negative.
   */
  invert: boolean;
}

/** The most section lines a drawing gets. */
export const MAX_HATCH = 250_000;

/**
 * Section lines across the facets, x1, y1, x2, y2 for each: one grid of lines at the angle for the whole drawing, so
 * neighbouring facets with the same spacing hatch in line across their shared edge.
 */
export function hatch(mesh: Mesh, settings: HatchSettings): { segments: Float32Array; truncated: boolean } {
  const out: number[] = [];
  const radians = (settings.angle * Math.PI) / 180;
  let truncated = pass(mesh, settings, radians, 1, null, out);
  if (settings.crossBelow > 0 && !truncated) {
    truncated = pass(mesh, settings, radians + Math.PI / 2, 1.5, settings.crossBelow, out);
  }
  return { segments: Float32Array.from(out), truncated };
}

/** How dark a facet reads for hatching: its darkness, or its lightness on the dark Paper. */
function toneOf(facet: Facet, invert: boolean): number {
  const lum = Math.min(Math.max(facet.lum, 0), 1);
  return invert ? 1 - lum : lum;
}

/** One direction of lines. `crossBelow` set: only the facets darker than it, for cross-hatching. Returns true when cut short. */
function pass(
  mesh: Mesh,
  settings: HatchSettings,
  radians: number,
  spacingTimes: number,
  crossBelow: number | null,
  out: number[]
): boolean {
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const closest = Math.max(0.5, settings.closest);
  const widest = Math.max(closest, settings.widest);
  const { coords } = mesh;
  const rx = [0, 0, 0];
  const ry = [0, 0, 0];
  for (const facet of mesh.facets) {
    const tone = toneOf(facet, settings.invert);
    if (crossBelow === null ? tone > settings.lightest : tone >= crossBelow) continue;
    const spacing = spacingTimes * (closest + (widest - closest) * tone ** settings.gamma);
    // Into the hatching's frame: x along the lines, y across them.
    [facet.a, facet.b, facet.c].forEach((point, i) => {
      const x = coords[2 * point];
      const y = coords[2 * point + 1];
      rx[i] = x * cos + y * sin;
      ry[i] = -x * sin + y * cos;
    });
    const low = Math.min(ry[0], ry[1], ry[2]);
    const high = Math.max(ry[0], ry[1], ry[2]);
    for (let k = Math.ceil(low / spacing); k * spacing <= high; k++) {
      const level = k * spacing;
      let first = 0;
      let hits = 0;
      for (let e = 0; e < 3 && hits < 2; e++) {
        const f = (e + 1) % 3;
        // Half-open, so a line through a corner crosses once.
        if (ry[e] <= level !== ry[f] <= level) {
          const x = rx[e] + ((level - ry[e]) / (ry[f] - ry[e])) * (rx[f] - rx[e]);
          if (hits === 0) first = x;
          else
            out.push(
              first * cos - level * sin,
              first * sin + level * cos,
              x * cos - level * sin,
              x * sin + level * cos
            );
          hits++;
        }
      }
      if (out.length / 4 >= MAX_HATCH) return true;
    }
  }
  return false;
}

export type AccentMetric = "brightest" | "darkest" | "edges";

/** The share `amount` of facets that are brightest, darkest or most on edges, as flags. */
export function selectAccents(mesh: Mesh, metric: AccentMetric, amount: number): Uint8Array {
  const count = mesh.facets.length;
  const flags = new Uint8Array(count);
  if (count === 0 || amount <= 0) return flags;
  const values = Float32Array.from(mesh.facets, (facet) =>
    metric === "darkest" ? 1 - facet.lum : metric === "edges" ? facet.edge : facet.lum
  );
  const threshold = Float32Array.from(values).sort()[Math.floor((1 - amount) * (count - 1))];
  for (let i = 0; i < count; i++) if (values[i] >= threshold) flags[i] = 1;
  return flags;
}
