import { describe, expect, test } from "bun:test";
import { estimatePlot, generateGCode, plotPath, TOLERANCE_MM } from "./gcode";
import { computeBBox, sampleCurve } from "./math";
import { DEFAULT_PARAMS, type SpirographParams } from "./types";

const BED = { gcodeWidth: 200, gcodeHeight: 150, gcodeMargin: 10 };

function length(xy: Float64Array): number {
  let total = 0;
  for (let i = 2; i < xy.length; i += 2) total += Math.hypot(xy[i] - xy[i - 2], xy[i + 1] - xy[i - 1]);
  return total;
}

describe("plotPath", () => {
  test("fits the drawing inside the bed's margin, touching it on the tighter side", () => {
    const { xy } = plotPath({ ...DEFAULT_PARAMS, ...BED });
    const box = computeBBox(xy);
    expect(box.minX).toBeGreaterThanOrEqual(10 - 1e-6);
    expect(box.maxX).toBeLessThanOrEqual(190 + 1e-6);
    expect(box.minY).toBeGreaterThanOrEqual(10 - 1e-6);
    expect(box.maxY).toBeLessThanOrEqual(140 + 1e-6);
    expect(box.maxY - box.minY).toBeCloseTo(130, 1);
  });

  test("the paper shows what the screen does: the screen's y runs down, the machine's up", () => {
    // One arm a quarter turn on, so the curve starts straight below the hub on screen (+y is down there).
    const p: SpirographParams = {
      ...DEFAULT_PARAMS,
      ...BED,
      arm1Phase: Math.PI / 2,
      arm2Radius: 1,
      arm3Enabled: false
    };
    const { xy } = plotPath(p);
    // Below the hub on screen is low on the bed.
    expect(xy[1]).toBeLessThan(75 - 50);
  });

  test("a closed curve is plotted once round, however many rotations are set", () => {
    const once = plotPath({ ...DEFAULT_PARAMS, ...BED, rotations: 1 });
    const thirty = plotPath({ ...DEFAULT_PARAMS, ...BED, rotations: 30 });
    expect(thirty.rotations).toBe(1);
    expect(length(thirty.xy)).toBeCloseTo(length(once.xy), 3);
    // And it ends where it started.
    const end = thirty.xy.length - 2;
    expect(Math.hypot(thirty.xy[end] - thirty.xy[0], thirty.xy[end + 1] - thirty.xy[1])).toBeLessThan(1e-6);
  });

  test("stays within the tolerance of the true curve, with far fewer points than were sampled", () => {
    const p = { ...DEFAULT_PARAMS, ...BED, arm4Enabled: true };
    const path = plotPath(p);
    expect(path.xy.length / 2).toBeLessThan(path.sampled / 4);
    // The true curve, finely sampled and put on the bed the same way, is never far from the plotted polyline.
    const truth = sampleCurve(p, 1, 200000);
    const box = computeBBox(truth);
    const cx = (box.minX + box.maxX) / 2;
    const cy = (box.minY + box.maxY) / 2;
    let worst = 0;
    for (let i = 0; i < truth.length; i += 2 * 50) {
      const x = (truth[i] - cx) * path.scale + 100;
      const y = 75 - (truth[i + 1] - cy) * path.scale;
      let nearest = Infinity;
      for (let j = 2; j < path.xy.length; j += 2) {
        const [ax, ay, bx, by] = [path.xy[j - 2], path.xy[j - 1], path.xy[j], path.xy[j + 1]];
        const dx = bx - ax;
        const dy = by - ay;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
        nearest = Math.min(nearest, Math.hypot(x - ax - t * dx, y - ay - t * dy));
      }
      worst = Math.max(worst, nearest);
    }
    expect(worst).toBeLessThan(TOLERANCE_MM * 2);
  });
});

describe("estimatePlot", () => {
  test("agrees with the exported path's size and length", () => {
    const p = { ...DEFAULT_PARAMS, ...BED };
    const estimate = estimatePlot(p);
    const path = plotPath(p);
    const box = computeBBox(path.xy);
    expect(estimate.widthMm).toBeCloseTo(box.maxX - box.minX, 0);
    expect(estimate.heightMm).toBeCloseTo(box.maxY - box.minY, 0);
    expect(Math.abs(estimate.lengthMm / length(path.xy) - 1)).toBeLessThan(0.005);
    expect(estimate.seconds).toBeCloseTo((estimate.lengthMm / p.gcodeFeedRate) * 60, 6);
  });
});

describe("generateGCode", () => {
  test("lifts the pen on Z, moves to the start, draws, and lifts again, in plain ASCII", () => {
    const result = generateGCode({ ...DEFAULT_PARAMS, ...BED, arm1Phase: -Math.PI / 4 });
    const lines = result.text.split("\n");
    expect(lines).toContain("G21 ; Set units to millimeters");
    expect(lines).toContain("G90 ; Absolute positioning");
    expect(lines.filter((line) => line.startsWith("G1 Z3 "))).toHaveLength(2);
    expect(lines.filter((line) => line.startsWith("G1 Z0 "))).toHaveLength(1);
    const draws = lines.filter((line) => /^G1 X[\d.]+ Y[\d.]+$/.test(line));
    expect(draws).toHaveLength(result.pointsExported - 1);
    expect(result.text).toContain("; Arm 1: R=300, Speed=1, Phase=-45 deg");
    expect(result.text).toContain("; Symmetry: 6-fold");
    expect(/^[\x09\x0a\x20-\x7e]*$/.test(result.text)).toBe(true);
  });
});
