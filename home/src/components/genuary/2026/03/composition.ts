import type { Port2DProps, PortSettings, PortSketch } from "@/components/genuary/port/PortCanvas";

/*
 * Genuary 2026, day 3, "Fibonacci forever": the digits of the first 160 Fibonacci numbers, read one at a time, split
 * the canvas over and over, each rectangle in turn cut into as many slices as the next digit, and the slices grow in
 * batch by batch over ten seconds, then hold. Ported from the January sketch as written, its quirks too: past
 * fib(102) a number prints as `1.5e+21`, so the "digits" `.`, `e` and `+` read as NaN, and such a cut leaves its
 * rectangle out.
 */

/** Seconds the build takes, after which it holds. */
export const BUILD = 10;

/** January's cream, behind the rectangles and between them. */
export const BACKGROUND = "#f5f0e8";

/** January's seed for the cuts. */
export const JANUARY_SEED = 20442706405;

export const SETTINGS: PortSettings = {
  dimensions: [2048, 2048],
  animate: true,
  fps: 60,
  duration: BUILD,
  loop: false
};

interface Cut {
  x: number;
  y: number;
  width: number;
  height: number;
  /** The axis it was cut along: its slices grow in across the other. */
  subdivisionAxis: "x" | "y";
  /** Which cut made it: the batch it grows in with. */
  batch: number;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function fibonacci(n: number): number[] {
  const fib = [1, 1];
  for (let i = 2; i < n; i++) fib.push(fib[i - 1] + fib[i - 2]);
  return fib.slice(0, n);
}

/** Every character of every number, as a digit: `[1, 1, 2, 3, 5, 8, 13]` reads `1 1 2 3 5 8 1 3`. */
function splitToDigits(sequence: number[]): number[] {
  const digits: number[] = [];
  for (const num of sequence) for (const char of String(num)) digits.push(parseInt(char, 10));
  return digits;
}

function subdivideRectangle(x: number, y: number, width: number, height: number, axis: "x" | "y", slices: number) {
  const rects: { x: number; y: number; width: number; height: number }[] = [];
  if (slices <= 0) {
    rects.push({ x, y, width, height });
    return rects;
  }
  if (axis === "x") {
    const sliceWidth = width / slices;
    for (let i = 0; i < slices; i++) rects.push({ x: x + i * sliceWidth, y, width: sliceWidth, height });
  } else {
    const sliceHeight = height / slices;
    for (let i = 0; i < slices; i++) rects.push({ x, y: y + i * sliceHeight, width, height: sliceHeight });
  }
  return rects;
}

/**
 * The cuts, as a queue: the rectangle at its head is cut into as many slices as the next digit, along its longer side
 * give or take a seeded nudge, and its slices join the queue's tail. Every rectangle made is kept, in order.
 */
function fibonacciQueueSubdivide(width: number, height: number, digits: number[], seed: number): Cut[] {
  const queue: (Cut & { depth: number })[] = [{ x: 0, y: 0, width, height, depth: 0, subdivisionAxis: "x", batch: 0 }];
  let fibIndex = 0;
  const allCreatedRects: Cut[] = [];
  let randomState = seed;
  const seededRandom = () => {
    randomState = (randomState * 1103515245 + 12345) & 0x7fffffff;
    return randomState / 0x7fffffff;
  };
  while (fibIndex < digits.length && queue.length > 0) {
    const rect = queue.shift()!;
    const slices = digits[fibIndex];
    const aspectRatio = rect.width / rect.height;
    const randomBias = seededRandom() * 0.4 - 0.2;
    let axis: "x" | "y";
    if (aspectRatio + randomBias > 1.1) axis = "x";
    else if (aspectRatio + randomBias < 0.9) axis = "y";
    else axis = seededRandom() > 0.5 ? "x" : "y";
    for (const r of subdivideRectangle(rect.x, rect.y, rect.width, rect.height, axis, slices)) {
      const made = { ...r, depth: rect.depth + 1, subdivisionAxis: axis, batch: fibIndex };
      queue.push(made);
      allCreatedRects.push(made);
    }
    fibIndex++;
  }
  return allCreatedRects.length > 0 ? allCreatedRects : queue;
}

/** January's palette: five colours and their shades. */
const BASE_COLOURS = [
  "#04151f",
  "#0a1f2a",
  "#061a24",
  "#0c2633",
  "#03121a",
  "#0e2a38",
  "#081c27",
  "#051820",
  "#0b232e",
  "#02101a",
  "#0d2835",
  "#071921",
  "#183a37",
  "#1f4a46",
  "#245955",
  "#0f2a28",
  "#2a5a56",
  "#153331",
  "#1b4340",
  "#22524e",
  "#0c2422",
  "#2d6360",
  "#17383a",
  "#204845",
  "#efd6ac",
  "#e5c89a",
  "#f5e2be",
  "#dcc08e",
  "#f8e8c8",
  "#e0bf8f",
  "#f2dbb5",
  "#d8ba88",
  "#faecd0",
  "#e8cfa0",
  "#dfc494",
  "#f0d9b2",
  "#c44900",
  "#d45500",
  "#b34000",
  "#e06010",
  "#a23a00",
  "#d95808",
  "#b84500",
  "#e56818",
  "#9e3800",
  "#da5c0c",
  "#c04200",
  "#e26414",
  "#432534",
  "#532f40",
  "#351d2a",
  "#5e3a4c",
  "#2d1822",
  "#4d2a3a",
  "#3a2130",
  "#583548",
  "#281520",
  "#503040",
  "#3f232e",
  "#553444"
];

/** The palette in January's shuffled order. */
function shuffledColours(): string[] {
  let colorRandom = 42069;
  const colours = [...BASE_COLOURS];
  for (let i = colours.length - 1; i > 0; i--) {
    colorRandom = (colorRandom * 1103515245 + 12345) & 0x7fffffff;
    const j = Math.floor((colorRandom / 0x7fffffff) * (i + 1));
    [colours[i], colours[j]] = [colours[j], colours[i]];
  }
  return colours;
}

/** When each batch starts growing and how long it grows, as shares of the build: early batches slower. */
function batchTimings(totalBatches: number) {
  const speedupStrength = 0.6;
  const rawDurations: number[] = [];
  for (let b = 0; b < totalBatches; b++) {
    const t = b / (totalBatches - 1 || 1);
    const curved = 1 - Math.sqrt(t) * 0.9;
    rawDurations.push(Math.max(0.3, 1 - speedupStrength + curved * speedupStrength));
  }
  const totalRaw = rawDurations.reduce((a, b) => a + b, 0);
  let cumulativeTime = 0;
  return rawDurations.map((raw) => {
    const duration = raw / totalRaw;
    const timing = { startTime: cumulativeTime, duration, growDuration: duration * 0.85 };
    cumulativeTime += duration;
    return timing;
  });
}

/** January's sketch, cut with `seed`: the build `time` seconds in, every rectangle grown in as far as its batch has got. */
export function sketchFor(seed: number): PortSketch<Port2DProps> {
  return ({ width, height }) => {
    const rects = fibonacciQueueSubdivide(width, height, splitToDigits(fibonacci(160)), seed);
    const timings = batchTimings(Math.max(...rects.map((r) => r.batch)) + 1);
    const colours = shuffledColours();
    return ({ context, width, height, time }) => {
      const playhead = Math.min(1, time / BUILD);
      context.fillStyle = BACKGROUND;
      context.fillRect(0, 0, width, height);
      rects.forEach((r, i) => {
        const timing = timings[r.batch];
        let progress = 0;
        if (playhead >= timing.startTime) progress = Math.min(1, (playhead - timing.startTime) / timing.growDuration);
        progress = easeOutCubic(progress);
        if (progress <= 0) return;
        // Slices grow in across the axis they were cut along, from their middle.
        let drawX: number, drawY: number, currentWidth: number, currentHeight: number;
        if (r.subdivisionAxis === "x") {
          currentWidth = r.width;
          currentHeight = r.height * progress;
          drawX = r.x;
          drawY = r.y + (r.height - currentHeight) / 2;
        } else {
          currentWidth = r.width * progress;
          currentHeight = r.height;
          drawX = r.x + (r.width - currentWidth) / 2;
          drawY = r.y;
        }
        context.fillStyle = colours[i % colours.length];
        context.globalAlpha = 0.8;
        context.fillRect(drawX, drawY, currentWidth, currentHeight);
        context.globalAlpha = 1;
        context.strokeStyle = BACKGROUND;
        context.lineWidth = 2;
        context.strokeRect(drawX, drawY, currentWidth, currentHeight);
      });
    };
  };
}
