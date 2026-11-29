import type { Port2DProps, PortSettings, PortSketch } from "@/components/genuary/port/PortCanvas";
import { clamp } from "@/components/genuary/2026/lib/math";

/*
 * Genuary 2026, day 10, "Polar coordinates": layered polar curves whose radius mixes sines and cosines five ways
 * (added, multiplied, nested, modulated and as a harmonic series), glowing over a faint polar grid, with three roses
 * inside; everything cycles seamlessly over twenty seconds. Ported from the January sketch as written.
 */

const TAU = Math.PI * 2;
export const LOOP = 20;

export const SETTINGS: PortSettings = { dimensions: [2048, 2048], animate: true, fps: 30, duration: LOOP };

/** January's parameters: what its Controls change, and the rest as January set them. */
export interface Params {
  /** The frequencies of the sine and cosine components. */
  waveFrequencyA: number;
  waveFrequencyB: number;
  phaseShift: number;
  amplitude: number;
  /** How far, and how fast, the secondary wave bends the primary. */
  modulationDepth: number;
  modulationFreq: number;
  numLayers: number;
  layerSpread: number;
  resolution: number;
  rotationCycles: number;
  phaseCycles: number;
  weightCycles: number;
  breatheCycles: number;
  hueCycles: number;
  hueBase: number;
  hueRange: number;
  saturation: number;
  lightness: number;
}

export const JANUARY: Params = {
  waveFrequencyA: 5,
  waveFrequencyB: 3,
  phaseShift: 0.2,
  amplitude: 1.6,
  modulationDepth: 0.8,
  modulationFreq: 12,
  numLayers: 4,
  layerSpread: 0.15,
  resolution: 4000,
  rotationCycles: 1,
  phaseCycles: 2,
  weightCycles: 1,
  breatheCycles: 2,
  hueCycles: 1,
  hueBase: 220,
  hueRange: 120,
  saturation: 70,
  lightness: 80
};

type Point = [number, number];

/** An angle that turns `cycles` whole times over the loop, so every motion loops seamlessly. */
function loopAngle(playhead: number, cycles = 1): number {
  return playhead * TAU * cycles;
}

function polarToCartesian(r: number, theta: number): Point {
  return [r * Math.cos(theta), r * Math.sin(theta)];
}

/** The main curves' radius: five ways of combining sine and cosine, weighted in turn as the loop goes round. */
function integratedPolarCurve(p: Params, theta: number, playhead: number, layerIndex: number, totalLayers: number) {
  const layerOffset = layerIndex / Math.max(totalLayers, 1);
  const freqA = p.waveFrequencyA + layerOffset * p.layerSpread * 4;
  const freqB = p.waveFrequencyB + layerOffset * p.layerSpread * 3;
  const modFreq = p.modulationFreq + layerOffset * 2;
  const phaseAngle = loopAngle(playhead, p.phaseCycles);
  const phaseA = phaseAngle + layerOffset * Math.PI;
  const phaseB = phaseAngle * 0.7 + p.phaseShift + layerOffset * Math.PI * 0.5;
  const additive = Math.sin(freqA * theta + phaseA) + Math.cos(freqB * theta + phaseB);
  const multAngle = loopAngle(playhead, p.phaseCycles);
  const mult1 = 0.5 + 0.5 * Math.sin(theta * 2 + multAngle);
  const mult2 = 0.5 + 0.5 * Math.cos(theta * 3 - multAngle * 0.5);
  const multiplicative = mult1 * mult2 * 2 - 0.5;
  const nested = Math.sin(Math.cos(theta * freqA * 0.5 + multAngle * 0.5) * Math.PI * 0.8);
  const modulated = Math.sin(theta * freqA + Math.cos(theta * modFreq * 0.5 + multAngle * 0.4) * p.modulationDepth);
  const harmonic =
    Math.sin(theta + phaseA) * 0.5 +
    Math.cos(theta * 2 + phaseB) * 0.3 +
    Math.sin(theta * 3 + phaseA * 0.8) * 0.15 +
    Math.cos(theta * 4 + phaseB * 0.6) * 0.05;
  const weightAngle = loopAngle(playhead, p.weightCycles);
  const w1 = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(weightAngle));
  const w2 = 0.3 + 0.7 * (0.5 + 0.5 * Math.cos(weightAngle + TAU * 0.2));
  const w3 = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(weightAngle + TAU * 0.4));
  const w4 = 0.3 + 0.7 * (0.5 + 0.5 * Math.cos(weightAngle + TAU * 0.6));
  const w5 = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(weightAngle + TAU * 0.8));
  const totalWeight = w1 + w2 + w3 + w4 + w5;
  let r =
    (additive * w1 * 1.0 + multiplicative * w2 * 1.2 + nested * w3 * 0.8 + modulated * w4 * 1.0 + harmonic * w5 * 1.5) /
    totalWeight;
  const baseRadius = 0.3 + 0.1 * Math.sin(loopAngle(playhead, p.breatheCycles) + layerIndex);
  r = baseRadius + r * p.amplitude * 0.4;
  return Math.abs(r) + 0.1;
}

/** The inner roses' radius: petals that grow and shed one between four and five and a half, breathing. */
function secondaryPolarCurve(p: Params, theta: number, playhead: number, layerIndex: number) {
  const phaseAngle = loopAngle(playhead, p.phaseCycles);
  const phase = layerIndex * 0.3 + phaseAngle * 0.3;
  const n = 4 + Math.sin(loopAngle(playhead, 1)) * 1.5;
  const flower = Math.pow(Math.abs(Math.sin(n * theta + phase)), 2);
  const circular = 0.02 * Math.sin(theta * 6 + phaseAngle * 0.2);
  const breathe = 0.15 + 0.05 * Math.sin(loopAngle(playhead, p.breatheCycles));
  return flower * 0.25 + circular + breathe;
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  h %= 360;
  s /= 100;
  l /= 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] =
    h < 60
      ? [c, x, 0]
      : h < 120
        ? [x, c, 0]
        : h < 180
          ? [0, c, x]
          : h < 240
            ? [0, x, c]
            : h < 300
              ? [x, 0, c]
              : [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

function getLayerColor(p: Params, layerIndex: number, totalLayers: number, playhead: number, alpha = 1): string {
  const layerT = layerIndex / Math.max(totalLayers, 1);
  const hue = p.hueBase + layerT * p.hueRange + (loopAngle(playhead, p.hueCycles) / TAU) * 360;
  const breathe = loopAngle(playhead, p.breatheCycles);
  const sat = p.saturation + Math.sin(layerT * Math.PI + breathe) * 15;
  const light = p.lightness + (layerT - 0.5) * 20 + Math.sin(breathe + layerIndex) * 5;
  const [r, g, b] = hslToRgb(hue, clamp(sat, 30, 100), clamp(light, 30, 80));
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function generateCurvePoints(p: Params, playhead: number, layerIndex: number, totalLayers: number): Point[] {
  const rotationOffset = loopAngle(playhead, p.rotationCycles) + layerIndex * 0.1;
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  const lcm = (a: number, b: number) => Math.abs(a * b) / gcd(a, b);
  const freqA = Math.max(1, Math.round(p.waveFrequencyA));
  const freqB = Math.max(1, Math.round(p.waveFrequencyB));
  // Round enough times for the curve to close, up to twenty.
  const totalAngle = TAU * Math.min(lcm(freqA, freqB), 20);
  const points: Point[] = [];
  for (let i = 0; i <= p.resolution; i++) {
    const theta = (i / p.resolution) * totalAngle + rotationOffset;
    points.push(polarToCartesian(integratedPolarCurve(p, theta, playhead, layerIndex, totalLayers), theta));
  }
  return points;
}

/** A curve through the points, smoothed with quadratic segments through their midpoints. */
function drawCurve(context: CanvasRenderingContext2D, points: Point[], color: string, lineWidth: number) {
  if (points.length < 2) return;
  context.strokeStyle = color;
  context.lineWidth = lineWidth;
  context.lineCap = "round";
  context.lineJoin = "round";
  context.beginPath();
  context.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length - 1; i++)
    context.quadraticCurveTo(
      points[i][0],
      points[i][1],
      (points[i][0] + points[i + 1][0]) / 2,
      (points[i][1] + points[i + 1][1]) / 2
    );
  const last = points[points.length - 1];
  context.lineTo(last[0], last[1]);
  context.stroke();
}

function drawGlowCurve(
  context: CanvasRenderingContext2D,
  points: Point[],
  color: string,
  lineWidth: number,
  glow: number
) {
  context.save();
  context.shadowColor = color;
  context.shadowBlur = glow;
  drawCurve(context, points, color, lineWidth);
  context.restore();
  drawCurve(context, points, color, lineWidth * 0.6);
}

/** Deep space, its hue drifting round the loop, and a faint polar grid turning slowly. */
function drawBackground(p: Params, context: CanvasRenderingContext2D, width: number, height: number, playhead: number) {
  const gradient = context.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, width * 0.7);
  const bgHue = 240 + Math.sin(loopAngle(playhead, p.hueCycles)) * 20;
  gradient.addColorStop(0, `hsl(${bgHue}, 30%, 8%)`);
  gradient.addColorStop(0.5, `hsl(${bgHue - 20}, 40%, 5%)`);
  gradient.addColorStop(1, `hsl(${bgHue - 40}, 50%, 2%)`);
  context.fillStyle = gradient;
  context.fillRect(0, 0, width, height);

  const maxRadius = Math.min(width, height) * 0.45;
  context.save();
  context.translate(width / 2, height / 2);
  context.strokeStyle = "rgba(100, 120, 180, 0.08)";
  context.lineWidth = 1;
  for (let i = 1; i <= 8; i++) {
    context.beginPath();
    context.arc(0, 0, (i / 8) * maxRadius, 0, TAU);
    context.stroke();
  }
  const rotation = loopAngle(playhead, p.rotationCycles) * 0.5;
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * TAU + rotation;
    context.beginPath();
    context.moveTo(0, 0);
    context.lineTo(Math.cos(angle) * maxRadius, Math.sin(angle) * maxRadius);
    context.stroke();
  }
  context.restore();
}

/** January's sketch, its parameters read afresh every frame. */
export function sketch(): PortSketch<Port2DProps<Params>> {
  return () =>
    ({ context, width, height, playhead, params: p }) => {
      drawBackground(p, context, width, height, playhead);
      const scale = Math.min(width, height) * 0.4;
      context.save();
      context.translate(width / 2, height / 2);
      context.scale(scale, scale);
      for (let i = 0; i < p.numLayers; i++) {
        const layerProgress = i / Math.max(p.numLayers, 1);
        const points = generateCurvePoints(p, playhead, i, p.numLayers);
        const color = getLayerColor(p, i, p.numLayers, playhead, 0.3 + layerProgress * 0.5);
        const lineWidth = (2 / scale) * (0.5 + layerProgress * 1.5);
        // The front layers glow.
        if (i > p.numLayers * 0.6) drawGlowCurve(context, points, color, lineWidth, 10 / scale);
        else drawCurve(context, points, color, lineWidth);
      }
      for (let i = 0; i < 3; i++) {
        const rotation = loopAngle(playhead, p.rotationCycles) * 0.5 + i * Math.PI * 0.67;
        const points: Point[] = [];
        for (let j = 0; j <= 800; j++) {
          const theta = (j / 800) * TAU + rotation;
          points.push(polarToCartesian(secondaryPolarCurve(p, theta, playhead, i), theta));
        }
        const color = getLayerColor(p, i + p.numLayers * 0.5, Math.max(p.numLayers, 3), playhead, 0.5);
        drawCurve(context, points, color, 1.2 / scale);
      }
      context.restore();
    };
}
