import type { Port2DProps, PortSettings, PortSketch } from "@/components/genuary/port/PortCanvas";
import { renderGrid, renderPattern } from "./wallpaper-groups";

/*
 * Genuary 2026, day 17, "Wallpaper group": an asymmetric motif repeated across the plane by one of the seventeen
 * wallpaper groups, over a faint lattice, so the group's rotations, mirrors and glides show. Ported from the January
 * sketch as written; its Tweakpane controls are the Rail's Controls here.
 */

export const SETTINGS: PortSettings = { dimensions: [2048, 2048] };

export type Motif =
  "arrow" | "line" | "L" | "F" | "dot" | "triangle" | "straightLine" | "curvedLine" | "square" | "circle";

/** The motifs, and how January's controls named them. */
export const MOTIFS: { value: Motif; label: string }[] = [
  { value: "arrow", label: "arrow" },
  { value: "line", label: "line with dot" },
  { value: "L", label: "L" },
  { value: "F", label: "F" },
  { value: "dot", label: "dot with tail" },
  { value: "triangle", label: "triangle" },
  { value: "straightLine", label: "straight line" },
  { value: "curvedLine", label: "curved line" },
  { value: "square", label: "square" },
  { value: "circle", label: "circle" }
];

export interface Settings {
  group: string;
  cellSize: number;
  showGrid: boolean;
  backgroundColor: string;
  strokeColor: string;
  fillColor: string;
  motifType: Motif;
  strokeWidth: number;
  motifScale: number;
}

/** The settings in January's code. */
export const JANUARY: Settings = {
  group: "p4m",
  cellSize: 200,
  showGrid: true,
  backgroundColor: "#111111",
  strokeColor: "#ffffff",
  fillColor: "#ffffff",
  motifType: "arrow",
  strokeWidth: 4,
  motifScale: 1.0
};

function drawMotif(ctx: CanvasRenderingContext2D, width: number, height: number, type: Motif, motifScale: number) {
  const size = Math.min(width, height) * 0.35 * motifScale;
  const cx = width * 0.4;
  const cy = height * 0.4;

  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  switch (type) {
    case "arrow":
      // Simple arrow - clearly shows direction and asymmetry
      drawArrow(ctx, cx, cy, size);
      break;

    case "line":
      // Single diagonal line
      drawLine(ctx, cx, cy, size);
      break;

    case "L":
      // L-shape - shows both orientation and chirality
      drawL(ctx, cx, cy, size);
      break;

    case "F":
      // F-shape - even more asymmetric
      drawF(ctx, cx, cy, size);
      break;

    case "dot":
      // Simple dot with tail
      drawDotTail(ctx, cx, cy, size);
      break;

    case "triangle":
      // Small triangle pointing in a direction
      drawTriangle(ctx, cx, cy, size);
      break;

    case "straightLine":
      // Simple straight line
      drawStraightLine(ctx, cx, cy, size);
      break;

    case "curvedLine":
      // Curved line (arc)
      drawCurvedLine(ctx, cx, cy, size);
      break;

    case "square":
      // Square shape
      drawSquare(ctx, cx, cy, size);
      break;

    case "circle":
      // Circle shape
      drawCircle(ctx, cx, cy, size);
      break;

    default:
      drawArrow(ctx, cx, cy, size);
  }
}

function drawArrow(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number) {
  const len = size * 0.8;
  const headSize = size * 0.25;

  ctx.beginPath();
  // Shaft
  ctx.moveTo(cx - len / 2, cy);
  ctx.lineTo(cx + len / 2 - headSize, cy);
  // Arrow head
  ctx.moveTo(cx + len / 2, cy);
  ctx.lineTo(cx + len / 2 - headSize, cy - headSize * 0.6);
  ctx.moveTo(cx + len / 2, cy);
  ctx.lineTo(cx + len / 2 - headSize, cy + headSize * 0.6);
  ctx.stroke();

  // Small circle at base to show origin
  ctx.beginPath();
  ctx.arc(cx - len / 2, cy, size * 0.08, 0, Math.PI * 2);
  ctx.fill();
}

function drawLine(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number) {
  ctx.beginPath();
  ctx.moveTo(cx - size * 0.4, cy + size * 0.2);
  ctx.lineTo(cx + size * 0.4, cy - size * 0.2);
  ctx.stroke();

  // Dot at one end to show direction
  ctx.beginPath();
  ctx.arc(cx - size * 0.4, cy + size * 0.2, size * 0.1, 0, Math.PI * 2);
  ctx.fill();
}

function drawL(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number) {
  ctx.beginPath();
  // Vertical part
  ctx.moveTo(cx, cy - size * 0.4);
  ctx.lineTo(cx, cy + size * 0.2);
  // Horizontal part
  ctx.lineTo(cx + size * 0.4, cy + size * 0.2);
  ctx.stroke();

  // Dot at corner
  ctx.beginPath();
  ctx.arc(cx, cy + size * 0.2, size * 0.08, 0, Math.PI * 2);
  ctx.fill();
}

function drawF(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number) {
  ctx.beginPath();
  // Vertical stem
  ctx.moveTo(cx - size * 0.15, cy - size * 0.4);
  ctx.lineTo(cx - size * 0.15, cy + size * 0.4);
  // Top horizontal
  ctx.moveTo(cx - size * 0.15, cy - size * 0.4);
  ctx.lineTo(cx + size * 0.3, cy - size * 0.4);
  // Middle horizontal (shorter)
  ctx.moveTo(cx - size * 0.15, cy);
  ctx.lineTo(cx + size * 0.15, cy);
  ctx.stroke();
}

function drawDotTail(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number) {
  // Dot
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.15, 0, Math.PI * 2);
  ctx.fill();

  // Tail
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + size * 0.5, cy + size * 0.3);
  ctx.stroke();
}

function drawTriangle(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number) {
  const s = size * 0.4;
  ctx.beginPath();
  ctx.moveTo(cx, cy - s * 0.5);
  ctx.lineTo(cx + s * 0.5, cy + s * 0.4);
  ctx.lineTo(cx - s * 0.3, cy + s * 0.4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function drawStraightLine(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number) {
  // Line from near origin outward - better for rotational symmetry groups
  ctx.beginPath();
  ctx.moveTo(size * 0.0, size * 0.0);
  ctx.lineTo(size * 1.0, size * 1.0);
  ctx.stroke();
}

function drawCurvedLine(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number) {
  // Arc that curves from origin area outward
  ctx.beginPath();
  ctx.arc(size * 0.2, size * 0.8, size * 0.6, -Math.PI * 0.4, Math.PI * 0.4);
  ctx.stroke();
}

function drawSquare(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number) {
  const s = size * 0.4;
  ctx.beginPath();
  ctx.rect(cx - s * 0.5, cy - s * 0.5, s, s);
  ctx.fill();
  ctx.stroke();
}

function drawCircle(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number) {
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

// ============================================================================
// CREATE MOTIF DRAWER FOR WALLPAPER SYSTEM
// ============================================================================

/** The wallpaper as January drew it: the ground, the lattice if it shows, then the motif repeated by the group. */
export function drawWallpaper(ctx: CanvasRenderingContext2D, width: number, height: number, s: Settings): void {
  ctx.fillStyle = s.backgroundColor;
  ctx.fillRect(0, 0, width, height);
  if (s.showGrid)
    renderGrid(ctx, { group: s.group, cellSize: s.cellSize, width, height, gridColor: "rgba(255, 255, 255, 0.15)" });
  renderPattern(ctx, {
    group: s.group,
    cellSize: s.cellSize,
    width,
    height,
    drawMotif: (motifCtx, w, h) => {
      motifCtx.strokeStyle = s.strokeColor;
      motifCtx.fillStyle = s.fillColor;
      motifCtx.lineWidth = s.strokeWidth;
      drawMotif(motifCtx, w, h, s.motifType, s.motifScale);
    }
  });
}

/** January's sketch, drawn with `settings`. */
export function sketchFor(settings: Settings): PortSketch<Port2DProps> {
  return () =>
    ({ context, width, height }) =>
      drawWallpaper(context, width, height, settings);
}
