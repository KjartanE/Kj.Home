import type { Port2DProps, PortSettings, PortSketch } from "@/components/genuary/port/PortCanvas";
import { settle } from "@/components/genuary/2026/lib/easing";
import { lerp } from "@/components/genuary/2026/lib/math";
import { createRandom, type Random } from "@/components/genuary/2026/lib/random";

/*
 * Genuary 2026, day 14, "Everything fits perfectly": every four seconds a new random packing of blocks fills an 8 by 8
 * grid exactly, the blocks sliding in from the side nearest them, centre first, and settling. Ported from the January
 * sketch as written. January seeded each loop's packing from the clock; here loop k is packed from seed + k, so any
 * moment can be drawn on its own.
 */

export const GRID_SIZE = 8;
/** Seconds each packing lasts. */
export const LOOP = 4;
const SIZE = 2048;

export const SETTINGS: PortSettings = { dimensions: [SIZE, SIZE], animate: true, fps: 60 };

const COLORS = ["#ff8360", "#e8e288", "#7dce82", "#3cdbd3", "#00fff5"];
const BLOCK_SIZES: [number, number][] = [
  [1, 1],
  [1, 1],
  [1, 1],
  [2, 1],
  [1, 2],
  [2, 2],
  [3, 1],
  [1, 3],
  [3, 2],
  [2, 3],
  [4, 1],
  [1, 4],
  [4, 2],
  [2, 4]
];
/** Each block slides for this share of the loop; the last lands by 0.6. */
const ANIMATION_WINDOW = 0.08;
const ANIMATION_END = 0.6;

export interface Block {
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  /** The side it slides in from: 0 top, 1 right, 2 bottom, 3 left. */
  direction: number;
  /** When in the loop it starts to slide, as a share of the loop. */
  delay: number;
}

function canPlace(grid: boolean[][], x: number, y: number, w: number, h: number): boolean {
  if (x + w > GRID_SIZE || y + h > GRID_SIZE) return false;
  for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) if (grid[y + dy][x + dx]) return false;
  return true;
}

/**
 * A packing: cell by cell, the first free cell takes the first block size that fits, in a shuffled order; then each
 * block slides from the side nearest it, the nearer the centre the sooner.
 */
export function generateBlocks(random: Random): Block[] {
  const grid = Array.from({ length: GRID_SIZE }, () => Array<boolean>(GRID_SIZE).fill(false));
  const blocks: Block[] = [];
  for (let y = 0; y < GRID_SIZE; y++)
    for (let x = 0; x < GRID_SIZE; x++) {
      if (grid[y][x]) continue;
      let placed = false;
      for (const [w, h] of random.shuffle(BLOCK_SIZES)) {
        if (!canPlace(grid, x, y, w, h)) continue;
        for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) grid[y + dy][x + dx] = true;
        const direction = random.rangeFloor(0, 4);
        blocks.push({ x, y, width: w, height: h, color: random.pick(COLORS), direction, delay: 0 });
        placed = true;
        break;
      }
      if (!placed && !grid[y][x]) {
        grid[y][x] = true;
        blocks.push({
          x,
          y,
          width: 1,
          height: 1,
          color: random.pick(COLORS),
          direction: random.rangeFloor(0, 4),
          delay: 0
        });
      }
    }
  const center = GRID_SIZE / 2;
  for (const block of blocks) {
    const dx = block.x + block.width / 2 - center;
    const dy = block.y + block.height / 2 - center;
    block.delay = Math.sqrt(dx * dx + dy * dy);
    const angle = Math.atan2(dy, dx);
    if (angle >= -Math.PI / 4 && angle < Math.PI / 4) block.direction = 1;
    else if (angle >= Math.PI / 4 && angle < (3 * Math.PI) / 4) block.direction = 2;
    else if (angle >= (-3 * Math.PI) / 4 && angle < -Math.PI / 4) block.direction = 0;
    else block.direction = 3;
  }
  const maxDelay = Math.max(...blocks.map((b) => b.delay));
  for (const block of blocks) block.delay = (block.delay / (maxDelay + 0.1)) * (ANIMATION_END - ANIMATION_WINDOW);
  return blocks;
}

/** Each block's rectangle and colour on the canvas `time` seconds in, packed from `seed` plus the loop's number. */
export function blocksAt(time: number, seed: number): { x: number; y: number; w: number; h: number; color: string }[] {
  const loop = Math.floor(time / LOOP);
  const playhead = (time - loop * LOOP) / LOOP;
  const margin = SIZE * 0.08;
  const cellSize = (SIZE - margin * 2) / GRID_SIZE;
  return generateBlocks(createRandom(seed + loop)).map((block) => {
    const finalX = margin + block.x * cellSize;
    const finalY = margin + block.y * cellSize;
    const w = block.width * cellSize;
    const h = block.height * cellSize;
    const startX = block.direction === 1 ? SIZE : block.direction === 3 ? -w : finalX;
    const startY = block.direction === 0 ? -h : block.direction === 2 ? SIZE : finalY;
    const end = block.delay + ANIMATION_WINDOW;
    const t = playhead >= end ? 1 : playhead > block.delay ? (playhead - block.delay) / ANIMATION_WINDOW : 0;
    const eased = settle(Math.min(1, Math.max(0, t)), 2, 0.08);
    return { x: lerp(startX, finalX, eased), y: lerp(startY, finalY, eased), w, h, color: block.color };
  });
}

/** January's sketch, its packings from `seed`: each block with a shadow, a sheen and a dark edge. */
export function sketchFor(seed: number): PortSketch<Port2DProps> {
  return () =>
    ({ context, width, height, time }) => {
      context.fillStyle = "#0a0a12";
      context.fillRect(0, 0, width, height);
      const padding = ((SIZE - SIZE * 0.16) / GRID_SIZE) * 0.01;
      for (const { x, y, w, h, color } of blocksAt(time, seed)) {
        context.fillStyle = "rgba(0, 0, 0, 0.4)";
        context.fillRect(x + padding + 4, y + padding + 4, w - padding * 2, h - padding * 2);
        context.fillStyle = color;
        context.fillRect(x + padding, y + padding, w - padding * 2, h - padding * 2);
        const gradient = context.createLinearGradient(x, y, x, y + h);
        gradient.addColorStop(0, "rgba(255, 255, 255, 0.2)");
        gradient.addColorStop(0.5, "rgba(255, 255, 255, 0)");
        gradient.addColorStop(1, "rgba(0, 0, 0, 0.1)");
        context.fillStyle = gradient;
        context.fillRect(x + padding, y + padding, w - padding * 2, h - padding * 2);
        context.strokeStyle = "rgba(0, 0, 0, 0.4)";
        context.lineWidth = 2;
        context.strokeRect(x + padding, y + padding, w - padding * 2, h - padding * 2);
      }
    };
}
