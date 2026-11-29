import { describe, expect, test } from "bun:test";
import { coordinateDecimals, formatCoordinate, formatZoom, pointAt, zoomFactor } from "./coordinates";
import { formatDecimal, parseDecimal, toNumber } from "./fixed";
import { bitsForZoom } from "./reference";

describe("coordinates", () => {
  test("the point under the cursor follows the view's geometry, exactly at 1e100", () => {
    const bits = bitsForZoom(332);
    const view = { cx: parseDecimal("-0.75", bits)!, cy: parseDecimal("0.1", bits)!, bits, zoomLog2: 332 };
    // The right edge is half a width (2^(1 − zoom)) right of the centre; the top edge half a height up.
    const [x, y] = pointAt(view, 2, 1, 1);
    expect(toNumber(x - view.cx, bits) / 2 ** (1 - 332)).toBe(1);
    expect(toNumber(y - view.cy, bits) / 2 ** (1 - 332)).toBe(0.5);
    const [cx, cy] = pointAt(view, 2, 0, 0);
    expect([cx, cy]).toEqual([view.cx, view.cy]);
  });

  test("decimals reach a tenth of a pixel at any zoom", () => {
    // The whole set across 1000 px: a pixel is 0.004 wide, so three places tell pixels apart, four tenths.
    expect(coordinateDecimals(0, 1000)).toBe(4);
    for (const zoomLog2 of [10, 100, 1000, 3322]) {
      const decimals = coordinateDecimals(zoomLog2, 1200);
      const pixel = (2 - zoomLog2) * Math.log10(2) - Math.log10(1200);
      expect(-decimals).toBeLessThanOrEqual(pixel - 1);
      expect(-decimals).toBeGreaterThan(pixel - 2);
    }
    expect(coordinateDecimals(-52, 1000)).toBe(2);
  });

  test("coordinates keep their width across zero and round to the decimals asked for", () => {
    const bits = 128;
    expect(formatCoordinate(parseDecimal("-0.743643887", bits)!, bits, 4)).toBe("-0.7436");
    expect(formatCoordinate(parseDecimal("0.131825904", bits)!, bits, 4)).toBe(" 0.1318");
    expect(formatCoordinate(parseDecimal("-0.00004", bits)!, bits, 4)).toBe(" 0.0000");
    expect(formatCoordinate(parseDecimal("1.99996", bits)!, bits, 4)).toBe(" 2.0000");
  });

  test("very long fractions keep their first and last digits", () => {
    const bits = bitsForZoom(400);
    const n = parseDecimal(`-0.${"1234567890".repeat(13)}`, bits)!;
    // 120 places: the next digit is a 1, so nothing rounds up into the tail.
    const text = formatCoordinate(n, bits, 120);
    expect(text).toBe(`-0.${"1234567890".repeat(2)}1234…${"1234567890".repeat(2)}`);
    // Every value at these decimals has the same width.
    expect(formatCoordinate(-n, bits, 120).length).toBe(text.length);
    expect(formatCoordinate(n, bits, 40)).toBe(`-0.${"1234567890".repeat(4)}`);
    // The full value is still there for whoever needs it.
    expect(formatDecimal(n, bits).startsWith(`-0.${"1234567890".repeat(13)}`)).toBe(true);
  });

  test("zooms read the same from 1 to 1e1000", () => {
    expect(formatZoom(0)).toBe("1.00×");
    expect(formatZoom(Math.log2(2.35e12))).toBe("2.35e12×");
    expect(formatZoom(-2)).toBe("4.00× out");
    expect(formatZoom(3321.928094887362)).toBe("1.00e1000×");
    expect(zoomFactor(Math.log2(1.5e15))).toBe("1.50000000000e15");
    expect(zoomFactor(0)).toBe("1.00000000000e0");
  });
});
