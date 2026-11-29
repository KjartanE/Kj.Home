import { cellKey, seeded } from "./levels";
import { footprint, restOnFace, rollOverDownEdge } from "./lib/solid";
import type { RollState } from "./lib/solid";
import { SOLIDS } from "./lib/solids";
import type { Vec3 } from "./lib/vec3";

/**
 * Fill, grown from rhombux's triangular coverage game (`lib/trigame.ts`, kept with its tests): roll the triangular
 * bipyramid over every triangle of the board as many times as it asks, then onto the goal. Here the boards are shapes
 * with a perfect route hidden in them, not the route itself, and a tile can ask for two or three visits.
 */

type XZ = readonly [number, number];

/** Fill's piece: the triangular bipyramid, whose six faces are all the grid's triangle. */
export const PIECE = SOLIDS.bipyramid;

/** What a level asks: every tile once (plain); some tiles twice; some twice and some three times. */
export type Rules = "plain" | "twice" | "thrice";
export const RULES: readonly Rules[] = ["plain", "twice", "thrice"];

/** The levels take turns: 1 plain, 2 twice, 3 thrice, 4 plain again and larger. */
export const rulesOf = (seed: number): Rules => RULES[(Math.max(1, seed) - 1) % RULES.length];

/** The most visits a tile asks for. */
export const MOST_VISITS = 3;

export interface FillTile {
  readonly key: string;
  readonly corners: readonly XZ[];
  /** Visits a perfect clear makes: 1, 2 or 3. */
  readonly need: number;
}

export interface FillLevel {
  readonly seed: number;
  readonly rules: Rules;
  readonly tiles: ReadonlyMap<string, FillTile>;
  /** Each tile's neighbours on the board. */
  readonly neighbours: ReadonlyMap<string, readonly string[]>;
  /** Which way each triangle points, 0 or 1: neighbours always point the other way. */
  readonly kinds: ReadonlyMap<string, number>;
  readonly start: RollState;
  readonly goal: string;
  /** A perfect clear, buried: the tiles it visits, the start first, and the down face's edge rolled over at each move. */
  readonly route: readonly string[];
  readonly solution: readonly number[];
}

export interface FillState {
  readonly pose: RollState;
  /** The tile it rests on. */
  readonly at: string;
  readonly visits: ReadonlyMap<string, number>;
}

export interface FillGame {
  readonly level: FillLevel;
  readonly state: FillState;
  /** Every state before this one, oldest first, for undo. */
  readonly history: readonly FillState[];
  readonly status: "playing" | "complete";
  /** How it ended, as rhombux grades it: every tile as often as asked and no more; at least as often; or tiles left. */
  readonly tier: "perfect" | "full" | "partial" | null;
}

type Pivot = { point: Vec3; axis: Vec3; angle: number };

export interface FillMove {
  readonly edge: number;
  readonly key: string;
  readonly pose: RollState;
  readonly pivot: Pivot;
}

const keyOf = (pose: RollState) => cellKey(footprint(PIECE, pose));

/* ---------------- playing ---------------- */

export function openFill(level: FillLevel): FillGame {
  const at = keyOf(level.start);
  return {
    level,
    state: { pose: level.start, at, visits: new Map([[at, 1]]) },
    history: [],
    status: "playing",
    tier: null
  };
}

/** The rolls the piece can make: onto any tile of the board beside it. */
export function fillMoves(game: FillGame): FillMove[] {
  if (game.status !== "playing") return [];
  const moves: FillMove[] = [];
  for (let edge = 0; edge < 3; edge++) {
    const rolled = rollOverDownEdge(PIECE, game.state.pose, edge);
    if (!rolled) continue;
    const key = keyOf(rolled.state);
    if (game.level.tiles.has(key)) moves.push({ edge, key, pose: rolled.state, pivot: rolled.pivot });
  }
  return moves;
}

function tierOf(level: FillLevel, state: FillState): "perfect" | "full" | "partial" {
  let met = true;
  let exact = true;
  for (const tile of level.tiles.values()) {
    const visits = state.visits.get(tile.key) ?? 0;
    if (visits < tile.need) met = false;
    if (visits !== tile.need) exact = false;
  }
  return met ? (exact ? "perfect" : "full") : "partial";
}

/** The game after `move`: the tile it lands on visited once more. Onto the goal, it ends. */
export function playFill(game: FillGame, move: FillMove): FillGame {
  const { level, state } = game;
  const visits = new Map(state.visits);
  visits.set(move.key, (visits.get(move.key) ?? 0) + 1);
  const next: FillState = { pose: move.pose, at: move.key, visits };
  const done = move.key === level.goal;
  return {
    level,
    state: next,
    history: [...game.history, state],
    status: done ? "complete" : "playing",
    tier: done ? tierOf(level, next) : null
  };
}

export function undoFill(game: FillGame): FillGame | null {
  if (!game.history.length) return null;
  return {
    level: game.level,
    state: game.history[game.history.length - 1],
    history: game.history.slice(0, -1),
    status: "playing",
    tier: null
  };
}

export function coverOf(game: FillGame): { covered: number; tiles: number } {
  let covered = 0;
  for (const tile of game.level.tiles.values()) if ((game.state.visits.get(tile.key) ?? 0) >= tile.need) covered++;
  return { covered, tiles: game.level.tiles.size };
}

/* ---------------- whether a perfect clear is still on ---------------- */

/** Whether a perfect clear can still be made from here (null: too many ways to tell in time), and its next move. */
export interface Verdict {
  readonly possible: boolean | null;
  readonly next: FillMove | null;
}

/** How many positions the search looks at, all tries together, before it gives up saying. */
const SEARCH = 40000;

/**
 * Looks for a perfect clear from where the game stands: every tile visited exactly as often as it asks, the goal last.
 * Still on the level's buried route, the rest of the route is one. Off it, a search, tile to tile, since any roll reaches
 * the neighbour across its edge whichever way up the piece is: depth first, fewest onward choices first, remembering
 * positions (where it stands, and what is still owed) already found hopeless, and cut off where the visits owed can no
 * longer be made:
 * - the triangles alternate pointing one way and the other along any route, so the visits owed on each kind must split
 *   evenly, the odd one out on the kind the next roll lands on;
 * - each visit owed to a tile needs a visit of a neighbour just before it and another just after (none after the
 *   goal's): a tile owed k needs k visits owed among its neighbours to come from, where it stands counting once more,
 *   and k to go on to;
 * - the tiles owed visits must still hang together.
 * Searches like this sometimes wander for a long time down one wrong turn; a first try in order, then short ones with
 * ties broken at random, find most answers the long way wouldn't.
 */
export function perfectFrom(game: FillGame, budget = SEARCH): Verdict {
  if (game.status === "complete") return { possible: game.tier === "perfect", next: null };
  const { level, state } = game;
  const trail = [...game.history.map((past) => past.at), state.at];
  if (trail.length < level.route.length && trail.every((key, n) => key === level.route[n])) {
    const next = level.route[trail.length];
    return { possible: true, next: fillMoves(game).find((move) => move.key === next) ?? null };
  }
  const keys = [...level.tiles.keys()];
  const index = new Map(keys.map((key, n) => [key, n]));
  const left = new Int8Array(keys.length);
  let owed = 0;
  for (const tile of level.tiles.values()) {
    const visits = state.visits.get(tile.key) ?? 0;
    if (visits > tile.need) return { possible: false, next: null };
    left[index.get(tile.key) as number] = tile.need - visits;
    owed += tile.need - visits;
  }
  const near = keys.map((key) => (level.neighbours.get(key) ?? []).map((next) => index.get(next) as number));
  const kind = keys.map((key) => level.kinds.get(key) ?? 0);
  const goal = index.get(level.goal) as number;

  const viable = (at: number): boolean => {
    // Owed visits by kind: the rolls from here land on the other kind first, then alternate.
    let other = 0;
    for (let n = 0; n < keys.length; n++) if (left[n] && kind[n] !== kind[at]) other += left[n];
    if (other !== Math.ceil(owed / 2)) return false;
    if (kind[goal] !== (owed % 2 === 1 ? 1 - kind[at] : kind[at])) return false;
    let reached = 0;
    let tiles = 0;
    for (let n = 0; n < keys.length; n++) {
      if (!left[n]) continue;
      tiles++;
      let around = 0;
      let besideHere = 0;
      for (const next of near[n]) {
        around += left[next];
        if (next === at) besideHere = 1;
      }
      if (around + besideHere < left[n] || (n !== goal && around < left[n])) return false;
    }
    const seen = new Uint8Array(keys.length);
    const stack: number[] = [];
    for (const next of near[at])
      if (left[next] && !seen[next]) {
        seen[next] = 1;
        stack.push(next);
        reached++;
      }
    while (stack.length) {
      const n = stack.pop() as number;
      for (const next of near[n])
        if (left[next] && !seen[next]) {
          seen[next] = 1;
          stack.push(next);
          reached++;
        }
    }
    return reached === tiles;
  };

  /** One try: true or false if it settles it, null if it runs out of `allowance` positions first. */
  const attempt = (allowance: number, shuffle: (() => number) | null): { found: number } | false | null => {
    const hopeless = new Set<string>();
    let nodes = 0;
    let outOfTime = false;
    /** The tiles a perfect clear may roll onto from `at`: one still owed a visit, the goal only last. */
    const steps = (at: number): number[] =>
      near[at]
        .filter((next) => left[next] > 0 && (next !== goal || owed === 1))
        .map((next) => ({ next, onward: near[next].filter((n) => left[n]).length + (shuffle ? shuffle() * 0.99 : 0) }))
        .sort((a, b) => a.onward - b.onward)
        .map(({ next }) => next);
    const search = (at: number): boolean => {
      if (owed === 0) return at === goal;
      if (++nodes > allowance) {
        outOfTime = true;
        return false;
      }
      const position = `${at}|${left.join("")}`;
      if (hopeless.has(position) || !viable(at)) return false;
      for (const next of steps(at)) {
        left[next]--;
        owed--;
        const found = next === goal ? owed === 0 : search(next);
        left[next]++;
        owed++;
        if (found) return true;
        if (outOfTime) return false;
      }
      hopeless.add(position);
      return false;
    };
    for (const next of steps(index.get(state.at) as number)) {
      left[next]--;
      owed--;
      const found = next === goal ? owed === 0 : search(next);
      left[next]++;
      owed++;
      if (found) return { found: next };
      if (outOfTime) return null;
    }
    return false;
  };

  for (let tries = 0, spent = 0; spent < budget; tries++) {
    const allowance = tries === 0 ? budget / 4 : budget / 16;
    const result = attempt(allowance, tries === 0 ? null : seeded(tries));
    spent += allowance;
    if (result === false) return { possible: false, next: null };
    if (result)
      return { possible: true, next: fillMoves(game).find((move) => move.key === keys[result.found]) ?? null };
  }
  return { possible: null, next: null };
}

/* ---------------- making levels ---------------- */

interface Place {
  corners: XZ[];
  pose: RollState;
  /** Its three neighbours, whether or not they are on the board. */
  next: string[];
  /** Rolls from the start: even or odd as the triangle points one way or the other. */
  depth: number;
}

/** The grid's triangles within `reach` rolls of the start, each with a way the piece can rest on it. */
function gridAround(start: RollState, reach: number): Map<string, Place> {
  const places = new Map<string, Place>([
    [keyOf(start), { corners: footprint(PIECE, start).map(([x, z]) => [x, z] as XZ), pose: start, next: [], depth: 0 }]
  ]);
  const queue = [keyOf(start)];
  for (let head = 0; head < queue.length; head++) {
    const place = places.get(queue[head]) as Place;
    const at = place.depth;
    for (let edge = 0; edge < 3; edge++) {
      const rolled = rollOverDownEdge(PIECE, place.pose, edge);
      if (!rolled) continue;
      const key = keyOf(rolled.state);
      place.next.push(key);
      if (places.has(key) || at >= reach) continue;
      places.set(key, {
        corners: footprint(PIECE, rolled.state).map(([x, z]) => [x, z] as XZ),
        pose: rolled.state,
        next: [],
        depth: at + 1
      });
      queue.push(key);
    }
  }
  return places;
}

function middleOf(corners: readonly XZ[]): XZ {
  return [(corners[0][0] + corners[1][0] + corners[2][0]) / 3, (corners[0][1] + corners[1][1] + corners[2][1]) / 3];
}

/**
 * A board and a route over it at once: a walk from the start that never crosses itself, each step weighted towards
 * triangles touching more of what it has laid (`hug`), so it curls up into a shape rather than running off as a ribbon,
 * and, for a long board, along one way. The grid's triangles have three neighbours each, so a shape grown first rarely
 * has a route over every tile; one grown as a route always does. Null if the walk boxes itself in too soon.
 */
function curlingWalk(
  rand: () => number,
  grid: Map<string, Place>,
  start: string,
  size: number,
  hug: number,
  pull: number
): string[] | null {
  const path = [start];
  const used = new Set([start]);
  const angle = rand() * Math.PI * 2;
  const [sx, sz] = middleOf((grid.get(start) as Place).corners);
  const free = (key: string) => (grid.get(key)?.next ?? []).filter((next) => grid.has(next) && !used.has(next));
  while (path.length < size) {
    const at = path[path.length - 1];
    const options = free(at).map((key) => {
      const touching = (grid.get(key)?.next ?? []).filter((next) => used.has(next) && next !== at).length;
      const [x, z] = middleOf((grid.get(key) as Place).corners);
      const along = (x - sx) * Math.cos(angle) + (z - sz) * Math.sin(angle);
      // A step into a pocket with no way on ends the walk: only ever the last step.
      const stuck = free(key).length === 0 && path.length + 1 < size ? 1e-6 : 1;
      return { key, weight: (1 + touching) ** hug * Math.exp(pull * along) * stuck };
    });
    if (!options.length) return null;
    let roll = rand() * options.reduce((sum, { weight }) => sum + weight, 0);
    const chosen = options.find(({ weight }) => (roll -= weight) <= 0) ?? options[options.length - 1];
    path.push(chosen.key);
    used.add(chosen.key);
  }
  return path;
}

/**
 * Detours along the route that make tiles ask for more visits: from a tile of the route, out to a tile beside it and
 * back, which visits both once more. The tile beside can be on the board already (a step back and forth) or new, at its
 * edge (a spur). Never onto the goal, which is reached once, last; never past `most` visits. On `thrice`, some detours
 * start from tiles already asked twice, so some ask three times.
 */
function detour(rand: () => number, grid: Map<string, Place>, path: readonly string[], rules: Rules): string[] | null {
  const walk = [...path];
  const goal = walk[walk.length - 1];
  const most = rules === "thrice" ? 3 : 2;
  const count = new Map<string, number>(path.map((key) => [key, 1]));
  const wanted = Math.max(2, Math.round(path.length / (rules === "thrice" ? 4 : 6)));
  let made = 0;
  for (let attempt = 0; attempt < wanted * 30 && made < wanted; attempt++) {
    // On thrice, now and then from a tile already asked twice.
    const twice = walk.filter((key, n) => n < walk.length - 1 && count.get(key) === 2);
    const from =
      rules === "thrice" && twice.length && rand() < 0.4
        ? walk.indexOf(twice[Math.floor(rand() * twice.length)])
        : Math.floor(rand() * (walk.length - 1));
    const at = walk[from];
    if ((count.get(at) ?? 0) >= most) continue;
    const beside = (grid.get(at)?.next ?? []).filter(
      (key) => grid.has(key) && key !== goal && (count.get(key) ?? 0) < most
    );
    if (!beside.length) continue;
    // From a tile already asked twice, out to one asked once, so thrice levels mix twos and threes.
    const ones = beside.filter((key) => (count.get(key) ?? 0) <= 1);
    const pool = count.get(at) === 2 && ones.length ? ones : beside;
    const to = pool[Math.floor(rand() * pool.length)];
    // New tiles grow the board out at the edges; keep most detours on it.
    if (!count.has(to) && rand() < 0.65) continue;
    walk.splice(from + 1, 0, to, at);
    count.set(at, (count.get(at) ?? 0) + 1);
    count.set(to, (count.get(to) ?? 0) + 1);
    made++;
  }
  const counts = [...count.values()];
  if (!made || (rules === "thrice" && !(counts.includes(3) && counts.includes(2)))) return null;
  return walk;
}

/** The rolls along `walk` from `start`, or null if a step isn't a roll. */
function rollsAlong(start: RollState, walk: readonly string[]): number[] | null {
  let pose = start;
  const edges: number[] = [];
  for (const key of walk.slice(1)) {
    let found = -1;
    for (let edge = 0; edge < 3 && found < 0; edge++) {
      const rolled = rollOverDownEdge(PIECE, pose, edge);
      if (rolled && keyOf(rolled.state) === key) {
        found = edge;
        pose = rolled.state;
      }
    }
    if (found < 0) return null;
    edges.push(found);
  }
  return edges;
}

/** How many triangles Fill's level `seed` starts from: 12 at first, growing to 48. */
export const fillSize = (seed: number) => Math.min(48, 12 + Math.floor(seed * 0.7));

/**
 * Fill's level `seed`: a route curled up from a random start, which is the board; for twice and thrice, detours along it
 * that make some tiles ask for more visits. Following the route, detours and all, is always a perfect clear, and its end
 * is the goal.
 */
export function fillLevel(seed: number): FillLevel {
  const rand = seeded(seed * 6151 + 29);
  const rules = rulesOf(seed);
  for (let attempt = 0; attempt < 40; attempt++) {
    const size = Math.max(8, fillSize(seed) - Math.floor(attempt / 8) * 2);
    const level = tryFill(rand, seed, rules, size);
    if (level) return level;
  }
  throw new Error(`no Fill level ${seed}`);
}

function tryFill(rand: () => number, seed: number, rules: Rules, size: number): FillLevel | null {
  const start = restOnFace(PIECE, Math.floor(rand() * PIECE.faces.length));
  const grid = gridAround(start, Math.ceil(Math.sqrt(size) * 3) + 4);
  // How tightly it curls, and whether it leans one way: tight blobs, looser ones, and long ones.
  const [hug, pull] = [
    [5, 0],
    [3.5, 0],
    [4, 0.3]
  ][Math.floor(rand() * 3)];
  const path = curlingWalk(rand, grid, keyOf(start), size, hug, pull);
  if (!path) return null;
  // A shape, not a ribbon: enough of its tiles touch three others (a ribbon's touch only the two either side).
  const laid = new Set(path);
  const roomy = path.filter((key) => (grid.get(key)?.next ?? []).every((next) => laid.has(next))).length;
  if (roomy < path.length * 0.25) return null;

  const walk = rules === "plain" ? path : detour(rand, grid, path, rules);
  if (!walk) return null;
  const solution = rollsAlong(start, walk);
  if (!solution) return null;

  const need = new Map<string, number>();
  for (const key of walk) need.set(key, (need.get(key) ?? 0) + 1);
  const tiles = new Map<string, FillTile>();
  for (const [key, visits] of need) tiles.set(key, { key, corners: (grid.get(key) as Place).corners, need: visits });
  const neighbours = new Map<string, string[]>();
  for (const key of need.keys())
    neighbours.set(
      key,
      (grid.get(key)?.next ?? []).filter((next) => need.has(next))
    );
  const kinds = new Map([...need.keys()].map((key) => [key, (grid.get(key) as Place).depth % 2]));
  return { seed, rules, tiles, neighbours, kinds, start, goal: walk[walk.length - 1], route: walk, solution };
}
