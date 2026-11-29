import { lerp } from "@/components/genuary/2026/lib/math";
import type { Random } from "@/components/genuary/2026/lib/random";

/*
 * Genuary 2026, day 13, "Self portrait": a photo of Kjartan and Esper redrawn from its edges, Sobel-filtered and then
 * traced from fifty thousand random points along the edges they land on, each stroke in the photo's colour there and
 * bolder where the edge is stronger. Ported from the January sketch as written; its greys are worked out once per pixel
 * rather than nine times, which gives the same edges far sooner.
 */

/** January's dark ground. */
export const BACKGROUND = "#0a0a0f";

/** A photo's pixels, as `getImageData` gives them. */
export interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

const SOBEL_X = [
  [-1, 0, 1],
  [-2, 0, 2],
  [-1, 0, 1]
];
const SOBEL_Y = [
  [-1, -2, -1],
  [0, 0, 0],
  [1, 2, 1]
];

/** Each pixel's edge strength and its gradient's direction, by the Sobel operator over its grey, edges clamped. */
export function computeEdgeMap(image: Pixels, width: number, height: number) {
  const { data } = image;
  const gray = new Float64Array(width * height);
  for (let i = 0; i < gray.length; i++)
    gray[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  const edgeMap = new Float32Array(width * height);
  const angleMap = new Float32Array(width * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      let gx = 0;
      let gy = 0;
      for (let ky = -1; ky <= 1; ky++)
        for (let kx = -1; kx <= 1; kx++) {
          const sx = Math.max(0, Math.min(width - 1, x + kx));
          const sy = Math.max(0, Math.min(height - 1, y + ky));
          const value = gray[sy * width + sx];
          gx += value * SOBEL_X[ky + 1][kx + 1];
          gy += value * SOBEL_Y[ky + 1][kx + 1];
        }
      edgeMap[y * width + x] = Math.sqrt(gx * gx + gy * gy);
      angleMap[y * width + x] = Math.atan2(gy, gx);
    }
  return { edgeMap, angleMap };
}

/**
 * Lines along the edges: from each of `lineCount` random points strong enough to start from, walking both ways along
 * the edge (across its gradient, bending a little with it) until it fades, up to a random length.
 */
function traceEdgeLines(
  edgeMap: Float32Array,
  angleMap: Float32Array,
  width: number,
  height: number,
  threshold: number,
  lineCount: number,
  random: Random
) {
  const lines: { x: number; y: number }[][] = [];
  for (let i = 0; i < lineCount; i++) {
    const startX = random.rangeFloor(0, width);
    const startY = random.rangeFloor(0, height);
    const index = startY * width + startX;
    if (edgeMap[index] < threshold) continue;
    const edgeAngle = angleMap[index] + Math.PI / 2;
    const points: { x: number; y: number }[] = [];
    const maxLength = random.range(20, 100);
    for (let dir = -1; dir <= 1; dir += 2) {
      let x = startX;
      let y = startY;
      for (let step = 0; step < maxLength; step++) {
        const ix = Math.floor(x);
        const iy = Math.floor(y);
        if (ix < 0 || ix >= width || iy < 0 || iy >= height) break;
        const idx = iy * width + ix;
        if (edgeMap[idx] < threshold * 0.5) break;
        if (dir === -1) points.unshift({ x, y });
        else points.push({ x, y });
        const blendedAngle = lerp(edgeAngle, angleMap[idx] + Math.PI / 2, 0.3);
        x += Math.cos(blendedAngle) * dir * 1.5;
        y += Math.sin(blendedAngle) * dir * 1.5;
      }
    }
    if (points.length > 3) lines.push(points);
  }
  return lines;
}

/** January's portrait of `image` (as large as the canvas), its lines' starts drawn from `random`. */
export function drawPortrait(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  image: Pixels,
  random: Random
): void {
  const { edgeMap, angleMap } = computeEdgeMap(image, width, height);
  let maxMag = 0;
  for (let i = 0; i < edgeMap.length; i++) if (edgeMap[i] > maxMag) maxMag = edgeMap[i];
  for (let i = 0; i < edgeMap.length; i++) edgeMap[i] /= maxMag;
  context.fillStyle = BACKGROUND;
  context.fillRect(0, 0, width, height);
  context.lineCap = "round";
  context.lineJoin = "round";
  for (const points of traceEdgeLines(edgeMap, angleMap, width, height, 0.025, 50000, random)) {
    let strength = 0;
    for (const p of points) strength += edgeMap[Math.floor(p.y) * width + Math.floor(p.x)] || 0;
    strength /= points.length;
    const mid = points[Math.floor(points.length / 2)];
    const at = (Math.floor(mid.y) * width + Math.floor(mid.x)) * 4;
    context.strokeStyle = `rgba(${image.data[at]}, ${image.data[at + 1]}, ${image.data[at + 2]}, ${lerp(0.3, 0.9, strength)})`;
    context.lineWidth = lerp(0.5, 2.5, strength);
    context.beginPath();
    context.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length - 1; i++)
      context.quadraticCurveTo(
        points[i].x,
        points[i].y,
        (points[i].x + points[i + 1].x) / 2,
        (points[i].y + points[i + 1].y) / 2
      );
    const last = points[points.length - 1];
    context.lineTo(last.x, last.y);
    context.stroke();
  }
}
