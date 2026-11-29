import { describe, expect, test } from "bun:test";
import { cellColorIndex } from "./composition";

describe("Day 30's bugs", () => {
  // Worked by hand: (0, 0): 1 XOR 0 = 1, no overflow, 0 mod 17: 1 of 255, the first colour.
  // (10, 3): 11 XOR 6 = 13, 10·3·7 = 210 in a byte, 39 mod 17 = 5: 228 of 255, the fifth of six.
  test("a cell's colour is its column off by one XOR twice its row, plus a byte-overflowed product and a stray modulo", () => {
    expect(cellColorIndex(0, 0, 6)).toBe(0);
    expect(cellColorIndex(10, 3, 6)).toBe(4);
  });

  test("whatever the overflow, every cell lands on one of the palette's colours", () => {
    for (let iy = 0; iy < 257; iy++)
      for (let ix = 0; ix < 257; ix++) {
        const index = cellColorIndex(ix, iy, 6);
        expect(index >= 0 && index < 6).toBe(true);
      }
  });
});
