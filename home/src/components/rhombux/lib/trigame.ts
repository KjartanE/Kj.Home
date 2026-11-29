/**
 * The zen coverage game, played by rolling the triangular bipyramid across a triangular
 * grid (its equilateral faces tile the grid exactly, so the board IS regular and the
 * rolling is geometrically honest). You may roll freely (revisits allowed — no walls), and
 * reaching the goal finishes with one of THREE tiers: PERFECT (covered all, no tile
 * repeated), FULL (covered all, but some tile repeated), PARTIAL (didn't cover all). No
 * fail state — you can never get stuck (you can always roll back). Orientation never gates
 * a move, keeping it calm (zen, ADR-0009).
 *
 * Tiles are identified by the footprint centroid (the bipyramid's resting triangle), and
 * levels are generated solve-then-bury: roll a self-avoiding (Warnsdorff) walk and take the
 * visited tiles as the board, guaranteeing the walk itself is a full-clear solution.
 */
import { footprint, restOnFace, rollOverDownEdge, type RollState, type Solid } from "./solid";
import { SOLIDS } from "./solids";

const PIECE: Solid = SOLIDS.bipyramid;

export type TileKey = string;
export type XZ = readonly [number, number];

function centroidKey(corners: readonly XZ[]): TileKey {
  let x = 0;
  let z = 0;
  for (const c of corners) {
    x += c[0];
    z += c[1];
  }
  const n = corners.length;
  return `${Math.round((x / n) * 1000)},${Math.round((z / n) * 1000)}`;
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

export interface TriLevel {
  board: { key: TileKey; corners: XZ[] }[];
  startPose: RollState;
  goalKey: TileKey;
  /** The buried solution: the down-face edge index rolled at each step. */
  solutionEdges: number[];
}

/** Roll a Warnsdorff self-avoiding walk; the visited triangles become the board. */
export function generateTriLevel(seed: number, target = 22): TriLevel {
  const solid: Solid = PIECE;
  const rand = makeRng(seed);
  let pose = restOnFace(solid, 0);
  const startPose = pose;
  const visited = new Set<TileKey>();
  const board: { key: TileKey; corners: XZ[] }[] = [];
  const solutionEdges: number[] = [];

  const record = (p: RollState): TileKey => {
    const corners = footprint(solid, p);
    const key = centroidKey(corners);
    if (!visited.has(key)) {
      visited.add(key);
      board.push({ key, corners });
    }
    return key;
  };

  let goalKey = record(pose);

  for (let step = 0; step < target - 1; step++) {
    const face = solid.faces[pose.down];
    const cand: { edge: number; pose: RollState; key: TileKey; onward: number }[] = [];
    for (let e = 0; e < face.length; e++) {
      const r = rollOverDownEdge(solid, pose, e);
      if (!r) continue;
      const key = centroidKey(footprint(solid, r.state));
      if (visited.has(key)) continue;
      // Warnsdorff heuristic: count this candidate's onward unvisited neighbours.
      let onward = 0;
      const f2 = solid.faces[r.state.down];
      for (let e2 = 0; e2 < f2.length; e2++) {
        const r2 = rollOverDownEdge(solid, r.state, e2);
        if (!r2) continue;
        const k2 = centroidKey(footprint(solid, r2.state));
        if (k2 !== key && !visited.has(k2)) onward++;
      }
      cand.push({ edge: e, pose: r.state, key, onward });
    }
    if (cand.length === 0) break;
    const minOnward = Math.min(...cand.map((c) => c.onward));
    const best = cand.filter((c) => c.onward === minOnward);
    const chosen = best[Math.floor(rand() * best.length)];
    solutionEdges.push(chosen.edge);
    pose = chosen.pose;
    goalKey = record(pose);
  }

  return { board, startPose, goalKey, solutionEdges };
}

export interface TriGame {
  readonly solid: Solid;
  readonly pose: RollState;
  readonly board: ReadonlySet<TileKey>;
  readonly corners: ReadonlyMap<TileKey, XZ[]>;
  /** Distinct tiles visited so far. */
  readonly filled: ReadonlySet<TileKey>;
  readonly history: readonly RollState[];
  readonly goalKey: TileKey;
  /** True once any tile has been entered more than once. */
  readonly repeated: boolean;
  readonly status: "playing" | "complete";
  readonly tier: "perfect" | "full" | "partial" | null;
}

export function initTriGame(level: TriLevel): TriGame {
  const corners = new Map(level.board.map((t) => [t.key, t.corners]));
  const board = new Set(level.board.map((t) => t.key));
  const startKey = centroidKey(footprint(PIECE, level.startPose));
  return {
    solid: PIECE,
    pose: level.startPose,
    board,
    corners,
    filled: new Set([startKey]),
    history: [level.startPose],
    goalKey: level.goalKey,
    repeated: false,
    status: "playing",
    tier: null
  };
}

export interface Move {
  edge: number;
  key: TileKey;
  pose: RollState;
  pivot: { point: readonly [number, number, number]; axis: readonly [number, number, number]; angle: number };
}

/** Rolls onto any board tile (≤3 of them) — revisits allowed, no walls. */
export function legalMoves(g: TriGame): Move[] {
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

export function applyMove(g: TriGame, edge: number): TriGame {
  const m = legalMoves(g).find((x) => x.edge === edge);
  if (!m) return g;
  const repeated = g.repeated || g.filled.has(m.key); // re-entering a visited tile
  const filled = new Set(g.filled);
  filled.add(m.key);
  const history = [...g.history, m.pose];
  let status = g.status;
  let tier = g.tier;
  if (m.key === g.goalKey) {
    status = "complete";
    tier = filled.size === g.board.size ? (repeated ? "full" : "perfect") : "partial";
  }
  return { ...g, pose: m.pose, filled, history, status, tier, repeated };
}

export function undo(g: TriGame): TriGame {
  if (g.history.length <= 1) return g;
  const history = g.history.slice(0, -1);
  const pose = history[history.length - 1];
  const filled = new Set(history.map((p) => centroidKey(footprint(g.solid, p))));
  const repeated = history.length > filled.size; // a tile appears more than once
  return { ...g, pose, history, filled, repeated, status: "playing", tier: null };
}

export function coverage(g: TriGame): number {
  return g.filled.size / g.board.size;
}

export function isStuck(g: TriGame): boolean {
  return g.status === "playing" && legalMoves(g).length === 0;
}
