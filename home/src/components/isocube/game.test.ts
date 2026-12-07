import { describe, expect, test } from "bun:test";
import {
  arena,
  iso,
  key,
  newGame,
  step,
  steer,
  steerToward,
  type Cell,
  type Game,
  type Heading,
  type Steer
} from "./game";

const heading = (direction: [number, number, number], last = direction): Heading => ({ direction, last });

describe("steer", () => {
  test("a and d turn left and right in the c–r plane while level", () => {
    expect(steer(heading([-1, 0, 0]), "a").direction).toEqual([0, 1, 0]);
    expect(steer(heading([-1, 0, 0]), "d").direction).toEqual([0, -1, 0]);
    expect(steer(heading([0, 1, 0]), "d").direction).toEqual([-1, 0, 0]);
  });

  test("w climbs and s dives from level, remembering where it came from", () => {
    const up = steer(heading([-1, 0, 0]), "w");
    expect(up).toEqual({ direction: [0, 0, 1], last: [-1, 0, 0] });
    expect(steer(heading([0, 1, 0]), "s").direction).toEqual([0, 0, -1]);
  });

  test("from straight up, as the source turns it: w levels off the way it was going, s turns back", () => {
    const up = steer(heading([-1, 0, 0]), "w");
    expect(steer(up, "w").direction).toEqual([-1, 0, 0]);
    expect(steer(up, "s").direction).toEqual([1, 0, 0]);
  });

  test("four lefts make a square", () => {
    let h = heading([-1, 0, 0]);
    for (let n = 0; n < 4; n++) h = steer(h, "a");
    expect(h.direction).toEqual([-1, 0, 0]);
  });

  test("every turn keeps the heading one step along one axis", () => {
    let h = heading([-1, 0, 0]);
    for (const press of "wawdsdwwassdawdsaw") {
      h = steer(h, press as "w" | "a" | "s" | "d");
      expect(h.direction.map(Math.abs).reduce((sum, value) => sum + value, 0)).toBe(1);
    }
  });
});

describe("steering by a swipe", () => {
  const level: Heading = { direction: [1, 0, 0], last: [1, 0, 0] };
  const goes = (heading: Heading, dx: number, dy: number) => {
    const way = steerToward(heading, dx, dy);
    return way && steer(heading, way).direction;
  };

  test("turns the snake the way the swipe points on screen", () => {
    // Heading along the columns (drawn right and down): up climbs, left and down turns along the rows.
    expect(goes(level, 0, -1)).toEqual([0, 0, 1]);
    expect(goes(level, 0, 1)).toEqual([0, 0, -1]);
    expect(goes(level, -Math.sqrt(3) / 2, 0.5)).toEqual([0, 1, 0]);
    expect(goes(level, Math.sqrt(3) / 2, -0.5)).toEqual([0, -1, 0]);
    // A little off a way still finds it.
    expect(goes(level, -0.7, 0.7)).toEqual([0, 1, 0]);
  });

  test("leaves it be when the swipe points on the way it heads, or roughly back, where it can't turn", () => {
    expect(steerToward(level, Math.sqrt(3) / 2, 0.5)).toBeNull();
    expect(steerToward(level, 0.95, 0.2)).toBeNull();
    expect(steerToward(level, -Math.sqrt(3) / 2, -0.5)).toBeNull();
    expect(steerToward(level, -0.9, -0.3)).toBeNull();
    expect(steerToward(level, 0, 0)).toBeNull();
  });

  test("from straight up, any of the four level ways", () => {
    const up: Heading = { direction: [0, 0, 1], last: [1, 0, 0] };
    expect(goes(up, Math.sqrt(3) / 2, 0.5)).toEqual([1, 0, 0]);
    expect(goes(up, -Math.sqrt(3) / 2, -0.5)).toEqual([-1, 0, 0]);
    expect(goes(up, -Math.sqrt(3) / 2, 0.5)).toEqual([0, 1, 0]);
    expect(goes(up, Math.sqrt(3) / 2, -0.5)).toEqual([0, -1, 0]);
    expect(steerToward(up, 0, -1)).toBeNull();
    expect(steerToward(up, 0, 1)).toBeNull();
  });
});

describe("drawn from each side", () => {
  test("each stop draws a cell where the opening side draws it turned a quarter at a time, as q turns it", () => {
    const quarter = ([c, r, z]: Cell): Cell => [-r, c, z];
    for (const cell of [
      [3, -2, 4],
      [0, 0, 0],
      [-5, 5, 7]
    ] as Cell[]) {
      let turned = cell;
      for (let stop = 0; stop < 4; stop++) {
        const [x, y] = iso(cell, (stop * Math.PI) / 2);
        const [atX, atY] = iso(turned);
        expect(x).toBeCloseTo(atX, 9);
        expect(y).toBeCloseTo(atY, 9);
        turned = quarter(turned);
      }
    }
  });

  test("a swipe goes the way it points as drawn, from each side and mid-swing", () => {
    const headings: Heading[] = [heading([1, 0, 0]), heading([0, -1, 0]), { direction: [0, 0, 1], last: [1, 0, 0] }];
    // Not at an eighth of a turn, where a level way is drawn straight up or down, on top of climbing or diving.
    for (const angle of [0, Math.PI / 2, Math.PI, -Math.PI / 2, 0.3, 2]) {
      for (const each of headings) {
        for (const way of ["w", "a", "s", "d"] as Steer[]) {
          const [x, y] = iso(steer(each, way).direction, angle);
          expect(steerToward(each, x, y, angle)).toBe(way);
        }
        const [x, y] = iso(each.direction, angle);
        expect(steerToward(each, x, y, angle)).toBeNull();
        expect(steerToward(each, -x, -y, angle)).toBeNull();
      }
    }
  });

  test("from the back, a swipe right and down turns the snake heading along the columns toward the wall", () => {
    // From q once, the columns are drawn left and down: right and down is the way to the wall, at -r.
    const way = steerToward(heading([1, 0, 0]), Math.sqrt(3) / 2, 0.5, Math.PI / 2);
    expect(way && steer(heading([1, 0, 0]), way).direction).toEqual([0, -1, 0]);
  });
});

describe("the game", () => {
  const taken = new Set(arena().map(({ cell }) => key(cell)));
  const random = (() => {
    let seed = 7;
    return () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
  })();

  test("starts at the origin with three apples where nothing stands", () => {
    const game = newGame(taken, random);
    expect(game.snake).toEqual([[0, 0, 0]]);
    expect(game.apples).toHaveLength(3);
    for (const apple of game.apples) expect(taken.has(key(apple.cell))).toBe(false);
  });

  test("moves a cell a step, keeps its length, and stops at the wall without dying", () => {
    let game: Game = { ...newGame(taken, random), apples: [] };
    game = { ...game, heading: heading([0, -1, 0]) };
    for (let n = 0; n < 4; n++) game = step(game, taken, random).game;
    expect(game.snake).toEqual([
      [0, -4, 0],
      [0, -3, 0],
      [0, -2, 0]
    ]);
    game = step(game, taken, random).game;
    // The wall is at r = -6.
    const blocked = step(game, taken, random);
    expect(blocked.moved).toBe(false);
    expect(blocked.game).toBe(game);
  });

  test("eating an apple counts it, grows the snake from the next step, and lays another", () => {
    const start = { ...newGame(taken, random), apples: [{ cell: [-1, 0, 0] as const, growth: 2 as const }] };
    const { game } = step(start, taken, random);
    expect(game.eaten).toBe(1);
    expect(game.length).toBe(5);
    expect(game.apples).toHaveLength(3);
    let later = game;
    for (let n = 0; n < 6; n++) later = step({ ...later, apples: [] }, taken, random).game;
    expect(later.snake).toHaveLength(5);
  });

  test("can't run into itself", () => {
    const coiled: Game = {
      snake: [
        [1, 1, 0],
        [1, 0, 0],
        [0, 0, 0],
        [0, 1, 0]
      ],
      length: 5,
      heading: heading([-1, 0, 0]),
      apples: [],
      eaten: 0
    };
    expect(step(coiled, taken, random).moved).toBe(false);
  });
});
