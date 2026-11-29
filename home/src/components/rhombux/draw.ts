import type { Paper } from "@/lib/paper";
import type { Picture, Tile } from "./games";
import { COLOURS } from "./games";
import type { Solid } from "./lib/solid";
import type { Vec3 } from "./lib/vec3";

/**
 * Rhombux drawn on a canvas: rhombux's own cameras, looking down on the board, with the board and the piece drawn back
 * to front in one of four looks. Rhombux drew with three.js; a convex piece above a flat board needs no depth buffer.
 */

/** How the board and the piece are drawn. */
export type LookName = "colour" | "outline" | "shaded" | "hatched";
export const LOOK_NAMES: readonly LookName[] = ["colour", "outline", "shaded", "hatched"];

/** The goal's one colour, on each Paper: Iso Cube's apple red, lighter on the dark Paper so it keeps 3:1. */
const GOAL_RED = { light: "#c8372d", dark: "#ff7a6e" };

/** The phantom line of a drawing, for a pose the piece is to take: a long dash, two short. */
const PHANTOM = [11, 3, 2, 3, 2, 3];

type Point = [number, number];

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0]
];
const norm = (a: Vec3): Vec3 => {
  const length = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / length, a[1] / length, a[2] / length];
};

/** The screen's directions in the world, for a camera at `camera` from what it looks at (an orthographic view). */
export interface Basis {
  readonly right: Vec3;
  readonly up: Vec3;
  /** Toward the eye. */
  readonly toward: Vec3;
}

export function basisOf(camera: Vec3): Basis {
  const toward = norm(camera);
  const right = norm(cross([0, 1, 0], toward));
  return { right, up: cross(toward, right), toward };
}

/** A world point at one CSS pixel to the unit: across the screen and down it, from where the world's origin falls. */
export function flat(basis: Basis, p: Vec3): Point {
  return [dot(p, basis.right), -dot(p, basis.up)];
}

/** Where the drawing sits on the canvas: the world's origin at `originX, originY`, `side` CSS pixels to a unit. */
export interface Placement {
  readonly basis: Basis;
  readonly side: number;
  readonly originX: number;
  readonly originY: number;
}

export function screenOf(place: Placement, p: Vec3): Point {
  const [x, y] = flat(place.basis, p);
  return [place.originX + x * place.side, place.originY + y * place.side];
}

/** A box on the canvas at one pixel to the unit. */
export interface Bounds {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

/**
 * The box a picture's board takes at one pixel to the unit, with room above every tile for the piece to stand on it, so
 * a level's framing stays put wherever its piece goes.
 */
export function boundsOf(picture: Picture, basis: Basis): Bounds {
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  const take = (p: Vec3) => {
    const [x, y] = flat(basis, p);
    box.minX = Math.min(box.minX, x);
    box.maxX = Math.max(box.maxX, x);
    box.minY = Math.min(box.minY, y);
    box.maxY = Math.max(box.maxY, y);
  };
  const tall = Math.max(...picture.piece.verts.map((v) => v[1]));
  for (const tile of picture.tiles) {
    for (const [x, z] of tile.corners) {
      take([x, -tile.height, z]);
      take([x, tall, z]);
    }
  }
  for (const v of picture.ghost?.verts ?? []) take(v);
  return box;
}

/** Whether a canvas point is inside a tile's top as drawn: for tapping a tile. */
export function hitsTile(place: Placement, tile: Tile, x: number, y: number): boolean {
  const top = tile.corners.map(([cx, cz]) => screenOf(place, [cx, 0, cz]));
  let inside = false;
  for (let i = 0, j = top.length - 1; i < top.length; j = i++) {
    const [xi, yi] = top[i];
    const [xj, yj] = top[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function rgba(hex: string, alpha: number): string {
  const value = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
}

/** A colour lit by `k`, as rhombux's flat-shaded materials are under its lights (approximately). */
function lit(hex: string, k: number): string {
  const value = Number.parseInt(hex.slice(1), 16);
  const channel = (n: number) => Math.round(Math.min(255, n * k));
  return `rgb(${channel((value >> 16) & 255)}, ${channel((value >> 8) & 255)}, ${channel(value & 255)})`;
}

function outline(context: CanvasRenderingContext2D, points: readonly Point[]) {
  context.beginPath();
  points.forEach(([x, y], i) => (i ? context.lineTo(x, y) : context.moveTo(x, y)));
  context.closePath();
}

function face(
  context: CanvasRenderingContext2D,
  points: readonly Point[],
  fill: string | null,
  stroke: string | null,
  width = 1
) {
  outline(context, points);
  if (fill) {
    context.fillStyle = fill;
    context.fill();
  }
  if (stroke) {
    context.strokeStyle = stroke;
    context.lineWidth = width;
    context.stroke();
  }
}

/**
 * Lines across a convex polygon at `angle`, `gap` apart, ruled from `anchor` so they move with what they shade, and so
 * two polygons sharing an anchor (a footprint's halves) hatch as one.
 */
function hatch(
  context: CanvasRenderingContext2D,
  points: readonly Point[],
  angle: number,
  gap: number,
  stroke: string,
  width: number,
  anchor: Point = points[0]
) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const across = points.map(([x, y]) => -sin * x + cos * y);
  const base = -sin * anchor[0] + cos * anchor[1];
  const lo = Math.min(...across);
  const hi = Math.max(...across);
  const start = base + Math.ceil((lo - base) / gap + 0.5) * gap - gap / 2;
  context.beginPath();
  for (let level = start; level < hi; level += gap) {
    const ends: Point[] = [];
    for (let i = 0; i < points.length; i++) {
      const j = (i + 1) % points.length;
      const p = across[i] - level;
      const q = across[j] - level;
      if (p < 0 !== q < 0) {
        const t = p / (p - q);
        ends.push([points[i][0] + (points[j][0] - points[i][0]) * t, points[i][1] + (points[j][1] - points[i][1]) * t]);
      }
    }
    if (ends.length >= 2) {
      context.moveTo(ends[0][0], ends[0][1]);
      context.lineTo(ends[1][0], ends[1][1]);
    }
  }
  context.strokeStyle = stroke;
  context.lineWidth = width;
  context.stroke();
}

const angleOf = (a: Point, b: Point) => Math.atan2(b[1] - a[1], b[0] - a[0]);

const centroid = (points: readonly Point[]): Point => [
  points.reduce((sum, [x]) => sum + x, 0) / points.length,
  points.reduce((sum, [, y]) => sum + y, 0) / points.length
];

/** `points` shrunk toward their middle by `k`. */
const inset = (points: readonly Point[], k: number): Point[] => {
  const [cx, cy] = centroid(points);
  return points.map(([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k]);
};

function middleOf(verts: readonly Vec3[]): Vec3 {
  return verts.reduce<Vec3>(
    (sum, v) => [sum[0] + v[0] / verts.length, sum[1] + v[1] / verts.length, sum[2] + v[2] / verts.length],
    [0, 0, 0]
  );
}

/** The faces of a convex solid at `verts` that face the eye, in canvas points, with their outward normals. */
function frontFaces(place: Placement, solid: Solid, verts: readonly Vec3[]) {
  const middle = middleOf(verts);
  const faces: { points: Point[]; normal: Vec3 }[] = [];
  solid.faces.forEach((indices) => {
    const a = verts[indices[0]];
    let normal = norm(cross(sub(verts[indices[1]], a), sub(verts[indices[2]], a)));
    if (dot(normal, sub(middleOf(indices.map((i) => verts[i])), middle)) < 0)
      normal = [-normal[0], -normal[1], -normal[2]];
    if (dot(normal, place.basis.toward) <= 1e-6) return;
    faces.push({ points: indices.map((i) => screenOf(place, verts[i])), normal });
  });
  return faces;
}

/**
 * How much ink a face lit by `light` (0 to 1) takes in the ink looks. On the white Paper ink is shadow, so the faces
 * turned from the light take the most; on the dark Paper ink is light, so the lit faces do, and a solid never reads as
 * its own negative.
 */
const inkFor = (light: number, paper: Paper) => (paper.dark ? light : 1 - light);

/** Everything a look needs to know: its colours, and the two lights. */
interface Ink {
  look: LookName;
  paper: Paper;
  red: string;
  /** Rhombux's own light, for the colour look. */
  key: Vec3;
  /** The light the ink looks are shaded by: from the upper left and a little in front, as drawings are lit. */
  pen: Vec3;
}

/** A block's sides that face the eye. */
function drawSides(context: CanvasRenderingContext2D, place: Placement, tile: Tile, ink: Ink) {
  if (tile.height <= 0) return;
  const { paper, look } = ink;
  const [mx, mz] = tile.corners.reduce(
    ([sx, sz], [x, z]) => [sx + x / tile.corners.length, sz + z / tile.corners.length],
    [0, 0]
  );
  for (let i = 0; i < tile.corners.length; i++) {
    const a = tile.corners[i];
    const b = tile.corners[(i + 1) % tile.corners.length];
    let normal: Vec3 = norm([b[1] - a[1], 0, -(b[0] - a[0])]);
    if (normal[0] * ((a[0] + b[0]) / 2 - mx) + normal[2] * ((a[1] + b[1]) / 2 - mz) < 0)
      normal = [-normal[0], 0, -normal[2]];
    if (dot(normal, place.basis.toward) <= 0) continue;
    const side: Point[] = [
      screenOf(place, [a[0], 0, a[1]]),
      screenOf(place, [b[0], 0, b[1]]),
      screenOf(place, [b[0], -tile.height, b[1]]),
      screenOf(place, [a[0], -tile.height, a[1]])
    ];
    const amount = inkFor(Math.max(0, dot(normal, ink.pen)), paper);
    if (look === "colour") {
      face(context, side, lit(tile.colour, 0.62 + 0.45 * Math.max(0, dot(normal, ink.key))), null);
    } else if (look === "outline") {
      face(context, side, paper.paper, paper.ink);
    } else if (look === "shaded") {
      face(context, side, paper.paper, null);
      face(context, side, rgba(paper.ink, 0.1 + 0.24 * amount), paper.ink);
    } else {
      face(context, side, paper.paper, null);
      hatch(context, side, angleOf(side[0], side[3]), 6.1 - 3.5 * amount, rgba(paper.ink, 0.8), 0.7);
      face(context, side, null, paper.ink);
    }
  }
}

/**
 * Fill's count of visits on a tile: a ring for each visit asked, two side by side or three in a little triangle, filled
 * as they are made, and red once it has had more than it asks.
 */
function drawVisits(
  context: CanvasRenderingContext2D,
  top: readonly Point[],
  need: number,
  visits: number,
  side: number,
  ink: Ink,
  marking: string
) {
  const [cx, cy] = centroid(top);
  const r = Math.max(2.2, Math.min(4, side * 0.055));
  const over = visits > need;
  const spots: Point[] =
    need === 1
      ? [[cx, cy]]
      : need === 2
        ? [
            [cx - r * 1.6, cy],
            [cx + r * 1.6, cy]
          ]
        : top.map(([x, y]) => [cx + (x - cx) * 0.3, cy + (y - cy) * 0.3] as Point);
  spots.forEach(([x, y], n) => {
    context.beginPath();
    context.arc(x, y, r, 0, Math.PI * 2);
    context.strokeStyle = over ? ink.red : marking;
    context.lineWidth = 1;
    context.stroke();
    if (over || n < visits) {
      context.fillStyle = over ? ink.red : marking;
      context.fill();
    }
  });
}

/** A tile's top, and what is marked on it. */
function drawTop(context: CanvasRenderingContext2D, place: Placement, tile: Tile, ink: Ink) {
  const { paper, look } = ink;
  const top = tile.corners.map(([x, z]) => screenOf(place, [x, 0, z]));
  const marking = look === "colour" ? "#5e4b30" : paper.ink;
  const frame = tile.frame?.map(([x, z]) => screenOf(place, [x, 0, z])) ?? top;
  const [cx, cy] = centroid(top);
  const need = tile.need ?? 1;
  const visits = tile.visits ?? 0;

  if (look === "colour") {
    // Seamed in a shade of its own colour, as rhombux's flat-shaded tiles show where they meet.
    const colour = lit(tile.colour, 0.62 + 0.45 * ink.key[1]);
    face(context, top, colour, tile.outlined === false ? null : lit(tile.colour, 0.78), 0.75);
  } else {
    face(context, top, paper.paper, null);
    if (tile.goal && look === "shaded") {
      face(context, top, ink.red, null);
    } else if (tile.goal && look === "hatched") {
      hatch(context, top, angleOf(top[0], top[1]), 3, ink.red, 0.9);
      hatch(context, top, angleOf(top[1], top[2]), 3, ink.red, 0.9);
    } else if (look === "shaded") {
      // The tumbling-blocks tones: none, a tenth and a quarter of ink, as Iso Cube's faces; done, more.
      const alpha = (tile.tone >= 0 ? [0, 0.1, 0.24][tile.tone] : 0) + (tile.filled ? 0.22 : 0);
      if (alpha > 0) face(context, top, rgba(paper.ink, alpha), null);
    } else if (look === "hatched") {
      // Tones as an engraver cuts them: none, lines along one edge, closer lines along the other; done, crossed.
      const anchor = frame[0];
      if (tile.tone === 1 || tile.filled)
        hatch(context, top, angleOf(frame[0], frame[1]), 5, rgba(paper.ink, 0.85), 0.7, anchor);
      if (tile.tone === 2 || tile.filled)
        hatch(context, top, angleOf(frame[1], frame[2]), tile.filled ? 5 : 3.2, rgba(paper.ink, 0.85), 0.7, anchor);
    }
    if (tile.outlined !== false) face(context, top, null, paper.ink, look === "outline" && tile.goal ? 2.5 : 1);
  }

  if (need > 1 || visits > need) {
    if (!tile.goal) drawVisits(context, top, need, visits, place.side, ink, marking);
  } else if (look === "outline" && tile.filled && !tile.goal) {
    context.fillStyle = paper.ink;
    context.beginPath();
    context.arc(cx, cy, 2.25, 0, Math.PI * 2);
    context.fill();
  }
  // Where the piece can roll next: a dashed outline just inside the tile's.
  if (tile.legal) {
    context.save();
    context.setLineDash([3, 3]);
    face(context, inset(top, 0.74), null, marking, 1);
    context.restore();
  }
}

function drawPiece(
  context: CanvasRenderingContext2D,
  place: Placement,
  solid: Solid,
  verts: readonly Vec3[],
  ink: Ink
) {
  const { paper, look } = ink;
  for (const { points, normal } of frontFaces(place, solid, verts)) {
    const amount = inkFor(Math.max(0, dot(normal, ink.pen)), paper);
    if (look === "colour") {
      // Stroked in its own colour too, so no seam of what's behind shows between its faces.
      const colour = lit(COLOURS.piece, 0.55 + 0.6 * Math.max(0, dot(normal, ink.key)));
      face(context, points, colour, colour, 0.5);
    } else if (look === "outline") {
      face(context, points, paper.paper, paper.ink, 1.5);
    } else if (look === "shaded") {
      // The Paper first: the piece is solid, and no rule behind it shows through its lighter faces.
      face(context, points, paper.paper, null);
      face(context, points, rgba(paper.ink, 0.35 + 0.55 * amount), paper.paper, 0.75);
    } else {
      face(context, points, paper.paper, null);
      const gap = 7.3 - 5.5 * amount;
      hatch(context, points, angleOf(points[0], points[1]), gap, paper.ink, 0.8);
      if (amount > 0.65) hatch(context, points, angleOf(points[1], points[2]), gap * 1.4, paper.ink, 0.8);
      face(context, points, null, paper.ink, 1.5);
    }
  }
}

/** A pose the piece is to take, in phantom lines: Goal's required one, or Fill's hint. */
function drawPhantom(
  context: CanvasRenderingContext2D,
  place: Placement,
  phantom: { solid: Solid; verts: readonly Vec3[] },
  ink: Ink
) {
  context.save();
  if (ink.look === "colour") {
    context.strokeStyle = COLOURS.ghost;
    context.lineWidth = 1.2;
  } else {
    context.setLineDash(PHANTOM);
    context.strokeStyle = ink.look === "outline" ? ink.paper.ink : ink.red;
    context.lineWidth = 1.25;
  }
  for (const { points } of frontFaces(place, phantom.solid, phantom.verts)) {
    outline(context, points);
    context.stroke();
  }
  context.restore();
}

/**
 * Draws `picture` with its piece at `verts` (mid-roll, or where it rests) onto a canvas `width` × `height` CSS pixels
 * across its whole buffer, with `hint` (a pose the piece could roll to) in phantom lines. With `grid` the canvas is left
 * clear where nothing is drawn, so the Paper's ruling shows; without it, the look's ground fills it: the Paper, or
 * rhombux's own for the colour look.
 */
export function paint(
  context: CanvasRenderingContext2D,
  size: { width: number; height: number },
  picture: Picture,
  verts: readonly Vec3[],
  place: Placement,
  look: LookName,
  paper: Paper,
  grid: boolean,
  hint: { solid: Solid; verts: readonly Vec3[] } | null = null
) {
  const { canvas } = context;
  context.setTransform(1, 0, 0, 1, 0, 0);
  if (grid) {
    context.clearRect(0, 0, canvas.width, canvas.height);
  } else {
    context.fillStyle = look === "colour" ? picture.ground : paper.paper;
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.setTransform(canvas.width / size.width, 0, 0, canvas.height / size.height, 0, 0);
  context.lineJoin = "round";
  context.lineCap = "round";

  const { right, up, toward } = place.basis;
  const pen = norm([
    -0.55 * right[0] + 0.65 * up[0] + 0.55 * toward[0],
    -0.55 * right[1] + 0.65 * up[1] + 0.55 * toward[1],
    -0.55 * right[2] + 0.65 * up[2] + 0.55 * toward[2]
  ]);
  const ink: Ink = { look, paper, red: paper.dark ? GOAL_RED.dark : GOAL_RED.light, key: norm(picture.light), pen };

  // Every block's sides back to front, then every top: the tops all lie in the ground's plane and never overlap, and a
  // top is nearer the eye than any side below the same point, so no side can paint over a top.
  const depth = (tile: Tile) => {
    const [x, z] = tile.corners.reduce(([sx, sz], [cx, cz]) => [sx + cx, sz + cz], [0, 0]);
    return (x * toward[0] + z * toward[2]) / tile.corners.length;
  };
  const tiles = picture.ordered ? picture.tiles : [...picture.tiles].sort((a, b) => depth(a) - depth(b));
  if (!picture.ordered) for (const tile of tiles) drawSides(context, place, tile, ink);
  for (const tile of tiles) drawTop(context, place, tile, ink);
  if (picture.edges && look !== "colour") {
    context.strokeStyle = paper.ink;
    context.lineWidth = 1;
    context.beginPath();
    for (const [a, b] of picture.edges) {
      const [ax, ay] = screenOf(place, [a[0], 0, a[1]]);
      const [bx, by] = screenOf(place, [b[0], 0, b[1]]);
      context.moveTo(ax, ay);
      context.lineTo(bx, by);
    }
    context.stroke();
  }

  // Nothing on the board can hide the piece, which stands on it; a phantom is behind it unless nearer the eye.
  const phantoms = [picture.ghost, hint].filter((phantom): phantom is NonNullable<typeof phantom> => phantom !== null);
  const nearer = (phantom: { verts: readonly Vec3[] }) =>
    dot(middleOf(phantom.verts), toward) > dot(middleOf(verts), toward);
  for (const phantom of phantoms) if (!nearer(phantom)) drawPhantom(context, place, phantom, ink);
  drawPiece(context, place, picture.piece.solid, verts, ink);
  for (const phantom of phantoms) if (nearer(phantom)) drawPhantom(context, place, phantom, ink);
}
