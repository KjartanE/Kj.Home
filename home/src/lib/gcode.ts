import { simplify } from "./simplify";

/*
 * Drawings as G-code for a pen plotter that lifts its pen on Z: a set of polylines in screen units (y runs down),
 * fitted onto the bed inside its margin and turned to machine Y up, so the paper shows what the screen did. Spirograph
 * writes its one unbroken curve itself; this is for drawings made of many lines, such as an L-system's branches.
 */

/** A plotter's bed and pen, in millimetres and millimetres a minute. */
export interface Plotter {
  bedWidth: number;
  bedHeight: number;
  /** Kept clear of ink on every side of the bed. */
  margin: number;
  /** How fast the pen moves while drawing. */
  feedRate: number;
  /** How fast it moves lifted, between lines. */
  travelSpeed: number;
  penUpZ: number;
  penDownZ: number;
}

/** Kjartan's plotter, as Spirograph sets it up. */
export const PLOTTER: Plotter = {
  bedWidth: 200,
  bedHeight: 200,
  margin: 10,
  feedRate: 1000,
  travelSpeed: 3000,
  penUpZ: 3,
  penDownZ: 0
};

export const PLOTTER_RANGES: Readonly<Record<keyof Plotter, { min: number; max: number; step: number }>> = {
  bedWidth: { min: 50, max: 500, step: 1 },
  bedHeight: { min: 50, max: 500, step: 1 },
  margin: { min: 0, max: 50, step: 1 },
  feedRate: { min: 100, max: 5000, step: 50 },
  travelSpeed: { min: 500, max: 10000, step: 100 },
  penUpZ: { min: 0, max: 10, step: 0.5 },
  penDownZ: { min: -2, max: 5, step: 0.1 }
};

/** The plotted lines are never further than this from the drawing's: well under any pen's line. */
export const TOLERANCE_MM = 0.02;

/** A line that starts this close to where the pen stopped carries on without lifting it. */
const JOIN_MM = 0.001;

/** An axis-aligned box, in the drawing's units. */
export interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** A drawing laid on the bed. */
export interface Plot {
  /** Each polyline in millimetres on the bed, machine Y up, simplified to within `TOLERANCE_MM`. */
  paths: Float64Array[];
  /** Millimetres on the bed per unit of the drawing. */
  scale: number;
  /** The drawing's size on the bed. */
  widthMm: number;
  heightMm: number;
  /** How far the pen draws, and how far it travels lifted between lines. */
  drawMm: number;
  travelMm: number;
  /** How long the plot takes at the plotter's speeds, in seconds. */
  seconds: number;
  /** Points in all the paths. */
  points: number;
}

function distance(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

/**
 * `polylines` (x, y pairs in the drawing's units, y down) laid on `plotter`'s bed: scaled to fit inside its margin,
 * centred, flipped to machine Y up and simplified. `box` is the drawing's.
 */
export function layOnBed(polylines: readonly Float64Array[], box: Box, plotter: Plotter): Plot {
  const width = Math.max(1e-9, box.maxX - box.minX);
  const height = Math.max(1e-9, box.maxY - box.minY);
  const availableWidth = Math.max(1, plotter.bedWidth - plotter.margin * 2);
  const availableHeight = Math.max(1, plotter.bedHeight - plotter.margin * 2);
  const scale = Math.min(availableWidth / width, availableHeight / height);
  const centreX = (box.minX + box.maxX) / 2;
  const centreY = (box.minY + box.maxY) / 2;
  const bedX = plotter.bedWidth / 2;
  const bedY = plotter.bedHeight / 2;

  const paths: Float64Array[] = [];
  let drawMm = 0;
  let travelMm = 0;
  let points = 0;
  // The pen starts at the origin, lifted.
  let penX = 0;
  let penY = 0;
  for (const line of polylines) {
    if (line.length < 4) continue;
    const onBed = new Float64Array(line.length);
    for (let i = 0; i < line.length; i += 2) {
      onBed[i] = (line[i] - centreX) * scale + bedX;
      onBed[i + 1] = bedY - (line[i + 1] - centreY) * scale;
    }
    const path = simplify(onBed, TOLERANCE_MM);
    travelMm += distance(penX, penY, path[0], path[1]);
    for (let i = 2; i < path.length; i += 2) drawMm += distance(path[i - 2], path[i - 1], path[i], path[i + 1]);
    penX = path[path.length - 2];
    penY = path[path.length - 1];
    points += path.length / 2;
    paths.push(path);
  }
  travelMm += distance(penX, penY, 0, 0);

  return {
    paths,
    scale,
    widthMm: width * scale,
    heightMm: height * scale,
    drawMm,
    travelMm,
    seconds: (drawMm / plotter.feedRate + travelMm / plotter.travelSpeed) * 60,
    points
  };
}

/** A coordinate as G-code writes it: to the micron, without trailing zeros. */
function mm(value: number): string {
  return String(Math.round(value * 1000) / 1000);
}

/**
 * `plot` as G-code: millimetres, absolute positions, the pen lifted on Z between lines and lowered to draw each one.
 * `title` and `notes` head the file as comments. Plain ASCII throughout: some senders choke on anything else.
 */
export function plotGCode(plot: Plot, plotter: Plotter, title: string, notes: readonly string[]): string {
  const up = `G1 Z${plotter.penUpZ} F${plotter.travelSpeed} ; Pen up`;
  const down = `G1 Z${plotter.penDownZ} F${plotter.feedRate} ; Pen down`;
  const lines: string[] = [
    `; ${title} G-Code`,
    `; Generated: ${new Date().toISOString()}`,
    ";",
    ...notes.map((note) => `; ${note}`),
    ";",
    "; Machine Settings:",
    `; Bed Size: ${plotter.bedWidth} x ${plotter.bedHeight} mm, margin ${plotter.margin} mm`,
    `; Feed Rate: ${plotter.feedRate} mm/min`,
    `; Travel Speed: ${plotter.travelSpeed} mm/min`,
    `; Pen Up Z: ${plotter.penUpZ} mm`,
    `; Pen Down Z: ${plotter.penDownZ} mm`,
    `; Drawing: ${mm(plot.widthMm)} x ${mm(plot.heightMm)} mm`,
    `; Lines: ${plot.paths.length}, points: ${plot.points} (within ${TOLERANCE_MM} mm)`,
    ";",
    "G21 ; Set units to millimeters",
    "G90 ; Absolute positioning",
    up,
    ""
  ];

  let penDown = false;
  let atX = 0;
  let atY = 0;
  for (const path of plot.paths) {
    const carryOn = penDown && distance(atX, atY, path[0], path[1]) < JOIN_MM;
    if (!carryOn) {
      if (penDown) lines.push(up);
      lines.push(`G1 X${mm(path[0])} Y${mm(path[1])} F${plotter.travelSpeed}`);
      lines.push(down);
      penDown = true;
    }
    for (let i = 2; i < path.length; i += 2) lines.push(`G1 X${mm(path[i])} Y${mm(path[i + 1])}`);
    atX = path[path.length - 2];
    atY = path[path.length - 1];
  }

  if (penDown) lines.push(up);
  lines.push(`G1 X0 Y0 F${plotter.travelSpeed} ; Return to origin`);
  lines.push("M84 ; Disable steppers (optional)");
  lines.push("");
  lines.push("; Statistics:");
  lines.push(`; Drawing distance: ${Math.round(plot.drawMm)} mm, travel ${Math.round(plot.travelMm)} mm`);
  const minutes = Math.floor(plot.seconds / 60);
  lines.push(`; Estimated plot time: ${minutes}m ${Math.round(plot.seconds % 60)}s`);
  return lines.join("\n");
}
