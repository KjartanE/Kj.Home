import { describe, expect, test } from "bun:test";
import {
  MOST_VISITS,
  RULES,
  coverOf,
  fillLevel,
  fillMoves,
  openFill,
  perfectFrom,
  playFill,
  rulesOf,
  undoFill,
  type FillGame
} from "./fill";

/** The game after following its level's buried route for `steps` rolls (all of it by default). */
function follow(game: FillGame, steps = game.level.solution.length): FillGame {
  for (const edge of game.level.solution.slice(0, steps)) {
    const move = fillMoves(game).find((candidate) => candidate.edge === edge);
    if (!move) throw new Error("the buried route took a roll that isn't there");
    game = playFill(game, move);
  }
  return game;
}

const needs = (seed: number) => [...fillLevel(seed).tiles.values()].map((tile) => tile.need);

describe("Fill's levels", () => {
  test("take turns at plain, twice and thrice, and grow", () => {
    expect([1, 2, 3, 4].map(rulesOf)).toEqual([...RULES, "plain"]);
    expect(fillLevel(40).tiles.size).toBeGreaterThan(fillLevel(1).tiles.size + 15);
  });

  test("ask for one visit everywhere on plain, up to two on twice, and some threes on thrice", () => {
    for (let seed = 1; seed <= 30; seed++) {
      const asked = needs(seed);
      expect(Math.max(...asked)).toBe({ plain: 1, twice: 2, thrice: 3 }[rulesOf(seed)]);
      expect(Math.max(...asked)).toBeLessThanOrEqual(MOST_VISITS);
    }
  });

  test("ask the goal for one visit, as reaching it ends the level", () => {
    for (let seed = 1; seed <= 30; seed++) {
      const level = fillLevel(seed);
      expect(level.tiles.get(level.goal)?.need).toBe(1);
    }
  });

  test("bury a perfect clear: every tile as often as it asks, the goal last", () => {
    for (let seed = 1; seed <= 45; seed++) {
      const game = follow(openFill(fillLevel(seed)));
      expect(game.status).toBe("complete");
      expect(game.tier).toBe("perfect");
    }
  });

  test("are shapes, not one-wide ribbons: some tiles touch three others", () => {
    for (let seed = 10; seed <= 20; seed++) {
      const level = fillLevel(seed);
      const roomy = [...level.neighbours.values()].filter((next) => next.length === 3).length;
      expect(roomy).toBeGreaterThan(level.tiles.size * 0.15);
    }
  });
});

describe("Fill's visits", () => {
  test("a tile is done once it has had as many visits as it asks", () => {
    const level = fillLevel(2);
    let game = openFill(level);
    for (const edge of level.solution) {
      game = playFill(
        game,
        fillMoves(game).find((move) => move.edge === edge)!
      );
      const done = [...level.tiles.values()].filter(
        (tile) => (game.state.visits.get(tile.key) ?? 0) >= tile.need
      ).length;
      expect(coverOf(game).covered).toBe(done);
    }
    expect(coverOf(game).covered).toBe(level.tiles.size);
  });

  test("more visits than a tile asks cost the perfect clear, not the level; undo gives it back", () => {
    const level = fillLevel(1);
    const first = follow(openFill(level), 1);
    const back = fillMoves(first).find((move) => move.key === first.history[0].at);
    expect(back).toBeDefined();
    const again = playFill(first, back!);
    expect(again.status).toBe("playing");
    expect(perfectFrom(again).possible).toBe(false);
    expect(perfectFrom(undoFill(again)!).possible).toBe(true);
  });
});

describe("the perfect-clear search", () => {
  test("finds one from the start of every level", () => {
    for (let seed = 1; seed <= 30; seed++) {
      const game = openFill(fillLevel(seed));
      const verdict = perfectFrom(game);
      expect(verdict.possible).toBe(true);
      expect(fillMoves(game).some((move) => move.key === verdict.next?.key)).toBe(true);
    }
  });

  test("following its hints all the way is a perfect clear, rings and all", () => {
    for (const seed of [4, 5, 6, 8, 9, 12, 15]) {
      let game = openFill(fillLevel(seed));
      for (let guard = 0; game.status === "playing" && guard < 300; guard++) {
        const next = perfectFrom(game).next;
        if (!next) throw new Error(`no hint on level ${seed}`);
        game = playFill(game, next);
      }
      expect(game.tier).toBe("perfect");
    }
  });

  test("says when one is gone", () => {
    let game = openFill(fillLevel(11));
    let lost = false;
    for (let guard = 0; guard < 60 && game.status === "playing" && !lost; guard++) {
      const verdict = perfectFrom(game);
      const moves = fillMoves(game);
      // Anywhere but the hint, where there is a choice.
      const wrong = moves.find((move) => move.key !== verdict.next?.key) ?? moves[0];
      game = playFill(game, wrong);
      lost = perfectFrom(game).possible === false;
    }
    expect(lost).toBe(true);
  });
});
