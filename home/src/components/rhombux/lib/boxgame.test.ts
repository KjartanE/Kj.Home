import { describe, expect, it } from "bun:test";
import { type Box, boxCells, generateBoxLevel, gkey, isGoal, onBoard, roll, solve } from "./boxgame";

describe("bloxorz box game", () => {
  it("rolling out and back returns to the start (E then W)", () => {
    const start: Box = { x: 2, y: 2, o: "up" };
    const east = roll(start, "E"); // lying along x
    expect(east.o).toBe("x");
    expect(boxCells(east)).toEqual([
      [3, 2],
      [4, 2]
    ]);
    const back = roll(east, "W");
    expect(back).toEqual(start);
  });

  it("standing covers 1 cell, lying covers 2", () => {
    expect(boxCells({ x: 0, y: 0, o: "up" })).toHaveLength(1);
    expect(boxCells({ x: 0, y: 0, o: "x" })).toHaveLength(2);
    expect(boxCells({ x: 0, y: 0, o: "y" })).toHaveLength(2);
  });

  it("generated levels are solvable and the solution actually wins", () => {
    for (let seed = 1; seed <= 8; seed++) {
      const lvl = generateBoxLevel(seed);
      const board = new Set(lvl.board.map(([x, y]) => gkey(x, y)));
      let b = lvl.start;
      for (const d of lvl.solution) {
        b = roll(b, d);
        expect(onBoard(b, board)).toBe(true); // never rolls off the board
      }
      expect(isGoal(b, lvl.goal)).toBe(true); // ends standing on the goal
    }
  });

  it("the buried solution is the SHORTEST (matches a fresh BFS solve)", () => {
    const lvl = generateBoxLevel(3);
    const board = new Set(lvl.board.map(([x, y]) => gkey(x, y)));
    const fresh = solve(board, lvl.start, lvl.goal);
    expect(fresh).not.toBeNull();
    expect(fresh!.length).toBe(lvl.solution.length);
  });

  it("cannot stand off the board", () => {
    const board = new Set([gkey(0, 0)]);
    expect(onBoard({ x: 0, y: 0, o: "up" }, board)).toBe(true);
    expect(onBoard({ x: 0, y: 0, o: "x" }, board)).toBe(false); // 2nd cell off-board
  });
});
