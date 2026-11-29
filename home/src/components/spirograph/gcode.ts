import { downloadBlob } from "@/lib/download";
import { toDegrees } from "@/lib/format";
import { drawnRotations, formatRotations, formatSymmetry, getActiveArms, symmetry } from "./harmonics";
import { computeBBox, sampleCurve, screenDensity, TAU, type BBox } from "./math";
import { simplify } from "@/lib/simplify";
import type { SpirographParams } from "./types";

/*
 * The pattern as G-code for a pen plotter that lifts its pen on Z: one pen-down stroke, fitted to the bed inside
 * its margin, as the screen shows it (machine Y up). A closed curve is plotted once round.
 */

/** No segment of the sampled path is longer than this on paper, before it is simplified. */
const SAMPLE_MM = 0.2;
/** The plotted path is never further than this from the curve: well under any pen's line. */
export const TOLERANCE_MM = 0.02;
const MAX_POINTS = 4_000_000;
/** Enough points to measure the curve's box and length to a small fraction of a millimetre. */
const ESTIMATE_POINTS = 120_000;

interface Fit {
  scale: number;
  centreX: number;
  centreY: number;
  width: number;
  height: number;
}

/** Millimetres per unit, and the box's centre, to fit `box` on the bed inside its margin. */
function fitBed(params: SpirographParams, box: BBox): Fit {
  const width = Math.max(1e-6, box.maxX - box.minX);
  const height = Math.max(1e-6, box.maxY - box.minY);
  const availableWidth = Math.max(1, params.gcodeWidth - params.gcodeMargin * 2);
  const availableHeight = Math.max(1, params.gcodeHeight - params.gcodeMargin * 2);
  const scale = Math.min(availableWidth / width, availableHeight / height);
  return { scale, centreX: (box.minX + box.maxX) / 2, centreY: (box.minY + box.maxY) / 2, width, height };
}

/** How far the pen travels in a rotation, in the arms' units, at its fastest (a scale drift grows the arms). */
function fastestTravel(params: SpirographParams, rotations: number): number {
  const growth = Math.max(1, 1 + params.scaleOffset * rotations);
  const turning = getActiveArms(params).reduce((sum, arm) => sum + arm.radius * Math.abs(arm.speed), 0);
  return TAU * turning * growth + Math.abs(params.radialOffset);
}

export interface PlotEstimate {
  /** The drawing's size on the bed, in millimetres. */
  widthMm: number;
  heightMm: number;
  /** How far the pen draws, in millimetres. */
  lengthMm: number;
  /** How long that takes at the feed rate, in seconds. */
  seconds: number;
}

/** The plot's size, length and time, measured on a screen-fine sample: quick enough to show as settings change. */
export function estimatePlot(params: SpirographParams): PlotEstimate {
  const rotations = drawnRotations(params);
  const xy = sampleCurve(params, rotations, screenDensity(params, rotations, ESTIMATE_POINTS));
  const fit = fitBed(params, computeBBox(xy));
  let length = 0;
  for (let i = 2; i < xy.length; i += 2) length += Math.hypot(xy[i] - xy[i - 2], xy[i + 1] - xy[i - 1]);
  const lengthMm = length * fit.scale;
  return {
    widthMm: fit.width * fit.scale,
    heightMm: fit.height * fit.scale,
    lengthMm,
    seconds: (lengthMm / params.gcodeFeedRate) * 60
  };
}

export interface PlotPath {
  /** The path on the bed in millimetres, x, y pairs, machine Y up. */
  xy: Float64Array;
  /** The points sampled before simplifying. */
  sampled: number;
  scale: number;
  rotations: number;
}

/** The pen's path on the bed: sampled finely, fitted inside the margin, turned to machine Y up, then simplified. */
export function plotPath(params: SpirographParams): PlotPath {
  const rotations = drawnRotations(params);
  // A first, screen-fine pass sizes the drawing, which sets how finely to sample it on paper.
  const rough = fitBed(params, computeBBox(sampleCurve(params, rotations, screenDensity(params, rotations, 200_000))));
  const wanted = Math.ceil((fastestTravel(params, rotations) * rough.scale * 1.25) / SAMPLE_MM);
  const perRotation = Math.max(720, Math.min(wanted, Math.floor(MAX_POINTS / Math.max(rotations, 1e-9))));
  const dense = sampleCurve(params, rotations, perRotation);

  const fit = fitBed(params, computeBBox(dense));
  const bedX = params.gcodeWidth / 2;
  const bedY = params.gcodeHeight / 2;
  for (let i = 0; i < dense.length; i += 2) {
    dense[i] = (dense[i] - fit.centreX) * fit.scale + bedX;
    // The screen's y runs down, the machine's up: flip, so the paper shows what the screen did.
    dense[i + 1] = bedY - (dense[i + 1] - fit.centreY) * fit.scale;
  }
  return { xy: simplify(dense, TOLERANCE_MM), sampled: dense.length / 2, scale: fit.scale, rotations };
}

export interface GCodeResult {
  text: string;
  pointsExported: number;
  distanceMm: number;
  estimatedSeconds: number;
}

/** A coordinate as G-code writes it: to the micron, without trailing zeros. */
function mm(value: number): string {
  return String(Math.round(value * 1000) / 1000);
}

export function generateGCode(params: SpirographParams): GCodeResult {
  const path = plotPath(params);
  const { xy } = path;
  const count = xy.length / 2;

  const lines: string[] = [];
  lines.push("; Spirograph G-Code");
  lines.push(`; Generated: ${new Date().toISOString()}`);
  lines.push(";");
  lines.push("; Pattern Settings:");
  // Plain ASCII throughout: some senders choke on anything else, even in comments.
  getActiveArms(params).forEach((arm, index) => {
    lines.push(
      `; Arm ${index + 1}: R=${arm.radius}, Speed=${arm.speed}, Phase=${Math.round(toDegrees(arm.phase))} deg`
    );
  });
  lines.push(
    `; Drift: radial ${params.radialOffset}, phase ${params.phaseOffset} deg, scale ${params.scaleOffset} per rotation`
  );
  lines.push(`; Rotations: ${formatRotations(path.rotations)} (set to ${params.rotations})`);
  lines.push(`; Symmetry: ${formatSymmetry(symmetry(params))}`);
  lines.push(";");
  lines.push("; Machine Settings:");
  lines.push(`; Bed Size: ${params.gcodeWidth} x ${params.gcodeHeight} mm`);
  lines.push(`; Feed Rate: ${params.gcodeFeedRate} mm/min`);
  lines.push(`; Travel Speed: ${params.gcodeTravelSpeed} mm/min`);
  lines.push(`; Pen Up Z: ${params.gcodePenUpZ} mm`);
  lines.push(`; Pen Down Z: ${params.gcodePenDownZ} mm`);
  lines.push(`; Scale Factor: ${path.scale.toFixed(4)}`);
  lines.push(`; Total Points: ${count} (simplified to within ${TOLERANCE_MM} mm from ${path.sampled})`);
  lines.push(";");

  lines.push("G21 ; Set units to millimeters");
  lines.push("G90 ; Absolute positioning");
  lines.push(`G1 Z${params.gcodePenUpZ} F${params.gcodeTravelSpeed} ; Pen up`);
  lines.push("");

  lines.push("; Move to start position");
  lines.push(`G1 X${mm(xy[0])} Y${mm(xy[1])} F${params.gcodeTravelSpeed}`);
  lines.push(`G1 Z${params.gcodePenDownZ} F${params.gcodeFeedRate} ; Pen down`);
  lines.push("");
  lines.push("; Begin drawing spirograph");

  let distance = 0;
  for (let i = 1; i < count; i++) {
    distance += Math.hypot(xy[i * 2] - xy[i * 2 - 2], xy[i * 2 + 1] - xy[i * 2 - 1]);
    lines.push(`G1 X${mm(xy[i * 2])} Y${mm(xy[i * 2 + 1])}`);
  }

  lines.push("");
  lines.push(`G1 Z${params.gcodePenUpZ} F${params.gcodeTravelSpeed} ; Pen up`);
  lines.push(`G1 X0 Y0 F${params.gcodeTravelSpeed} ; Return to origin`);
  lines.push("M84 ; Disable steppers (optional)");
  lines.push("");
  lines.push("; Statistics:");
  lines.push(`; Drawing distance: ${Math.round(distance)} mm`);
  const estimatedSeconds = (distance / params.gcodeFeedRate) * 60;
  const minutes = Math.floor(estimatedSeconds / 60);
  const seconds = Math.round(estimatedSeconds % 60);
  lines.push(`; Estimated draw time: ${minutes}m ${seconds}s`);

  return { text: lines.join("\n"), pointsExported: count, distanceMm: distance, estimatedSeconds };
}

export function downloadGCode(params: SpirographParams): GCodeResult {
  const result = generateGCode(params);
  if (result.pointsExported > 0) {
    downloadBlob(new Blob([result.text], { type: "text/plain" }), `spirograph_${Date.now()}.gcode`);
  }
  return result;
}
