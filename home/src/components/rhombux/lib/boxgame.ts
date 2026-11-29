/**
 * Bloxorz-style box game (ADR-0019 → box direction): roll a 1×1×2 box across a square grid and
 * land it STANDING on the goal cell. Because the box covers 1 cell standing and 2 cells lying,
 * you must approach with the right parity/offset and stand up precisely on the goal — depth that
 * is independent of board size (unlike the rhombohedron, whose high connectivity stayed shallow).
 *
 * This is a clean DISCRETE state machine (no continuous roller, no overlap/drift): a box is a
 * grid cell + orientation, and rolls are exact integer transitions. Levels are generated then
 * BFS-solved so every level is solvable and we know its difficulty (solution length).
 *
 * Rendering helpers (boxCorners/boxPivot/BOX_SOLID) live here too, so the 3D piece renderer and
 * roll animation can be reused as-is.
 */
import type { Solid } from "./solid";
import { norm, rotatePointAboutLine, sub, type Vec3 } from "./vec3";

export type Dir = "N" | "S" | "E" | "W";
export type Orient = "up" | "x" | "y"; // standing, lying along +x, lying along +z
export interface Box {
  x: number;
  y: number; // grid coords (y is world Z)
  o: Orient;
}
export type GridKey = string;

export const DIRS: Dir[] = ["N", "S", "E", "W"];
export const gkey = (x: number, y: number): GridKey => `${x},${y}`;

/** The grid cells the box occupies (1 standing, 2 lying). */
export function boxCells(b: Box): Array<[number, number]> {
  if (b.o === "up") return [[b.x, b.y]];
  if (b.o === "x")
    return [
      [b.x, b.y],
      [b.x + 1, b.y]
    ];
  return [
    [b.x, b.y],
    [b.x, b.y + 1]
  ];
}

/** The classic Bloxorz roll transitions (N=-y, S=+y, E=+x, W=-x). */
export function roll(b: Box, d: Dir): Box {
  switch (b.o) {
    case "up":
      if (d === "E") return { x: b.x + 1, y: b.y, o: "x" };
      if (d === "W") return { x: b.x - 2, y: b.y, o: "x" };
      if (d === "S") return { x: b.x, y: b.y + 1, o: "y" };
      return { x: b.x, y: b.y - 2, o: "y" };
    case "x": // occupies (x,y),(x+1,y)
      if (d === "E") return { x: b.x + 2, y: b.y, o: "up" };
      if (d === "W") return { x: b.x - 1, y: b.y, o: "up" };
      if (d === "S") return { x: b.x, y: b.y + 1, o: "x" };
      return { x: b.x, y: b.y - 1, o: "x" };
    default: // 'y' occupies (x,y),(x,y+1)
      if (d === "S") return { x: b.x, y: b.y + 2, o: "up" };
      if (d === "N") return { x: b.x, y: b.y - 1, o: "up" };
      if (d === "E") return { x: b.x + 1, y: b.y, o: "y" };
      return { x: b.x - 1, y: b.y, o: "y" };
  }
}

const boxKey = (b: Box): string => `${b.x},${b.y},${b.o}`;
export const onBoard = (b: Box, set: Set<GridKey>): boolean => boxCells(b).every(([x, y]) => set.has(gkey(x, y)));
export const isGoal = (b: Box, goal: readonly [number, number]): boolean =>
  b.o === "up" && b.x === goal[0] && b.y === goal[1];

export interface BoxLevel {
  board: Array<[number, number]>;
  start: Box;
  goal: [number, number];
  solution: Dir[];
}

/** BFS shortest move-sequence to stand on the goal, or null if unreachable. */
export function solve(board: Set<GridKey>, start: Box, goal: readonly [number, number]): Dir[] | null {
  const seen = new Set<string>([boxKey(start)]);
  const q: Array<{ b: Box; path: Dir[] }> = [{ b: start, path: [] }];
  for (let i = 0; i < q.length; i++) {
    const { b, path } = q[i];
    if (isGoal(b, goal)) return path;
    for (const d of DIRS) {
      const nb = roll(b, d);
      if (!onBoard(nb, board)) continue;
      const k = boxKey(nb);
      if (seen.has(k)) continue;
      seen.add(k);
      q.push({ b: nb, path: [...path, d] });
    }
  }
  return null;
}

function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generate a solvable level: a rectangle (size varies by seed) with the box starting standing in
 * a corner, and the goal placed at a far standing-reachable cell so the solution is non-trivial.
 * (Hazards/holes/hand-design come next; a rectangle already shows the parity/positioning depth.)
 */
export function generateBoxLevel(seed: number): BoxLevel {
  const rand = makeRng(seed);
  const w = 5 + Math.floor(rand() * 3); // 5..7
  const h = 5 + Math.floor(rand() * 3);
  const board = new Set<GridKey>();
  const boardArr: Array<[number, number]> = [];
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      board.add(gkey(x, y));
      boardArr.push([x, y]);
    }
  }
  const start: Box = { x: 0, y: 0, o: "up" };

  // BFS all states; collect the shortest path to each reachable standing cell.
  const seen = new Set<string>([boxKey(start)]);
  const q: Array<{ b: Box; path: Dir[] }> = [{ b: start, path: [] }];
  const standing: Array<{ cell: [number, number]; path: Dir[] }> = [];
  for (let i = 0; i < q.length; i++) {
    const { b, path } = q[i];
    if (b.o === "up" && !(b.x === start.x && b.y === start.y)) standing.push({ cell: [b.x, b.y], path });
    for (const d of DIRS) {
      const nb = roll(b, d);
      if (!onBoard(nb, board)) continue;
      const k = boxKey(nb);
      if (seen.has(k)) continue;
      seen.add(k);
      q.push({ b: nb, path: [...path, d] });
    }
  }
  standing.sort((a, b) => b.path.length - a.path.length);
  const pool = standing.slice(0, Math.max(1, Math.ceil(standing.length * 0.15)));
  const pick = pool[Math.floor(rand() * pool.length)] ?? standing[0];
  return { board: boardArr, start, goal: pick.cell, solution: pick.path };
}

// ---- rendering helpers (so the existing 3D piece renderer + roll animation can be reused) ----

const H_STAND = 2; // the box is 1×1×2

/** The box's 8 world corners in index order i + 2j + 4k (i=x, j=height, k=z). */
export function boxCorners(b: Box): Vec3[] {
  const x0 = b.x;
  const z0 = b.y;
  const x1 = b.o === "x" ? b.x + 2 : b.x + 1;
  const z1 = b.o === "y" ? b.y + 2 : b.y + 1;
  const hi = b.o === "up" ? H_STAND : 1;
  const xs = [x0, x1];
  const ys = [0, hi];
  const zs = [z0, z1];
  const verts: Vec3[] = [];
  for (let k = 0; k < 2; k++)
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) verts[i + 2 * j + 4 * k] = [xs[i], ys[j], zs[k]];
  return verts;
}

export const BOX_FACES: number[][] = [
  [0, 1, 5, 4],
  [2, 3, 7, 6],
  [0, 2, 6, 4],
  [1, 3, 7, 5],
  [0, 1, 3, 2],
  [4, 5, 7, 6]
];

export const BOX_SOLID: Solid = { vertices: boxCorners({ x: 0, y: 0, o: "up" }), faces: BOX_FACES };

/** The rigid pivot (shared ground edge + 90°) that animates the roll from `oldC` to `newC`. */
export function boxPivot(oldC: Vec3[], newC: Vec3[]): { point: Vec3; axis: Vec3; angle: number } | null {
  const shared: Vec3[] = [];
  for (const a of oldC) {
    if (a[1] > 1e-6) continue; // ground corners only
    for (const b of newC) {
      if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-6) {
        shared.push(a);
        break;
      }
    }
  }
  if (shared.length < 2) return null;
  const point = shared[0];
  const axis = norm(sub(shared[1], shared[0]));
  let best = { angle: Math.PI / 2, err: Infinity };
  for (const sgn of [1, -1] as const) {
    const angle = (sgn * Math.PI) / 2;
    let err = 0;
    for (const v of oldC) {
      const r = rotatePointAboutLine(v, point, axis, angle);
      let m = Infinity;
      for (const w of newC) m = Math.min(m, (r[0] - w[0]) ** 2 + (r[1] - w[1]) ** 2 + (r[2] - w[2]) ** 2);
      err += m;
    }
    if (err < best.err) best = { angle, err };
  }
  return { point, axis, angle: best.angle };
}
