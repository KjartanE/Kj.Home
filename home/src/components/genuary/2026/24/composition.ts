import type { Port2DProps, PortSettings, PortSketch } from "@/components/genuary/port/PortCanvas";
import { slowOut } from "@/components/genuary/2026/lib/easing";
import { lerp } from "@/components/genuary/2026/lib/math";

/*
 * Genuary 2026, day 24, "Perfectionist's nightmare": a well of falling blocks that plays itself, every piece dropped
 * where January's script puts it so that not one row is ever filled, until the stack reaches the top and holds there.
 * January's script, pieces and timing, in a look of its own: January drew it as NES Tetris, which the site doesn't
 * copy, so its blocks are plain white on a dark well.
 */

export const SETTINGS: PortSettings = { dimensions: [2048, 2048], animate: true, duration: 25, fps: 60 };

/** The share of the loop the finished stack holds before it starts over. */
const END_HOLD = 0.2;

export const GRID_COLS = 10;
export const GRID_ROWS = 20;
const CELL_SIZE = 100;
const GRID_PADDING = 25;

export type PieceType = "I" | "O" | "T" | "S" | "Z" | "J" | "L";
type Cells = [number, number][];

/** January's seven pieces, each four cells across and down from its corner. */
const PIECES: Record<PieceType, Cells> = {
  I: [
    [0, 0],
    [1, 0],
    [2, 0],
    [3, 0]
  ],
  O: [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1]
  ],
  T: [
    [1, 0],
    [0, 1],
    [1, 1],
    [2, 1]
  ],
  S: [
    [1, 0],
    [2, 0],
    [0, 1],
    [1, 1]
  ],
  Z: [
    [0, 0],
    [1, 0],
    [1, 1],
    [2, 1]
  ],
  J: [
    [0, 0],
    [0, 1],
    [1, 1],
    [2, 1]
  ],
  L: [
    [2, 0],
    [0, 1],
    [1, 1],
    [2, 1]
  ]
};

/** January's script: each piece, the column it drops in and its quarter turns, chosen so no row ever fills. */
const SEQUENCE: { type: PieceType; col: number; rotation: number }[] = [
  { type: "I", col: 0, rotation: 0 },
  { type: "O", col: 4, rotation: 0 },
  { type: "T", col: 6, rotation: 0 },
  { type: "S", col: 2, rotation: 0 },
  { type: "Z", col: 6, rotation: 1 },
  { type: "J", col: 0, rotation: 1 },
  { type: "L", col: 1, rotation: 1 },
  { type: "I", col: 0, rotation: 1 },
  { type: "O", col: 1, rotation: 0 },
  { type: "T", col: 4, rotation: 2 },
  { type: "I", col: 8, rotation: 1 },
  { type: "S", col: 6, rotation: 0 },
  { type: "Z", col: 3, rotation: 1 },
  { type: "L", col: 0, rotation: 2 },
  { type: "I", col: 3, rotation: 1 },
  { type: "J", col: 0, rotation: 0 },
  { type: "O", col: 1, rotation: 0 },
  { type: "T", col: 5, rotation: 3 },
  { type: "S", col: 5, rotation: 1 },
  { type: "Z", col: 0, rotation: 1 },
  { type: "J", col: 7, rotation: 1 },
  { type: "L", col: 2, rotation: 1 },
  { type: "I", col: 4, rotation: 1 },
  { type: "T", col: 6, rotation: 1 },
  { type: "O", col: 5, rotation: 0 },
  { type: "I", col: 8, rotation: 1 },
  { type: "J", col: 5, rotation: 2 },
  { type: "L", col: 3, rotation: 1 },
  { type: "Z", col: 4, rotation: 0 },
  { type: "S", col: 1, rotation: 1 },
  { type: "T", col: 6, rotation: 2 },
  { type: "I", col: 0, rotation: 1 },
  { type: "O", col: 2, rotation: 0 },
  { type: "J", col: 7, rotation: 2 },
  { type: "L", col: 4, rotation: 3 },
  { type: "I", col: 5, rotation: 0 },
  { type: "Z", col: 0, rotation: 0 },
  { type: "S", col: 7, rotation: 0 },
  { type: "O", col: 5, rotation: 0 },
  { type: "T", col: 2, rotation: 0 },
  { type: "J", col: 3, rotation: 2 }
];

/** A piece turned a quarter clockwise `rotations` times, as January turned it: about its corner, then set back in. */
export function rotatePiece(piece: Cells, rotations: number): Cells {
  rotations = rotations % 4;
  let rotated: Cells = piece.map(([x, y]) => [x, y]);
  for (let r = 0; r < rotations; r++) {
    const minX = Math.min(...rotated.map((p) => p[0]));
    const maxX = Math.max(...rotated.map((p) => p[0]));
    const minY = Math.min(...rotated.map((p) => p[1]));
    const width = maxX - minX;
    rotated = rotated.map(([x, y]) => [y - minY, width - (x - minX)]);
    const newMinX = Math.min(...rotated.map((p) => p[0]));
    const newMinY = Math.min(...rotated.map((p) => p[1]));
    rotated = rotated.map(([x, y]) => [x - newMinX, y - newMinY]);
  }
  return rotated;
}

export type Grid = (string | null)[][];

interface Placement {
  type: PieceType;
  col: number;
  rotation: number;
  /** Its cells where it lands, and the rows it falls from and to. */
  cells: Cells;
  startRow: number;
  finalRow: number;
}

/** Drops a piece from the top as far as it falls in `grid`, and leaves it there. */
function placePiece(grid: Grid, type: PieceType, col: number, rotation: number): Placement {
  const piece = rotatePiece(PIECES[type], rotation);
  let finalRow = 0;
  for (;;) {
    const test = finalRow + 1;
    const collides = piece.some(([dx, dy]) => {
      const [x, y] = [col + dx, test + dy];
      return y >= GRID_ROWS || x < 0 || x >= GRID_COLS || grid[y][x] !== null;
    });
    if (collides) break;
    finalRow = test;
  }
  const cells: Cells = piece.map(([dx, dy]) => [col + dx, finalRow + dy]);
  for (const [x, y] of cells) if (y >= 0 && y < GRID_ROWS && x >= 0 && x < GRID_COLS) grid[y][x] = type;
  return { type, col, rotation, cells, startRow: 0, finalRow };
}

/** January's whole run, worked out before it's drawn: where every piece lands, and the well it leaves. */
export function calculatePlacements(): { placements: Placement[]; grid: Grid } {
  const grid: Grid = Array.from({ length: GRID_ROWS }, () => Array<string | null>(GRID_COLS).fill(null));
  const placements = SEQUENCE.map(({ type, col, rotation }) => placePiece(grid, type, col, rotation));
  return { placements, grid };
}

const GROUND = "#111318";
const GRID_LINE = "#20242c";
const EDGE = "#5d636e";
const BLOCK = "#ffffff";

function drawCell(ctx: CanvasRenderingContext2D, x: number, y: number, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(x + 6, y + 6, CELL_SIZE - 12, CELL_SIZE - 12);
}

/** The run drawn: January's timing (its pieces dropping in turn, a little overlapped), then the stack holding. */
export function sketch(): PortSketch<Port2DProps> {
  return () => {
    const { placements } = calculatePlacements();
    const total = placements.length;
    return ({ context: ctx, width, height, playhead }) => {
      const gridWidth = GRID_COLS * CELL_SIZE;
      const gridHeight = GRID_ROWS * CELL_SIZE;
      const startX = (width - gridWidth) / 2;
      const startY = GRID_PADDING;
      ctx.fillStyle = GROUND;
      ctx.fillRect(0, 0, width, height);
      ctx.strokeStyle = GRID_LINE;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let col = 0; col <= GRID_COLS; col++) {
        ctx.moveTo(startX + col * CELL_SIZE, startY);
        ctx.lineTo(startX + col * CELL_SIZE, startY + gridHeight);
      }
      for (let row = 0; row <= GRID_ROWS; row++) {
        ctx.moveTo(startX, startY + row * CELL_SIZE);
        ctx.lineTo(startX + gridWidth, startY + row * CELL_SIZE);
      }
      ctx.stroke();

      const gameEndTime = 1 - END_HOLD;
      const pieceDuration = gameEndTime / (total * 0.85);
      const fallShare = 0.8;
      const ended = playhead >= gameEndTime;
      placements.forEach((placement, index) => {
        const pieceStartTime = index * pieceDuration * 0.85;
        const pieceEndTime = pieceStartTime + pieceDuration;
        if (ended && playhead < pieceEndTime) return;
        const piece = rotatePiece(PIECES[placement.type], placement.rotation);
        if (playhead >= pieceEndTime) {
          for (const [dx, dy] of piece) {
            const [x, y] = [placement.col + dx, placement.finalRow + dy];
            if (y >= 0 && y < GRID_ROWS && x >= 0 && x < GRID_COLS)
              drawCell(ctx, startX + x * CELL_SIZE, startY + y * CELL_SIZE, BLOCK);
          }
        } else if (playhead >= pieceStartTime) {
          const fall = Math.min(1, (playhead - pieceStartTime) / pieceDuration / fallShare);
          const row = lerp(placement.startRow, placement.finalRow, slowOut(fall, 2));
          for (const [dx, dy] of piece) {
            const [x, y] = [placement.col + dx, row + dy];
            if (y >= -1 && y < GRID_ROWS && x >= 0 && x < GRID_COLS)
              drawCell(ctx, startX + x * CELL_SIZE, startY + y * CELL_SIZE, BLOCK);
          }
        }
      });

      ctx.strokeStyle = EDGE;
      ctx.lineWidth = 4;
      ctx.strokeRect(startX, startY, gridWidth, gridHeight);
    };
  };
}
