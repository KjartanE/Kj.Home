/*
 * The Penrose tiling as an L-system: five seeds around the origin, rewritten once per generation.
 * In the program, `F` draws one step forward, `+` and `-` turn by 36°, a digit repeats the next
 * turn, and `[` and `]` save and restore the pen.
 */
const AXIOM = "[X]++[X]++[X]++[X]++[X]";
const RULES = new Map([
  ["W", "YF++ZF4-XF[-YF4-WF]++"],
  ["X", "+YF--ZF[3-WF--XF]+"],
  ["Y", "-WF++XF[+++YF++ZF]-"],
  ["Z", "--YF++++WF[+ZF++++XF]--XF"]
]);
const TURN = (36 * Math.PI) / 180;
const PHI = (1 + Math.sqrt(5)) / 2;

/**
 * The step before any rewrite, in world units. Each generation divides it by the golden ratio, the Penrose
 * tiling's own deflation, so every generation covers the same patch and keeps all of the last one's vertices.
 */
export const START_STEP = 100;

/** The square the drawing is framed in, in world units: the whole patch (it reaches 1.125 × START_STEP from the centre) with room around it. */
export const FRAME = 2.5 * START_STEP;

/** One generation of the tiling: its edges in the order the pen first draws them. The pen retraces many edges; each is kept once. */
export interface Generation {
  /** Each edge's two ends, as x, y, z for each end. */
  positions: Float32Array;
  edges: number;
  /** Every edge's length. */
  step: number;
}

/** Generations 1 to n, as the pen grows them one after another. */
export interface Growth {
  generations: Generation[];
  /**
   * How far the pen has travelled when each generation begins, then where the last one ends: n + 1 distances. Between
   * generations the pen rests, so a generation begins that much travel after the one before it ends.
   */
  starts: number[];
}

/** Where the pen is in a growth. */
export interface Pen {
  /** Edges fully drawn, across every generation so far. */
  edges: number;
  /** The generation it is drawing, from 1; the last once it has finished. */
  generation: number;
  /** How far along the next edge it is, from 0 to 1: 0 while it rests. */
  partial: number;
  /** How far it has travelled since the generation it is drawing began, in world units, rests and all. */
  into: number;
}

const programs = [AXIOM];
const cache = new Map<number, Generation>();

/** The program after `n` rewrites. Each rewrite drops the old `F`s. */
function program(n: number): string {
  while (programs.length <= n) {
    let next = "";
    for (const symbol of programs[programs.length - 1]) {
      const rule = RULES.get(symbol);
      if (rule) next += rule;
      else if (symbol !== "F") next += symbol;
    }
    programs.push(next);
  }
  return programs[n];
}

/** Every edge runs at a multiple of the turn, so it leaves a vertex in one of ten directions. */
const DIRECTIONS = 10;
const COS = Array.from({ length: DIRECTIONS }, (_, direction) => Math.cos(direction * TURN));
const SIN = Array.from({ length: DIRECTIONS }, (_, direction) => Math.sin(direction * TURN));

/** A vertex's name, the same whichever edge reaches it: its position to the nearest thousandth, as one number. */
function vertexKey(x: number, y: number): number {
  return (Math.round(x * 1000) + 2 ** 20) * 2 ** 21 + (Math.round(y * 1000) + 2 ** 20);
}

/** Generation `n` (1 or more), the pen starting at the origin facing +x. */
export function generation(n: number): Generation {
  const cached = cache.get(n);
  if (cached) return cached;

  const step = START_STEP / PHI ** n;
  const positions: number[] = [];
  // Each vertex is numbered as the pen first reaches it, so an edge's name is its two ends' numbers, lower first.
  const vertices = new Map<number, number>();
  const numberOf = (x: number, y: number) => {
    const key = vertexKey(x, y);
    let id = vertices.get(key);
    if (id === undefined) {
      id = vertices.size;
      vertices.set(key, id);
    }
    return id;
  };
  const drawn = new Set<number>();
  const stack: { x: number; y: number; direction: number; at: number }[] = [];

  let x = 0;
  let y = 0;
  let at = numberOf(0, 0);
  /** Which way the pen faces, in turns anticlockwise from +x. */
  let direction = 0;
  let repeats = 1;

  for (const symbol of program(n)) {
    if (symbol === "F") {
      const nx = x + step * COS[direction];
      const ny = y + step * SIN[direction];
      const to = numberOf(nx, ny);
      const key = Math.min(at, to) * 2 ** 21 + Math.max(at, to);
      if (!drawn.has(key)) {
        drawn.add(key);
        positions.push(x, y, 0, nx, ny, 0);
      }
      x = nx;
      y = ny;
      at = to;
      repeats = 1;
    } else if (symbol === "+") {
      direction = (direction + repeats) % DIRECTIONS;
      repeats = 1;
    } else if (symbol === "-") {
      direction = (direction - repeats + DIRECTIONS * 10) % DIRECTIONS;
      repeats = 1;
    } else if (symbol === "[") {
      stack.push({ x, y, direction, at });
    } else if (symbol === "]") {
      const saved = stack.pop();
      if (saved) ({ x, y, direction, at } = saved);
    } else if (symbol >= "0" && symbol <= "9") {
      repeats = Number(symbol);
    }
  }

  const result = { positions: new Float32Array(positions), edges: positions.length / 6, step };
  cache.set(n, result);
  return result;
}

/**
 * Generations 1 to `n` laid end to end: the pen draws each generation's edges at one speed, rests for `rest` world
 * units of travel, then starts the next. It doesn't rest after the last.
 */
export function grow(n: number, rest = 0): Growth {
  const generations: Generation[] = [];
  const starts = [0];
  for (let index = 1; index <= n; index++) {
    const next = generation(index);
    generations.push(next);
    const end = starts[starts.length - 1] + next.edges * next.step;
    starts.push(index < n ? end + rest : end);
  }
  return { generations, starts };
}

/** Where `growth` ends: every edge of its last generation down. */
export function endOf({ generations, starts }: Growth): number {
  return starts[generations.length];
}

/** Where the pen is once it has travelled `distance` world units through `growth`. */
export function penAt({ generations, starts }: Growth, distance: number): Pen {
  let before = 0;
  for (let index = 0; index < generations.length; index++) {
    const { edges, step } = generations[index];
    if (distance < starts[index + 1]) {
      const into = Math.max(0, distance - starts[index]);
      const along = into / step;
      const down = Math.min(edges, Math.floor(along));
      return { edges: before + down, generation: index + 1, partial: down < edges ? along - down : 0, into };
    }
    before += edges;
  }
  const last = generations.length - 1;
  return { edges: before, generation: generations.length, partial: 0, into: Math.max(0, distance - starts[last]) };
}

/**
 * Where the pen goes when the growth it is drawing becomes `next` (`previous` is null the first time). The first time,
 * to the end, so the drawing opens finished. A finished drawing that grows on starts the first new generation at once,
 * without the rest before it. Otherwise the pen stays where it was, as far as `next` goes.
 */
export function distanceAfter(previous: Growth | null, distance: number, next: Growth): number {
  if (!previous) return endOf(next);
  const grown = previous.generations.length;
  if (distance >= endOf(previous) && next.generations.length > grown) return next.starts[grown];
  return Math.min(distance, endOf(next));
}

/** The rhombs of one generation, found from its edges: every face inside the patch is a whole thick or thin rhomb. */
export interface Tiles {
  count: number;
  /** Each rhomb's corners, anticlockwise: x, y for each of four. */
  corners: Float32Array;
  /** Each rhomb's centre, as x, y. */
  centres: Float32Array;
  /** 1 for a thick rhomb (72° and 108°), 0 for a thin one (36° and 144°). */
  thick: Uint8Array;
  /** The last of each rhomb's edges in the pen's order, as an index into its generation: once that is down, the rhomb is closed. */
  closedAt: Uint32Array;
  /** Each edge's rhombs, two to an edge: the second is -1 for an edge on the patch's rim. */
  edgeTiles: Int32Array;
  /**
   * Each rhomb's parents, two to a rhomb: the rhombs of the generation before whose area holds its centre (-1 where
   * there are fewer). Rhombs don't nest, so a centre often lies on the edge between two; at the rim it may lie in none.
   * Generation 1 has none.
   */
  parents: Int32Array;
}

/** How far outside a rhomb a point may lie and still count as on its edge, in world units. */
const ON_EDGE = 1e-3;

const tilesCache = new Map<number, Tiles>();

/** Which of the ten directions a step of (dx, dy) takes, counting anticlockwise from +x. */
function directionOf(dx: number, dy: number): number {
  return (Math.round(Math.atan2(dy, dx) / TURN) + DIRECTIONS) % DIRECTIONS;
}

/** Whether (x, y) lies inside the anticlockwise rhomb `tile` of `corners` (a `Tiles`' corners), or on its edge. */
export function holds(corners: Float32Array, tile: number, x: number, y: number): boolean {
  const at = tile * 8;
  for (let corner = 0; corner < 4; corner++) {
    const ax = corners[at + corner * 2];
    const ay = corners[at + corner * 2 + 1];
    const bx = corners[at + ((corner + 1) % 4) * 2];
    const by = corners[at + ((corner + 1) % 4) * 2 + 1];
    const cross = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    if (cross < -ON_EDGE * Math.hypot(bx - ax, by - ay)) return false;
  }
  return true;
}

/** The rhombs of generation `n` (1 or more), their edges' rhombs, and their parents in generation n - 1. */
export function tilesOf(n: number): Tiles {
  const cached = tilesCache.get(n);
  if (cached) return cached;

  const { positions, edges, step } = generation(n);

  // Every vertex once, with the vertex and edge it reaches in each of the ten directions (-1 for none).
  const ids = new Map<number, number>();
  const xs: number[] = [];
  const ys: number[] = [];
  const vertexAt = (x: number, y: number) => {
    const key = vertexKey(x, y);
    let id = ids.get(key);
    if (id === undefined) {
      id = xs.length;
      ids.set(key, id);
      xs.push(x);
      ys.push(y);
    }
    return id;
  };
  const ends = new Int32Array(edges * 2);
  for (let edge = 0; edge < edges; edge++) {
    ends[edge * 2] = vertexAt(positions[edge * 6], positions[edge * 6 + 1]);
    ends[edge * 2 + 1] = vertexAt(positions[edge * 6 + 3], positions[edge * 6 + 4]);
  }
  const halves = xs.length * DIRECTIONS;
  const towards = new Int32Array(halves).fill(-1);
  const along = new Int32Array(halves).fill(-1);
  for (let edge = 0; edge < edges; edge++) {
    const a = ends[edge * 2];
    const b = ends[edge * 2 + 1];
    const direction = directionOf(xs[b] - xs[a], ys[b] - ys[a]);
    towards[a * DIRECTIONS + direction] = b;
    along[a * DIRECTIONS + direction] = edge;
    towards[b * DIRECTIONS + ((direction + DIRECTIONS / 2) % DIRECTIONS)] = a;
    along[b * DIRECTIONS + ((direction + DIRECTIONS / 2) % DIRECTIONS)] = edge;
  }

  // Walk each face: from every edge, turn onto the next edge clockwise around its far end. Faces inside the patch go
  // round anticlockwise; the patch's outside goes round clockwise and is dropped.
  const walked = new Uint8Array(halves);
  const corners: number[] = [];
  const thick: number[] = [];
  const closedAt: number[] = [];
  const edgeTiles = new Int32Array(edges * 2).fill(-1);
  const face: number[] = [];
  const sides: number[] = [];
  for (let start = 0; start < halves; start++) {
    if (towards[start] < 0 || walked[start]) continue;
    face.length = 0;
    sides.length = 0;
    for (let half = start; !walked[half];) {
      walked[half] = 1;
      const to = towards[half];
      face.push(Math.floor(half / DIRECTIONS));
      sides.push(along[half]);
      const back = ((half % DIRECTIONS) + DIRECTIONS / 2) % DIRECTIONS;
      let turn = 1;
      while (towards[to * DIRECTIONS + ((back - turn + DIRECTIONS) % DIRECTIONS)] < 0) turn++;
      half = to * DIRECTIONS + ((back - turn + DIRECTIONS) % DIRECTIONS);
    }

    let area = 0;
    for (let corner = 0; corner < face.length; corner++) {
      const a = face[corner];
      const b = face[(corner + 1) % face.length];
      area += xs[a] * ys[b] - xs[b] * ys[a];
    }
    if (area <= 0 || face.length !== 4) continue;

    const tile = thick.length;
    for (const vertex of face) corners.push(xs[vertex], ys[vertex]);
    // The angle at the first corner: 72° or 108° in a thick rhomb, 36° or 144° in a thin one.
    const [a, b, , d] = face;
    const cos = ((xs[b] - xs[a]) * (xs[d] - xs[a]) + (ys[b] - ys[a]) * (ys[d] - ys[a])) / (step * step);
    thick.push(Math.abs(cos) < Math.cos((54 * Math.PI) / 180) ? 1 : 0);
    closedAt.push(Math.max(...sides));
    for (const side of sides) edgeTiles[side * 2 + (edgeTiles[side * 2] < 0 ? 0 : 1)] = tile;
  }

  const count = thick.length;
  const cornerArray = new Float32Array(corners);
  const centres = new Float32Array(count * 2);
  for (let tile = 0; tile < count; tile++) {
    for (let axis = 0; axis < 2; axis++) {
      let sum = 0;
      for (let corner = 0; corner < 4; corner++) sum += cornerArray[tile * 8 + corner * 2 + axis];
      centres[tile * 2 + axis] = sum / 4;
    }
  }

  const parents = new Int32Array(count * 2).fill(-1);
  if (n > 1) {
    // The coarser rhombs, filed by the cells of a grid their bounding boxes cover.
    const coarser = tilesOf(n - 1);
    const cell = generation(n - 1).step;
    const filed = new Map<number, number[]>();
    const cellKey = (cx: number, cy: number) => (cx + 1024) * 2048 + (cy + 1024);
    for (let tile = 0; tile < coarser.count; tile++) {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (let corner = 0; corner < 4; corner++) {
        const x = coarser.corners[tile * 8 + corner * 2];
        const y = coarser.corners[tile * 8 + corner * 2 + 1];
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
      // Widened by the tolerance, so a centre on the rhomb's edge finds it even across a cell's border.
      for (let cx = Math.floor((minX - ON_EDGE) / cell); cx <= Math.floor((maxX + ON_EDGE) / cell); cx++) {
        for (let cy = Math.floor((minY - ON_EDGE) / cell); cy <= Math.floor((maxY + ON_EDGE) / cell); cy++) {
          const key = cellKey(cx, cy);
          const list = filed.get(key);
          if (list) list.push(tile);
          else filed.set(key, [tile]);
        }
      }
    }
    for (let tile = 0; tile < count; tile++) {
      const x = centres[tile * 2];
      const y = centres[tile * 2 + 1];
      let found = 0;
      for (const candidate of filed.get(cellKey(Math.floor(x / cell), Math.floor(y / cell))) ?? []) {
        if (found < 2 && holds(coarser.corners, candidate, x, y)) parents[tile * 2 + found++] = candidate;
      }
    }
  }

  const tiles: Tiles = {
    count,
    corners: cornerArray,
    centres,
    thick: new Uint8Array(thick),
    closedAt: new Uint32Array(closedAt),
    edgeTiles,
    parents
  };
  tilesCache.set(n, tiles);
  return tiles;
}
