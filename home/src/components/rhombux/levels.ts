import { DIRS, boxCells, gkey, roll as rollBox } from "./lib/boxgame";
import type { Box, BoxLevel, Dir } from "./lib/boxgame";
import type { Cell, GoalLevel } from "./lib/game";
import { footprint, restOnFace, rollOverDownEdge } from "./lib/solid";
import type { RollState } from "./lib/solid";
import { SOLIDS } from "./lib/solids";

/**
 * The puzzles' levels, made the Sketch's own way. Rhombux's generators (in `lib/`, kept with their tests) grow Goal's
 * board in a fixed order, so every level is the same 18 cells, and Block's is always a rectangle from its corner. These
 * grow a different board for each level, larger as the levels go on, and take the deepest of a dozen tries. A level is
 * its seed: level n is always the same board.
 */

type XZ = readonly [number, number];

/** Rhombux's seeded random numbers (mulberry32), as its generators use. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T>(rand: () => number, items: readonly T[]): T => items[Math.floor(rand() * items.length)];

/** A footprint's key, as rhombux's games key their cells: its centroid, to a thousandth. */
export function cellKey(corners: readonly XZ[]): string {
  let x = 0;
  let z = 0;
  for (const [cx, cz] of corners) {
    x += cx;
    z += cz;
  }
  return `${Math.round((x / corners.length) * 1000)},${Math.round((z / corners.length) * 1000)}`;
}

/* ---------------- the rhombohedron's grid ---------------- */

/**
 * The triangular grid the 60° rhombohedron's footprints lie on: every corner it ever comes to rest on is a point of it
 * (to 1e-11, over thousands of rolls), and every footprint is two of its triangles. Two footprints can share one
 * triangle, which is why its trail overlaps itself and why Goal's boards are partial tilings of rhombi.
 */
export interface RhombusGrid {
  readonly origin: XZ;
  readonly a: XZ;
  readonly b: XZ;
}

/** The grid of a footprint: its first corner, and its two edges from there. */
export function gridOf(corners: readonly XZ[]): RhombusGrid {
  const [p, q, , s] = corners;
  return { origin: p, a: [q[0] - p[0], q[1] - p[1]], b: [s[0] - p[0], s[1] - p[1]] };
}

type Lattice = readonly [number, number];

function toLattice(grid: RhombusGrid, [x, z]: XZ): Lattice {
  const { origin, a, b } = grid;
  const dx = x - origin[0];
  const dz = z - origin[1];
  const det = a[0] * b[1] - a[1] * b[0];
  return [Math.round((dx * b[1] - dz * b[0]) / det), Math.round((a[0] * dz - a[1] * dx) / det)];
}

export function toWorld(grid: RhombusGrid, [i, j]: Lattice): XZ {
  return [grid.origin[0] + i * grid.a[0] + j * grid.b[0], grid.origin[1] + i * grid.a[1] + j * grid.b[1]];
}

const pointKey = ([i, j]: Lattice) => `${i},${j}`;
const fromPointKey = (key: string): Lattice => key.split(",").map(Number) as unknown as Lattice;

/** A triangle of the grid, by its three points, in a fixed order. */
const triangleKey = (points: readonly Lattice[]) => points.map(pointKey).sort().join(" ");

export function trianglePoints(key: string): Lattice[] {
  return key.split(" ").map(fromPointKey);
}

/** The two triangles a footprint covers: split along its short diagonal. */
export function halvesOf(grid: RhombusGrid, corners: readonly XZ[]): [string, string] {
  const [p, q, r, s] = corners.map((corner) => toLattice(grid, corner));
  const d02 = Math.hypot(corners[0][0] - corners[2][0], corners[0][1] - corners[2][1]);
  const d13 = Math.hypot(corners[1][0] - corners[3][0], corners[1][1] - corners[3][1]);
  return d02 < d13
    ? [triangleKey([p, r, q]), triangleKey([p, r, s])]
    : [triangleKey([q, s, p]), triangleKey([q, s, r])];
}

/** The three triangles across a triangle's edges, with the edge each is across. */
export function acrossEdges(key: string): { edge: string; triangle: string; ends: [Lattice, Lattice] }[] {
  const points = trianglePoints(key);
  return [0, 1, 2].map((n) => {
    const p = points[n];
    const q = points[(n + 1) % 3];
    const o = points[(n + 2) % 3];
    const mirror: Lattice = [p[0] + q[0] - o[0], p[1] + q[1] - o[1]];
    return { edge: [pointKey(p), pointKey(q)].sort().join("|"), triangle: triangleKey([p, q, mirror]), ends: [p, q] };
  });
}

/* ---------------- Goal ---------------- */

const RHOMBO = SOLIDS.rhombille;

/** A rhombus's orientation class, 0 to 2: which way its long diagonal runs on the grid, for the tumbling-blocks tones. */
export function rhombusTone(corners: readonly XZ[]): number {
  const d02 = Math.hypot(corners[0][0] - corners[2][0], corners[0][1] - corners[2][1]);
  const d13 = Math.hypot(corners[1][0] - corners[3][0], corners[1][1] - corners[3][1]);
  const [p, q] = d02 > d13 ? [corners[0], corners[2]] : [corners[1], corners[3]];
  const angle = ((Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI + 180) % 180;
  return Math.round(angle / 60) % 3;
}

/** How many cells Goal's level `seed` has: 14 at first, growing to 34. */
const goalSize = (seed: number) => Math.min(34, 14 + Math.floor((seed - 1) / 2));

/** How many moves Goal's level `seed` should take at fewest: 5 at first, growing to 24. */
const goalDepth = (seed: number) => Math.min(24, 5 + Math.floor(seed * 0.6));

/** How many boards are grown for each level, the one nearest its depth taken. */
const TRIES = 12;

/** Of `levels`, the one whose fewest moves are nearest `depth`, the deeper on a tie. */
function nearest<T>(levels: readonly T[], depthOf: (level: T) => number, depth: number): T {
  return levels.reduce((best, level) => {
    const off = Math.abs(depthOf(level) - depth);
    const bestOff = Math.abs(depthOf(best) - depth);
    return off < bestOff || (off === bestOff && depthOf(level) > depthOf(best)) ? level : best;
  });
}

/**
 * A Goal level: a patch of rhombi grown by rolling the rhombohedron from a random face, never over a cell already laid
 * and never closing in a gap, then the goal put on its deepest (cell, face down) from the start, as rhombux's own
 * generator does. Of a dozen patches, the level is the one whose fewest moves are nearest the level's depth.
 */
export function goalLevel(seed: number): GoalLevel {
  const rand = seeded(seed * 7919 + 17);
  const tries = Array.from({ length: TRIES }, () => growGoal(rand, goalSize(seed)));
  return nearest(tries, (level) => level.solutionEdges.length, goalDepth(seed));
}

function growGoal(rand: () => number, size: number): GoalLevel {
  const start = restOnFace(RHOMBO, Math.floor(rand() * RHOMBO.faces.length));
  const first = footprint(RHOMBO, start);
  const grid = gridOf(first);
  const cells = new Map<string, Cell>();
  const covered = new Set<string>();
  const extent: Extent = { minI: Infinity, maxI: -Infinity, minJ: Infinity, maxJ: -Infinity };
  const lay = (corners: readonly XZ[]) => {
    const key = cellKey(corners);
    cells.set(key, { key, corners: [...corners], tone: rhombusTone(corners) });
    for (const half of halvesOf(grid, corners)) {
      covered.add(half);
      extend(extent, half);
    }
  };
  lay(first);

  // Rolled positions on the board, to grow from: newer ones more often, so the patch winds as well as spreads.
  const states: RollState[] = [start];
  for (let step = 0; cells.size < size && step < size * 60; step++) {
    const from = states[Math.max(0, states.length - 1 - Math.floor(rand() ** 2 * states.length))];
    const rolled = rollOverDownEdge(RHOMBO, from, Math.floor(rand() * 4));
    if (!rolled) continue;
    const corners = footprint(RHOMBO, rolled.state);
    const key = cellKey(corners);
    if (!cells.has(key)) {
      const halves = halvesOf(grid, corners);
      if (halves.some((half) => covered.has(half))) continue;
      if (closesGap(covered, extent, halves)) continue;
      lay(corners);
    }
    states.push(rolled.state);
  }

  // Every position the piece can reach on the patch, breadth first: the goal is the deepest.
  const stateKey = (pose: RollState) => `${cellKey(footprint(RHOMBO, pose))}#${pose.down}`;
  const seen = new Map<string, { pose: RollState; edge: number; prev: string | null; depth: number }>();
  const first0 = stateKey(start);
  seen.set(first0, { pose: start, edge: -1, prev: null, depth: 0 });
  const queue = [first0];
  for (let head = 0; head < queue.length; head++) {
    const node = seen.get(queue[head]);
    if (!node) continue;
    for (let edge = 0; edge < 4; edge++) {
      const rolled = rollOverDownEdge(RHOMBO, node.pose, edge);
      if (!rolled || !cells.has(cellKey(footprint(RHOMBO, rolled.state)))) continue;
      const next = stateKey(rolled.state);
      if (seen.has(next)) continue;
      seen.set(next, { pose: rolled.state, edge, prev: queue[head], depth: node.depth + 1 });
      queue.push(next);
    }
  }
  const deepest = Math.max(...[...seen.values()].map((node) => node.depth));
  const goalState = pick(
    rand,
    [...seen.entries()].filter(([, node]) => node.depth === deepest)
  )[0];
  const solutionEdges: number[] = [];
  for (let at: string | null = goalState; at; at = seen.get(at)?.prev ?? null) {
    const node = seen.get(at);
    if (node && node.prev !== null) solutionEdges.push(node.edge);
  }
  solutionEdges.reverse();
  const goalPose = (seen.get(goalState) as { pose: RollState }).pose;

  let sx = 0;
  let sz = 0;
  for (const cell of cells.values()) {
    const [x, z] = cell.corners.reduce(([ax, az], [cx, cz]) => [ax + cx / 4, az + cz / 4], [0, 0]);
    sx += x;
    sz += z;
  }
  return {
    board: [...cells.values()],
    startPose: start,
    goalKey: cellKey(footprint(RHOMBO, goalPose)),
    goalDown: goalPose.down,
    goalPose,
    center: [sx / cells.size, sz / cells.size],
    solutionEdges
  };
}

/** The box of grid points a patch covers, grown as cells are laid. */
interface Extent {
  minI: number;
  maxI: number;
  minJ: number;
  maxJ: number;
}

function extend(extent: Extent, triangle: string) {
  for (const [i, j] of trianglePoints(triangle)) {
    extent.minI = Math.min(extent.minI, i);
    extent.maxI = Math.max(extent.maxI, i);
    extent.minJ = Math.min(extent.minJ, j);
    extent.maxJ = Math.max(extent.maxJ, j);
  }
}

/**
 * Whether covering `halves` would close in a gap: an uncovered triangle beside them that could no longer reach the open
 * grid. Found by flooding the uncovered triangles from each; a flood that gets past the patch's extent is open.
 */
function closesGap(covered: ReadonlySet<string>, patch: Extent, halves: readonly string[]): boolean {
  const blocked = (triangle: string) => covered.has(triangle) || halves.includes(triangle);
  // The patch as it would be, and anything with a corner beyond it is in the open.
  const extent = { ...patch };
  for (const half of halves) extend(extent, half);
  const outside = (triangle: string) =>
    trianglePoints(triangle).some(([i, j]) => i < extent.minI || i > extent.maxI || j < extent.minJ || j > extent.maxJ);
  for (const half of halves) {
    for (const { triangle } of acrossEdges(half)) {
      if (blocked(triangle)) continue;
      const seen = new Set([triangle]);
      const stack = [triangle];
      let open = false;
      while (stack.length && !open) {
        const at = stack.pop() as string;
        if (outside(at)) {
          open = true;
          break;
        }
        for (const next of acrossEdges(at)) {
          if (!blocked(next.triangle) && !seen.has(next.triangle)) {
            seen.add(next.triangle);
            stack.push(next.triangle);
          }
        }
      }
      if (!open) return true;
    }
  }
  return false;
}

/* ---------------- Block ---------------- */

/** How long the block's walk is for Block's level `seed`: 8 rolls at first, growing to 44. */
const blockWalk = (seed: number) => Math.min(44, 7 + seed);

/** How many moves Block's level `seed` should take at fewest: 9 at first, growing to 40. */
const blockDepth = (seed: number) => Math.min(40, 8 + Math.floor(seed * 0.9));

const boxKey = (box: Box) => `${box.x},${box.y},${box.o}`;

/**
 * A Block level: an island laid by the block's own random walk, widened here and there, the goal on its deepest standing
 * place from the start (found by breadth-first search, as rhombux's `solve`). Of a dozen islands, the level is the one
 * whose fewest moves are nearest the level's depth.
 */
export function blockLevel(seed: number): BoxLevel {
  const rand = seeded(seed * 104729 + 3);
  const tries = Array.from({ length: TRIES }, () => growBlock(rand, blockWalk(seed)));
  return nearest(tries, (level) => level.solution.length, blockDepth(seed));
}

function growBlock(rand: () => number, steps: number): BoxLevel {
  const cells = new Set<string>();
  const lay = (box: Box) => boxCells(box).forEach(([x, y]) => cells.add(gkey(x, y)));
  const start: Box = { x: 0, y: 0, o: "up" };
  lay(start);
  let box = start;
  let last: Dir | null = null;
  const back: Record<Dir, Dir> = { N: "S", S: "N", E: "W", W: "E" };
  for (let step = 0; step < steps; step++) {
    const ways = DIRS.filter((dir) => dir !== (last ? back[last] : null));
    const dir = pick(rand, ways);
    box = rollBox(box, dir);
    lay(box);
    last = dir;
  }
  // Widen it a little, so it is an island with room to turn, not only the walk's track.
  for (const key of [...cells]) {
    if (rand() < 0.22) {
      const [x, y] = key.split(",").map(Number);
      const [dx, dy] = pick(rand, [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1]
      ]);
      cells.add(gkey(x + dx, y + dy));
    }
  }

  // Every place the block can reach, breadth first; the goal is the deepest standing one.
  const onBoard = (b: Box) => boxCells(b).every(([x, y]) => cells.has(gkey(x, y)));
  const seen = new Map<string, { box: Box; path: Dir[] }>([[boxKey(start), { box: start, path: [] }]]);
  const queue = [boxKey(start)];
  for (let head = 0; head < queue.length; head++) {
    const node = seen.get(queue[head]) as { box: Box; path: Dir[] };
    for (const dir of DIRS) {
      const next = rollBox(node.box, dir);
      const key = boxKey(next);
      if (!onBoard(next) || seen.has(key)) continue;
      seen.set(key, { box: next, path: [...node.path, dir] });
      queue.push(key);
    }
  }
  const standing = [...seen.values()].filter(({ box: b }) => b.o === "up" && (b.x !== start.x || b.y !== start.y));
  const deepest = Math.max(0, ...standing.map(({ path }) => path.length));
  const goal = standing.length
    ? pick(
        rand,
        standing.filter(({ path }) => path.length === deepest)
      )
    : null;

  // Moved so the island starts at 0, 0, as rhombux's boards do.
  const points = [...cells].map((key) => key.split(",").map(Number));
  const minX = Math.min(...points.map(([x]) => x));
  const minY = Math.min(...points.map(([, y]) => y));
  const shift = (b: Box): Box => ({ ...b, x: b.x - minX, y: b.y - minY });
  return {
    board: points.map(([x, y]) => [x - minX, y - minY] as [number, number]),
    start: shift(start),
    goal: goal ? [goal.box.x - minX, goal.box.y - minY] : [start.x - minX, start.y - minY],
    solution: goal ? goal.path : []
  };
}
