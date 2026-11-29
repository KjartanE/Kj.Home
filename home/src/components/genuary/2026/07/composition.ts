import type { Port2DProps, PortSettings, PortSketch } from "@/components/genuary/port/PortCanvas";
import type { Random } from "@/components/genuary/2026/lib/random";

/*
 * Genuary 2026, day 7, "Boolean algebra": six agents wander a 64 by 64 grid of bits on a flow field, each applying its
 * own boolean operation to the cell under it and its eight neighbours, and leaving it in its colour. Ported from the
 * January sketch as written. January moved its agents every third frame drawn; here they move twenty times a second
 * of play, as at January's sixty frames a second, whatever the screen's rate.
 */

export const GRID_SIZE = 64;
export const SIZE = 1024;
const CELL_SIZE = SIZE / GRID_SIZE;
/** January's agents moved every third frame at sixty frames a second. */
export const UPDATES_PER_SECOND = 20;

export const SETTINGS: PortSettings = { dimensions: [SIZE, SIZE], animate: true, fps: 60 };

export type Bit = 0 | 1;

export interface AgentType {
  name: string;
  color: string;
  operate: (cell: Bit, neighbors: Bit[]) => Bit;
}

const any = (neighbors: Bit[]) => neighbors.some((n) => n === 1);
const all = (neighbors: Bit[]) => neighbors.every((n) => n === 1);

/** The operations, each with January's colour. */
export const AGENT_TYPES: Record<"XOR" | "AND" | "OR" | "NAND" | "NOR" | "XNOR", AgentType> = {
  XOR: { name: "XOR", color: "#ff3366", operate: (cell) => (cell ^ 1) as Bit },
  AND: { name: "AND", color: "#33ff99", operate: (_, neighbors) => (all(neighbors) ? 1 : 0) },
  OR: { name: "OR", color: "#3399ff", operate: (_, neighbors) => (any(neighbors) ? 1 : 0) },
  NAND: { name: "NAND", color: "#ffcc33", operate: (_, neighbors) => (all(neighbors) ? 0 : 1) },
  NOR: { name: "NOR", color: "#cc33ff", operate: (_, neighbors) => (any(neighbors) ? 0 : 1) },
  XNOR: {
    name: "XNOR",
    color: "#ff9933",
    operate: (_, neighbors) => (neighbors.reduce<number>((a, b) => a + b, 0) % 2 === 0 ? 1 : 0)
  }
};

const TYPES: AgentType[] = Object.values(AGENT_TYPES);

interface Cell {
  value: Bit;
  /** The colour of the last agent to operate on it; untouched cells are plain bits. */
  color: string | null;
}

export interface Agent {
  x: number;
  y: number;
  type: AgentType;
  noiseOffset: number;
  fx: number;
  fy: number;
  trail: { x: number; y: number }[];
}

export interface World {
  grid: Cell[][];
  agents: Agent[];
  random: Random;
}

const DIRECTIONS = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1]
];

function agent(x: number, y: number, type: AgentType, noiseOffset: number): Agent {
  return { x, y, type, noiseOffset, fx: x, fy: y, trail: [] };
}

/** A grid half checkerboard and half noise, and one agent of each operation somewhere on it. */
export function createWorld(random: Random): World {
  const grid: Cell[][] = [];
  for (let y = 0; y < GRID_SIZE; y++) {
    grid[y] = [];
    for (let x = 0; x < GRID_SIZE; x++) {
      const checker = ((x + y) % 2) as Bit;
      const noise: Bit = random.value() < 0.3 ? 1 : 0;
      grid[y][x] = { value: random.value() < 0.5 ? checker : noise, color: null };
    }
  }
  const agents = TYPES.map((type, i) =>
    agent(random.rangeFloor(0, GRID_SIZE), random.rangeFloor(0, GRID_SIZE), type, i * 100)
  );
  return { grid, agents, random };
}

/** Adds an agent at cell (x, y), of the next operation in turn. */
export function addAgent(world: World, x: number, y: number): void {
  const index = world.agents.length;
  world.agents.push(agent(x, y, TYPES[index % TYPES.length], index * 100));
}

/** The agent steps along the flow field at `time`, sampled on a torus so it wraps seamlessly, and remembers where it was. */
function move(world: World, a: Agent, time: number) {
  a.trail.push({ x: a.x, y: a.y });
  if (a.trail.length > 8) a.trail.shift();
  const angleX = (a.fx / GRID_SIZE) * Math.PI * 2;
  const angleY = (a.fy / GRID_SIZE) * Math.PI * 2;
  const angle =
    world.random.noise4D(
      Math.cos(angleX),
      Math.sin(angleX),
      Math.cos(angleY),
      Math.sin(angleY) + time * 0.15 + a.noiseOffset
    ) *
    Math.PI *
    2;
  a.fx += Math.cos(angle) * 0.8;
  a.fy += Math.sin(angle) * 0.8;
  if (a.fx < 0) a.fx += GRID_SIZE;
  if (a.fx >= GRID_SIZE) a.fx -= GRID_SIZE;
  if (a.fy < 0) a.fy += GRID_SIZE;
  if (a.fy >= GRID_SIZE) a.fy -= GRID_SIZE;
  a.x = Math.floor(a.fx) % GRID_SIZE;
  a.y = Math.floor(a.fy) % GRID_SIZE;
}

function operate(world: World, a: Agent) {
  const neighbors = DIRECTIONS.map(
    ([dx, dy]) => world.grid[(a.y + dy + GRID_SIZE) % GRID_SIZE][(a.x + dx + GRID_SIZE) % GRID_SIZE].value
  );
  const cell = world.grid[a.y][a.x];
  cell.value = a.type.operate(cell.value, neighbors);
  cell.color = a.type.color;
}

/** One update at `time` seconds of play: every agent moves, then operates on the cell it reaches. */
export function stepWorld(world: World, time: number): void {
  for (const a of world.agents) {
    move(world, a, time);
    operate(world, a);
  }
}

/** Draws the grid as January did, a pixel of dark between cells, and each agent with its fading trail. */
export function drawWorld(ctx: CanvasRenderingContext2D, world: World): void {
  ctx.fillStyle = "#050505";
  ctx.fillRect(0, 0, SIZE, SIZE);
  for (let y = 0; y < GRID_SIZE; y++)
    for (let x = 0; x < GRID_SIZE; x++) {
      const cell = world.grid[y][x];
      ctx.fillStyle = cell.color
        ? cell.value === 1
          ? cell.color
          : "#000000"
        : cell.value === 1
          ? "#ffffff"
          : "#000000";
      ctx.fillRect(x * CELL_SIZE, y * CELL_SIZE, CELL_SIZE - 1, CELL_SIZE - 1);
    }
  for (const a of world.agents) {
    a.trail.forEach((t, i) => {
      ctx.beginPath();
      ctx.arc(
        t.x * CELL_SIZE + CELL_SIZE / 2,
        t.y * CELL_SIZE + CELL_SIZE / 2,
        (CELL_SIZE * 0.15 * (i + 1)) / a.trail.length,
        0,
        Math.PI * 2
      );
      ctx.fillStyle = `rgba(255, 255, 255, ${((i + 1) / (a.trail.length + 1)) * 0.5})`;
      ctx.fill();
    });
    ctx.beginPath();
    ctx.arc(a.x * CELL_SIZE + CELL_SIZE / 2, a.y * CELL_SIZE + CELL_SIZE / 2, CELL_SIZE * 0.25, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
  }
}

/** What the Controls change while it runs: updates a second. */
export interface Params {
  speed: number;
}

/**
 * January's sketch over `world`, from the start: each frame updates it `speed` times a second of play since the last,
 * then draws it.
 */
export function sketchFor(world: World): PortSketch<Port2DProps<Params>> {
  return () => {
    let clock = 0;
    let pending = 0;
    return ({ context, deltaTime, params }) => {
      clock += deltaTime;
      pending += deltaTime * params.speed;
      for (; pending >= 1; pending--) stepWorld(world, clock);
      drawWorld(context, world);
    };
  };
}
