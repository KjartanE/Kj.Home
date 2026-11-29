/**
 * The Bloxorz-style goal game (ADR-0019): roll the 60° rhombohedron across a bounded rhombille
 * board to the goal cell and arrive in the REQUIRED ORIENTATION (which face is down). Revisits
 * are allowed and there are no walls — you can always roll back, so you can never get stuck
 * (no-fail; ADR-0009). Rolling toward an off-board cell does nothing.
 *
 * Cells are identified by footprint centroid (the roller `solid.ts` is the single source of
 * truth). The rhombohedron's footprints can OVERLAP in 2D (it rocks back over itself), so
 * generation is constrained to a non-overlapping set — a clean rhombille patch that renders as
 * real tumbling-blocks. Levels are SOLVE-THEN-BURY: roll a self-avoiding (Warnsdorff) walk and
 * take the visited cells as the board, so the buried walk reaches the goal in the right
 * orientation by construction.
 *
 * Sibling of `trigame.ts` (the coverage game) — same roller, same keying, different win.
 */
import { footprint, restOnFace, rollOverDownEdge, type RollState, type Solid } from "./solid";
import { SOLIDS } from "./solids";
import type { Vec3 } from "./vec3";

/** The piece: the 60° rhombohedron, whose footprints close into a rhombille tiling. */
const PIECE: Solid = SOLIDS.rhombille;

export type CellKey = string;
export type XZ = readonly [number, number];

/** The 3 rhombille orientation classes of the rhombohedron (faces pair up {0,1},{2,3},{4,5}). */
export function tone(down: number): number {
  return Math.floor(down / 2) % 3;
}

function centroidKey(corners: readonly XZ[]): CellKey {
  let x = 0;
  let z = 0;
  for (const c of corners) {
    x += c[0];
    z += c[1];
  }
  const n = corners.length;
  return `${Math.round((x / n) * 1000)},${Math.round((z / n) * 1000)}`;
}

/** Do two convex polygons overlap in area? SAT — a shared edge (touching) is NOT an overlap. */
export function overlaps(a: readonly XZ[], b: readonly XZ[]): boolean {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      const q = poly[(i + 1) % poly.length];
      const nx = -(q[1] - p[1]);
      const nz = q[0] - p[0];
      let minA = Infinity;
      let maxA = -Infinity;
      let minB = Infinity;
      let maxB = -Infinity;
      for (const v of a) {
        const d = v[0] * nx + v[1] * nz;
        if (d < minA) minA = d;
        if (d > maxA) maxA = d;
      }
      for (const v of b) {
        const d = v[0] * nx + v[1] * nz;
        if (d < minB) minB = d;
        if (d > maxB) maxB = d;
      }
      if (maxA <= minB + 1e-6 || maxB <= minA + 1e-6) return false; // a separating axis exists
    }
  }
  return true;
}

/** Deterministic seeded RNG (mulberry32) — same as trigame, so levels are reproducible. */
function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Cell {
  key: CellKey;
  corners: XZ[];
  /** Which of the 3 rhombille orientation classes this cell is (for shading). */
  tone: number;
}

export interface GoalLevel {
  board: Cell[];
  startPose: RollState;
  goalKey: CellKey;
  /** Required orientation at the goal: which face must be down. */
  goalDown: number;
  /** The resting pose at the goal (drives the wireframe target). */
  goalPose: RollState;
  /** Board centroid in XZ (for framing the camera). */
  center: XZ;
  /** The buried solution: the down-edge index rolled at each step. */
  solutionEdges: number[];
}

interface BfsNode {
  pose: RollState;
  edge: number;
  prev: string | null;
  depth: number;
}

/**
 * Generate a REGION board (not a single path): BFS-flood a connected, non-overlapping patch of
 * rhombille cells, then put the goal at a far reachable (cell, orientation) state. The region
 * has many routes but only some arrive in the required orientation, so reaching the goal is a
 * real rolling-die-maze — not the one scripted ribbon a buried walk gives. Solvable by
 * construction: the goal is a reached state, and the buried solution backtracks the BFS tree.
 */
export function generateGoalLevel(seed: number, target = 18): GoalLevel {
  const solid = PIECE;
  const rand = makeRng(seed);
  const start = restOnFace(solid, 0);
  const startKey = centroidKey(footprint(solid, start));

  const cellByKey = new Map<CellKey, Cell>();
  const board: Cell[] = [];
  const addCell = (p: RollState): void => {
    const corners = footprint(solid, p);
    const key = centroidKey(corners);
    if (!cellByKey.has(key)) {
      const cell: Cell = { key, corners, tone: tone(p.down) };
      cellByKey.set(key, cell);
      board.push(cell);
    }
  };
  addCell(start);

  const stateKey = (k: CellKey, d: number): string => `${k}#${d}`;
  const seen = new Map<string, BfsNode>();
  const s0 = stateKey(startKey, start.down);
  seen.set(s0, { pose: start, edge: -1, prev: null, depth: 0 });
  const queue: string[] = [s0];

  for (let head = 0; head < queue.length; head++) {
    const sk = queue[head];
    const node = seen.get(sk) as BfsNode;
    const face = solid.faces[node.pose.down];
    for (let e = 0; e < face.length; e++) {
      const r = rollOverDownEdge(solid, node.pose, e);
      if (!r) continue;
      const corners = footprint(solid, r.state);
      const key = centroidKey(corners);
      if (!cellByKey.has(key)) {
        if (board.length >= target) continue; // region is big enough — stop growing
        if (board.some((c) => overlaps(corners, c.corners))) continue; // keep the patch clean
        addCell(r.state);
      }
      const nsk = stateKey(key, r.state.down);
      if (!seen.has(nsk)) {
        seen.set(nsk, { pose: r.state, edge: e, prev: sk, depth: node.depth + 1 });
        queue.push(nsk);
      }
    }
  }

  // Goal = a far (deep) reachable state, so the route is non-trivial; randomised among the top.
  const states = [...seen.entries()].filter(([k]) => k !== s0);
  states.sort((a, b) => b[1].depth - a[1].depth);
  const pool = states.slice(0, Math.max(1, Math.ceil(states.length * 0.2)));
  const picked = pool[Math.floor(rand() * pool.length)];
  const goalStateKey = picked ? picked[0] : s0;
  const goalPose = (picked ? picked[1] : (seen.get(s0) as BfsNode)).pose;

  const solutionEdges: number[] = [];
  let cur: string | null = goalStateKey;
  while (cur && (seen.get(cur) as BfsNode).prev !== null) {
    const n = seen.get(cur) as BfsNode;
    solutionEdges.push(n.edge);
    cur = n.prev;
  }
  solutionEdges.reverse();

  let sx = 0;
  let sz = 0;
  for (const c of board) {
    let x = 0;
    let z = 0;
    for (const p of c.corners) {
      x += p[0];
      z += p[1];
    }
    sx += x / c.corners.length;
    sz += z / c.corners.length;
  }
  const center: XZ = [sx / board.length, sz / board.length];

  return {
    board,
    startPose: start,
    goalKey: centroidKey(footprint(solid, goalPose)),
    goalDown: goalPose.down,
    goalPose,
    center,
    solutionEdges
  };
}

export interface Game {
  readonly solid: Solid;
  readonly pose: RollState;
  readonly board: ReadonlySet<CellKey>;
  readonly cells: ReadonlyMap<CellKey, Cell>;
  /** Distinct cells rested on so far (for trail-style feedback). */
  readonly visited: ReadonlySet<CellKey>;
  readonly history: readonly RollState[];
  readonly goalKey: CellKey;
  readonly goalDown: number;
  readonly goalPose: RollState;
  readonly status: "playing" | "won";
}

export function initGame(level: GoalLevel): Game {
  const cells = new Map(level.board.map((c) => [c.key, c]));
  const board = new Set(level.board.map((c) => c.key));
  const startKey = centroidKey(footprint(PIECE, level.startPose));
  return {
    solid: PIECE,
    pose: level.startPose,
    board,
    cells,
    visited: new Set([startKey]),
    history: [level.startPose],
    goalKey: level.goalKey,
    goalDown: level.goalDown,
    goalPose: level.goalPose,
    status: "playing"
  };
}

export interface Move {
  edge: number;
  key: CellKey;
  pose: RollState;
  pivot: { point: Vec3; axis: Vec3; angle: number };
}

/** Rolls onto any on-board cell from here (≤4 of them) — revisits allowed, no walls. */
export function legalMoves(g: Game): Move[] {
  if (g.status !== "playing") return [];
  const face = g.solid.faces[g.pose.down];
  const out: Move[] = [];
  for (let e = 0; e < face.length; e++) {
    const r = rollOverDownEdge(g.solid, g.pose, e);
    if (!r) continue;
    const key = centroidKey(footprint(g.solid, r.state));
    if (g.board.has(key)) out.push({ edge: e, key, pose: r.state, pivot: r.pivot });
  }
  return out;
}

/**
 * The legal move best matching a horizontal screen direction, or null when the natural roll in
 * that direction would leave the board (Bloxorz-style: that input is simply blocked).
 */
export function moveForDir(g: Game, dir: Vec3): Move | null {
  if (g.status !== "playing") return null;
  const face = g.solid.faces[g.pose.down];
  let fx = 0;
  let fz = 0;
  for (const i of face) {
    fx += g.pose.verts[i][0];
    fz += g.pose.verts[i][2];
  }
  fx /= face.length;
  fz /= face.length;

  let bestEdge = -1;
  let bestDot = -Infinity;
  for (let e = 0; e < face.length; e++) {
    const a = g.pose.verts[face[e]];
    const b = g.pose.verts[face[(e + 1) % face.length]];
    const ox = (a[0] + b[0]) / 2 - fx;
    const oz = (a[2] + b[2]) / 2 - fz;
    const ol = Math.hypot(ox, oz) || 1;
    const d = (ox / ol) * dir[0] + (oz / ol) * dir[2];
    if (d > bestDot) {
      bestDot = d;
      bestEdge = e;
    }
  }
  if (bestEdge < 0) return null;
  return legalMoves(g).find((m) => m.edge === bestEdge) ?? null;
}

export function applyMove(g: Game, edge: number): Game {
  const m = legalMoves(g).find((x) => x.edge === edge);
  if (!m) return g;
  const visited = new Set(g.visited);
  visited.add(m.key);
  const history = [...g.history, m.pose];
  const won = m.key === g.goalKey && m.pose.down === g.goalDown;
  return { ...g, pose: m.pose, visited, history, status: won ? "won" : "playing" };
}

export function undo(g: Game): Game {
  if (g.history.length <= 1) return g;
  const history = g.history.slice(0, -1);
  const pose = history[history.length - 1];
  const visited = new Set(history.map((p) => centroidKey(footprint(g.solid, p))));
  return { ...g, pose, history, visited, status: "playing" };
}

/** On the goal cell but not necessarily in the required orientation (for a "rotate" hint). */
export function onGoalCell(g: Game): boolean {
  return centroidKey(footprint(g.solid, g.pose)) === g.goalKey;
}
