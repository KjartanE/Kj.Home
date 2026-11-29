import type { Port2DProps, PortSettings, PortSketch } from "@/components/genuary/port/PortCanvas";

/*
 * Genuary 2026, day 19, "16x16": a 16 by 16 grid of tiles, each a pattern of arcs, bars, crosses and dots meeting the
 * middles of its edges, so neighbouring tiles join up into black paths on white; the grid can be mirrored or turned
 * so the paths make a symmetric whole. Ported from the January sketch as written, but for its 4-fold turn: January
 * placed the top-right and bottom-left quarters end for end, so their paths broke at the quarters' edges (it never
 * drew one). Its symmetry and grid lines are Controls; its preview of the fifteen patterns, a check for itself, isn't.
 */

export const GRID_SIZE = 16;
export const SETTINGS: PortSettings = { dimensions: [2048, 2048] };

export type Symmetry = "none" | "4-fold" | "mirror-x" | "mirror-y" | "mirror-both";
export const SYMMETRIES: Symmetry[] = ["none", "4-fold", "mirror-x", "mirror-y", "mirror-both"];

/** A tile: arcs joining two edges (0 top, 1 right, 2 bottom, 3 left), dots on edges, a bar, a cross. */
export interface Tile {
  name: string;
  arcs: number[][];
  dots: number[];
  bar?: "horizontal" | "vertical";
  cross?: boolean;
}

export const PATTERNS: Tile[] = [
  {
    name: "2 arcs (diagonal A)",
    arcs: [
      [0, 1],
      [2, 3]
    ],
    dots: []
  },
  {
    name: "2 arcs (diagonal B)",
    arcs: [
      [1, 2],
      [3, 0]
    ],
    dots: []
  },
  { name: "horizontal bar", arcs: [], dots: [], bar: "horizontal" },
  { name: "vertical bar", arcs: [], dots: [], bar: "vertical" },
  { name: "four dots", arcs: [], dots: [0, 1, 2, 3] },
  {
    name: "blob",
    arcs: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0]
    ],
    dots: [],
    cross: true
  },
  { name: "cross", arcs: [], dots: [], cross: true },
  { name: "arc TR + dots", arcs: [[0, 1]], dots: [2, 3] },
  { name: "arc BL + dots", arcs: [[2, 3]], dots: [0, 1] },
  { name: "arc TL + dots", arcs: [[3, 0]], dots: [1, 2] },
  { name: "arc BR + dots", arcs: [[1, 2]], dots: [0, 3] },
  {
    name: "T top",
    arcs: [
      [0, 1],
      [0, 3]
    ],
    dots: [2],
    bar: "horizontal"
  },
  {
    name: "T right",
    arcs: [
      [1, 0],
      [1, 2]
    ],
    dots: [3],
    bar: "vertical"
  },
  {
    name: "T bottom",
    arcs: [
      [2, 1],
      [2, 3]
    ],
    dots: [0],
    bar: "horizontal"
  },
  {
    name: "T left",
    arcs: [
      [3, 0],
      [3, 2]
    ],
    dots: [1],
    bar: "vertical"
  }
];

/** Where a grid's tiles come from: asked for each tile the symmetry leaves free, row by row. */
export type TileSource = (x: number, y: number) => Tile;

/** January's tiles: each picked at random from the fifteen patterns. */
export const randomTiles =
  (random: { pick<T>(items: readonly T[]): T }): TileSource =>
  () =>
    random.pick(PATTERNS);

/**
 * The cover's tiles, read back from its still: each tile's pattern by its place in PATTERNS, in hex. January drew them
 * mirrored both ways from its top-left quarter.
 */
const COVER = [
  "8d01b34ec43b01da",
  "3cdd800a811adde3",
  "54968b9107ba6745",
  "ad63ecc33eec36d8",
  "cad6742442496d8e",
  "7a20d24ce42d1289",
  "5314d062261d4035",
  "da6336b66b63368d",
  "b76336d66d63369b",
  "5304b162260b4135",
  "a721b24ce42b0298",
  "c7b6a42442486b9e",
  "7b63ecc33eec36b9",
  "54869d801ad76a45",
  "3cbb91179007bbe3",
  "9b10d34ec43d10b7"
];

/** The tiles its cover shows. */
export const coverTiles: TileSource = (x, y) => PATTERNS[parseInt(COVER[y][x], 16)];

/** The grid: tiles from `tileAt` for the part the symmetry leaves free, and the rest made from them, turned or mirrored. */
export function buildGrid(tileAt: TileSource, symmetry: Symmetry): Tile[][] {
  const halfSize = Math.ceil(GRID_SIZE / 2);
  const sourceWidth = symmetry === "mirror-y" || symmetry === "none" ? GRID_SIZE : halfSize;
  const sourceHeight = symmetry === "mirror-x" || symmetry === "none" ? GRID_SIZE : halfSize;
  const source = Array.from({ length: sourceHeight }, (_, y) =>
    Array.from({ length: sourceWidth }, (_, x) => tileAt(x, y))
  );
  const grid: Tile[][] = [];
  for (let y = 0; y < GRID_SIZE; y++) {
    const row: Tile[] = [];
    for (let x = 0; x < GRID_SIZE; x++) {
      let tile: Tile;
      if (symmetry === "none") tile = source[y][x];
      else if (symmetry === "4-fold") {
        if (x < halfSize && y < halfSize) tile = source[y][x];
        else if (x >= halfSize && y < halfSize) tile = rotateTile(source[GRID_SIZE - 1 - x][y], 1);
        else if (x >= halfSize && y >= halfSize) tile = rotateTile(source[GRID_SIZE - 1 - y][GRID_SIZE - 1 - x], 2);
        else tile = rotateTile(source[x][GRID_SIZE - 1 - y], 3);
      } else if (symmetry === "mirror-x")
        tile = x < halfSize ? source[y][x] : mirrorTileX(source[y][GRID_SIZE - 1 - x]);
      else if (symmetry === "mirror-y") tile = y < halfSize ? source[y][x] : mirrorTileY(source[GRID_SIZE - 1 - y][x]);
      else if (x < halfSize && y < halfSize) tile = source[y][x];
      else if (x >= halfSize && y < halfSize) tile = mirrorTileX(source[y][GRID_SIZE - 1 - x]);
      else if (x < halfSize && y >= halfSize) tile = mirrorTileY(source[GRID_SIZE - 1 - y][x]);
      else tile = mirrorTileX(mirrorTileY(source[GRID_SIZE - 1 - y][GRID_SIZE - 1 - x]));
      row.push(tile);
    }
    grid.push(row);
  }
  return grid;
}

function rotateEdge(edge: number, n: number): number {
  return (edge + n) % 4;
}

/** A tile turned n quarter turns clockwise. */
export function rotateTile(tile: Tile, n: number): Tile {
  if (n === 0) return tile;

  const rotated: Tile = {
    name: tile.name,
    arcs: tile.arcs ? tile.arcs.map((arc) => [rotateEdge(arc[0], n), rotateEdge(arc[1], n)]) : [],
    dots: tile.dots ? tile.dots.map((edge) => rotateEdge(edge, n)) : []
  };

  if (tile.bar) {
    if (n % 2 === 1) {
      rotated.bar = tile.bar === "horizontal" ? "vertical" : "horizontal";
    } else {
      rotated.bar = tile.bar;
    }
  }

  if (tile.cross) rotated.cross = true;

  return rotated;
}

// Mirror edge index horizontally (left-right swap)
function mirrorEdgeX(edge: number): number {
  if (edge === 1) return 3;
  if (edge === 3) return 1;
  return edge;
}

// Mirror edge index vertically (top-bottom swap)
function mirrorEdgeY(edge: number): number {
  if (edge === 0) return 2;
  if (edge === 2) return 0;
  return edge;
}

// Mirror a tile horizontally
export function mirrorTileX(tile: Tile): Tile {
  const mirrored: Tile = {
    name: tile.name,
    arcs: tile.arcs ? tile.arcs.map((arc) => [mirrorEdgeX(arc[0]), mirrorEdgeX(arc[1])]) : [],
    dots: tile.dots ? tile.dots.map((edge) => mirrorEdgeX(edge)) : []
  };

  if (tile.bar) mirrored.bar = tile.bar;
  if (tile.cross) mirrored.cross = true;

  return mirrored;
}

// Mirror a tile vertically
export function mirrorTileY(tile: Tile): Tile {
  const mirrored: Tile = {
    name: tile.name,
    arcs: tile.arcs ? tile.arcs.map((arc) => [mirrorEdgeY(arc[0]), mirrorEdgeY(arc[1])]) : [],
    dots: tile.dots ? tile.dots.map((edge) => mirrorEdgeY(edge)) : []
  };

  if (tile.bar) mirrored.bar = tile.bar;
  if (tile.cross) mirrored.cross = true;

  return mirrored;
}

function drawTile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  tile: Tile,
  fgColor: string,
  cornerColor: string
) {
  const r = size * 0.35; // Corner circle radius
  const dotR = size * 0.14; // Dot radius
  const lineWidth = size * 0.28; // Arc/bar thickness

  ctx.save();
  ctx.translate(x, y);

  ctx.fillStyle = cornerColor;
  const corners: [number, number][] = [
    [0, 0], // top-left
    [size, 0], // top-right
    [size, size], // bottom-right
    [0, size] // bottom-left
  ];
  const startAngles = [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5];

  corners.forEach((corner, i) => {
    ctx.beginPath();
    ctx.arc(corner[0], corner[1], r, startAngles[i], startAngles[i] + Math.PI * 0.5);
    ctx.lineTo(corner[0], corner[1]);
    ctx.closePath();
    ctx.fill();
  });

  ctx.fillStyle = cornerColor;
  ctx.fillRect(0, 0, size, size);

  const edgeMids: [number, number][] = [
    [size / 2, 0], // top (0)
    [size, size / 2], // right (1)
    [size / 2, size], // bottom (2)
    [0, size / 2] // left (3)
  ];

  ctx.fillStyle = fgColor;
  ctx.strokeStyle = fgColor;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = "round";

  if (tile.cross) {
    const center = size / 2;

    ctx.beginPath();
    ctx.moveTo(0, center);
    ctx.lineTo(size, center);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(center, 0);
    ctx.lineTo(center, size);
    ctx.stroke();

    edgeMids.forEach((mid) => {
      ctx.beginPath();
      ctx.arc(mid[0], mid[1], dotR, 0, Math.PI * 2);
      ctx.fill();
    });
  }
  if (tile.bar === "horizontal") {
    ctx.beginPath();
    ctx.moveTo(0, size / 2);
    ctx.lineTo(size, size / 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(size / 2, 0, dotR, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(size / 2, size, dotR, 0, Math.PI * 2);
    ctx.fill();
  }
  if (tile.bar === "vertical") {
    ctx.beginPath();
    ctx.moveTo(size / 2, 0);
    ctx.lineTo(size / 2, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, size / 2, dotR, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(size, size / 2, dotR, 0, Math.PI * 2);
    ctx.fill();
  }

  if (tile.arcs) {
    tile.arcs.forEach((arc) => {
      drawArc(ctx, size, arc[0], arc[1]);
    });
  }

  if (tile.dots) {
    tile.dots.forEach((edge) => {
      const mid = edgeMids[edge];
      ctx.beginPath();
      ctx.arc(mid[0], mid[1], dotR, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  ctx.restore();
}

function drawArc(ctx: CanvasRenderingContext2D, size: number, edge1: number, edge2: number) {
  const edgeMids: [number, number][] = [
    [size / 2, 0], // top (0)
    [size, size / 2], // right (1)
    [size / 2, size], // bottom (2)
    [0, size / 2] // left (3)
  ];

  const arcCenters: [number, number][] = [
    [size, 0], // top-right corner (connects top & right)
    [size, size], // bottom-right corner (connects right & bottom)
    [0, size], // bottom-left corner (connects bottom & left)
    [0, 0] // top-left corner (connects left & top)
  ];

  const e1 = Math.min(edge1, edge2);
  const e2 = Math.max(edge1, edge2);

  let centerIdx: number, startAngle: number, endAngle: number;

  if (e1 === 0 && e2 === 1) {
    centerIdx = 0;
    startAngle = Math.PI;
    endAngle = Math.PI / 2;
  } else if (e1 === 1 && e2 === 2) {
    centerIdx = 1;
    startAngle = Math.PI * 1.5;
    endAngle = Math.PI;
  } else if (e1 === 2 && e2 === 3) {
    centerIdx = 2;
    startAngle = 0;
    endAngle = Math.PI * 1.5;
  } else if (e1 === 0 && e2 === 3) {
    centerIdx = 3;
    startAngle = Math.PI / 2;
    endAngle = 0;
  } else {
    ctx.beginPath();
    ctx.moveTo(edgeMids[edge1][0], edgeMids[edge1][1]);
    ctx.lineTo(edgeMids[edge2][0], edgeMids[edge2][1]);
    ctx.stroke();
    return;
  }

  const center = arcCenters[centerIdx];
  const arcRadius = size / 2;

  ctx.beginPath();
  ctx.arc(center[0], center[1], arcRadius, startAngle, endAngle, true);
  ctx.stroke();
}

export const BACKGROUND = "#e0e0e0";
const INK = "#000000";
const WHITE = "#ffffff";
const GRID_LINES = "rgba(255, 0, 0, 0.5)";

function drawGrid(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  grid: Tile[][],
  gridLines: boolean
) {
  const tileSize = width / GRID_SIZE;
  for (let y = 0; y < GRID_SIZE; y++)
    for (let x = 0; x < GRID_SIZE; x++) drawTile(context, x * tileSize, y * tileSize, tileSize, grid[y][x], INK, WHITE);
  if (!gridLines) return;
  context.strokeStyle = GRID_LINES;
  context.lineWidth = 2;
  context.setLineDash([10, 10]);
  for (let i = 0; i <= GRID_SIZE; i++) {
    const pos = i * tileSize;
    context.beginPath();
    context.moveTo(pos, 0);
    context.lineTo(pos, height);
    context.stroke();
    context.beginPath();
    context.moveTo(0, pos);
    context.lineTo(width, pos);
    context.stroke();
  }
  context.setLineDash([]);
}

/** January's sketch: `grid` drawn black on white, with its grid lines if asked. */
export function sketchFor(grid: Tile[][], gridLines: boolean): PortSketch<Port2DProps> {
  return () =>
    ({ context, width, height }) => {
      context.fillStyle = BACKGROUND;
      context.fillRect(0, 0, width, height);
      drawGrid(context, width, height, grid, gridLines);
    };
}
