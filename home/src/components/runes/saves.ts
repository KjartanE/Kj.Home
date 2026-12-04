import { layOnBed, plotGCode, type Plot, type Plotter } from "@/lib/gcode";
import { LIGHT_PAPER } from "@/lib/paper";
import type { Setting } from "./layout";
import { DOT_RADIUS, settingStrokes } from "./paint";

/*
 * A page as files: an SVG, the glyphs in one Inkscape layer and the lettering in a second, and G-code for the glyphs
 * alone (the lettering is set in a typeface, which a pen can't draw).
 */

const SHEET_MM = 200;
const MARGIN = 0.05;
const LINE_MM = 0.3;
const RING_SEGMENTS = 24;

function circleLine(x: number, y: number, r: number): Float64Array {
  const line = new Float64Array((RING_SEGMENTS + 1) * 2);
  for (let i = 0; i <= RING_SEGMENTS; i++) {
    const angle = (i / RING_SEGMENTS) * Math.PI * 2;
    line[i * 2] = x + r * Math.cos(angle);
    line[i * 2 + 1] = y + r * Math.sin(angle);
  }
  return line;
}

/** Every line the pen draws, row by row as they were set: a dot is two rings, one inside the other. */
export function pagePolylines(setting: Setting): Float64Array[] {
  const { lines, rings, dots } = settingStrokes(setting);
  return [
    ...lines,
    ...rings.map(({ x, y, r }) => circleLine(x, y, r)),
    ...dots.flatMap(({ x, y }) => [circleLine(x, y, DOT_RADIUS), circleLine(x, y, DOT_RADIUS / 2)])
  ];
}

function boxOf(setting: Setting) {
  return { minX: 0, minY: 0, maxX: Math.max(setting.width, 1), maxY: Math.max(setting.height, 1) };
}

export function pagePlot(setting: Setting, plotter: Plotter): Plot {
  return layOnBed(pagePolylines(setting), boxOf(setting), plotter);
}

/** Letters a G-code comment can carry: plain ASCII, as some senders choke on anything else. */
export function asciiOnly(text: string): string {
  return text
    .replaceAll("þ", "th")
    .replaceAll("ð", "dh")
    .replaceAll("æ", "ae")
    .replaceAll("ø", "o")
    .normalize("NFD")
    .replace(/[^\x20-\x7e]/g, "");
}

export function pageGCode(setting: Setting, plotter: Plotter, notes: readonly string[]): string {
  return plotGCode(pagePlot(setting, plotter), plotter, "Letters and Runes", notes.map(asciiOnly));
}

function number(value: number): string {
  return String(Number(value.toFixed(2)));
}

function escape(text: string): string {
  return text.replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char] ?? char);
}

/** The page as an SVG document, its longer side 200 mm. */
export function pageSvg(setting: Setting, title: string): string {
  const width = Math.max(setting.width, 1),
    height = Math.max(setting.height, 1);
  const margin = Math.max(width, height) * MARGIN;
  const viewWidth = width + margin * 2,
    viewHeight = height + margin * 2;
  const mmPerUnit = SHEET_MM / Math.max(viewWidth, viewHeight);
  const { lines, rings, dots } = settingStrokes(setting);
  const path = lines
    .map((line) => {
      let d = `M${number(line[0])} ${number(line[1])}`;
      for (let i = 2; i < line.length; i += 2) d += `L${number(line[i])} ${number(line[i + 1])}`;
      return d;
    })
    .join("");
  const ink = `fill="none" stroke="${LIGHT_PAPER.ink}" stroke-width="${number(LINE_MM / mmPerUnit)}" stroke-linecap="round" stroke-linejoin="round"`;
  const anchor = { left: "start", center: "middle", right: "end" } as const;
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${number(viewWidth * mmPerUnit)}mm" height="${number(viewHeight * mmPerUnit)}mm" viewBox="${number(-margin)} ${number(-margin)} ${number(viewWidth)} ${number(viewHeight)}">`,
    `  <title>${escape(title)}</title>`,
    `  <g id="glyphs" inkscape:groupmode="layer" inkscape:label="1 glyphs" ${ink}>`,
    `    <path d="${path}"/>`,
    ...rings.map(({ x, y, r }) => `    <circle cx="${number(x)}" cy="${number(y)}" r="${number(r)}"/>`),
    ...dots.map(
      ({ x, y }) =>
        `    <circle cx="${number(x)}" cy="${number(y)}" r="${number(DOT_RADIUS)}" fill="${LIGHT_PAPER.ink}" stroke="none"/>`
    ),
    `  </g>`,
    `  <g id="lettering" inkscape:groupmode="layer" inkscape:label="2 lettering" fill="${LIGHT_PAPER.inkSoft}" font-family="IBM Plex Mono, monospace" dominant-baseline="central">`,
    ...setting.lettering.map(
      ({ x, y, text, size, align }) =>
        `    <text x="${number(x)}" y="${number(y)}" font-size="${number(size)}" text-anchor="${anchor[align]}">${escape(text)}</text>`
    ),
    ...setting.gaps.map(({ x, y }) => `    <circle cx="${number(x)}" cy="${number(y)}" r="0.35"/>`),
    `  </g>`,
    `</svg>`,
    ``
  ].join("\n");
}
