import type { Port2DProps, PortSettings, PortSketch } from "@/components/genuary/port/PortCanvas";
import { lerp } from "@/components/genuary/2026/lib/math";

/*
 * Genuary 2026, day 18, "Unexpected path": an L-system island curve, its one rule turning a right angle at every step,
 * drawn out step by step over most of a minute as a route that changes colour as it goes, a light at its head; then it
 * rests, whole, before it starts again. Ported from the January sketch as written.
 */

const EDGE_LENGTH = 112;
export const DURATION = 60;
const GENERATIONS = 2;
/** The share of the minute it rests, whole, at the end. */
const END_PAUSE = 0.15;

export const SETTINGS: PortSettings = { dimensions: [2048, 2048], animate: true, duration: DURATION, fps: 60 };

/** January's island curve: F draws a step, b moves on unseen (and is never drawn), + and - turn a right angle. */
const ISLAND = {
  axiom: "F-F-F-F",
  rules: { F: "F-Fb-FF+b-FF+F+FF+Fb+FFF", b: "bbbbbb" } as Record<string, string>,
  angle: 90
};

export interface Segment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** The curve's steps, rewritten twice from the axiom and walked from January's starting point. */
export function generateSegments(width: number, height: number): Segment[] {
  let sentence = ISLAND.axiom;
  for (let i = 0; i < GENERATIONS; i++) sentence = [...sentence].map((c) => ISLAND.rules[c] ?? c).join("");
  const segments: Segment[] = [];
  let x = width * 0.42;
  let y = height * 0.63;
  let angle = 0;
  for (const c of sentence) {
    if (c === "b") continue;
    if (c === "F") {
      const rad = (angle * Math.PI) / 180;
      const nx = x + EDGE_LENGTH * Math.cos(rad);
      const ny = y + EDGE_LENGTH * Math.sin(rad);
      segments.push({ x1: x, y1: y, x2: nx, y2: ny });
      x = nx;
      y = ny;
    } else if (c === "+") angle -= ISLAND.angle;
    else if (c === "-") angle += ISLAND.angle;
  }
  return segments;
}

/** A step's colour by how far round the route it is: cyan through magenta to coral. */
function colourAt(progress: number): string {
  const hue = 180 + progress * 180;
  const saturation = 75 + Math.sin(progress * Math.PI * 3) * 20;
  const lightness = 55 + Math.sin(progress * Math.PI * 6) * 12;
  return `hsl(${hue}, ${saturation}%, ${lightness}%)`;
}

function step(context: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, colour: string) {
  context.beginPath();
  context.moveTo(x1, y1);
  context.lineTo(x2, y2);
  context.strokeStyle = colour;
  context.lineWidth = 3;
  context.lineCap = "round";
  context.stroke();
}

/** January's sketch: the route drawn as far as the minute has got, and the light at its head. */
export function sketch(): PortSketch<Port2DProps> {
  return ({ width, height }) => {
    const segments = generateSegments(width, height);
    return ({ context, width: w, height: h, playhead }) => {
      context.fillStyle = "#050508";
      context.fillRect(0, 0, w, h);
      const total = segments.length;
      const exact = Math.min(playhead / (1 - END_PAUSE), 1) * total;
      const completed = Math.floor(exact);
      let headX = 0;
      let headY = 0;
      for (let i = 0; i < completed && i < total; i++) {
        const s = segments[i];
        step(context, s.x1, s.y1, s.x2, s.y2, colourAt(i / total));
        headX = s.x2;
        headY = s.y2;
      }
      if (completed < total) {
        const s = segments[completed];
        headX = lerp(s.x1, s.x2, exact - completed);
        headY = lerp(s.y1, s.y2, exact - completed);
        step(context, s.x1, s.y1, headX, headY, colourAt(completed / total));
      }
      if (playhead > 0) {
        const glowHue = 180 + (completed / total) * 180;
        const glow = context.createRadialGradient(headX, headY, 0, headX, headY, 60);
        glow.addColorStop(0, `hsla(${glowHue}, 100%, 85%, 0.9)`);
        glow.addColorStop(0.2, `hsla(${glowHue}, 90%, 70%, 0.5)`);
        glow.addColorStop(0.5, `hsla(${glowHue}, 80%, 50%, 0.15)`);
        glow.addColorStop(1, `hsla(${glowHue}, 70%, 40%, 0)`);
        context.beginPath();
        context.arc(headX, headY, 60, 0, Math.PI * 2);
        context.fillStyle = glow;
        context.fill();
        context.beginPath();
        context.arc(headX, headY, 5, 0, Math.PI * 2);
        context.fillStyle = "#ffffff";
        context.fill();
      }
    };
  };
}
