import { layOnBed, plotGCode, type Plot, type Plotter } from "@/lib/gcode";
import type { Circle } from "./pen";
import type { StaveDrawing } from "./stave";

/** Sides a ring is plotted with. */
const RING_SEGMENTS = 32;

/** A circle as a closed polyline. */
function circleLine({ x, y, r }: Circle): Float64Array {
  const line = new Float64Array((RING_SEGMENTS + 1) * 2);
  for (let i = 0; i <= RING_SEGMENTS; i++) {
    const angle = (i / RING_SEGMENTS) * Math.PI * 2;
    line[i * 2] = x + r * Math.cos(angle);
    line[i * 2 + 1] = y + r * Math.sin(angle);
  }
  return line;
}

function reverse(line: Float64Array): Float64Array {
  const out = new Float64Array(line.length);
  for (let i = 0; i < line.length; i += 2) {
    out[i] = line[line.length - 2 - i];
    out[i + 1] = line[line.length - 1 - i];
  }
  return out;
}

/**
 * Every line the pen draws, in an order that keeps it near where it stopped: each next line is the nearest one left,
 * drawn from whichever end is nearer.
 */
export function stavePolylines(drawing: StaveDrawing): Float64Array[] {
  const left: Float64Array[] = [...drawing.lines, ...drawing.rings.map(circleLine)];
  const ordered: Float64Array[] = [];
  let penX = drawing.box.minX;
  let penY = drawing.box.maxY;
  while (left.length > 0) {
    let best = 0;
    let bestDistance = Infinity;
    let reversed = false;
    left.forEach((line, i) => {
      const fromStart = Math.hypot(line[0] - penX, line[1] - penY);
      const fromEnd = Math.hypot(line[line.length - 2] - penX, line[line.length - 1] - penY);
      if (fromStart < bestDistance) [best, bestDistance, reversed] = [i, fromStart, false];
      if (fromEnd < bestDistance) [best, bestDistance, reversed] = [i, fromEnd, true];
    });
    const [line] = left.splice(best, 1);
    const drawn = reversed ? reverse(line) : line;
    ordered.push(drawn);
    penX = drawn[drawn.length - 2];
    penY = drawn[drawn.length - 1];
  }
  return ordered;
}

/** The drawing laid on `plotter`'s bed. */
export function stavePlot(drawing: StaveDrawing, plotter: Plotter): Plot {
  return layOnBed(stavePolylines(drawing), drawing.box, plotter);
}

/** Letters a G-code comment can carry: plain ASCII, as some senders choke on anything else. */
export function asciiOnly(text: string): string {
  return text
    .replaceAll("þ", "th")
    .replaceAll("ð", "dh")
    .replaceAll("æ", "ae")
    .normalize("NFD")
    .replace(/[^\x20-\x7e]/g, "");
}

/** The drawing as G-code for `plotter`, headed with which stave it is. */
export function staveGCode(drawing: StaveDrawing, plotter: Plotter, notes: readonly string[]): string {
  return plotGCode(stavePlot(drawing, plotter), plotter, "Stave Book", notes.map(asciiOnly));
}
