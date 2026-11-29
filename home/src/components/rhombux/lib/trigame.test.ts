import { describe, expect, it } from "bun:test";
import { applyMove, coverage, generateTriLevel, initTriGame, isStuck, legalMoves, undo } from "./trigame";

describe("triangular coverage game", () => {
  it("generates a non-trivial board", () => {
    const lvl = generateTriLevel(1, 22);
    expect(lvl.board.length).toBeGreaterThan(10);
    expect(new Set(lvl.board.map((t) => t.key)).size).toBe(lvl.board.length); // unique tiles
  });

  it("the buried solution is a PERFECT clear (full, no repeats)", () => {
    for (let seed = 1; seed <= 6; seed++) {
      const lvl = generateTriLevel(seed, 20);
      let g = initTriGame(lvl);
      for (const e of lvl.solutionEdges) g = applyMove(g, e);
      expect(g.status).toBe("complete");
      expect(g.tier).toBe("perfect");
      expect(g.repeated).toBe(false);
      expect(coverage(g)).toBe(1);
    }
  });

  it("allows revisiting a tile (no walls) and flags it as repeated", () => {
    const lvl = generateTriLevel(3, 18);
    const startG = initTriGame(lvl);
    const startKey = [...startG.filled][0];
    let g = applyMove(startG, lvl.solutionEdges[0]);
    expect(g.repeated).toBe(false);
    expect(g.filled.size).toBe(2);
    const back = legalMoves(g).find((m) => m.key === startKey);
    expect(back).toBeDefined();
    g = applyMove(g, back!.edge); // roll back onto the start tile
    expect(g.repeated).toBe(true);
    expect(g.filled.size).toBe(2); // a revisit does not grow coverage
  });

  it("undo reverses a move and reopens play", () => {
    const lvl = generateTriLevel(2, 18);
    const start = initTriGame(lvl);
    const moved = applyMove(start, lvl.solutionEdges[0]);
    const back = undo(moved);
    expect(back.filled.size).toBe(1);
    expect(back.pose.down).toBe(start.pose.down);
    expect(isStuck(back)).toBe(false);
  });

  it("reaching the goal completes the level", () => {
    const lvl = generateTriLevel(4, 16);
    let g = initTriGame(lvl);
    for (const e of lvl.solutionEdges) g = applyMove(g, e);
    expect(legalMoves(g)).toHaveLength(0); // no moves after completion
  });
});
