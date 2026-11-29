import { describe, expect, test } from "bun:test";
import { formatDegrees, formatNumber, readNumber } from "./format";

describe("formatNumber", () => {
  test("prints a real minus sign and no trailing zeros", () => {
    expect(formatNumber(-5)).toBe("−5");
    expect(formatNumber(13)).toBe("13");
    expect(formatNumber(2.5, 1)).toBe("2.5");
    expect(formatNumber(2, 1)).toBe("2");
    expect(formatNumber(-0.04, 1)).toBe("0");
  });

  test("phases print in whole degrees", () => {
    expect(formatDegrees(Math.PI / 4)).toBe("45°");
    expect(formatDegrees(-Math.PI)).toBe("−180°");
  });
});

describe("readNumber", () => {
  test("reads what people type, whatever the minus, with or without a unit", () => {
    expect(readNumber("13")).toBe(13);
    expect(readNumber("−5")).toBe(-5);
    expect(readNumber("-5")).toBe(-5);
    expect(readNumber("–5")).toBe(-5);
    expect(readNumber("+3")).toBe(3);
    expect(readNumber(" 45° ")).toBe(45);
    expect(readNumber("12 mm")).toBe(12);
    expect(readNumber("30%")).toBe(30);
    expect(readNumber("1,5")).toBe(1.5);
    expect(readNumber(".5")).toBe(0.5);
  });

  test("anything else is not a number", () => {
    expect(readNumber("")).toBeNull();
    expect(readNumber("-")).toBeNull();
    expect(readNumber("abc")).toBeNull();
    expect(readNumber("1-2")).toBeNull();
    expect(readNumber("1e5")).toBeNull();
  });
});
