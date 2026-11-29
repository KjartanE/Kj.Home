import type { Port2DProps, PortSketch } from "@/components/genuary/port/PortCanvas";
import {
  anticipate,
  bounce,
  breathe,
  cartoonWalk,
  elastic,
  pingPong,
  rubber,
  slowInOut,
  smoother
} from "@/components/genuary/2026/lib/easing";

/*
 * Genuary 2026, day 2, "Twelve principles of animation": rectangles grow in from the sides of a white canvas, each
 * with its own easing, forward then back, and wherever they overlap the colours invert. Ported from the January
 * sketch, which drew with p5.js in its difference blend mode; here it is plain Canvas 2D.
 */

type Side = "left" | "right" | "top" | "bottom";

interface Rectangle {
  /** The side it grows from. */
  side: Side;
  easing: (t: number) => number;
  /** How far into the cycle it starts, as a share of it. */
  phase: number;
  /** Where it stands along its side, as a share of the canvas. */
  start: number;
  /** How wide it is across its side, as a share of the canvas. */
  thickness: number;
}

/** January's rectangles, each growing from a side with a different easing. */
const RECTANGLES: readonly Rectangle[] = [
  { side: "left", easing: slowInOut, phase: 0, start: 0, thickness: 1 },
  { side: "bottom", easing: anticipate, phase: 0.15, start: 0, thickness: 1 },
  { side: "right", easing: elastic, phase: 0.3, start: 0, thickness: 1 },
  { side: "top", easing: smoother, phase: 0.45, start: 0.5, thickness: 0.18 },
  { side: "left", easing: bounce, phase: 0.6, start: 0.25, thickness: 0.4 },
  { side: "bottom", easing: cartoonWalk, phase: 0.75, start: 0.7, thickness: 0.14 },
  { side: "right", easing: breathe, phase: 0.1, start: 0.8, thickness: 0.11 },
  { side: "top", easing: rubber, phase: 0.5, start: 0.25, thickness: 0.09 }
];

/** January's cycle: seconds each rectangle takes to grow in, and as long again to go back. */
export const CYCLE = 4;

/**
 * Where each rectangle stands at `time` seconds of play on a `width` by `height` canvas, as `[x, y, width, height]`,
 * with `cycle` seconds to grow in. Easings that overshoot are held to 1.3 of the way, as January held them.
 */
export function rectanglesAt(time: number, width: number, height: number, cycle: number): number[][] {
  return RECTANGLES.map(({ side, easing, phase, start, thickness }) => {
    const t = pingPong(time + phase * cycle, cycle);
    const eased = Math.max(0, Math.min(1.3, easing(t)));
    const across = thickness * Math.min(width, height);
    switch (side) {
      case "left":
        return [0, start * height, width * eased, across];
      case "right":
        return [width - width * eased, start * height, width * eased, across];
      case "top":
        return [start * width, 0, across, height * eased];
      case "bottom":
        return [start * width, height - height * eased, across, height * eased];
    }
  });
}

/** January's white, which the rectangles invert wherever they cover it. */
export const BACKGROUND = "#ffffff";

/**
 * January's sketch with a cycle of `cycle` seconds: each frame, the white canvas, then every rectangle in white with
 * the difference blend, so a rectangle inverts what is under it.
 */
export function sketchFor(cycle: number): PortSketch<Port2DProps> {
  return () =>
    ({ context, width, height, time }) => {
      context.fillStyle = BACKGROUND;
      context.fillRect(0, 0, width, height);
      context.globalCompositeOperation = "difference";
      context.fillStyle = "#ffffff";
      for (const [x, y, w, h] of rectanglesAt(time, width, height, cycle)) context.fillRect(x, y, w, h);
      context.globalCompositeOperation = "source-over";
    };
}
