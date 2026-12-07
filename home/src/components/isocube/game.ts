/*
 * The snake on an isometric cube grid, as the pen plotter sketch played it (`esper-tiles/Pen_Plotter/ISO_Cube`):
 * cells are (c, r, z), column, row and height. The snake heads one way, one cell a step; w, a, s and d turn it through
 * all three axes by the source's own rotations. It stops (but doesn't die) against anything in its way, its own body
 * included; apples grow it by one, or now and then by two.
 */

export type Cell = readonly [number, number, number];
type Matrix = readonly [Cell, Cell, Cell];

/** Quarter turns: in the c–r plane (left, right), the c–z plane and the r–z plane (up, down), as the source has them. */
const CR: readonly [Matrix, Matrix] = [
  [
    [0, -1, 0],
    [1, 0, 0],
    [0, 0, 1]
  ],
  [
    [0, 1, 0],
    [-1, 0, 0],
    [0, 0, 1]
  ]
];
const CZ: readonly [Matrix, Matrix] = [
  [
    [0, 0, -1],
    [0, 1, 0],
    [1, 0, 0]
  ],
  [
    [0, 0, 1],
    [0, 1, 0],
    [-1, 0, 0]
  ]
];
const RZ: readonly [Matrix, Matrix] = [
  [
    [1, 0, 0],
    [0, 0, -1],
    [0, 1, 0]
  ],
  [
    [1, 0, 0],
    [0, 0, 1],
    [0, -1, 0]
  ]
];

function times(matrix: Matrix, v: Cell): Cell {
  // `+ 0` keeps -0 out, so headings compare equal however they were reached.
  return [
    matrix[0][0] * v[0] + matrix[0][1] * v[1] + matrix[0][2] * v[2] + 0,
    matrix[1][0] * v[0] + matrix[1][1] * v[1] + matrix[1][2] * v[2] + 0,
    matrix[2][0] * v[0] + matrix[2][1] * v[1] + matrix[2][2] * v[2] + 0
  ];
}

/** Which way the snake heads, and which way it headed before its last turn (vertical turns depend on it). */
export interface Heading {
  direction: Cell;
  last: Cell;
}

export type Steer = "w" | "a" | "s" | "d";

function turned(heading: Heading, matrix: Matrix): Heading {
  return { direction: times(matrix, heading.direction), last: heading.direction };
}

/** Pitching on from straight up or down: which way depends on the horizontal way it came from. */
function verticalUp(heading: Heading): Heading {
  const [lc, lr] = heading.last;
  if (Math.abs(lc) === 1) return turned(heading, lc === -1 ? CZ[0] : CZ[1]);
  if (Math.abs(lr) === 1) return turned(heading, lr === -1 ? RZ[0] : RZ[1]);
  return heading;
}

function verticalDown(heading: Heading): Heading {
  const [lc, lr] = heading.last;
  if (Math.abs(lc) === 1) return turned(heading, lc === -1 ? CZ[1] : CZ[0]);
  if (Math.abs(lr) === 1) return turned(heading, lr === -1 ? RZ[1] : RZ[0]);
  return heading;
}

function verticalLeft(heading: Heading): Heading {
  const up = heading.direction[2] === 1;
  const [lc, lr] = heading.last;
  if (Math.abs(lc) === 1) {
    if (up) return turned(heading, lc === 1 ? RZ[0] : RZ[1]);
    return turned(heading, lc === 1 ? RZ[1] : RZ[0]);
  }
  if (Math.abs(lr) === 1) {
    if (up) return turned(heading, lr === 1 ? CZ[1] : CZ[0]);
    return turned(heading, lr === 1 ? CZ[0] : CZ[1]);
  }
  return turned(heading, lc === 1 ? RZ[1] : RZ[0]);
}

function verticalRight(heading: Heading): Heading {
  const up = heading.direction[2] === 1;
  const [lc, lr] = heading.last;
  if (Math.abs(lc) === 1) return turned(heading, lc === 1 ? RZ[1] : RZ[0]);
  if (Math.abs(lr) === 1) {
    if (up) return turned(heading, lr === 1 ? CZ[0] : CZ[1]);
    return turned(heading, lr === 1 ? CZ[1] : CZ[0]);
  }
  return turned(heading, up ? RZ[0] : RZ[1]);
}

/** The heading after a press of w (up), s (down), a (left) or d (right), exactly as the source turns it. */
export function steer(heading: Heading, key: Steer): Heading {
  const [c, r, z] = heading.direction;
  switch (key) {
    case "w":
      if (Math.abs(c) === 1) return turned(heading, c === 1 ? CZ[0] : CZ[1]);
      if (Math.abs(r) === 1) return turned(heading, r === 1 ? RZ[0] : RZ[1]);
      return z === 1 ? verticalUp(heading) : verticalDown(heading);
    case "s":
      if (Math.abs(c) === 1) return turned(heading, c === 1 ? CZ[1] : CZ[0]);
      if (Math.abs(r) === 1) return turned(heading, r === 1 ? RZ[1] : RZ[0]);
      return z === 1 ? verticalDown(heading) : verticalUp(heading);
    case "a":
      return z === 0 ? turned(heading, CR[1]) : verticalLeft(heading);
    case "d":
      return z === 0 ? turned(heading, CR[0]) : verticalRight(heading);
  }
}

const STEERS: readonly Steer[] = ["w", "a", "s", "d"];

/**
 * A cell's place at a unit size, as the arena is drawn from `angle` (radians; 0 is the side it opens on): its (c, r)
 * turned that far about the arena's middle, then column to the right and down, row to the left and down, z up. A
 * positive quarter turn swings the near side left.
 */
export function iso([c, r, z]: Cell, angle = 0): [number, number] {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const turnedC = c * cos - r * sin;
  const turnedR = c * sin + r * cos;
  return [((turnedC - turnedR) * Math.sqrt(3)) / 2, (turnedC + turnedR) / 2 - z];
}

/**
 * The key that turns the snake to the way drawn nearest (dx, dy) on screen, as the arena is drawn from `angle`; or null
 * when that way is straight on or straight back, since it can't turn round. From a stop the six ways are drawn 60°
 * apart (`iso`), so each owns the swipes within 30° of it; mid-swing, the nearest as drawn at that moment.
 */
export function steerToward(heading: Heading, dx: number, dy: number, angle = 0): Steer | null {
  const length = Math.hypot(dx, dy);
  if (length === 0) return null;
  const along = (direction: Cell) => {
    const [x, y] = iso(direction, angle);
    return (x * dx + y * dy) / (Math.hypot(x, y) * length);
  };
  const [c, r, z] = heading.direction;
  let best: Steer | null = null;
  let bestAlong = Math.max(along(heading.direction), along([-c, -r, -z]));
  for (const way of STEERS) {
    const turn = along(steer(heading, way).direction);
    if (turn > bestAlong) {
      best = way;
      bestAlong = turn;
    }
  }
  return best;
}

/** A cell as one number, for sets: each coordinate within ±512. */
export function key([c, r, z]: Cell): number {
  return ((c + 512) * 1024 + (r + 512)) * 1024 + (z + 512);
}

/** What stands in the arena, by kind. */
export type Kind = "floor" | "line" | "column" | "wall";

/** The source's arena: a floor, a line across it, two columns and a wall at the back. */
export function arena(): { cell: Cell; kind: Kind }[] {
  const cells: { cell: Cell; kind: Kind }[] = [];
  const seen = new Set<number>();
  const add = (cell: Cell, kind: Kind) => {
    if (seen.has(key(cell))) return;
    seen.add(key(cell));
    cells.push({ cell, kind });
  };
  for (let c = -5; c <= 5; c++) add([c, 3, 0], "line");
  for (let r = -5; r <= 5; r++) for (let c = -5; c <= 5; c++) add([c, r, -1], "floor");
  for (let z = 0; z < 8; z++) add([-5, -5, z], "column");
  for (let z = 0; z < 8; z++) add([-5, 5, z], "column");
  for (let c = -5; c <= 5; c++) for (let z = 0; z < 6; z++) add([c, -6, z], "wall");
  return cells;
}

export interface Apple {
  cell: Cell;
  /** How much eating it grows the snake: 1, or 2 one time in five. */
  growth: 1 | 2;
}

export interface Game {
  /** The snake's cells, head first. */
  snake: Cell[];
  /** How long it may grow before its tail follows it. */
  length: number;
  heading: Heading;
  apples: Apple[];
  eaten: number;
}

/** How many apples lie in the arena at once, and where they may fall. */
const APPLES = 3;
const APPLE_SPACE = { c: [-5, 5], r: [-5, 5], z: [0, 5] } as const;

function between(random: () => number, [low, high]: readonly [number, number]): number {
  return low + Math.floor(random() * (high - low + 1));
}

/** Adds apples where nothing is until there are three (fifty tries each, as the source gave up after). */
function withApples(game: Game, taken: Set<number>, random: () => number): Game {
  const apples = [...game.apples];
  const occupied = new Set([...taken, ...game.snake.map(key), ...apples.map((apple) => key(apple.cell))]);
  while (apples.length < APPLES) {
    let placed = false;
    for (let attempt = 0; attempt < 50 && !placed; attempt++) {
      const cell: Cell = [
        between(random, APPLE_SPACE.c),
        between(random, APPLE_SPACE.r),
        between(random, APPLE_SPACE.z)
      ];
      if (occupied.has(key(cell))) continue;
      occupied.add(key(cell));
      apples.push({ cell, growth: random() < 0.2 ? 2 : 1 });
      placed = true;
    }
    if (!placed) break;
  }
  return { ...game, apples };
}

/** A new game: the snake three long from the origin, heading along -c, and three apples about. */
export function newGame(taken: Set<number>, random: () => number): Game {
  return withApples(
    { snake: [[0, 0, 0]], length: 3, heading: { direction: [-1, 0, 0], last: [-1, 0, 0] }, apples: [], eaten: 0 },
    taken,
    random
  );
}

/**
 * One step: the snake moves a cell on, unless something stands there (an apple doesn't), eats any apple it reaches,
 * and grows by it from the next step. `moved` is false when it was blocked.
 */
export function step(game: Game, taken: Set<number>, random: () => number): { game: Game; moved: boolean } {
  const [hc, hr, hz] = game.snake[0];
  const [dc, dr, dz] = game.heading.direction;
  const next: Cell = [hc + dc, hr + dr, hz + dz];
  const nextKey = key(next);
  const apple = game.apples.find((candidate) => key(candidate.cell) === nextKey);
  const blocked = taken.has(nextKey) || game.snake.some((cell) => key(cell) === nextKey);
  if (blocked && !apple) return { game, moved: false };

  let snake = [next, ...game.snake];
  if (snake.length > game.length) snake = snake.slice(0, game.length);
  let moved: Game = { ...game, snake };
  if (apple) {
    moved = {
      ...moved,
      length: game.length + apple.growth,
      eaten: game.eaten + 1,
      apples: game.apples.filter((candidate) => candidate !== apple)
    };
    moved = withApples(moved, taken, random);
  }
  return { game: moved, moved: true };
}
