import { describe, expect, test } from "bun:test";
import * as easing from "./easing";

/** What January's `lib/easing.js` gives at these progresses, recorded from it (to 1e-12). */
const AT = [0, 0.1, 0.3, 0.5, 0.7, 0.9, 1];
const JANUARY: Record<string, number[]> = {
  elastic: [0, 0.125519473266, 1.233869582327, 0.978691924002, 0.982029248501, 1.034420056846, 1],
  rubber: [0, 0.296591129633, 0.345425498173, 0.425, 0.708343458848, 0.902427050983, 1],
  anticipate: [0, -0.0008, 0.0144, 0.1, 0.3136, 0.7128, 1],
  settle: [0, 0.342415908154, 0.726902653948, 0.875, 0.96016073703, 0.998118322122, 1],
  slowOut: [0, 0.19, 0.51, 0.75, 0.91, 0.99, 1],
  slowInOut: [0, 0.02, 0.18, 0.5, 0.82, 0.98, 1],
  smoother: [0, 0.00856, 0.16308, 0.5, 0.83692, 0.99144, 1],
  bounce: [0, 0.075625, 0.680625, 0.765624625002, 0.930626275002, 0.988124775, 1.000000312502],
  cartoonWalk: [0, 0.138042260652, 0.252977179817, 0.5, 0.747022820183, 0.861957739348, 1],
  breathe: [0, 0.055555555556, 0.5, 0.944444444444, 0.649519052838, 0.125, 0]
};

describe("January's easings", () => {
  for (const [name, values] of Object.entries(JANUARY)) {
    test(`${name} eases as it did in January`, () => {
      const ease = easing[name as keyof typeof easing] as (t: number) => number;
      AT.forEach((t, index) => expect(ease(t)).toBeCloseTo(values[index], 10));
    });
  }

  test("pingPong runs a half cycle forward, then back", () => {
    expect(easing.pingPong(1, 4)).toBeCloseTo(0.25, 12);
    expect(easing.pingPong(5, 4)).toBeCloseTo(0.75, 12);
    expect(easing.pingPong(8.5, 4)).toBeCloseTo(0.125, 12);
    expect(easing.pingPong(3.999, 4)).toBeCloseTo(0.99975, 12);
  });
});
