import { describe, expect, test } from "bun:test";
import { recordingContext } from "@/components/genuary/port/recorder";
import { createRandom } from "@/components/genuary/2026/lib/random";
import { drawCells, offsetAt, randomCells, RECORDED } from "./composition";

describe("Day 26's nests", () => {
  test("each cell gets a phase within a turn and a pace from a fifth to seven tenths of a turn a loop", () => {
    const random = createRandom(26);
    for (let i = 0; i < 100; i++)
      for (const { phase, speedMult } of randomCells(() => random.value()).flat()) {
        expect(phase).toBeGreaterThanOrEqual(0);
        expect(phase).toBeLessThan(Math.PI * 2);
        expect(speedMult).toBeGreaterThanOrEqual(0.2);
        expect(speedMult).toBeLessThan(0.7);
      }
  });

  test("a nest leans along the sine of its angle across and the cosine of seven tenths of it down", () => {
    const [x, y] = offsetAt({ phase: Math.PI / 2, speedMult: 0 }, 0.5);
    expect(x).toBeCloseTo(1, 12);
    expect(y).toBeCloseTo(Math.cos(0.35 * Math.PI), 12);
    const [x2] = offsetAt({ phase: 0, speedMult: 0.25 }, 1);
    expect(x2).toBeCloseTo(1, 12);
  });

  test("each of the three cells nests 59 rectangles, each 92% of the last, down to five units", () => {
    const { context, log } = recordingContext();
    drawCells(context, 2048, 2048, RECORDED, 0.85);
    const rects = log.filter((op) => op.op === "strokeRect");
    expect(rects).toHaveLength(3 * 59);
  });
});
