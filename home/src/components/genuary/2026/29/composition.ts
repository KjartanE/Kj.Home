import type { Port2DProps, PortSettings, PortSketch } from "@/components/genuary/port/PortCanvas";

/*
 * Genuary 2026, day 29, "Genetic evolution and mutation": a physarum slime mould, after Sage Jenson's. Fifteen
 * thousand agents each sense the trail ahead, left and right, steer toward it, move and leave more, and the trail
 * spreads and fades, so a network of veins forms. One agent at the middle, patient zero, leaves an orange trail, and
 * any agent that crosses enough of it may catch the mutation and leave orange too, until the network turns.
 * Ported from the January sketch as written; it draws its trail map as an image the size of the grid, scaled up
 * square, where January filled each cell's pixels itself.
 */

export const SETTINGS: PortSettings = { dimensions: [1024, 1024], animate: true, fps: 30 };

/** January stepped once a frame, at thirty frames a second. */
export const STEPS_PER_SECOND = 30;

const TAU = Math.PI * 2;
const SENSOR_DISTANCE = 14;
const SENSOR_ANGLE = (TAU * 30) / 360;
const ROTATION = (TAU * 45) / 360;
const SPEED = 0.9;
const DECAY_RATE = 0.6;
const DEPOSIT = 0.7;
const LOW_DENSITY = 0.1;
const HIGH_DENSITY = 0.05;
/** A normal agent may catch the mutation where the orange trail is denser than this... */
const INFECTION_THRESHOLD = 0.08;
/** ...with this chance a step. */
const INFECTION_RATE = 0.003;
const DEPOSIT_MUTANT = 0.4;

export const GRID_W = 256;
export const GRID_H = 256;
const NUM_AGENTS = 15000;

export interface Agent {
  x: number;
  y: number;
  /** A share of a turn, 0 up to 1. */
  heading: number;
  /** 0 normal, 1 carrying the mutation. */
  type: 0 | 1;
}

export interface World {
  density: Float32Array;
  densityNext: Float32Array;
  densityMutant: Float32Array;
  densityMutantNext: Float32Array;
  agents: Agent[];
  random: () => number;
}

function wrap(x: number, max: number) {
  x = x % max;
  return x < 0 ? x + max : x;
}

/** January's start: the agents strewn at random, the first moved to the middle as patient zero. */
export function createWorld(random: () => number): World {
  const size = GRID_W * GRID_H;
  const agents: Agent[] = [];
  for (let i = 0; i < NUM_AGENTS; i++)
    agents.push({ x: random() * GRID_W, y: random() * GRID_H, heading: random(), type: 0 });
  agents[0].x = GRID_W * 0.5;
  agents[0].y = GRID_H * 0.5;
  agents[0].type = 1;
  return {
    density: new Float32Array(size),
    densityNext: new Float32Array(size),
    densityMutant: new Float32Array(size),
    densityMutantNext: new Float32Array(size),
    agents,
    random
  };
}

/** The trail, both kinds, at a point, wrapping round the edges. */
function sampleTotal(world: World, x: number, y: number) {
  const idx = Math.floor(wrap(y, GRID_H)) * GRID_W + Math.floor(wrap(x, GRID_W));
  return world.density[idx] + world.densityMutant[idx];
}

/** One of January's frames: every agent senses, steers, moves and may catch the mutation; the trail spreads and fades; every agent leaves its trail. */
export function stepWorld(world: World): void {
  const { agents, random } = world;
  for (const a of agents) {
    const angle = a.heading * TAU;
    const leftS = sampleTotal(
      world,
      a.x + SENSOR_DISTANCE * Math.cos(angle - SENSOR_ANGLE),
      a.y + SENSOR_DISTANCE * Math.sin(angle - SENSOR_ANGLE)
    );
    const forwardS = sampleTotal(
      world,
      a.x + SENSOR_DISTANCE * Math.cos(angle),
      a.y + SENSOR_DISTANCE * Math.sin(angle)
    );
    const rightS = sampleTotal(
      world,
      a.x + SENSOR_DISTANCE * Math.cos(angle + SENSOR_ANGLE),
      a.y + SENSOR_DISTANCE * Math.sin(angle + SENSOR_ANGLE)
    );
    if (leftS < LOW_DENSITY && forwardS < HIGH_DENSITY && rightS >= HIGH_DENSITY) a.heading += ROTATION / TAU;
    else if (rightS < LOW_DENSITY && forwardS < HIGH_DENSITY && leftS >= HIGH_DENSITY) a.heading -= ROTATION / TAU;
    else if (leftS >= HIGH_DENSITY && forwardS < HIGH_DENSITY && rightS >= HIGH_DENSITY)
      a.heading += (random() > 0.5 ? 1 : -1) * (ROTATION / TAU);
    a.heading = wrap(a.heading, 1);
    a.x = wrap(a.x + SPEED * Math.cos(a.heading * TAU), GRID_W);
    a.y = wrap(a.y + SPEED * Math.sin(a.heading * TAU), GRID_H);
    if (a.type === 0) {
      const ix = Math.min(GRID_W - 1, Math.max(0, Math.floor(a.x)));
      const iy = Math.min(GRID_H - 1, Math.max(0, Math.floor(a.y)));
      if (world.densityMutant[iy * GRID_W + ix] > INFECTION_THRESHOLD && random() < INFECTION_RATE) a.type = 1;
    }
  }
  const { density, densityMutant, densityNext, densityMutantNext } = world;
  for (let iy = 0; iy < GRID_H; iy++) {
    const up = ((iy - 1 + GRID_H) % GRID_H) * GRID_W;
    const row = iy * GRID_W;
    const down = ((iy + 1) % GRID_H) * GRID_W;
    for (let ix = 0; ix < GRID_W; ix++) {
      const left = (ix - 1 + GRID_W) % GRID_W;
      const right = (ix + 1) % GRID_W;
      const idx = row + ix;
      // January's sum, term for term: centre, the four sides (above, below, right, left), the four corners.
      const diffuse =
        (density[idx] +
          0.2 * (density[up + ix] + density[down + ix] + density[row + right] + density[row + left]) +
          0.05 * (density[up + right] + density[up + left] + density[down + right] + density[down + left])) /
        2;
      const diffuseM =
        (densityMutant[idx] +
          0.2 *
            (densityMutant[up + ix] +
              densityMutant[down + ix] +
              densityMutant[row + right] +
              densityMutant[row + left]) +
          0.05 *
            (densityMutant[up + right] +
              densityMutant[up + left] +
              densityMutant[down + right] +
              densityMutant[down + left])) /
        2;
      densityNext[idx] = DECAY_RATE * diffuse;
      densityMutantNext[idx] = DECAY_RATE * diffuseM;
    }
  }
  for (const a of agents) {
    const idx = Math.min(GRID_H - 1, Math.floor(a.y)) * GRID_W + Math.min(GRID_W - 1, Math.floor(a.x));
    if (a.type === 0) densityNext[idx] += DEPOSIT;
    else densityMutantNext[idx] += DEPOSIT_MUTANT;
  }
  world.density = densityNext;
  world.densityNext = density;
  world.densityMutant = densityMutantNext;
  world.densityMutantNext = densityMutant;
}

/** Each grid cell's colour, as January worked it out: blue for the normal trail, orange for the mutant, blended by share. */
export function trailColours(
  world: World,
  out: Uint8ClampedArray = new Uint8ClampedArray(GRID_W * GRID_H * 4)
): Uint8ClampedArray {
  const { density, densityMutant } = world;
  let maxN = 0;
  let maxM = 0;
  for (let i = 0; i < density.length; i++) {
    if (density[i] > maxN) maxN = density[i];
    if (densityMutant[i] > maxM) maxM = densityMutant[i];
  }
  maxN = Math.max(maxN, 1e-6);
  maxM = Math.max(maxM, 1e-6);
  for (let idx = 0; idx < density.length; idx++) {
    const n = Math.pow(density[idx] / maxN, 0.6);
    const m = Math.pow(densityMutant[idx] / maxM, 0.6);
    const total = n + m + 1e-6;
    const normFrac = n / total;
    const mutFrac = m / total;
    const lift = 0.15 + 0.85 * Math.min(1, total * 0.7);
    out[idx * 4] = Math.floor(lift * (70 * normFrac + 255 * mutFrac));
    out[idx * 4 + 1] = Math.floor(lift * (100 * normFrac + 160 * mutFrac));
    out[idx * 4 + 2] = Math.floor(lift * (220 * normFrac + 50 * mutFrac));
    out[idx * 4 + 3] = 255;
  }
  return out;
}

/** The most steps a frame catches up, so a slow machine slows the mould rather than the page. */
const MOST_STEPS_A_FRAME = 4;

/** January's sketch: the mould stepped at January's thirty a second of play, its trail map drawn square-pixelled. */
export function sketchFor(world: World): PortSketch<Port2DProps> {
  return () => {
    const map = document.createElement("canvas");
    map.width = GRID_W;
    map.height = GRID_H;
    const mapContext = map.getContext("2d");
    const image = mapContext?.createImageData(GRID_W, GRID_H);
    let pending = 0;
    return ({ context, width, height, deltaTime }) => {
      pending = Math.min(MOST_STEPS_A_FRAME, pending + deltaTime * STEPS_PER_SECOND);
      for (; pending >= 1; pending--) stepWorld(world);
      context.fillStyle = "#0a0a12";
      context.fillRect(0, 0, width, height);
      if (!mapContext || !image) return;
      trailColours(world, image.data);
      mapContext.putImageData(image, 0, 0);
      context.imageSmoothingEnabled = false;
      context.drawImage(map, 0, 0, width, height);
    };
  };
}
