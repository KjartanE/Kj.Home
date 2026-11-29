import type { Port2DProps, PortSettings, PortSketch } from "@/components/genuary/port/PortCanvas";

/*
 * Genuary 2026, day 21, "Bauhaus Poster": a poster of shapes each filling its square, circles, quarter circles,
 * triangles and squares in the Bauhaus red, yellow, blue and black on cream: a grid of large ones behind a grid of
 * small ones twice as fine, lettered BAUHAUS 1919. Ported from the January sketch as written.
 */

export const SETTINGS: PortSettings = { dimensions: [1536, 2048] };

export const PALETTE = {
  red: "#E53935",
  yellow: "#FBC02D",
  blue: "#1976D2",
  black: "#212121",
  cream: "#FAF3E0"
};

const COLORS = [PALETTE.red, PALETTE.yellow, PALETTE.blue, PALETTE.black];

/** The shapes, each filling its square: quarters by the corner their circle is centred on, triangles by their right angle. */
export const SHAPES = [
  "empty",
  "full-rect",
  "full-circle",
  "quarter-tl",
  "quarter-tr",
  "quarter-bl",
  "quarter-br",
  "diagonal-tl",
  "diagonal-tr",
  "diagonal-bl",
  "diagonal-br"
] as const;
export type Shape = (typeof SHAPES)[number];

/** January's odds: empty twice as likely as any one shape, for breathing room. */
const PICKS: Shape[] = ["empty", ...SHAPES];

export interface Cell {
  shape: Shape;
  color: string;
}

/** The poster's two grids, row by row: two by three large squares behind four by five small ones. */
export interface Poster {
  background: Cell[][];
  foreground: Cell[][];
}

const GRID_COLS = 4;
const GRID_ROWS = 5;
const BG_GRID_COLS = 2;
const BG_GRID_ROWS = 3;

/** January's poster: each square's shape and then its colour picked in turn, the large grid first. */
export function randomPoster(random: { pick<T>(items: readonly T[]): T }): Poster {
  const grid = (rows: number, cols: number) =>
    Array.from({ length: rows }, () =>
      Array.from({ length: cols }, () => {
        const shape = random.pick(PICKS);
        return { shape, color: random.pick(COLORS) };
      })
    );
  const background = grid(BG_GRID_ROWS, BG_GRID_COLS);
  return { background, foreground: grid(GRID_ROWS, GRID_COLS) };
}

const cell = (shape: Shape, color: keyof typeof PALETTE = "red"): Cell => ({ shape, color: PALETTE[color] });

/** The cover's poster, read back from its still square by square. */
export const COVER: Poster = {
  background: [
    [cell("diagonal-tr", "blue"), cell("diagonal-tl", "yellow")],
    [cell("quarter-bl", "black"), cell("diagonal-br", "blue")],
    [cell("quarter-tr", "blue"), cell("full-circle", "blue")]
  ],
  foreground: [
    [cell("quarter-br", "black"), cell("quarter-br", "black"), cell("empty"), cell("diagonal-tl", "black")],
    [
      cell("full-rect", "black"),
      cell("quarter-br", "yellow"),
      cell("diagonal-bl", "black"),
      cell("quarter-tr", "black")
    ],
    [cell("full-circle", "blue"), cell("full-rect", "black"), cell("empty"), cell("diagonal-tr", "black")],
    [cell("quarter-tr", "blue"), cell("empty"), cell("diagonal-tr", "red"), cell("empty")],
    [cell("diagonal-tl", "red"), cell("empty"), cell("quarter-bl", "black"), cell("empty")]
  ]
};

function drawCellShape(ctx: CanvasRenderingContext2D, { shape, color }: Cell, x: number, y: number, size: number) {
  if (shape === "empty") return;
  ctx.fillStyle = color;
  const cx = x + size / 2;
  const cy = y + size / 2;
  const r = size / 2;
  ctx.beginPath();
  switch (shape) {
    case "full-rect":
      ctx.fillRect(x, y, size, size);
      return;
    case "full-circle":
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      break;
    case "quarter-tl":
      ctx.moveTo(x, y);
      ctx.lineTo(x + size, y);
      ctx.arc(x, y, size, 0, Math.PI / 2);
      ctx.closePath();
      break;
    case "quarter-tr":
      ctx.moveTo(x + size, y);
      ctx.lineTo(x + size, y + size);
      ctx.arc(x + size, y, size, Math.PI / 2, Math.PI);
      ctx.closePath();
      break;
    case "quarter-bl":
      ctx.moveTo(x, y + size);
      ctx.lineTo(x, y);
      ctx.arc(x, y + size, size, -Math.PI / 2, 0);
      ctx.closePath();
      break;
    case "quarter-br":
      ctx.moveTo(x + size, y + size);
      ctx.lineTo(x, y + size);
      ctx.arc(x + size, y + size, size, Math.PI, Math.PI * 1.5);
      ctx.closePath();
      break;
    case "diagonal-tl":
      ctx.moveTo(x, y);
      ctx.lineTo(x + size, y);
      ctx.lineTo(x, y + size);
      ctx.closePath();
      break;
    case "diagonal-tr":
      ctx.moveTo(x, y);
      ctx.lineTo(x + size, y);
      ctx.lineTo(x + size, y + size);
      ctx.closePath();
      break;
    case "diagonal-bl":
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + size);
      ctx.lineTo(x + size, y + size);
      ctx.closePath();
      break;
    case "diagonal-br":
      ctx.moveTo(x + size, y);
      ctx.lineTo(x + size, y + size);
      ctx.lineTo(x, y + size);
      ctx.closePath();
      break;
  }
  ctx.fill();
}

const FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif';

function drawTypography(ctx: CanvasRenderingContext2D, width: number, height: number, margin: number) {
  const textY = height - margin * 0.6;
  ctx.fillStyle = PALETTE.black;
  ctx.font = `bold ${width * 0.065}px ${FONT}`;
  ctx.textAlign = "left";
  ctx.fillText("BAUHAUS", margin, textY);
  ctx.font = `${width * 0.04}px ${FONT}`;
  ctx.textAlign = "right";
  ctx.fillText("1919", width - margin, textY);
}

/** January's poster drawn: cream, the large squares, the small ones over them, and its lettering. */
export function drawPoster(ctx: CanvasRenderingContext2D, width: number, height: number, poster: Poster): void {
  const topMargin = width * -0.02;
  const bottomMargin = height * 0.1;
  const sideMargin = width * 0.1;
  const availableWidth = width - sideMargin * 2;
  const availableHeight = height - topMargin - bottomMargin;
  const cellSize = Math.min(availableWidth / GRID_COLS, availableHeight / GRID_ROWS);
  const offsetX = sideMargin + (availableWidth - cellSize * GRID_COLS) / 2;
  const offsetY = topMargin + (availableHeight - cellSize * GRID_ROWS) / 2;
  ctx.fillStyle = PALETTE.cream;
  ctx.fillRect(0, 0, width, height);
  for (const [grid, size] of [
    [poster.background, cellSize * 2],
    [poster.foreground, cellSize]
  ] as const)
    grid.forEach((row, r) =>
      row.forEach((cell, c) => drawCellShape(ctx, cell, offsetX + c * size, offsetY + r * size, size))
    );
  drawTypography(ctx, width, height, sideMargin);
}

export function sketchFor(poster: Poster): PortSketch<Port2DProps> {
  return () =>
    ({ context, width, height }) =>
      drawPoster(context, width, height, poster);
}
