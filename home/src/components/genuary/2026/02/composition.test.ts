import { describe, expect, test } from "bun:test";
import { rectanglesAt } from "./composition";

/** The rectangles January's sketch drew at these seconds of play, as `[x, y, width, height]`, recorded from it. */
const JANUARY: Record<number, number[][]> = {
  0: [
    [0, 0, 0, 2048],
    [0, 2048, 2048, 0],
    [-478.964905, 0, 2526.964905, 2048],
    [1024, 0, 368.64, 833.27616],
    [0, 512, 1582.080922, 819.2],
    [1433.6, 512, 286.72, 1536],
    [1934.222222, 1638.4, 113.777778, 225.28],
    [512, 0, 184.32, 870.4]
  ],
  1.3: [
    [0, 0, 432.64, 2048],
    [0, 1877.0304, 2048, 170.9696],
    [181.596028, 0, 1866.403972, 2048],
    [1024, 0, 368.64, 1886.36612],
    [0, 512, 2029.519584, 819.2],
    [1433.6, 203.306004, 286.72, 1844.693996],
    [348.444444, 1638.4, 1699.555556, 225.28],
    [512, 0, 184.32, 1708.357997]
  ],
  5.5: [
    [0, 0, 1472, 2048],
    [0, 1877.0304, 2048, 170.9696],
    [-614.4, 0, 2662.4, 2048],
    [1024, 0, 368.64, 82.96484],
    [0, 512, 9.68, 819.2],
    [1433.6, 1689.6, 286.72, 358.4],
    [64, 1638.4, 1984, 225.28],
    [512, 0, 184.32, 690.592932]
  ]
};

describe("Day 02's rectangles", () => {
  for (const [time, rectangles] of Object.entries(JANUARY)) {
    test(`at ${time} s they stand where January's did`, () => {
      const ours = rectanglesAt(Number(time), 2048, 2048, 4).map((r) => r.map((v) => Math.round(v * 1e6) / 1e6));
      expect(ours).toEqual(rectangles);
    });
  }

  test("a longer cycle slows them down: at twice the cycle, twice the time shows the same", () => {
    const slow = rectanglesAt(2.6, 2048, 2048, 8).flat();
    rectanglesAt(1.3, 2048, 2048, 4)
      .flat()
      .forEach((value, index) => expect(slow[index]).toBeCloseTo(value, 6));
  });
});
