import { describe, expect, test } from "bun:test";
import { basisOf, flat } from "./draw";
import {
  STAR,
  clearTrail,
  isDone,
  levelNumber,
  movesOf,
  openPuzzle,
  openRoll,
  pictureOf,
  progressOf,
  restingAt,
  rollWay,
  startOver,
  undoMove,
  type BlockPlay,
  type FillPlay,
  type GoalPlay,
  type Play,
  type Way
} from "./games";
import { fillMoves } from "./fill";
import { onBoard, roll as rollBox } from "./lib/boxgame";
import { legalMoves as goalMoves } from "./lib/game";
import { restOnFace } from "./lib/solid";
import { SOLIDS } from "./lib/solids";
import { DEFAULTS, START_VIEW, usable } from "./settings";

/** Rolls onto the tile a level's buried solution takes next, the way a tap on it would. */
function tapOnto(play: Play, key: string): Play {
  const move = movesOf(play).find((candidate) => candidate.tile === key);
  if (!move) throw new Error(`no move onto ${key}`);
  return move.turn.play;
}

describe("roll", () => {
  test("opens on the star: six rolls round and back where it began", () => {
    const play = openRoll();
    expect(play.trail).toHaveLength(STAR.length + 1);
    const start = restOnFace(SOLIDS.rhombille, 0);
    expect(play.pose.down).toBe(start.down);
    play.pose.verts.forEach((v, i) => v.forEach((n, k) => expect(n).toBeCloseTo(start.verts[i][k], 9)));
    const middles = new Set(
      play.trail.map(({ corners }) =>
        corners
          .map(([x, z]) => `${x.toFixed(3)},${z.toFixed(3)}`)
          .sort()
          .join(" ")
      )
    );
    expect(middles.size).toBe(STAR.length);
  });

  test("every roll paints a footprint and turns the piece over an edge", () => {
    let play: Play = openRoll();
    for (const way of ["up", "right", "down", "left", "left"] as Way[]) {
      const turn = rollWay(play, way);
      expect(turn).not.toBeNull();
      expect(turn!.pivot).not.toBeNull();
      play = turn!.play;
    }
    expect(progressOf(play)).toEqual({ name: "roll", footprints: STAR.length + 1 + 5 });
  });

  test("clear keeps the one footprint under the piece; start over brings the star back; no undo", () => {
    const rolled = rollWay(openRoll(), "up")!.play;
    if (rolled.name !== "roll") throw new Error("not roll");
    expect(clearTrail(rolled).trail).toHaveLength(1);
    expect(startOver(rolled)).toEqual(openRoll());
    expect(undoMove(rolled)).toBeNull();
  });

  test("a tap can roll over any of the four edges", () => {
    expect(movesOf(openRoll())).toHaveLength(4);
  });
});

describe("goal", () => {
  test("its buried solution, tapped tile by tile, lands it on the goal in the fewest moves", () => {
    for (let seed = 1; seed <= 6; seed++) {
      let play = openPuzzle("goal", seed) as GoalPlay;
      const fewest = play.level.solutionEdges.length;
      expect(pictureOf(play).ghost).not.toBeNull();
      for (const edge of play.level.solutionEdges) {
        const key = goalMoves(play.game).find((move) => move.edge === edge)!.key;
        play = tapOnto(play, key) as GoalPlay;
      }
      expect(isDone(play)).toBe(true);
      expect(progressOf(play)).toEqual({ name: "goal", seed, moves: fewest, fewest, done: true });
      expect(pictureOf(play).ghost).toBeNull();
      expect(movesOf(play)).toHaveLength(0);
    }
  });

  test("undo takes a roll back, and nothing before the first", () => {
    const start = openPuzzle("goal", 4);
    expect(undoMove(start)).toBeNull();
    const moved = movesOf(start)[0].turn.play as GoalPlay;
    const back = undoMove(moved) as GoalPlay;
    expect(back.game.pose.down).toBe((start as GoalPlay).game.pose.down);
    expect(back.game.history).toHaveLength(1);
  });
});

describe("block", () => {
  const WAYS = { N: "up", S: "down", E: "right", W: "left" } as const;

  test("its solution, by the arrow keys, stands it on the goal", () => {
    for (let seed = 1; seed <= 6; seed++) {
      let play = openPuzzle("block", seed) as BlockPlay;
      for (const dir of play.level.solution) {
        const turn = rollWay(play, WAYS[dir]);
        expect(turn?.pivot).not.toBeNull();
        play = turn!.play as BlockPlay;
      }
      expect(isDone(play)).toBe(true);
      const progress = progressOf(play);
      expect(progress.name === "block" && progress.moves === progress.fewest).toBe(true);
      // Done, it rolls no further.
      expect(movesOf(play)).toHaveLength(0);
    }
  });

  test("never rolls off the board", () => {
    for (let seed = 1; seed <= 6; seed++) {
      const play = openPuzzle("block", seed) as BlockPlay;
      for (const way of ["up", "down", "left", "right"] as Way[]) {
        const turn = rollWay(play, way);
        const dir = ({ up: "N", down: "S", right: "E", left: "W" } as const)[way];
        expect(turn !== null).toBe(onBoard(rollBox(play.history[0], dir), play.cells));
      }
    }
  });

  test("rests in the middle of its cells", () => {
    const level1 = openPuzzle("block", 1) as BlockPlay;
    const play: BlockPlay = { ...level1, history: [{ x: 3, y: 4, o: "up" }] };
    expect(restingAt(play)).toEqual([3.5, 0, 4.5]);
    expect(restingAt({ ...play, history: [{ x: 3, y: 4, o: "x" }] })).toEqual([4, 0, 4.5]);
  });
});

describe("fill", () => {
  test("its buried path, tapped tile by tile, is a perfect clear, whatever the level's rules", () => {
    for (let seed = 1; seed <= 10; seed++) {
      let play = openPuzzle("fill", seed) as FillPlay;
      expect(pictureOf(play).tiles.filter((tile) => tile.legal)).toHaveLength(fillMoves(play.game).length);
      for (const edge of play.level.solution) {
        const key = fillMoves(play.game).find((move) => move.edge === edge)!.key;
        play = tapOnto(play, key) as FillPlay;
      }
      const progress = progressOf(play);
      expect(progress).toMatchObject({ name: "fill", done: "perfect", covered: play.level.tiles.size });
    }
  });

  test("the arrow keys roll onto a lit tile", () => {
    const play = openPuzzle("fill", 1) as FillPlay;
    const lit = new Set(fillMoves(play.game).map((move) => move.key));
    for (const way of ["up", "down", "left", "right"] as Way[]) {
      const turn = rollWay(play, way);
      expect(turn).not.toBeNull();
      expect(lit.has((turn!.play as FillPlay).game.state.at)).toBe(true);
    }
  });

  test("undo takes a roll back", () => {
    const start = openPuzzle("fill", 2) as FillPlay;
    expect(undoMove(start)).toBeNull();
    const moved = movesOf(start)[0].turn.play as FillPlay;
    expect((undoMove(moved) as FillPlay).game.state).toBe(start.game.state);
  });
});

describe("levels", () => {
  test("are whole numbers from 1 to 999", () => {
    expect(levelNumber(0)).toBe(1);
    expect(levelNumber(2.6)).toBe(3);
    expect(levelNumber(5000)).toBe(999);
    expect(levelNumber(Number.NaN)).toBe(1);
  });

  test("a level is always the same board", () => {
    expect(openPuzzle("goal", 7)).toEqual(openPuzzle("goal", 7));
    expect((openPuzzle("block", 3) as BlockPlay).level).toEqual((openPuzzle("block", 3) as BlockPlay).level);
  });
});

describe("the keys roll the way they point on screen", () => {
  /** How far a way's roll moves the piece's resting middle across and down the screen. */
  const step = (play: Play, way: Way) => {
    const turn = rollWay(play, way);
    if (!turn) throw new Error(`no roll ${way}`);
    const basis = basisOf(pictureOf(play).camera);
    const [x0, y0] = flat(basis, restingAt(play));
    const [x1, y1] = flat(basis, restingAt(turn.play));
    return [x1 - x0, y1 - y0];
  };

  test("for the rhombohedron under rhombux's iso camera", () => {
    const play = openRoll();
    expect(step(play, "up")[1]).toBeLessThan(0);
    expect(step(play, "down")[1]).toBeGreaterThan(0);
    expect(step(play, "right")[0]).toBeGreaterThan(0);
    expect(step(play, "left")[0]).toBeLessThan(0);
  });

  test("for the block under its camera, looking down nearly square", () => {
    // Standing in the middle of a full 7 by 7 board, every way is open.
    const level1 = openPuzzle("block", 1) as BlockPlay;
    const board: [number, number][] = [];
    for (let x = 0; x < 7; x++) for (let y = 0; y < 7; y++) board.push([x, y]);
    const play: BlockPlay = {
      ...level1,
      level: { ...level1.level, board, goal: [0, 0] },
      cells: new Set(board.map(([x, y]) => `${x},${y}`)),
      history: [{ x: 3, y: 3, o: "up" }]
    };
    expect(step(play, "up")[1]).toBeLessThan(0);
    expect(step(play, "down")[1]).toBeGreaterThan(0);
    expect(step(play, "right")[0]).toBeGreaterThan(0);
    expect(step(play, "left")[0]).toBeLessThan(0);
  });
});

describe("saved settings", () => {
  test("keep only what this Sketch has", () => {
    const odd = {
      ...DEFAULTS,
      game: "tetris",
      look: "neon",
      levels: { goal: 0, block: 12.4, fill: 4000 },
      views: { ...DEFAULTS.views, goal: { panX: Number.NaN, panY: 0, zoom: 1 }, fill: { panX: 3, panY: 4, zoom: 99 } }
    } as unknown as typeof DEFAULTS;
    const fixed = usable(odd);
    expect(fixed.game).toBe("roll");
    expect(fixed.look).toBe("shaded");
    expect(fixed.levels).toEqual({ goal: 1, block: 12, fill: 999 });
    expect(fixed.views.goal).toEqual(START_VIEW);
    expect(fixed.views.fill).toEqual({ panX: 3, panY: 4, zoom: 4 });
  });
});
