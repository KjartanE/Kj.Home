import { describe, expect, test } from "bun:test";
import { layOnBed, PLOTTER } from "@/lib/gcode";
import { drawSystem, polylines } from "./engine";
import { estimatePlot, lsystemGCode } from "./plot";
import { systemNamed } from "./systems";

describe("estimatePlot", () => {
  test("agrees with the plot laid out in full", () => {
    for (const name of ["koch", "plant", "hilbert", "penrose"]) {
      const system = systemNamed(name);
      const drawing = drawSystem(system, system.generations, system.angle);
      const estimate = estimatePlot(drawing, PLOTTER);
      const plot = layOnBed(polylines(drawing), drawing.box, PLOTTER);
      expect([name, estimate.widthMm]).toEqual([name, plot.widthMm]);
      expect(estimate.heightMm).toBeCloseTo(plot.heightMm, 9);
      // Simplifying drops points within a fiftieth of a millimetre, so the lengths barely differ.
      expect(Math.abs(estimate.drawMm / plot.drawMm - 1)).toBeLessThan(0.001);
      expect(Math.abs(estimate.travelMm - plot.travelMm)).toBeLessThan(0.1);
    }
  });
});

describe("lsystemGCode", () => {
  test("heads the file with the system, and lifts the pen between the plant's branches", () => {
    const plant = systemNamed("plant");
    const drawing = drawSystem(plant, 3, plant.angle);
    const { text, lines } = lsystemGCode(drawing, PLOTTER, plant, 25, 3);
    expect(text).toContain("; System: Fractal plant");
    expect(text).toContain("; Rule X: F+[[X]-X]-F[-FX]+X");
    expect(text).toContain("; Angle: 25 deg, generations: 3");
    expect(lines).toBeGreaterThan(1);
    expect(/^[\x09\x0a\x20-\x7e]*$/.test(text)).toBe(true);
  });
});
