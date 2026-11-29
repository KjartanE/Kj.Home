import { describe, expect, test } from "bun:test";
import { layOnBed, PLOTTER, plotGCode, type Box } from "./gcode";

const bed = { ...PLOTTER, bedWidth: 200, bedHeight: 150, margin: 10 };

function boxOf(lines: Float64Array[]): Box {
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const line of lines) {
    for (let i = 0; i < line.length; i += 2) {
      box.minX = Math.min(box.minX, line[i]);
      box.maxX = Math.max(box.maxX, line[i]);
      box.minY = Math.min(box.minY, line[i + 1]);
      box.maxY = Math.max(box.maxY, line[i + 1]);
    }
  }
  return box;
}

// An L on the screen: down from the top left, then right along the bottom; and a separate tick.
const drawing = [new Float64Array([0, 0, 0, 10, 20, 10]), new Float64Array([30, 0, 30, 2])];

describe("layOnBed", () => {
  test("fits the drawing inside the margin, centred, touching it on the tighter side", () => {
    const plot = layOnBed(drawing, boxOf(drawing), bed);
    const box = boxOf(plot.paths);
    // 30 by 10 units in 180 by 130 mm: the width is the tighter side.
    expect(plot.scale).toBeCloseTo(6, 9);
    expect(box.minX).toBeCloseTo(10, 9);
    expect(box.maxX).toBeCloseTo(190, 9);
    expect((box.minY + box.maxY) / 2).toBeCloseTo(75, 9);
    expect([plot.widthMm, plot.heightMm]).toEqual([180, 60]);
  });

  test("the paper shows what the screen does: the screen's y runs down, the machine's up", () => {
    const plot = layOnBed(drawing, boxOf(drawing), bed);
    const [start] = plot.paths;
    // The L's first point is its top: high on the bed.
    expect(start[1]).toBeGreaterThan(start[3]);
  });

  test("measures what the pen draws and how far it travels lifted", () => {
    const plot = layOnBed(drawing, boxOf(drawing), bed);
    expect(plot.drawMm).toBeCloseTo((10 + 20 + 2) * 6, 9);
    expect(plot.points).toBe(5);
    expect(plot.seconds).toBeCloseTo((plot.drawMm / bed.feedRate + plot.travelMm / bed.travelSpeed) * 60, 9);
  });
});

describe("plotGCode", () => {
  test("lifts the pen between lines and lowers it for each, in plain ASCII", () => {
    const plot = layOnBed(drawing, boxOf(drawing), bed);
    const text = plotGCode(plot, bed, "Test", ["System: test"]);
    const lines = text.split("\n");
    expect(lines).toContain("G21 ; Set units to millimeters");
    expect(lines).toContain("; System: test");
    expect(lines.filter((line) => line.startsWith("G1 Z0 "))).toHaveLength(2);
    // Up at the start, between the two lines, and at the end.
    expect(lines.filter((line) => line.startsWith("G1 Z3 "))).toHaveLength(3);
    expect(lines.filter((line) => /^G1 X[\d.]+ Y[\d.]+$/.test(line))).toHaveLength(3);
    expect(/^[\x09\x0a\x20-\x7e]*$/.test(text)).toBe(true);
  });

  test("carries on without lifting the pen where a line starts where the last one stopped", () => {
    const joined = [new Float64Array([0, 0, 10, 0]), new Float64Array([10, 0, 10, 10])];
    const text = plotGCode(layOnBed(joined, boxOf(joined), bed), bed, "Test", []);
    expect(text.split("\n").filter((line) => line.startsWith("G1 Z0 "))).toHaveLength(1);
  });
});
