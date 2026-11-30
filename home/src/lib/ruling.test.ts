import { describe, expect, test } from "bun:test";
import { boldRule, heavyRule, heavyRuleNear, wholeSquares } from "./ruling";

describe("the ruling's size", () => {
  test("off the page a rem is the browser's usual 16px: heavy rules every 24px, bold ones every 120px", () => {
    expect(heavyRule()).toBe(24);
    expect(boldRule()).toBe(120);
  });
});

describe("heavyRuleNear at 120%, where the heavy rules are 28.8px apart", () => {
  const heavy = 28.8;

  test("in the frame at 1920 × 1200 it is the Stage's centre, a heavy crossing", () => {
    // The frame's inside starts a pixel past the heavy rules at (374.4, 28.8) and is 26 pairs of heavy squares across
    // and 19 down, less a pixel.
    const pinX = heavyRuleNear(375.4, 26 * 2 * heavy - 1, heavy);
    const pinY = heavyRuleNear(29.8, 19 * 2 * heavy - 1, heavy);
    expect(375.4 + pinX).toBeCloseTo(39 * heavy, 9);
    expect(29.8 + pinY).toBeCloseTo(20 * heavy, 9);
    // The rule's 1px line is centred on the middle.
    expect(pinX + 0.5).toBeCloseTo((26 * 2 * heavy - 1) / 2, 9);
  });

  test("anywhere else it is the heavy rule nearest the middle, to a fraction of a pixel", () => {
    for (let start = 0; start < 60; start += 7.3) {
      for (let length = 100; length < 1200; length += 37.7) {
        const pin = heavyRuleNear(start, length, heavy);
        const squares = (start + pin) / heavy;
        expect(Math.abs(squares - Math.round(squares))).toBeLessThan(1e-9);
        expect(Math.abs(pin + 0.5 - length / 2)).toBeLessThanOrEqual(heavy / 2 + 1e-9);
      }
    }
  });
});

describe("wholeSquares", () => {
  test("a length meant to be whole squares counts as whole, whatever the floating point makes of it", () => {
    expect(wholeSquares(26 * 57.6, 57.6)).toBe(26);
    expect(wholeSquares(1496.6 + 1, 2 * 28.8)).toBe(26);
    expect(wholeSquares(3 * 28.8 - 0.01, 28.8)).toBe(2);
  });
});
