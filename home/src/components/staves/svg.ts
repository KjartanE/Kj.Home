import { LIGHT_PAPER } from "@/lib/paper";
import type { StaveDrawing } from "./stave";

/*
 * A stave as an SVG file to print or to plot: the longer side 200 mm, as Penrose's sheet is, in one Inkscape layer,
 * the pen 0.3 mm wide.
 */

const SHEET_MM = 200;
/** Paper kept around the stave, as a share of its longer side. */
const MARGIN = 0.06;
const LINE_MM = 0.3;

function number(value: number): string {
  return String(Number(value.toFixed(2)));
}

function escape(text: string): string {
  return text.replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char] ?? char);
}

/** The drawing as an SVG document, titled `title`. */
export function staveSvg(drawing: StaveDrawing, title: string): string {
  const { box } = drawing;
  const width = box.maxX - box.minX;
  const height = box.maxY - box.minY;
  const margin = Math.max(width, height, 1) * MARGIN;
  const viewWidth = width + margin * 2;
  const viewHeight = height + margin * 2;
  const mmPerUnit = SHEET_MM / Math.max(viewWidth, viewHeight);
  const path = drawing.lines
    .map((line) => {
      let d = `M${number(line[0])} ${number(line[1])}`;
      for (let i = 2; i < line.length; i += 2) d += `L${number(line[i])} ${number(line[i + 1])}`;
      return d;
    })
    .join("");
  const ink = `fill="none" stroke="${LIGHT_PAPER.ink}" stroke-width="${number(LINE_MM / mmPerUnit)}" stroke-linecap="round" stroke-linejoin="round"`;
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${number(viewWidth * mmPerUnit)}mm" height="${number(viewHeight * mmPerUnit)}mm" viewBox="${number(box.minX - margin)} ${number(box.minY - margin)} ${number(viewWidth)} ${number(viewHeight)}">`,
    `  <title>${escape(title)}</title>`,
    `  <g id="stave" inkscape:groupmode="layer" inkscape:label="1 stave" ${ink}>`,
    `    <path d="${path}"/>`,
    ...drawing.rings.map(({ x, y, r }) => `    <circle cx="${number(x)}" cy="${number(y)}" r="${number(r)}"/>`),
    `  </g>`,
    `</svg>`,
    ``
  ].join("\n");
}
