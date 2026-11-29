import { describe, expect, it } from "bun:test";
import { applyMove, generateGoalLevel, initGame, legalMoves, onGoalCell, overlaps, undo } from "./game";

describe("rhombohedron goal game", () => {
  it("generates a bounded board with the goal on it", () => {
    const lvl = generateGoalLevel(1, 16);
    expect(lvl.board.length).toBeGreaterThan(6);
    expect(new Set(lvl.board.map((c) => c.key)).size).toBe(lvl.board.length); // unique cells
    expect(lvl.board.some((c) => c.key === lvl.goalKey)).toBe(true);
  });

  it("board cells never overlap (clean rhombille patch for 3D blocks)", () => {
    for (let seed = 1; seed <= 8; seed++) {
      const { board } = generateGoalLevel(seed, 16);
      for (let i = 0; i < board.length; i++) {
        for (let j = i + 1; j < board.length; j++) {
          expect(overlaps(board[i].corners, board[j].corners)).toBe(false);
        }
      }
    }
  });

  it("the buried solution reaches the goal in the required orientation (wins)", () => {
    for (let seed = 1; seed <= 8; seed++) {
      const lvl = generateGoalLevel(seed, 16);
      let g = initGame(lvl);
      for (const e of lvl.solutionEdges) g = applyMove(g, e);
      expect(g.status).toBe("won");
      expect(onGoalCell(g)).toBe(true);
    }
  });

  it("no moves remain after winning", () => {
    const lvl = generateGoalLevel(2, 14);
    let g = initGame(lvl);
    for (const e of lvl.solutionEdges) g = applyMove(g, e);
    expect(legalMoves(g)).toHaveLength(0);
  });

  it("every legal move stays on the board (cannot roll off)", () => {
    const lvl = generateGoalLevel(3, 16);
    const g = initGame(lvl);
    expect(legalMoves(g).length).toBeGreaterThan(0);
    for (const m of legalMoves(g)) expect(lvl.board.some((c) => c.key === m.key)).toBe(true);
  });

  it("undo reverses a move and reopens play", () => {
    const lvl = generateGoalLevel(4, 16);
    const start = initGame(lvl);
    expect(lvl.solutionEdges.length).toBeGreaterThan(0);
    const moved = applyMove(start, lvl.solutionEdges[0]);
    const back = undo(moved);
    expect(back.pose.down).toBe(start.pose.down);
    expect(back.history.length).toBe(start.history.length);
    expect(back.status).toBe("playing");
  });
});
