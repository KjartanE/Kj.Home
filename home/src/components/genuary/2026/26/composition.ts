import type { Port2DProps, PortSettings, PortSketch } from "@/components/genuary/port/PortCanvas";

/*
 * Genuary 2026, day 26, "Recursive Grids": three tall cells, each a rectangle drawn again and again inside itself, a
 * little smaller each time and shifted within the room it leaves, so the nest leans one way and another as its offset
 * goes round; each cell at its own phase and pace. Ported from the January sketch as written.
 */

export const SETTINGS: PortSettings = { dimensions: [2048, 2048], animate: true, duration: 30, fps: 30 };

const GRID_COLS = 3;
const GRID_ROWS = 1;
/** Rectangles stop when smaller than this. */
const MIN_SIZE = 5;
/** Each rectangle is this much of the one around it. */
const SHRINK_FACTOR = 0.92;

/** A cell's phase, and the share of a turn per loop its offset goes round at. */
export interface Cell {
  phase: number;
  speedMult: number;
}

/**
 * January's own cells, recovered from its recording: each cell's lean measured in seven of its 900 frames, and its
 * phase and pace fitted to them (within 0.004 of a radian), so the port moves as January's run did.
 */
export const RECORDED: Cell[][] = [
  [
    { phase: 0.3521, speedMult: 0.39256 },
    { phase: 3.081, speedMult: 0.5327 },
    { phase: 2.4452, speedMult: 0.27008 }
  ]
];

/** January's cells: each a random phase and pace, row by row. */
export function randomCells(random: () => number): Cell[][] {
  return Array.from({ length: GRID_ROWS }, () =>
    Array.from({ length: GRID_COLS }, () => {
      // January's Math.random(1, 12) took no arguments: a second value from 0 up to 1.
      const phase = random() * Math.PI * 2 * random();
      return { phase, speedMult: 0.2 + random() * 0.5 };
    })
  );
}

/** Where a cell's nest leans at a moment of the loop: each of x and y from -1 to 1. */
export function offsetAt({ phase, speedMult }: Cell, playhead: number): [number, number] {
  const t = playhead * Math.PI * 2 * speedMult + phase;
  return [Math.sin(t), Math.cos(t * 0.7)];
}

/** A rectangle, then the one inside it shifted by the offset within the room it leaves, and so on down. */
function drawRecursiveRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  offsetX: number,
  offsetY: number
) {
  for (; w >= MIN_SIZE && h >= MIN_SIZE;) {
    ctx.strokeRect(x, y, w, h);
    const newW = w * SHRINK_FACTOR;
    const newH = h * SHRINK_FACTOR;
    x = x + w / 2 - newW / 2 + offsetX * ((w - newW) / 2);
    y = y + h / 2 - newH / 2 + offsetY * ((h - newH) / 2);
    w = newW;
    h = newH;
  }
}

/** January's frame: the three nests on near-black, as they lean at `playhead`. */
export function drawCells(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  cells: Cell[][],
  playhead: number
): void {
  context.fillStyle = "#111";
  context.fillRect(0, 0, width, height);
  context.strokeStyle = "rgba(255, 255, 255, 0.8)";
  context.lineWidth = 1.5;
  const margin = 20;
  const cellPadding = 10;
  const cellWidth = (width - margin * 2) / GRID_COLS;
  const cellHeight = (height - margin * 2) / GRID_ROWS;
  cells.forEach((row, r) =>
    row.forEach((cell, c) => {
      const [offsetX, offsetY] = offsetAt(cell, playhead);
      drawRecursiveRect(
        context,
        margin + c * cellWidth + cellPadding,
        margin + r * cellHeight + cellPadding,
        cellWidth - cellPadding * 2,
        cellHeight - cellPadding * 2,
        offsetX,
        offsetY
      );
    })
  );
}

export function sketchFor(cells: Cell[][]): PortSketch<Port2DProps> {
  return () =>
    ({ context, width, height, playhead }) =>
      drawCells(context, width, height, cells, playhead);
}
