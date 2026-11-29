import type { Port2DProps, PortSketch } from "@/components/genuary/port/PortCanvas";
import { lerp } from "@/components/genuary/2026/lib/math";
import { createRandom } from "@/components/genuary/2026/lib/random";

/*
 * Genuary 2026, day 4, "Lowres": a photo of Esper drawn at low resolution as Japanese kumiko lattice, one hexagonal
 * tile per sample, each in the photo's colour under it, on dark wood. Ported from the January sketch as written; it
 * samples a smaller copy of the photo, scaling its coordinates, which averages the same colours far more quickly.
 */

export type Pattern = "asanoha" | "bishamon" | "kikkou" | "yaezakura" | "goma";

export interface Settings {
  /** Each hexagon's radius: the resolution the photo is drawn at. */
  tileSize: number;
  /** One pattern for every tile, or January's mix, picked by where each tile is. */
  pattern: Pattern | "mixed";
  /** The width of the lattice's lines. */
  lineWidth: number;
}

/** The settings in January's code. */
export const JANUARY: Settings = { tileSize: 512, pattern: "mixed", lineWidth: 5 };

/** January's dark wood. */
export const BACKGROUND = "#2a1810";

/** How far each lattice sits inside its hexagon, as a share of the radius. */
const INSET = 0.08;
const SATURATION_BOOST = 1.2;
const BRIGHTNESS_BOOST = 1.1;

interface Vertex {
  x: number;
  y: number;
}

/** The inset hexagon's corners, the first at the top. */
function hexagon(cx: number, cy: number, r: number): Vertex[] {
  const innerR = r - r * INSET;
  return Array.from({ length: 6 }, (_, i) => {
    const angle = (Math.PI / 3) * i - Math.PI / 2;
    return { x: cx + innerR * Math.cos(angle), y: cy + innerR * Math.sin(angle) };
  });
}

function begin(ctx: CanvasRenderingContext2D, color: string, lineWidth: number) {
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
}

function outline(ctx: CanvasRenderingContext2D, vertices: Vertex[]) {
  ctx.beginPath();
  ctx.moveTo(vertices[0].x, vertices[0].y);
  for (let i = 1; i < 6; i++) ctx.lineTo(vertices[i].x, vertices[i].y);
  ctx.closePath();
  ctx.stroke();
}

function line(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
}

/** Asanoha, the hemp leaf: a six-pointed star with triangular divisions. */
function drawAsanoha(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string, lw: number) {
  begin(ctx, color, lw);
  const vertices = hexagon(cx, cy, r);
  outline(ctx, vertices);
  for (let i = 0; i < 6; i++) line(ctx, cx, cy, vertices[i].x, vertices[i].y);
  for (let i = 0; i < 6; i++) {
    const next = (i + 1) % 6;
    line(ctx, cx, cy, (vertices[i].x + vertices[next].x) / 2, (vertices[i].y + vertices[next].y) / 2);
  }
  for (let i = 0; i < 6; i++) {
    const next = (i + 1) % 6;
    const midX = (vertices[i].x + vertices[next].x) / 2;
    const midY = (vertices[i].y + vertices[next].y) / 2;
    const innerX = lerp(midX, cx, 0.5);
    const innerY = lerp(midY, cy, 0.5);
    line(ctx, vertices[i].x, vertices[i].y, innerX, innerY);
    line(ctx, vertices[next].x, vertices[next].y, innerX, innerY);
  }
}

/** Bishamon kikko: interlocking cubes, a tortoiseshell. */
function drawBishamon(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string, lw: number) {
  begin(ctx, color, lw);
  const vertices = hexagon(cx, cy, r);
  outline(ctx, vertices);
  const inner = vertices.map((v) => ({ x: lerp(cx, v.x, 0.45), y: lerp(cy, v.y, 0.45) }));
  outline(ctx, inner);
  for (let i = 0; i < 6; i++) line(ctx, vertices[i].x, vertices[i].y, inner[i].x, inner[i].y);
  for (let i = 0; i < 3; i++) {
    const a = i * 2;
    const b = (i * 2 + 3) % 6;
    line(ctx, inner[a].x, inner[a].y, inner[b].x, inner[b].y);
  }
}

/** Kikkou, a hexagonal flower: curved petals and an inner star. */
function drawKikkou(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string, lw: number) {
  begin(ctx, color, lw);
  const vertices = hexagon(cx, cy, r);
  outline(ctx, vertices);
  for (let i = 0; i < 6; i++) {
    const next = (i + 1) % 6;
    const midX = (vertices[i].x + vertices[next].x) / 2;
    const midY = (vertices[i].y + vertices[next].y) / 2;
    ctx.beginPath();
    ctx.moveTo(vertices[i].x, vertices[i].y);
    ctx.quadraticCurveTo(lerp(midX, cx, 0.6), lerp(midY, cy, 0.6), vertices[next].x, vertices[next].y);
    ctx.stroke();
  }
  const innerR = r - r * INSET;
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 3) * i - Math.PI / 2;
    line(ctx, cx, cy, cx + innerR * 0.35 * Math.cos(angle), cy + innerR * 0.35 * Math.sin(angle));
  }
}

/** Yaezakura, the double cherry blossom: overlapping curved petals. */
function drawYaezakura(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string, lw: number) {
  begin(ctx, color, lw);
  const vertices = hexagon(cx, cy, r);
  outline(ctx, vertices);
  for (let i = 0; i < 6; i++) {
    const prev = (i + 5) % 6;
    const next = (i + 1) % 6;
    const leftMid = { x: (vertices[i].x + vertices[prev].x) / 2, y: (vertices[i].y + vertices[prev].y) / 2 };
    ctx.beginPath();
    ctx.moveTo(vertices[i].x, vertices[i].y);
    ctx.quadraticCurveTo(lerp(leftMid.x, cx, 0.5), lerp(leftMid.y, cy, 0.5), cx, cy);
    ctx.stroke();
    const rightMid = { x: (vertices[i].x + vertices[next].x) / 2, y: (vertices[i].y + vertices[next].y) / 2 };
    ctx.beginPath();
    ctx.moveTo(leftMid.x, leftMid.y);
    ctx.quadraticCurveTo(lerp(vertices[i].x, cx, 0.3), lerp(vertices[i].y, cy, 0.3), rightMid.x, rightMid.y);
    ctx.stroke();
  }
}

/** Goma, sesame: a diamond lattice. */
function drawGoma(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string, lw: number) {
  begin(ctx, color, lw);
  const vertices = hexagon(cx, cy, r);
  outline(ctx, vertices);
  for (let i = 0; i < 3; i++) {
    const [a, b, c, d] = [i, (i + 1) % 6, (i + 3) % 6, (i + 4) % 6];
    line(
      ctx,
      (vertices[a].x + vertices[b].x) / 2,
      (vertices[a].y + vertices[b].y) / 2,
      (vertices[c].x + vertices[d].x) / 2,
      (vertices[c].y + vertices[d].y) / 2
    );
  }
  for (let i = 0; i < 6; i++) line(ctx, vertices[i].x, vertices[i].y, cx, cy);
  outline(
    ctx,
    vertices.map((v) => ({ x: lerp(cx, v.x, 0.5), y: lerp(cy, v.y, 0.5) }))
  );
}

const PATTERNS: Record<Pattern, typeof drawAsanoha> = {
  asanoha: drawAsanoha,
  bishamon: drawBishamon,
  kikkou: drawKikkou,
  yaezakura: drawYaezakura,
  goma: drawGoma
};

/** The patterns, in January's order: what `mixed` picks from. */
export const PATTERN_NAMES = Object.keys(PATTERNS) as Pattern[];

/** A photo's pixels, as `getImageData` gives them. */
export interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/**
 * The photo's average colour within `radius` of (x, y) on a `width` by `height` canvas, its saturation and brightness
 * lifted as January lifted them. The photo may be smaller than the canvas: it is sampled at the scaled place.
 */
function averageColour(image: Pixels, x: number, y: number, radius: number, width: number, height: number) {
  const sx = image.width / width;
  const sy = image.height / height;
  const startX = Math.max(0, Math.floor((x - radius) * sx));
  const endX = Math.min(image.width, Math.ceil((x + radius) * sx));
  const startY = Math.max(0, Math.floor((y - radius) * sy));
  const endY = Math.min(image.height, Math.ceil((y + radius) * sy));
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let count = 0;
  for (let py = startY; py < endY; py++)
    for (let px = startX; px < endX; px++) {
      const idx = (py * image.width + px) * 4;
      rSum += image.data[idx];
      gSum += image.data[idx + 1];
      bSum += image.data[idx + 2];
      count++;
    }
  if (count === 0) return "rgb(200, 180, 150)";
  const r = rSum / count;
  const g = gSum / count;
  const b = bSum / count;
  const avg = (r + g + b) / 3;
  const lift = (channel: number) =>
    Math.min(255, Math.max(0, Math.round(lerp(avg, channel, SATURATION_BOOST) * BRIGHTNESS_BOOST)));
  return `rgb(${lift(r)}, ${lift(g)}, ${lift(b)})`;
}

/** Hexagon centres tessellating the canvas, a tile past each edge. */
function hexGrid(width: number, height: number, tileSize: number) {
  const tiles: Vertex[] = [];
  const hexWidth = Math.sqrt(3) * tileSize;
  const vertSpacing = tileSize * 2 * 0.75;
  let row = 0;
  for (let y = -tileSize; y < height + tileSize; y += vertSpacing) {
    const offsetX = (row % 2) * (hexWidth / 2);
    for (let x = -hexWidth + offsetX; x < width + hexWidth; x += hexWidth) tiles.push({ x, y });
    row++;
  }
  return tiles;
}

/** January's sketch over `image`, with its wood's grain from `seed`. */
export function sketchFor(settings: Settings, image: Pixels, seed: number): PortSketch<Port2DProps> {
  return () =>
    ({ context, width, height }) => {
      context.fillStyle = BACKGROUND;
      context.fillRect(0, 0, width, height);

      // The wood's grain: faint curved strokes across it.
      const random = createRandom(seed);
      context.save();
      context.globalAlpha = 0.1;
      for (let i = 0; i < 50; i++) {
        const y = random.range(0, height);
        const curveAmount = random.range(-20, 20);
        context.strokeStyle = random.pick(["#1a0f08", "#3d2517", "#4a2c1a"]);
        context.lineWidth = random.range(1, 4);
        context.beginPath();
        context.moveTo(0, y);
        context.quadraticCurveTo(width / 2, y + curveAmount, width, y);
        context.stroke();
      }
      context.restore();

      for (const { x, y } of hexGrid(width, height, settings.tileSize)) {
        const colour = averageColour(image, x, y, settings.tileSize * 0.7, width, height);
        const name =
          settings.pattern === "mixed"
            ? PATTERN_NAMES[Math.abs(Math.floor(x * 0.01 + y * 0.013)) % PATTERN_NAMES.length]
            : settings.pattern;
        PATTERNS[name](context, x, y, settings.tileSize, colour, settings.lineWidth);
      }

      const vignette = context.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, width * 0.7);
      vignette.addColorStop(0, "rgba(0, 0, 0, 0)");
      vignette.addColorStop(1, "rgba(0, 0, 0, 0.3)");
      context.fillStyle = vignette;
      context.fillRect(0, 0, width, height);
    };
}
