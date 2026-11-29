import { describe, expect, test } from "bun:test";
import { createRandom } from "@/components/genuary/2026/lib/random";
import { PALETTE, randomPoster } from "./composition";

describe("Day 21's poster", () => {
  test("two by three large squares behind four by five small ones, each a shape in red, yellow, blue or black", () => {
    const { background, foreground } = randomPoster(createRandom(21));
    expect(background.map((row) => row.length)).toEqual([2, 2, 2]);
    expect(foreground.map((row) => row.length)).toEqual([4, 4, 4, 4, 4]);
    const inks = [PALETTE.red, PALETTE.yellow, PALETTE.blue, PALETTE.black];
    for (const cell of [...background, ...foreground].flat()) expect(inks).toContain(cell.color);
  });

  test("a square is left empty twice as often as it takes any one shape, for breathing room", () => {
    const random = createRandom(1919);
    const cells = Array.from({ length: 200 }, () => randomPoster(random)).flatMap(({ background, foreground }) =>
      [...background, ...foreground].flat()
    );
    const share = (shape: string) => cells.filter((cell) => cell.shape === shape).length / cells.length;
    // January's twelve picks: empty twice, each of the ten shapes once.
    expect(share("empty")).toBeCloseTo(2 / 12, 1);
    expect(share("full-circle")).toBeCloseTo(1 / 12, 1);
  });
});
