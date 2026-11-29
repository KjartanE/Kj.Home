import { COVERAGE, shown, type Coverage, type Sheet } from "./appearance";
import { clipSegment, hatchThick, PHI, ROOT_EDGE, trianglesIn, uniqueEdges, worldRect, type View } from "./plane";
import { FRAME } from "./tiling";

/*
 * The drawing as an SVG file to print or to plot: the frame is a fixed square, whatever the window, and construction
 * lines, hatching and ink are each a layer, as Inkscape and pen plotters read them.
 */

/** The frame's side on paper, in millimetres. */
const SHEET_MM = 200;
const MM_PER_UNIT = SHEET_MM / FRAME;
/** Lines on paper, in millimetres: hairlines, and hatching far enough apart for a plotter's pen. */
const LINE_MM = 0.25;
const HATCH_SPACING_MM = 1.2;

/** What the file shows: the drawing as it stands, and how it is drawn. */
export interface SvgDrawing {
  sheet: Sheet;
  coverage: Coverage;
  /** Edges the pen has drawn, in its order. */
  drawn: number;
  /** How far the pen's generation has crossfaded in, 0 to 1: the file takes whichever side it is nearer. */
  fade: number;
  /** The line's colour, as #rrggbb. */
  line: string;
  /** Whether thick rhombs in ink are hatched, and how: degrees anticlockwise from +x, and the share of the line's colour. */
  hatch: { angle: number; strength: number } | null;
}

/** A number as the file writes it: to the hundredth, without trailing zeros. */
function number(value: number): string {
  return String(Number(value.toFixed(2)));
}

/** Lines that join end to start, in order, as one path's subpaths: a plotter lifts its pen only between subpaths. */
class PathBuilder {
  private readonly parts: string[] = [];
  private endX = Number.NaN;
  private endY = Number.NaN;

  /** `flip`: the lines come with y running up, as the patch's world has it, and SVG's runs down. */
  constructor(private readonly flip = true) {}

  /** A line from (x1, y1) to (x2, y2), flipped (if asked) to stand as on screen. */
  line(x1: number, y1: number, x2: number, y2: number): void {
    const joined = Math.abs(x1 - this.endX) < 1e-3 && Math.abs(y1 - this.endY) < 1e-3;
    const sign = this.flip ? -1 : 1;
    if (!joined) this.parts.push(`M${number(x1)} ${number(sign * y1)}`);
    this.parts.push(`L${number(x2)} ${number(sign * y2)}`);
    this.endX = x2;
    this.endY = y2;
  }

  get empty(): boolean {
    return this.parts.length === 0;
  }

  toString(): string {
    return this.parts.join("");
  }
}

/** Hatching for the convex polygon `corners` (x, y pairs): lines at `angle` degrees, `spacing` apart, through the origin. */
function hatchInto(path: PathBuilder, corners: ArrayLike<number>, angle: number, spacing: number): void {
  const radians = (angle * Math.PI) / 180;
  const [dx, dy] = [Math.cos(radians), Math.sin(radians)];
  // How far each corner is across the hatching, measured along its normal.
  const across = [0, 1, 2, 3].map((corner) => -dy * corners[corner * 2] + dx * corners[corner * 2 + 1]);
  const first = Math.ceil(Math.min(...across) / spacing);
  const last = Math.floor(Math.max(...across) / spacing);
  for (let line = first; line <= last; line++) {
    const level = line * spacing;
    const ends: [number, number][] = [];
    for (let corner = 0; corner < 4; corner++) {
      const next = (corner + 1) % 4;
      const [a, b] = [across[corner] - level, across[next] - level];
      if ((a < 0 && b >= 0) || (a >= 0 && b < 0)) {
        const t = a / (a - b);
        ends.push([
          corners[corner * 2] + (corners[next * 2] - corners[corner * 2]) * t,
          corners[corner * 2 + 1] + (corners[next * 2 + 1] - corners[corner * 2 + 1]) * t
        ]);
      }
    }
    if (ends.length === 2 && Math.hypot(ends[1][0] - ends[0][0], ends[1][1] - ends[0][1]) > 1e-3) {
      path.line(ends[0][0], ends[0][1], ends[1][0], ends[1][1]);
    }
  }
}

function layer(id: string, label: string, attributes: string, path: PathBuilder): string {
  const d = path.empty ? "" : `\n    <path d="${path}"/>`;
  return `  <g id="${id}" inkscape:groupmode="layer" inkscape:label="${label}" ${attributes}>${d}\n  </g>`;
}

/** The drawing as an SVG document. */
export function penroseSvg({ sheet, coverage, drawn, fade, line, hatch }: SvgDrawing): string {
  const side = Math.round(fade);
  const construction = new PathBuilder();
  const ink = new PathBuilder();
  const { c0, c1, cp } = coverage.edges;
  for (let n = 1; n <= sheet.max; n++) {
    const { positions } = sheet.generations[n - 1];
    const start = sheet.edgeStarts[n - 1];
    for (let edge = start; edge < sheet.edgeStarts[n]; edge++) {
      const value = shown(c0[edge], c1[edge], cp[edge], edge, drawn, side);
      const path = value >= COVERAGE[2] ? ink : value >= COVERAGE[1] ? construction : null;
      if (!path) continue;
      const at = (edge - start) * 6;
      path.line(positions[at], positions[at + 1], positions[at + 3], positions[at + 4]);
    }
  }

  const hatching = new PathBuilder();
  if (hatch) {
    const spacing = HATCH_SPACING_MM / MM_PER_UNIT;
    sheet.thick.forEach((tile, index) => {
      const n = sheet.tileGeneration[tile];
      const local = tile - sheet.tileStarts[n - 1];
      const closedAt = sheet.edgeStarts[n - 1] + sheet.tiles[n - 1].closedAt[local];
      if (
        shown(coverage.hatch.c0[index], coverage.hatch.c1[index], coverage.hatch.cp[index], closedAt, drawn, side) < 1
      )
        return;
      hatchInto(hatching, sheet.tiles[n - 1].corners.subarray(local * 8, local * 8 + 8), hatch.angle, spacing);
    });
  }

  const half = FRAME / 2;
  const stroke = `fill="none" stroke="${line}" stroke-width="${number(LINE_MM / MM_PER_UNIT)}" stroke-linecap="round" stroke-linejoin="round"`;
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${SHEET_MM}mm" height="${SHEET_MM}mm" viewBox="${-half} ${-half} ${FRAME} ${FRAME}">`,
    `  <title>Penrose tiling</title>`,
    layer("construction", "1 construction", `opacity="${COVERAGE[1]}" ${stroke}`, construction),
    layer("hatch", "2 hatch", `opacity="${number(hatch?.strength ?? 1)}" ${stroke}`, hatching),
    layer("ink", "3 ink", stroke, ink),
    `</svg>`,
    ``
  ].join("\n");
}

/** What the plane's file shows: the view on the Stage as it stands, and how it is drawn. */
export interface PlaneSvgDrawing {
  view: View;
  /** The Stage in CSS pixels, and its centre crossing, where the view's point is. */
  width: number;
  height: number;
  pinX: number;
  pinY: number;
  /** How deep the Stage shows the tiling. */
  depth: number;
  /** The line's colour, as #rrggbb. */
  line: string;
  /** Whether thick rhombs are hatched, and how: degrees clockwise from +x, and the share of the line's colour. */
  hatch: { angle: number; strength: number } | null;
}

/**
 * The plane as the Stage shows it, as an SVG document: the view's longer side 200 mm, every line cut at its edge, each
 * rhomb edge drawn once, and the hatching (far enough apart for a plotter's pen) its own layer under the ink.
 */
export function planeSvg({ view, width, height, pinX, pinY, depth, line, hatch }: PlaneSvgDrawing): string {
  const mmPerPx = SHEET_MM / Math.max(width, height);
  const rect = worldRect(view, width, height, pinX, pinY);
  const triangles = trianglesIn(rect, depth);
  const mmX = (worldX: number) => ((worldX - view.x) * view.zoom + pinX) * mmPerPx;
  const mmY = (worldY: number) => ((worldY - view.y) * view.zoom + pinY) * mmPerPx;
  const add = (path: PathBuilder, x1: number, y1: number, x2: number, y2: number) => {
    const inside = clipSegment(x1, y1, x2, y2, rect);
    if (inside) path.line(mmX(inside[0]), mmY(inside[1]), mmX(inside[2]), mmY(inside[3]));
  };

  const ink = new PathBuilder(false);
  const edges = uniqueEdges(triangles, ROOT_EDGE / PHI ** depth);
  for (let i = 0; i < edges.length; i += 4) add(ink, edges[i], edges[i + 1], edges[i + 2], edges[i + 3]);

  const hatching = new PathBuilder(false);
  if (hatch) {
    const spacing = HATCH_SPACING_MM / (mmPerPx * view.zoom);
    hatchThick(triangles, hatch.angle, spacing, (x1, y1, x2, y2) => add(hatching, x1, y1, x2, y2));
  }

  const widthMm = number(width * mmPerPx);
  const heightMm = number(height * mmPerPx);
  const stroke = `fill="none" stroke="${line}" stroke-width="${LINE_MM}" stroke-linecap="round" stroke-linejoin="round"`;
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${widthMm}mm" height="${heightMm}mm" viewBox="0 0 ${widthMm} ${heightMm}">`,
    `  <title>Penrose tiling, infinite plane</title>`,
    layer("hatch", "1 hatch", `opacity="${number(hatch?.strength ?? 1)}" ${stroke}`, hatching),
    layer("ink", "2 ink", stroke, ink),
    `</svg>`,
    ``
  ].join("\n");
}
