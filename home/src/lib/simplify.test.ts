import { describe, expect, test } from "bun:test";
import { simplify } from "./simplify";

function distanceToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const length2 = dx * dx + dy * dy;
  const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** The furthest any input point is from the simplified polyline. */
function worstDeviation(input: Float64Array, output: Float64Array): number {
  let worst = 0;
  for (let i = 0; i < input.length; i += 2) {
    let nearest = Infinity;
    for (let j = 2; j < output.length; j += 2) {
      nearest = Math.min(
        nearest,
        distanceToSegment(input[i], input[i + 1], output[j - 2], output[j - 1], output[j], output[j + 1])
      );
    }
    worst = Math.max(worst, nearest);
  }
  return worst;
}

describe("simplify", () => {
  test("a straight line keeps only its ends", () => {
    const line = new Float64Array([0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
    expect(Array.from(simplify(line, 0.01))).toEqual([0, 0, 4, 4]);
  });

  test("a corner is kept", () => {
    const corner = new Float64Array([0, 0, 1, 0, 2, 0, 2, 1, 2, 2]);
    expect(Array.from(simplify(corner, 0.01))).toEqual([0, 0, 2, 0, 2, 2]);
  });

  test("a closed circle stays within the tolerance with far fewer points", () => {
    const count = 20000;
    const circle = new Float64Array((count + 1) * 2);
    for (let i = 0; i <= count; i++) {
      const angle = (i / count) * Math.PI * 2;
      circle[i * 2] = 100 * Math.cos(angle);
      circle[i * 2 + 1] = 100 * Math.sin(angle);
    }
    const out = simplify(circle, 0.02);
    expect(out.length / 2).toBeLessThan(400);
    expect(out[0]).toBe(circle[0]);
    expect(out[out.length - 2]).toBe(circle[circle.length - 2]);
    expect(worstDeviation(circle, out)).toBeLessThanOrEqual(0.02 + 1e-9);
  });

  test("two points or fewer come back as they are", () => {
    expect(Array.from(simplify(new Float64Array([1, 2, 3, 4]), 1))).toEqual([1, 2, 3, 4]);
  });
});
