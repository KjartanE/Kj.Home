import type { Port2DProps, PortSettings, PortSketch } from "@/components/genuary/port/PortCanvas";
import type { Random } from "@/components/genuary/2026/lib/random";

/*
 * Genuary 2026, day 30, "It's not a bug, it's a feature": an image made only from classic bugs. Each 8px cell's colour
 * comes from an XOR of its (off-by-one) column and doubled row, a multiplication left to overflow a byte, and a
 * modulo by a strange divisor; then red and blue are pulled four pixels apart, and fourteen faint, wrongly sized
 * copies of patches are blitted across it. Ported from the January sketch as written. Its pixel effects work in
 * January's pixels, so it's drawn once on a canvas of January's size and scaled to the plate.
 */

export const SETTINGS: PortSettings = { dimensions: [2048, 2048] };

export const PALETTES = [
  ["#0d0221", "#0f084b", "#26408b", "#3d6cb9", "#00d9ff", "#f0e7ff"],
  ["#1a0a0a", "#2d1b2e", "#4a1942", "#c73e1d", "#f4a261", "#eae2b7"],
  ["#011627", "#2ec4b6", "#ff9f1c", "#e71d36", "#fdfffc", "#20a4f3"],
  ["#0b0b0b", "#1e3a5f", "#4a90d9", "#87ceeb", "#ff6b6b", "#f7dc6f"]
];

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}

/** The palette index of the cell at a column and row: January's three bugs, stacked. */
export function cellColorIndex(ix: number, iy: number, colors: number): number {
  const xor = (ix + 1) ^ (iy * 2);
  const overflow = (ix * iy * 7) & 0xff;
  const modBug = (xor + overflow + ((iy * 13) % 17)) % 256;
  return Math.floor((modBug / 255) * (colors - 1)) % colors;
}

/** January's image, on `context` at January's size: the cells, the RGB split, and the corrupted blits from `random`. */
export function drawGlitch(
  context: CanvasRenderingContext2D,
  w: number,
  h: number,
  palette: string[],
  random: Pick<Random, "range" | "rangeFloor">
): void {
  const rgbPalette = palette.map(hexToRgb);
  const cell = 8;
  const cols = Math.ceil(w / cell) + 1;
  const rows = Math.ceil(h / cell) + 1;
  context.fillStyle = palette[0];
  context.fillRect(0, 0, w, h);
  for (let iy = 0; iy < rows; iy++)
    for (let ix = 0; ix < cols; ix++) {
      const [r, g, b] = rgbPalette[cellColorIndex(ix, iy, rgbPalette.length)];
      context.fillStyle = `rgb(${r},${g},${b})`;
      context.fillRect(ix * cell, iy * cell, cell + 1, cell + 1);
    }
  // Red from four pixels to the right, blue from four to the left: a rendering bug's colour fringes.
  const shift = 4;
  const imageData = context.getImageData(0, 0, w, h);
  const data = imageData.data;
  const src = new Uint8ClampedArray(data);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      data[i] = src[(y * w + Math.min(w - 1, x + shift)) * 4];
      data[i + 1] = src[i + 1];
      data[i + 2] = src[(y * w + Math.max(0, x - shift)) * 4 + 2];
    }
  context.putImageData(imageData, 0, 0);
  // Patches copied faintly to the wrong place at the wrong size: a buffer bug's blits.
  if (typeof document !== "undefined") {
    const tempCanvas = document.createElement("canvas");
    tempCanvas.width = w;
    tempCanvas.height = h;
    tempCanvas.getContext("2d")?.drawImage(context.canvas, 0, 0);
    context.globalAlpha = 0.12;
    for (let k = 0; k < 14; k++) {
      const sw = random.rangeFloor(30, 100);
      const sh = random.rangeFloor(15, 50);
      const sx = random.rangeFloor(0, Math.max(1, w - sw));
      const sy = random.rangeFloor(0, Math.max(1, h - sh));
      const dx = random.rangeFloor(0, w - sw);
      const dy = random.rangeFloor(0, h - sh);
      const dw = sw * random.range(0.85, 1.15);
      const dh = sh * random.range(0.85, 1.15);
      context.drawImage(tempCanvas, sx, sy, sw, sh, dx, dy, dw, dh);
    }
    context.globalAlpha = 1;
  }
}

/** The image drawn once at January's size, then scaled to the plate each time it's drawn. */
export function sketchFor(palette: string[], random: Pick<Random, "range" | "rangeFloor">): PortSketch<Port2DProps> {
  return () => {
    const [w, h] = SETTINGS.dimensions;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const glitch = canvas.getContext("2d", { willReadFrequently: true });
    if (glitch) drawGlitch(glitch, w, h, palette, random);
    return ({ context, width, height }) => context.drawImage(canvas, 0, 0, width, height);
  };
}
