import {
  PIECE as PIECE_OF_FILL,
  coverOf,
  fillLevel,
  fillMoves,
  openFill,
  playFill,
  undoFill,
  type FillGame,
  type FillLevel,
  type Rules
} from "./fill";
import { blockLevel, goalLevel, gridOf, halvesOf, acrossEdges, toWorld, trianglePoints } from "./levels";
import { BOX_SOLID, DIRS, boxCorners, boxPivot, gkey, isGoal, onBoard, roll as rollBox } from "./lib/boxgame";
import type { Box, BoxLevel, Dir } from "./lib/boxgame";
import {
  applyMove as applyGoalMove,
  initGame,
  legalMoves as goalMoves,
  moveForDir,
  undo as undoGoalMove
} from "./lib/game";
import type { Game, GoalLevel } from "./lib/game";
import { footprint, restOnFace, rollByDirection, rollOverDownEdge } from "./lib/solid";
import type { RollState, Solid } from "./lib/solid";
import { SOLIDS } from "./lib/solids";
import type { Vec3 } from "./lib/vec3";

/**
 * Rhombux's four games as the Sketch plays them: what rhombux's stores held, as values, and the moves between them. The
 * rolling and Goal's and Block's rules are rhombux's core (`lib/`), unchanged; the levels are made in `levels.ts`, and
 * Fill's rules, grown from the core's coverage game, are in `fill.ts`.
 */

/** The painter, and the three puzzles. */
export type GameName = "roll" | "goal" | "block" | "fill";
export const GAME_NAMES: readonly GameName[] = ["roll", "goal", "block", "fill"];

/** The games with levels. */
export type PuzzleName = Exclude<GameName, "roll">;
export const PUZZLE_NAMES: readonly PuzzleName[] = ["goal", "block", "fill"];

/** The levels a visitor can pick: each is a seed for the generators, so level n is always the same board. */
export const LEVELS = { min: 1, max: 999 };

/** A roll by the arrow keys, which each game maps to its own camera, as rhombux does. */
export type Way = "up" | "down" | "left" | "right";

type XZ = readonly [number, number];

/** The rigid turn a roll is: about the line through `point` along `axis`, by `angle`. */
export interface Pivot {
  readonly point: Vec3;
  readonly axis: Vec3;
  readonly angle: number;
}

/** A game after a move, and how its piece got there: from `from`, turned by `pivot` (none: it just moves there). */
export interface Turn {
  readonly play: Play;
  readonly from: readonly Vec3[];
  readonly pivot: Pivot | null;
}

/** One footprint of Roll's trail, toned by which of the rhombohedron's three orientations made it. */
interface Footprint {
  readonly corners: readonly XZ[];
  readonly tone: number;
}

export interface RollPlay {
  readonly name: "roll";
  readonly pose: RollState;
  readonly trail: readonly Footprint[];
}

export interface GoalPlay {
  readonly name: "goal";
  readonly seed: number;
  readonly level: GoalLevel;
  readonly game: Game;
}

export interface BlockPlay {
  readonly name: "block";
  readonly seed: number;
  readonly level: BoxLevel;
  /** The board's cells: a plain Set, as the core's `onBoard` takes it, never changed once made. */
  readonly cells: Set<string>;
  /** Every place the block has stood or lain, the start first and where it is now last. */
  readonly history: readonly Box[];
}

export interface FillPlay {
  readonly name: "fill";
  readonly seed: number;
  readonly level: FillLevel;
  readonly game: FillGame;
}

export type Play = RollPlay | GoalPlay | BlockPlay | FillPlay;
export type PuzzlePlay = GoalPlay | BlockPlay | FillPlay;

/* ---------------- opening ---------------- */

/** The painter's piece: the 60° rhombohedron, whose footprints close up (rhombux, ADR-0018). */
const PAINTER: Solid = SOLIDS.rhombille;

/** Six rolls that bring the rhombohedron back where it began, its footprints a six-pointed star: where Roll opens. */
export const STAR = [0, 3, 0, 0, 3, 0];

/** The rhombohedron's three orientation classes: its faces pair up as {0, 1}, {2, 3}, {4, 5} (rhombux's `tone`). */
const classOf = (down: number) => Math.floor(down / 2) % 3;

function stamp(pose: RollState): Footprint {
  return { corners: footprint(PAINTER, pose), tone: classOf(pose.down) };
}

/** Roll as it opens: rolled round the star, back where it started. */
export function openRoll(): RollPlay {
  let pose = restOnFace(PAINTER, 0);
  const trail = [stamp(pose)];
  for (const edge of STAR) {
    const rolled = rollOverDownEdge(PAINTER, pose, edge);
    if (!rolled) break;
    pose = rolled.state;
    trail.push(stamp(pose));
  }
  return { name: "roll", pose, trail };
}

/** A whole level number from anything: the nearest one in range, or the first. */
export function levelNumber(value: number): number {
  return Number.isFinite(value) ? Math.min(LEVELS.max, Math.max(LEVELS.min, Math.round(value))) : LEVELS.min;
}

/** A puzzle at level `seed`, the piece where it starts. */
export function openPuzzle(name: PuzzleName, seed: number): PuzzlePlay {
  const level = levelNumber(seed);
  switch (name) {
    case "goal": {
      const goal = goalLevel(level);
      return { name, seed: level, level: goal, game: initGame(goal) };
    }
    case "block": {
      const box = blockLevel(level);
      return {
        name,
        seed: level,
        level: box,
        cells: new Set(box.board.map(([x, y]) => gkey(x, y))),
        history: [box.start]
      };
    }
    case "fill": {
      const fill = fillLevel(level);
      return { name, seed: level, level: fill, game: openFill(fill) };
    }
  }
}

/** The game as it began: Roll's star again, or the level with the piece at its start. */
export function startOver(play: Play): Play {
  switch (play.name) {
    case "roll":
      return openRoll();
    case "goal":
      return { ...play, game: initGame(play.level) };
    case "block":
      return { ...play, history: [play.level.start] };
    case "fill":
      return { ...play, game: openFill(play.level) };
  }
}

/** Roll's trail cleared to the one footprint under the piece. */
export function clearTrail(play: RollPlay): RollPlay {
  return { ...play, trail: [stamp(play.pose)] };
}

/* ---------------- rolling ---------------- */

/** Screen directions under the iso camera at (8, 11, 8), as rhombux maps its arrows. */
const ISO_WAYS: Record<Way, Vec3> = { up: [-1, 0, -1], down: [1, 0, 1], right: [1, 0, -1], left: [-1, 0, 1] };

/** The block's camera looks down nearly square, so its arrows are the compass: north is up the screen. */
const BLOCK_WAYS: Record<Way, Dir> = { up: "N", down: "S", right: "E", left: "W" };

function centroid(corners: readonly XZ[]): XZ {
  let x = 0;
  let z = 0;
  for (const [cx, cz] of corners) {
    x += cx;
    z += cz;
  }
  return [x / corners.length, z / corners.length];
}

export function isDone(play: Play): boolean {
  switch (play.name) {
    case "roll":
      return false;
    case "goal":
      return play.game.status === "won";
    case "block":
      return isGoal(play.history[play.history.length - 1], play.level.goal);
    case "fill":
      return play.game.status === "complete";
  }
}

function rollTrail(play: RollPlay, edge: number): Turn | null {
  const rolled = rollOverDownEdge(PAINTER, play.pose, edge);
  if (!rolled) return null;
  return {
    play: { ...play, pose: rolled.state, trail: [...play.trail, stamp(rolled.state)] },
    from: play.pose.verts,
    pivot: rolled.pivot
  };
}

function rollBlock(play: BlockPlay, dir: Dir): Turn | null {
  if (isDone(play)) return null;
  const box = play.history[play.history.length - 1];
  const next = rollBox(box, dir);
  if (!onBoard(next, play.cells)) return null;
  const from = boxCorners(box);
  return { play: { ...play, history: [...play.history, next] }, from, pivot: boxPivot(from, boxCorners(next)) };
}

/** A roll by the arrow keys, each game mapping them as rhombux does; null where that way is off the board, or done. */
export function rollWay(play: Play, way: Way): Turn | null {
  switch (play.name) {
    case "roll": {
      const rolled = rollByDirection(PAINTER, play.pose, ISO_WAYS[way]);
      if (!rolled) return null;
      return {
        play: { ...play, pose: rolled.state, trail: [...play.trail, stamp(rolled.state)] },
        from: play.pose.verts,
        pivot: rolled.pivot
      };
    }
    case "goal": {
      const move = moveForDir(play.game, ISO_WAYS[way]);
      if (!move) return null;
      return {
        play: { ...play, game: applyGoalMove(play.game, move.edge) },
        from: play.game.pose.verts,
        pivot: move.pivot
      };
    }
    case "block":
      return rollBlock(play, BLOCK_WAYS[way]);
    case "fill": {
      // The legal roll whose triangle lies most nearly that way (rhombux's `moveDir`).
      const game = play.game;
      const moves = fillMoves(game);
      if (!moves.length) return null;
      const [cx, cz] = centroid(footprint(PIECE_OF_FILL, game.state.pose));
      const dir = ISO_WAYS[way];
      let best = moves[0];
      let bestDot = -Infinity;
      for (const move of moves) {
        const [mx, mz] = centroid(footprint(PIECE_OF_FILL, move.pose));
        const length = Math.hypot(mx - cx, mz - cz) || 1;
        const along = ((mx - cx) / length) * dir[0] + ((mz - cz) / length) * dir[2];
        if (along > bestDot) {
          bestDot = along;
          best = move;
        }
      }
      return { play: { ...play, game: playFill(game, best) }, from: game.state.pose.verts, pivot: best.pivot };
    }
  }
}

/** A roll the piece can make from where it is, for picking one by where the visitor taps. */
export interface Move {
  /** The middle of the face it comes to rest on. */
  readonly to: Vec3;
  /** The tile it lands on, where the game has tiles to tap. */
  readonly tile: string | null;
  readonly turn: Turn;
}

const faceMiddle = (corners: readonly XZ[]): Vec3 => {
  const [x, z] = centroid(corners);
  return [x, 0, z];
};

/** Where the block covers the ground: the middle of its one or two cells. */
function blockMiddle(box: Box): Vec3 {
  const corners = boxCorners(box);
  return [(corners[0][0] + corners[7][0]) / 2, 0, (corners[0][2] + corners[7][2]) / 2];
}

/** The middle of the face the piece rests on, on the ground: where a tap's way is measured from. */
export function restingAt(play: Play): Vec3 {
  switch (play.name) {
    case "roll":
      return faceMiddle(footprint(PAINTER, play.pose));
    case "goal":
      return faceMiddle(footprint(play.game.solid, play.game.pose));
    case "block":
      return blockMiddle(play.history[play.history.length - 1]);
    case "fill":
      return faceMiddle(footprint(PIECE_OF_FILL, play.game.state.pose));
  }
}

/** Every roll the piece can make from where it is: over each edge (Roll), or onto each tile it may (the puzzles). */
export function movesOf(play: Play): Move[] {
  switch (play.name) {
    case "roll":
      return PAINTER.faces[play.pose.down].flatMap((_, edge) => {
        const turn = rollTrail(play, edge);
        return turn ? [{ to: restingAt(turn.play), tile: null, turn }] : [];
      });
    case "goal":
      return goalMoves(play.game).map((move) => ({
        to: faceMiddle(footprint(play.game.solid, move.pose)),
        tile: move.key,
        turn: {
          play: { ...play, game: applyGoalMove(play.game, move.edge) },
          from: play.game.pose.verts,
          pivot: move.pivot
        }
      }));
    case "block":
      return DIRS.flatMap((dir) => {
        const turn = rollBlock(play, dir);
        return turn ? [{ to: restingAt(turn.play), tile: null, turn }] : [];
      });
    case "fill":
      return fillMoves(play.game).map((move) => ({
        to: faceMiddle(footprint(PIECE_OF_FILL, move.pose)),
        tile: move.key,
        turn: {
          play: { ...play, game: playFill(play.game, move) },
          from: play.game.state.pose.verts,
          pivot: move.pivot
        }
      }));
  }
}

/** The game a move back, or null when there is none to take back (Roll keeps no history, as rhombux's painter). */
export function undoMove(play: Play): Play | null {
  switch (play.name) {
    case "roll":
      return null;
    case "goal": {
      const game = undoGoalMove(play.game);
      return game === play.game ? null : { ...play, game };
    }
    case "block":
      return play.history.length > 1 ? { ...play, history: play.history.slice(0, -1) } : null;
    case "fill": {
      const game = undoFill(play.game);
      return game ? { ...play, game } : null;
    }
  }
}

/* ---------------- what the Controls read ---------------- */

/** How a game stands, for the Controls and the Status line. */
export type Progress =
  | { readonly name: "roll"; readonly footprints: number }
  | {
      readonly name: "goal" | "block";
      readonly seed: number;
      readonly moves: number;
      /** The fewest moves the level takes: its buried solution, a breadth-first shortest path. */
      readonly fewest: number;
      readonly done: boolean;
    }
  | {
      readonly name: "fill";
      readonly seed: number;
      readonly rules: Rules;
      readonly moves: number;
      readonly covered: number;
      readonly tiles: number;
      /** How it ended, as rhombux grades it: every tile as asked and no more, every tile as asked, or tiles left. */
      readonly done: "perfect" | "full" | "partial" | null;
    };

export function progressOf(play: Play): Progress {
  switch (play.name) {
    case "roll":
      return { name: "roll", footprints: play.trail.length };
    case "goal":
      return {
        name: "goal",
        seed: play.seed,
        moves: play.game.history.length - 1,
        fewest: play.level.solutionEdges.length,
        done: isDone(play)
      };
    case "block":
      return {
        name: "block",
        seed: play.seed,
        moves: play.history.length - 1,
        fewest: play.level.solution.length,
        done: isDone(play)
      };
    case "fill":
      return {
        name: "fill",
        seed: play.seed,
        rules: play.level.rules,
        moves: play.game.history.length,
        ...coverOf(play.game),
        done: play.game.tier
      };
  }
}

/* ---------------- what the Stage draws ---------------- */

/** A tile of the board, or a painted patch of Roll's trail, as it is drawn. */
export interface Tile {
  readonly key: string;
  readonly corners: readonly XZ[];
  /** How far its block reaches below the ground; 0 for a flat footprint. */
  readonly height: number;
  /** Which of the rhombohedron's three orientations rests here, 0 to 2, or -1 where that means nothing. */
  readonly tone: number;
  readonly goal: boolean;
  /** Rested on (Goal), or visited as often as it asks (Fill). */
  readonly filled: boolean;
  /** Fill: a tile the piece can roll onto next, ringed for tapping. */
  readonly legal: boolean;
  /** Its colour as rhombux draws it. */
  readonly colour: string;
  /** Drawn with its own outline; false where the picture's `edges` outline it, as Roll's trail. */
  readonly outlined?: boolean;
  /** The footprint it is a part of, so a footprint's halves hatch as one. */
  readonly frame?: readonly XZ[];
  /** Fill: the visits it asks for, and has had. */
  readonly need?: number;
  readonly visits?: number;
}

export interface Picture {
  readonly tiles: readonly Tile[];
  /** True: flat, drawn as given (Roll's trail); false: blocks, drawn back to front. */
  readonly ordered: boolean;
  /** Lines on the ground drawn over the tiles once each: Roll's trail's outlines. */
  readonly edges?: readonly (readonly [XZ, XZ])[];
  /** The piece where it rests. */
  readonly piece: { readonly solid: Solid; readonly verts: readonly Vec3[] };
  /** Goal: the piece as it must sit on the goal. */
  readonly ghost: { readonly solid: Solid; readonly verts: readonly Vec3[] } | null;
  /** Where rhombux's camera sits for the game, seen from what it looks at. */
  readonly camera: Vec3;
  /** Where rhombux's light comes from, for the colour look. */
  readonly light: Vec3;
  /** The colour look's ground with the grid off: rhombux's ground plane, or its background where it had none. */
  readonly ground: string;
}

/** Rhombux's colours (`render/`). */
export const COLOURS = {
  piece: "#c75b3b",
  ghost: "#57a088",
  trail: ["#e0cba0", "#c2a878", "#9f855a"],
  cells: ["#e3ce9b", "#d1b681", "#bda067"],
  visited: ["#d8bd84", "#c1a067", "#a98a57"],
  goal: "#57a088",
  floor: "#dcc79a",
  tile: "#e7dcc0",
  covered: "#cf9f6f",
  lit: "#e8c66a",
  target: "#4f8f78",
  ground: "#e6ddc7",
  background: "#f3ecd9"
} as const;

const ISO_CAMERA: Vec3 = [8, 11, 8];
const KEY_LIGHT: Vec3 = [7, 13, 5];

/** How far below the ground each board's blocks reach (rhombux's `BLOCK_H`, the floor, `TILE_H`). */
const DEPTH = { goal: 0.66, block: 0.3, fill: 0.22 };

/**
 * Roll's trail as it shows: the footprints lie on one triangular grid, two triangles each, and a newer footprint covers
 * any triangle an older one did. So each footprint is drawn as the part of it still showing, a rhombus or one triangle,
 * and the lines between footprints are drawn once each.
 */
function trailOf(trail: readonly Footprint[]): { tiles: Tile[]; edges: [XZ, XZ][] } {
  if (!trail.length) return { tiles: [], edges: [] };
  const grid = gridOf(trail[0].corners);
  const owner = new Map<string, number>();
  const halves = trail.map((print) => halvesOf(grid, print.corners));
  halves.forEach((pair, n) => pair.forEach((half) => owner.set(half, n)));
  const tiles: Tile[] = [];
  trail.forEach((print, n) => {
    const showing = halves[n].filter((half) => owner.get(half) === n);
    if (!showing.length) return;
    const corners =
      showing.length === 2 ? print.corners : trianglePoints(showing[0]).map((point) => toWorld(grid, point));
    tiles.push({
      key: String(n),
      corners,
      height: 0,
      tone: print.tone,
      goal: false,
      filled: false,
      legal: false,
      colour: COLOURS.trail[print.tone],
      outlined: false,
      frame: print.corners
    });
  });
  const edges = new Map<string, [XZ, XZ]>();
  for (const [triangle, n] of owner) {
    for (const { edge, triangle: across, ends } of acrossEdges(triangle)) {
      if (owner.get(across) === n || edges.has(edge)) continue;
      edges.set(edge, [toWorld(grid, ends[0]), toWorld(grid, ends[1])]);
    }
  }
  return { tiles, edges: [...edges.values()] };
}

export function pictureOf(play: Play): Picture {
  switch (play.name) {
    case "roll": {
      const { tiles, edges } = trailOf(play.trail);
      return {
        tiles,
        ordered: true,
        edges,
        piece: { solid: PAINTER, verts: play.pose.verts },
        ghost: null,
        camera: ISO_CAMERA,
        light: KEY_LIGHT,
        ground: COLOURS.ground
      };
    }
    case "goal": {
      const game = play.game;
      return {
        tiles: [...game.cells.values()].map((cell) => {
          const goal = cell.key === game.goalKey;
          const filled = game.visited.has(cell.key);
          return {
            key: cell.key,
            corners: cell.corners,
            height: DEPTH.goal,
            tone: cell.tone,
            goal,
            filled,
            legal: false,
            colour: goal ? COLOURS.goal : filled ? COLOURS.visited[cell.tone] : COLOURS.cells[cell.tone]
          };
        }),
        ordered: false,
        piece: { solid: game.solid, verts: game.pose.verts },
        ghost: game.status === "won" ? null : { solid: game.solid, verts: game.goalPose.verts },
        camera: ISO_CAMERA,
        light: KEY_LIGHT,
        ground: COLOURS.ground
      };
    }
    case "block": {
      const [gx, gy] = play.level.goal;
      return {
        tiles: play.level.board.map(([x, y]) => {
          const goal = x === gx && y === gy;
          return {
            key: gkey(x, y),
            corners: [
              [x, y],
              [x + 1, y],
              [x + 1, y + 1],
              [x, y + 1]
            ],
            height: DEPTH.block,
            tone: -1,
            goal,
            filled: false,
            legal: false,
            colour: goal ? COLOURS.target : COLOURS.floor
          };
        }),
        ordered: false,
        piece: { solid: BOX_SOLID, verts: boxCorners(play.history[play.history.length - 1]) },
        ghost: null,
        camera: [1, 13, 9],
        light: [6, 13, 4],
        ground: COLOURS.background
      };
    }
    case "fill": {
      const { level, state } = play.game;
      const lit = new Set(fillMoves(play.game).map((move) => move.key));
      return {
        tiles: [...level.tiles.values()].map((tile) => {
          const goal = tile.key === level.goal;
          const visits = state.visits.get(tile.key) ?? 0;
          const filled = visits >= tile.need;
          const legal = lit.has(tile.key);
          return {
            key: tile.key,
            corners: tile.corners,
            height: DEPTH.fill,
            tone: -1,
            goal,
            filled,
            legal,
            // A tile done with its visits keeps the done colour where it could be rolled onto again.
            colour: goal ? COLOURS.target : filled ? COLOURS.covered : legal ? COLOURS.lit : COLOURS.tile,
            need: tile.need,
            visits
          };
        }),
        ordered: false,
        piece: { solid: PIECE_OF_FILL, verts: state.pose.verts },
        ghost: null,
        camera: ISO_CAMERA,
        light: KEY_LIGHT,
        ground: COLOURS.background
      };
    }
  }
}
