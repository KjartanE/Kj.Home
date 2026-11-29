import type { Port2DProps, PortSettings, PortSketch } from "@/components/genuary/port/PortCanvas";
import { lerp } from "@/components/genuary/2026/lib/math";
import type { Random } from "@/components/genuary/2026/lib/random";

/*
 * Genuary 2026, day 5, "Write “Genuary”": 24,000 particles scattered across the dark drift together into the word,
 * hold it, and drift apart again, every sixteen seconds. Ported from the January sketch as written. January stepped
 * its particles once per frame drawn; here they step sixty times a second of play whatever the screen's rate, so a
 * fast screen doesn't run them faster.
 */

/** Seconds one gathering and scattering takes. */
export const LOOP = 16;
export const STEPS_PER_SECOND = 60;
export const BACKGROUND = "#0a0a12";

export const SETTINGS: PortSettings = { dimensions: [2048, 2048], animate: true, duration: LOOP, fps: 60 };

const PARTICLE_COUNT = 24000;
const ATTRACTION_STRENGTH = 0.08;
const FRICTION = 0.92;
/** Every fifth pixel of the word, across and down, is somewhere a particle can go. */
const SAMPLE_DENSITY = 5;
const NOISE_SCALE = 0.02;

export interface Particle {
  x: number;
  y: number;
  originX: number;
  originY: number;
  targetX: number;
  targetY: number;
  vx: number;
  vy: number;
  radius: number;
  hue: number;
  /** How late in the loop it starts to come, as a share of it. */
  delay: number;
  /** How near it was to where it was pulled at its last step, 0 to 1: it brightens as it arrives. */
  proximity: number;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/** How strongly the word pulls at `playhead` through the loop: none, easing in, held, then letting go. */
export function attractionAt(playhead: number): number {
  if (playhead < 0.1) return 0;
  if (playhead < 0.6) return easeInOutCubic((playhead - 0.1) / 0.5);
  if (playhead < 0.8) return 1;
  return 1 - easeInOutCubic((playhead - 0.8) / 0.2);
}

/**
 * Where on a `width` by `height` canvas the word is: lettered as January lettered GENUARY, shrunk to fit if it is
 * longer, and sampled every fifth pixel.
 */
export function wordTargets(word: string, width: number, height: number): { x: number; y: number }[] {
  const offscreen = document.createElement("canvas");
  offscreen.width = width;
  offscreen.height = height;
  const context = offscreen.getContext("2d", { willReadFrequently: true });
  if (!context) return [];
  context.fillStyle = "black";
  context.fillRect(0, 0, width, height);
  context.fillStyle = "white";
  context.textAlign = "center";
  context.textBaseline = "middle";
  const font = (size: number) => `bold ${size}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
  context.font = font(width * 0.12);
  const fits = (width * 0.9) / Math.max(1, context.measureText(word).width);
  if (fits < 1) context.font = font(width * 0.12 * fits);
  context.fillText(word, width / 2, height / 2);
  const { data } = context.getImageData(0, 0, width, height);
  const targets: { x: number; y: number }[] = [];
  for (let y = 0; y < height; y += SAMPLE_DENSITY)
    for (let x = 0; x < width; x += SAMPLE_DENSITY) if (data[(y * width + x) * 4] > 128) targets.push({ x, y });
  return targets;
}

/** The particles, scattered at random, each given a place in the word, a size, a cool hue and a delay. */
export function createParticles(
  targets: { x: number; y: number }[],
  random: Random,
  count = PARTICLE_COUNT,
  width = 2048,
  height = 2048
): Particle[] {
  return Array.from({ length: count }, () => {
    const x = random.range(0, width);
    const y = random.range(0, height);
    const target = targets[Math.floor(random.value() * targets.length)];
    return {
      x,
      y,
      originX: x,
      originY: y,
      targetX: target.x,
      targetY: target.y,
      vx: 0,
      vy: 0,
      radius: random.range(1.5, 4),
      hue: random.range(180, 280),
      delay: random.range(0, 0.3),
      proximity: 0
    };
  });
}

/** Gives each particle a new place in the word, where they flow to from wherever they are. */
export function retarget(particles: Particle[], targets: { x: number; y: number }[], random: Random): void {
  if (targets.length === 0) return;
  for (const p of particles) {
    const target = targets[Math.floor(random.value() * targets.length)];
    p.targetX = target.x;
    p.targetY = target.y;
  }
}

/** One step of the particles at `playhead`: pulled toward the word as far as it pulls, nudged by noise, slowed. */
export function step(particles: Particle[], playhead: number, random: Random): void {
  const attraction = attractionAt(playhead);
  for (const p of particles) {
    const effective = attraction * Math.min(1, Math.max(0, playhead - p.delay) * 5);
    const dx = lerp(p.originX, p.targetX, effective) - p.x;
    const dy = lerp(p.originY, p.targetY, effective) - p.y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    if (distance > 0.1) {
      p.vx += (dx / distance) * ATTRACTION_STRENGTH * Math.min(distance * 0.1, 10);
      p.vy += (dy / distance) * ATTRACTION_STRENGTH * Math.min(distance * 0.1, 10);
    }
    const noiseStrength = 0.5 * (1 - effective * 0.8);
    p.vx += random.noise3D(p.x * NOISE_SCALE, p.y * NOISE_SCALE, playhead * 2) * noiseStrength;
    p.vy += random.noise3D(p.x * NOISE_SCALE + 100, p.y * NOISE_SCALE, playhead * 2) * noiseStrength;
    p.vx *= FRICTION;
    p.vy *= FRICTION;
    p.x += p.vx;
    p.y += p.vy;
    p.proximity = 1 - Math.min(distance / 100, 1);
  }
}

/** Draws the particles as January did: each a dot that brightens as it arrives, and a glow around every eighth. */
export function draw(context: CanvasRenderingContext2D, width: number, height: number, particles: Particle[]): void {
  context.fillStyle = BACKGROUND;
  context.fillRect(0, 0, width, height);
  for (const p of particles) {
    context.beginPath();
    context.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
    context.fillStyle = `hsla(${p.hue + p.proximity * 40}, 80%, ${50 + p.proximity * 50}%, ${0.6 + p.proximity * 0.4})`;
    context.fill();
  }
  context.globalCompositeOperation = "screen";
  for (let i = 0; i < particles.length; i += 8) {
    const p = particles[i];
    const proximity = 1 - Math.min(Math.hypot(p.targetX - p.x, p.targetY - p.y) / 100, 1);
    if (proximity > 0.5) {
      context.beginPath();
      context.arc(p.x, p.y, p.radius * 4, 0, Math.PI * 2);
      context.fillStyle = `hsla(${p.hue + 40}, 100%, 70%, ${0.1 * proximity})`;
      context.fill();
    }
  }
  context.globalCompositeOperation = "source-over";
}

/**
 * January's sketch over `particles`, from the start. Each frame steps them sixty times a second of play since the last,
 * then draws them.
 */
export function sketchFor(particles: Particle[], random: Random): PortSketch<Port2DProps> {
  return () => {
    let stepped = 0;
    let clock = 0;
    return ({ context, width, height, deltaTime }) => {
      // Time wraps every loop, but the particles carry on: count steps on the unwrapped clock.
      clock += deltaTime;
      const due = Math.floor(clock * STEPS_PER_SECOND);
      for (; stepped < due; stepped++) step(particles, (stepped / STEPS_PER_SECOND / LOOP) % 1, random);
      draw(context, width, height, particles);
    };
  };
}
