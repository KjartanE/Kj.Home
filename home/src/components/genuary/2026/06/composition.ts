import type { Port2DProps, PortSettings, PortSketch } from "@/components/genuary/port/PortCanvas";
import type { Random } from "@/components/genuary/2026/lib/random";

/*
 * Genuary 2026, day 6, "Lights on/off": in the dark, bursts of light leave the centre, and wherever a ray meets the
 * edges of a smiley it lights them up and glances off, until it has bounced ten times or faded. Ported from the
 * January sketch as written, stepped sixty times a second of play. January traced a downloaded smiley PNG; here the
 * classic smiley is drawn first (its ring, eyes and smile), so nobody's picture is served, and traced the same way.
 */

export const LOOP = 12;
export const STEPS_PER_SECOND = 60;
export const STEPS_PER_LOOP = LOOP * STEPS_PER_SECOND;
export const SIZE = 1024;

export const SETTINGS: PortSettings = { dimensions: [SIZE, SIZE], animate: true, duration: LOOP, fps: 60 };

const RAY_SPEED = 5;
const RAY_MAX_BOUNCES = 10;
const RAY_FADE_RATE = 0.004;
const RAY_LENGTH = 80;
const ILLUMINATE_DECAY = 0.006;
const GRID_SIZE = 8;

/** When in the loop light leaves the centre, and how many rays: a gentle pulse growing to a flood. */
const TIMELINE = [
  { time: 0.1, count: 24, hueBase: 50 },
  { time: 0.3, count: 42, hueBase: 50 },
  { time: 0.5, count: 82, hueBase: 50 },
  { time: 0.7, count: 244, hueBase: 50 }
];

/** A short wall along one of the smiley's edges: how lit it is, and in the colour of the last ray to meet it. */
export interface Segment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  illumination: number;
  lastHue: number;
}

export interface Ray {
  x: number;
  y: number;
  vx: number;
  vy: number;
  hue: number;
  alpha: number;
  bounces: number;
  alive: boolean;
  trail: { x: number; y: number }[];
}

export interface World {
  segments: Segment[];
  rays: Ray[];
  centerX: number;
  centerY: number;
  random: Random;
  lastTriggeredIndex: number;
  previousPlayhead: number;
}

export function createWorld(segments: Segment[], random: Random, width: number, height: number): World {
  return {
    segments,
    rays: [],
    centerX: width / 2,
    centerY: height / 2,
    random,
    lastTriggeredIndex: -1,
    previousPlayhead: 0
  };
}

/** Where a ray stepping from (x1, y1) to (x2, y2) meets `seg`, set off half a pixel on its side, with the wall's normal toward it. */
function collision(seg: Segment, x1: number, y1: number, x2: number, y2: number) {
  const { x1: x3, y1: y3, x2: x4, y2: y4 } = seg;
  const denom = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
  if (Math.abs(denom) < 0.0001) return null;
  const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / denom;
  const u = -((x1 - x2) * (y1 - y3) - (y1 - y2) * (x1 - x3)) / denom;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  const hitX = x1 + t * (x2 - x1);
  const hitY = y1 + t * (y2 - y1);
  const len = Math.hypot(x4 - x3, y4 - y3);
  let nx = -(y4 - y3) / len;
  let ny = (x4 - x3) / len;
  if (nx * (x1 - hitX) + ny * (y1 - hitY) < 0) {
    nx = -nx;
    ny = -ny;
  }
  return { x: hitX + nx * 0.5, y: hitY + ny * 0.5, nx, ny };
}

function updateRay(ray: Ray, segments: Segment[]) {
  if (!ray.alive) return;
  const prevX = ray.x;
  const prevY = ray.y;
  ray.x += ray.vx;
  ray.y += ray.vy;
  for (const seg of segments) {
    const hit = collision(seg, prevX, prevY, ray.x, ray.y);
    if (!hit) continue;
    ray.x = hit.x;
    ray.y = hit.y;
    const dot = ray.vx * hit.nx + ray.vy * hit.ny;
    ray.vx -= 2 * dot * hit.nx;
    ray.vy -= 2 * dot * hit.ny;
    seg.illumination = Math.min(1, (seg.illumination || 0) + 0.6);
    seg.lastHue = ray.hue;
    ray.bounces++;
    ray.alpha *= 0.85;
    break;
  }
  if (ray.bounces >= RAY_MAX_BOUNCES) ray.alive = false;
  ray.trail.push({ x: ray.x, y: ray.y });
  if (ray.trail.length > RAY_LENGTH) ray.trail.shift();
  ray.alpha -= RAY_FADE_RATE;
  if (ray.alpha <= 0) ray.alive = false;
}

function drawRay(ctx: CanvasRenderingContext2D, ray: Ray) {
  if (!ray.alive || ray.trail.length < 2) return;
  const first = ray.trail[0];
  const tip = ray.trail[ray.trail.length - 1];
  ctx.beginPath();
  ctx.moveTo(first.x, first.y);
  for (let i = 1; i < ray.trail.length; i++) ctx.lineTo(ray.trail[i].x, ray.trail[i].y);
  const gradient = ctx.createLinearGradient(first.x, first.y, tip.x, tip.y);
  gradient.addColorStop(0, `hsla(${ray.hue}, 100%, 70%, 0)`);
  gradient.addColorStop(1, `hsla(${ray.hue}, 100%, 70%, ${ray.alpha})`);
  ctx.strokeStyle = gradient;
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(tip.x, tip.y, 3, 0, Math.PI * 2);
  ctx.fillStyle = `hsla(${ray.hue}, 100%, 90%, ${ray.alpha})`;
  ctx.fill();
}

function drawSegment(ctx: CanvasRenderingContext2D, seg: Segment, blur: number) {
  const alpha = seg.illumination || 0;
  if (alpha <= 0.01) return;
  const hue = seg.lastHue || 50;
  ctx.beginPath();
  ctx.moveTo(seg.x1, seg.y1);
  ctx.lineTo(seg.x2, seg.y2);
  ctx.shadowColor = `hsla(${hue}, 100%, 60%, ${alpha})`;
  ctx.shadowBlur = 12 * alpha * blur;
  ctx.strokeStyle = `hsla(${hue}, 90%, 70%, ${alpha})`;
  ctx.lineWidth = GRID_SIZE * 0.8;
  ctx.lineCap = "square";
  ctx.stroke();
  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;
}

/** A ring of `count` rays leaving (x, y), as January's radial bursts left the centre. */
function emit(world: World, x: number, y: number, count: number, hueBase: number): void {
  for (let n = 0; n < count; n++) {
    const speed = RAY_SPEED + world.random.range(-2, 2);
    const hue = hueBase + world.random.range(-15, 15);
    const angle = (n / count) * Math.PI * 2 + world.random.range(-0.1, 0.1);
    world.rays.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      hue,
      alpha: 1,
      bounces: 0,
      alive: true,
      trail: [{ x, y }]
    });
  }
}

/** A visitor's light: a burst from where they clicked, as large as January's second. */
export function shine(world: World, x: number, y: number): void {
  emit(world, x, y, 42, 50);
}

/**
 * One step of January's frame at `playhead`: light leaves the centre at the timeline's moments, lit walls fade, then
 * every ray moves on, and those spent are gone.
 */
export function advance(world: World, playhead: number): void {
  if (playhead < world.previousPlayhead) world.lastTriggeredIndex = -1;
  world.previousPlayhead = playhead;
  TIMELINE.forEach((event, i) => {
    if (playhead < event.time || i <= world.lastTriggeredIndex) return;
    world.lastTriggeredIndex = i;
    emit(world, world.centerX, world.centerY, event.count, event.hueBase);
  });
  for (const seg of world.segments)
    if (seg.illumination > 0) seg.illumination = Math.max(0, seg.illumination - ILLUMINATE_DECAY);
  for (let i = world.rays.length - 1; i >= 0; i--) {
    updateRay(world.rays[i], world.segments);
    if (!world.rays[i].alive) world.rays.splice(i, 1);
  }
}

/**
 * Draws the world as January drew it: black, the lit walls glowing, then every ray's trail and tip. A shadow's blur is
 * in the canvas's own pixels, which the transform doesn't scale: `blur` is how many of them a unit of January's is.
 */
export function drawWorld(ctx: CanvasRenderingContext2D, world: World, blur = 1): void {
  ctx.fillStyle = "rgb(0, 0, 0)";
  ctx.fillRect(0, 0, SIZE, SIZE);
  for (const seg of world.segments) drawSegment(ctx, seg, blur);
  for (let i = world.rays.length - 1; i >= 0; i--) drawRay(ctx, world.rays[i]);
}

/** January's sketch over `world`, from the start: each frame steps it, then draws it. */
export function sketchFor(world: World): PortSketch<Port2DProps> {
  return () => {
    let clock = 0;
    let stepped = 0;
    return ({ context, deltaTime, width, height, canvasWidth, canvasHeight }) => {
      // Time wraps every loop, but the rays carry on: count steps on the unwrapped clock.
      clock += deltaTime;
      for (const due = Math.floor(clock * STEPS_PER_SECOND); stepped < due; stepped++)
        advance(world, (stepped % STEPS_PER_LOOP) / STEPS_PER_LOOP);
      drawWorld(context, world, Math.min(canvasWidth / width, canvasHeight / height));
    };
  };
}

/** A picture's pixels, as `getImageData` gives them. */
export interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/**
 * January's edge tracing: on an 8 px grid, a wall wherever the brightness steps by more than 50 to the next cell, right
 * or down. Transparent counts as dark.
 */
export function extractEdges({ data, width, height }: Pixels): Segment[] {
  const segments: Segment[] = [];
  const brightness = (x: number, y: number) => {
    if (x < 0 || x >= width || y < 0 || y >= height) return 0;
    const i = (y * width + x) * 4;
    return data[i + 3] < 128 ? 0 : (data[i] + data[i + 1] + data[i + 2]) / 3;
  };
  for (let y = 0; y < height; y += GRID_SIZE)
    for (let x = 0; x < width; x += GRID_SIZE) {
      const current = brightness(x, y);
      if (Math.abs(current - brightness(x + GRID_SIZE, y)) > 50)
        segments.push({
          x1: x + GRID_SIZE / 2,
          y1: y,
          x2: x + GRID_SIZE / 2,
          y2: y + GRID_SIZE,
          illumination: 0,
          lastHue: 50
        });
      if (Math.abs(current - brightness(x, y + GRID_SIZE)) > 50)
        segments.push({
          x1: x,
          y1: y + GRID_SIZE / 2,
          x2: x + GRID_SIZE,
          y2: y + GRID_SIZE / 2,
          illumination: 0,
          lastHue: 50
        });
    }
  return segments;
}

/**
 * The classic smiley drawn where January placed its picture (fitted with 50 px around): a yellow face in a black
 * ring, two tall oval eyes, and a smile with a tick at each end. Its edges are the walls.
 */
export function smileyEdges(): Segment[] {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return [];
  const size = SIZE - 100;
  const at = (share: number) => 50 + share * size;
  const r = size / 2;
  ctx.fillStyle = "#f5e61f";
  ctx.strokeStyle = "#000000";
  ctx.lineWidth = size * 0.03;
  ctx.beginPath();
  ctx.arc(at(0.5), at(0.5), r - ctx.lineWidth / 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#000000";
  for (const x of [0.368, 0.632]) {
    ctx.beginPath();
    ctx.ellipse(at(x), at(0.31), size * 0.055, size * 0.15, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.lineWidth = size * 0.03;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(at(0.5), at(0.485), size * 0.34, (7.6 * Math.PI) / 180, (172.4 * Math.PI) / 180);
  ctx.stroke();
  for (const [x0, x1] of [
    [0.12, 0.2],
    [0.8, 0.88]
  ]) {
    ctx.beginPath();
    ctx.moveTo(at(x0), at(0.52));
    ctx.lineTo(at(x1), at(0.52));
    ctx.stroke();
  }
  return extractEdges(ctx.getImageData(0, 0, SIZE, SIZE));
}
