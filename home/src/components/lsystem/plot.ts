import { layOnBed, plotGCode, type Plotter } from "@/lib/gcode";
import { polylines, type Drawing } from "./engine";
import type { LSystem } from "./systems";

/** A drawing's plot, measured without laying it out: every line is one step long, so this is quick enough to show live. */
export interface PlotEstimate {
  widthMm: number;
  heightMm: number;
  /** How far the pen draws, and travels lifted. */
  drawMm: number;
  travelMm: number;
  seconds: number;
}

export function estimatePlot(drawing: Drawing, plotter: Plotter): PlotEstimate {
  const { box } = drawing;
  const width = Math.max(1e-9, box.maxX - box.minX);
  const height = Math.max(1e-9, box.maxY - box.minY);
  const scale = Math.min(
    Math.max(1, plotter.bedWidth - plotter.margin * 2) / width,
    Math.max(1, plotter.bedHeight - plotter.margin * 2) / height
  );
  // On the bed, x = (x - centre) * scale + bed centre, and y the same, flipped.
  const toBedX = (x: number) => (x - (box.minX + box.maxX) / 2) * scale + plotter.bedWidth / 2;
  const toBedY = (y: number) => plotter.bedHeight / 2 - (y - (box.minY + box.maxY) / 2) * scale;

  let travel = 0;
  let penX = 0;
  let penY = 0;
  for (let i = 0; i < drawing.starts.length; i++) {
    const first = drawing.starts[i];
    const last = (i + 1 < drawing.starts.length ? drawing.starts[i + 1] : drawing.points) - 1;
    const x = toBedX(drawing.xy[first * 2]);
    const y = toBedY(drawing.xy[first * 2 + 1]);
    travel += Math.hypot(x - penX, y - penY);
    penX = toBedX(drawing.xy[last * 2]);
    penY = toBedY(drawing.xy[last * 2 + 1]);
  }
  travel += Math.hypot(penX, penY);

  const drawMm = drawing.segments * scale;
  return {
    widthMm: (box.maxX - box.minX) * scale,
    heightMm: (box.maxY - box.minY) * scale,
    drawMm,
    travelMm: travel,
    seconds: (drawMm / plotter.feedRate + travel / plotter.travelSpeed) * 60
  };
}

/** The drawing as G-code for `plotter`, headed with the system it came from. */
export function lsystemGCode(
  drawing: Drawing,
  plotter: Plotter,
  system: LSystem,
  angle: number,
  generations: number
): { text: string; lines: number; points: number } {
  const plot = layOnBed(polylines(drawing), drawing.box, plotter);
  const notes = [
    `System: ${system.title}`,
    `Axiom: ${system.axiom}`,
    ...Object.entries(system.rules).map(([symbol, rule]) => `Rule ${symbol}: ${rule || "(dropped)"}`),
    `Angle: ${angle} deg, generations: ${generations}`
  ];
  return { text: plotGCode(plot, plotter, "L-System", notes), lines: plot.paths.length, points: plot.points };
}
