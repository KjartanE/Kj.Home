import { describe, expect, test } from "bun:test";
import { openRoll, pictureOf, rollWay, type Play, type Way } from "./games";
import { acrossEdges, blockLevel, goalLevel, gridOf, halvesOf } from "./levels";
import { gkey, isGoal, onBoard, roll as rollBox, solve } from "./lib/boxgame";
import { applyMove, initGame } from "./lib/game";

describe("Goal's levels", () => {
  test("are different boards, not one board with the goal moved", () => {
    const boards = new Set(
      Array.from({ length: 12 }, (_, n) =>
        goalLevel(n + 1)
          .board.map((cell) => cell.key)
          .sort()
          .join(" ")
      )
    );
    expect(boards.size).toBe(12);
  });

  test("never lay one cell over another, nor shut in a gap", () => {
    for (let seed = 1; seed <= 10; seed++) {
      const level = goalLevel(seed);
      const grid = gridOf(level.board[0].corners);
      const covered = new Set<string>();
      for (const cell of level.board)
        for (const half of halvesOf(grid, cell.corners)) {
          expect(covered.has(half)).toBe(false);
          covered.add(half);
        }
      // No triangle left uncovered with every neighbour covered: the smallest gap a patch could shut in.
      for (const triangle of covered)
        for (const { triangle: beside } of acrossEdges(triangle)) {
          if (covered.has(beside)) continue;
          expect(acrossEdges(beside).every(({ triangle: next }) => covered.has(next))).toBe(false);
        }
    }
  });

  test("its buried solution lands on the goal, sitting the right way", () => {
    for (let seed = 1; seed <= 10; seed++) {
      const level = goalLevel(seed);
      let game = initGame(level);
      for (const edge of level.solutionEdges) game = applyMove(game, edge);
      expect(game.status).toBe("won");
    }
  });

  test("get deeper as they go", () => {
    const depth = (from: number) =>
      Array.from({ length: 8 }, (_, n) => goalLevel(from + n).solutionEdges.length).reduce((a, b) => a + b) / 8;
    expect(depth(1)).toBeGreaterThanOrEqual(4);
    expect(depth(25)).toBeGreaterThan(depth(1) + 4);
  });
});

describe("Block's levels", () => {
  test("are solved by their solution, which is a shortest one", () => {
    for (let seed = 1; seed <= 10; seed++) {
      const level = blockLevel(seed);
      const cells = new Set(level.board.map(([x, y]) => gkey(x, y)));
      let box = level.start;
      for (const dir of level.solution) {
        box = rollBox(box, dir);
        expect(onBoard(box, cells)).toBe(true);
      }
      expect(isGoal(box, level.goal)).toBe(true);
      expect(solve(cells, level.start, level.goal)?.length).toBe(level.solution.length);
    }
  });

  test("are islands of their own, deeper as they go", () => {
    const shapes = new Set(Array.from({ length: 8 }, (_, n) => JSON.stringify(blockLevel(n + 1).board)));
    expect(shapes.size).toBe(8);
    expect(blockLevel(30).solution.length).toBeGreaterThan(blockLevel(1).solution.length);
  });
});

describe("Roll's trail", () => {
  test("shows each triangle of the grid once, the newest footprint over it, and draws each line once", () => {
    let play: Play = openRoll();
    let seed = 7;
    const ways: Way[] = ["up", "down", "left", "right"];
    for (let n = 0; n < 300; n++) {
      seed = (seed * 16807) % 2147483647;
      play = rollWay(play, ways[seed % 4])!.play;
    }
    if (play.name !== "roll") throw new Error("not roll");
    const picture = pictureOf(play);
    const area = (corners: readonly (readonly [number, number])[]) =>
      Math.abs(
        corners.reduce((sum, [x, z], i) => {
          const [nx, nz] = corners[(i + 1) % corners.length];
          return sum + x * nz - nx * z;
        }, 0) / 2
      );
    const grid = gridOf(play.trail[0].corners);
    const painted = new Set(play.trail.flatMap((print) => halvesOf(grid, print.corners)));
    const triangle = area(play.trail[0].corners) / 2;
    // The patches shown cover exactly the triangles painted: none overlap, none are missing.
    const shown = picture.tiles.reduce((sum, tile) => sum + area(tile.corners), 0);
    expect(shown).toBeCloseTo(painted.size * triangle, 6);
    const lines = (picture.edges ?? []).map(([a, b]) =>
      [a, b]
        .map(([x, z]) => `${x.toFixed(4)},${z.toFixed(4)}`)
        .sort()
        .join(" ")
    );
    expect(new Set(lines).size).toBe(lines.length);
    // The last footprint is whole: nothing has been painted over it.
    expect(picture.tiles.at(-1)?.corners).toEqual(play.trail.at(-1)?.corners);
  });
});
