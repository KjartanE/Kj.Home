/*
 * How the arena is seen as it turns: four stops a quarter turn apart and the swing between them, the order its cubes
 * are drawn in from any angle, the tall structures cut away where they stand in front, and the plumb lines that show
 * how high an apple or the snake's head hangs. An angle is in radians; 0 is the side the arena opens on, and q adds a
 * quarter turn, which swings the near side left (`iso`).
 */

import { key, type Cell, type Kind } from "./game";

/** A quarter turn: the stops are its multiples. */
export const QUARTER = Math.PI / 2;

/** How long a swing to the next stop takes, eased in and out. */
export const SWING_SECONDS = 0.6;

/** A twist begins to turn the arena once it has gone this far either way, so a pinch's slight twist doesn't. */
export const TWIST_THRESHOLD = (15 * Math.PI) / 180;

/** The stop nearest `angle`: past halfway, the next one. */
export function nearestStop(angle: number): number {
  return Math.round(angle / QUARTER) * QUARTER;
}

/** The stop nearest `angle` as the view saves it: quarter turns from the opening side, 0 to 3. */
export function stopIndex(angle: number): number {
  return ((Math.round(angle / QUARTER) % 4) + 4) % 4;
}

/** Toward the camera, level, as a unit vector across the floor's (c, r): from the opening side, toward (+c, +r). */
export function towardCamera(angle: number): [number, number] {
  return [Math.cos(angle - Math.PI / 4), Math.cos(angle + Math.PI / 4)];
}

/**
 * How near the camera a cell is from `angle`: cubes drawn far first are the painter's order. It is exact for cubes on
 * the grid, at any angle: any two that overlap as drawn differ along each axis the way the camera looks.
 */
export function depth([c, r, z]: Cell, angle: number): number {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return c * (cos + sin) + r * (cos - sin) + z;
}

/**
 * How far a side face with outward normal (nc, nr) is turned to the right as drawn from `angle`, 0 to 1. The light
 * comes from the left as you look, whichever side that is, so the further right a face turns the darker it is drawn.
 */
export function rightness(nc: number, nr: number, angle: number): number {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const turnedC = nc * cos - nr * sin;
  const turnedR = nc * sin + nr * cos;
  return Math.min(1, Math.max(0, (turnedC - turnedR + 1) / 2));
}

/**
 * The pan (CSS pixels) once the arena has turned by `delta` about the middle of the Stage, as a map turns under a pin:
 * the pan is taken back from the drawing onto the floor, turned with it, and drawn again.
 */
export function turnPan(panX: number, panY: number, delta: number): [number, number] {
  const c = panX / Math.sqrt(3) + panY;
  const r = panY - panX / Math.sqrt(3);
  const cos = Math.cos(delta);
  const sin = Math.sin(delta);
  const turnedC = c * cos - r * sin;
  const turnedR = c * sin + r * cos;
  return [((turnedC - turnedR) * Math.sqrt(3)) / 2, (turnedC + turnedR) / 2];
}

/**
 * The box the arena fills at a unit size from any angle, about its middle: the same from every side, so a turn never
 * zooms. As the arena turns each corner of a cube sweeps an ellipse, as wide as √6/2 and as tall as 1/√2 times its
 * reach from the middle.
 */
export function turningBox(cells: readonly Cell[]): { halfWidth: number; minY: number; maxY: number } {
  const box = { halfWidth: 0, minY: Infinity, maxY: -Infinity };
  for (const [c, r, z] of cells) {
    // The cube's corner furthest from the middle sweeps the widest ellipse.
    const reach = Math.hypot(Math.abs(c) + 0.5, Math.abs(r) + 0.5);
    box.halfWidth = Math.max(box.halfWidth, (reach * Math.sqrt(6)) / 2);
    box.minY = Math.min(box.minY, -reach / Math.SQRT2 - (z + 0.5));
    box.maxY = Math.max(box.maxY, reach / Math.SQRT2 - (z - 0.5));
  }
  return box;
}

/** A swing from `from` to `to`, begun at `velocity` (radians a second): a press while it swings begins another. */
export interface Swing {
  from: number;
  to: number;
  velocity: number;
}

/**
 * Where a swing is `seconds` after it began, and how fast it's turning. From rest it eases in and out over
 * `SWING_SECONDS`; begun while turning it carries on at that speed, so presses add up without stopping in between.
 */
export function swingAt(
  { from, to, velocity }: Swing,
  seconds: number
): { angle: number; velocity: number; done: boolean } {
  const t = Math.max(0, seconds / SWING_SECONDS);
  if (t >= 1) return { angle: to, velocity: 0, done: true };
  // A cubic from `from` at `velocity` to `to` at rest.
  const lead = velocity * SWING_SECONDS;
  const span = to - from;
  return {
    angle: from + (t * t * t - 2 * t * t + t) * lead + (3 * t * t - 2 * t * t * t) * span,
    velocity: ((3 * t * t - 4 * t + 1) * lead + (6 * t - 6 * t * t) * span) / SWING_SECONDS,
    done: false
  };
}

/**
 * Reads a twist's turns as they come (`Pinch.rotation`) as how far to turn the arena: nothing until the twist has
 * gone `threshold` either way, then everything beyond, so the arena never jumps. One a gesture.
 */
export function twistTurner(threshold = TWIST_THRESHOLD): (rotation: number) => number {
  let twisted = 0;
  let turning = false;
  return (rotation) => {
    if (turning) return rotation;
    twisted += rotation;
    if (Math.abs(twisted) <= threshold) return 0;
    turning = true;
    return twisted - Math.sign(twisted) * threshold;
  };
}

/** A tall structure (the wall, or a column): what the cut-away takes down when it stands in front. */
export interface Tall {
  /** Its box across the floor, and its foot and top, at the cubes' edges. */
  c: readonly [number, number];
  r: readonly [number, number];
  bottom: number;
  top: number;
  /** The way it stands from the arena's middle, and how far it faces the camera from the stop it's nearest. */
  facing: readonly [number, number];
  nearest: number;
}

/** The arena's tall structures, the wall and each column, by the key of each of their cells. */
export function tallStructures(cells: readonly { cell: Cell; kind: Kind }[]): Map<number, Tall> {
  const groups = new Map<string, Cell[]>();
  for (const { cell, kind } of cells) {
    if (kind !== "wall" && kind !== "column") continue;
    const name = kind === "wall" ? kind : `${kind} ${cell[0]} ${cell[1]}`;
    groups.set(name, [...(groups.get(name) ?? []), cell]);
  }
  const byCell = new Map<number, Tall>();
  for (const group of groups.values()) {
    const span = (axis: 0 | 1 | 2): [number, number] => [
      Math.min(...group.map((cell) => cell[axis])) - 0.5,
      Math.max(...group.map((cell) => cell[axis])) + 0.5
    ];
    const [c, r, [bottom, top]] = [span(0), span(1), span(2)];
    const middle = [(c[0] + c[1]) / 2, (r[0] + r[1]) / 2];
    const length = Math.hypot(middle[0], middle[1]);
    const facing: [number, number] = [middle[0] / length, middle[1] / length];
    const nearest = Math.max(
      ...[0, 1, 2, 3].map((stop) => {
        const [vc, vr] = towardCamera(stop * QUARTER);
        return vc * facing[0] + vr * facing[1];
      })
    );
    const tall: Tall = { c, r, bottom, top, facing, nearest };
    for (const cell of group) byCell.set(key(cell), tall);
  }
  return byCell;
}

/**
 * How far `tall` is cut down from `angle`: 0 standing whole, 1 down to its first course. It sinks as it swings round
 * to the front and rises again as it leaves.
 */
export function cutDown(tall: Tall, angle: number): number {
  const [vc, vr] = towardCamera(angle);
  const front = Math.min(1, Math.max(0, (vc * tall.facing[0] + vr * tall.facing[1]) / tall.nearest));
  return front * front * (3 - 2 * front);
}

/** The height `tall` is drawn to from `angle`: its top, or as low as its first course's top as it is cut down. */
export function cutHeight(tall: Tall, angle: number): number {
  return tall.top - cutDown(tall, angle) * (tall.top - (tall.bottom + 1));
}

/**
 * What a plumb line from `cell` (an apple, the snake's head) runs down to: the height of the first thing under it in
 * `occupied`, or the floor's height where nothing is. Null when it rests on something, so has no line.
 */
export function plumbUnder([c, r, z]: Cell, occupied: ReadonlySet<number>, floor: number): number | null {
  for (let below = z - 1; below >= floor; below--) {
    if (occupied.has(key([c, r, below]))) return below === z - 1 ? null : below;
  }
  return z - 1 > floor ? floor : null;
}
