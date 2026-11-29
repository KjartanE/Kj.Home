import type { Mesh } from "./pipeline";

/*
 * The drawing as an SVG file to print or plot: its longer side 200 mm, and each kind of line its own layer, as
 * Inkscape and pen plotters read them. Fills, where shown, are a layer of their own under the lines.
 */

const LONGER_SIDE_MM = 200;
const LINE_MM = 0.25;

function number(value: number): string {
  return String(Number(value.toFixed(2)));
}

function layer(id: string, label: string, attributes: string, body: string): string {
  return `  <g id="${id}" inkscape:groupmode="layer" inkscape:label="${label}" ${attributes}>${body ? `\n    ${body}` : ""}\n  </g>`;
}

export interface DelaunaySvg {
  mesh: Mesh;
  /** The drawing's size in its own units. */
  width: number;
  height: number;
  /** Each facet's fill as a CSS colour, or null for no fills layer. */
  fills: string[] | null;
  /** Section lines, x1, y1, x2, y2 each; null for none. */
  hatch: Float32Array | null;
  /** The wire's colour and opacity; null for none. */
  wire: { colour: string; opacity: number } | null;
  /** The accent facets' outlines and their colour; null for none. */
  accents: { flags: Uint8Array; colour: string } | null;
  /** The ink's colour. */
  ink: string;
}

export function delaunaySvg({ mesh, width, height, fills, hatch, wire, accents, ink }: DelaunaySvg): string {
  const mm = LONGER_SIDE_MM / Math.max(width, height);
  const x = (value: number) => number(value * mm);
  const { coords } = mesh;
  const point = (index: number) => `${x(coords[2 * index])} ${x(coords[2 * index + 1])}`;
  const stroke = (colour: string) =>
    `fill="none" stroke="${colour}" stroke-width="${LINE_MM}" stroke-linecap="round" stroke-linejoin="round"`;

  const fillPaths = fills
    ? mesh.facets
        .map(({ a, b, c }, index) => `<path d="M${point(a)}L${point(b)}L${point(c)}Z" fill="${fills[index]}"/>`)
        .join("\n    ")
    : "";
  let hatchPath = "";
  if (hatch) {
    const parts: string[] = [];
    for (let i = 0; i < hatch.length; i += 4)
      parts.push(`M${x(hatch[i])} ${x(hatch[i + 1])}L${x(hatch[i + 2])} ${x(hatch[i + 3])}`);
    hatchPath = parts.length ? `<path d="${parts.join("")}"/>` : "";
  }
  let accentPath = "";
  if (accents) {
    const parts: string[] = [];
    mesh.facets.forEach(({ a, b, c }, index) => {
      if (accents.flags[index]) parts.push(`M${point(a)}L${point(b)}L${point(c)}Z`);
    });
    accentPath = parts.length ? `<path d="${parts.join("")}"/>` : "";
  }
  let wirePath = "";
  if (wire) {
    const parts: string[] = [];
    for (let i = 0; i < mesh.edges.length; i += 2) parts.push(`M${point(mesh.edges[i])}L${point(mesh.edges[i + 1])}`);
    wirePath = parts.length ? `<path d="${parts.join("")}"/>` : "";
  }

  const widthMm = x(width);
  const heightMm = x(height);
  const layers = [
    fills ? layer("fills", "1 fills", `stroke="none"`, fillPaths) : null,
    hatch ? layer("hatch", "2 hatch", stroke(ink), hatchPath) : null,
    accents ? layer("accents", "3 accents", stroke(accents.colour), accentPath) : null,
    wire ? layer("wire", "4 wire", `opacity="${number(wire.opacity)}" ${stroke(wire.colour)}`, wirePath) : null
  ].filter((entry) => entry !== null);
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${widthMm}mm" height="${heightMm}mm" viewBox="0 0 ${widthMm} ${heightMm}">`,
    `  <title>Delaunay</title>`,
    ...layers,
    `</svg>`,
    ``
  ].join("\n");
}
