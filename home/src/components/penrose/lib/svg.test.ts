import { describe, expect, test } from "bun:test";
import { coverageAt, sheetOf, statesAt, INK } from "./appearance";
import { depthFor } from "./plane";
import { penroseSvg, planeSvg, type SvgDrawing } from "./svg";
import { holds } from "./tiling";

const sheet = sheetOf(7);
const untouched = new Int8Array(sheet.tileStarts[7]);
const base = 3;

function drawingAt(overrides: Partial<SvgDrawing> = {}): SvgDrawing {
  return {
    sheet,
    coverage: coverageAt(sheet, untouched, base),
    drawn: sheet.edgeStarts[base],
    fade: 1,
    line: "#000000",
    hatch: { angle: 54, strength: 0.5 },
    ...overrides
  };
}

/** The d attribute of a layer's path, or "" when it has none. */
function pathOf(svg: string, id: string): string {
  const group = svg.slice(svg.indexOf(`<g id="${id}"`), svg.indexOf("</g>", svg.indexOf(`<g id="${id}"`)));
  return /<path d="([^"]*)"/.exec(group)?.[1] ?? "";
}

/** A path's lines, as [x1, y1, x2, y2] in SVG coordinates. */
function linesOf(d: string): number[][] {
  const lines: number[][] = [];
  let at: number[] = [];
  for (const [, command, x, y] of d.matchAll(/([ML])(-?[\d.]+) (-?[\d.]+)/g)) {
    const point = [Number(x), Number(y)];
    if (command === "L") lines.push([...at, ...point]);
    at = point;
  }
  return lines;
}

describe("the drawing as an SVG file", () => {
  const svg = penroseSvg(drawingAt());

  test("is a 200 mm square framing the patch, with construction, hatch and ink as layers in that order", () => {
    expect(svg).toContain('width="200mm" height="200mm" viewBox="-125 -125 250 250"');
    const order = ["construction", "hatch", "ink"].map((id) => svg.indexOf(`<g id="${id}" inkscape:groupmode="layer"`));
    expect(order.every((at) => at > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(svg).toContain(
      '<g id="construction" inkscape:groupmode="layer" inkscape:label="1 construction" opacity="0.25"'
    );
  });

  test("draws the finest generation in ink and the ones before as construction lines, each edge once", () => {
    expect(linesOf(pathOf(svg, "ink"))).toHaveLength(sheet.generations[base - 1].edges);
    expect(linesOf(pathOf(svg, "construction"))).toHaveLength(sheet.generations[0].edges + sheet.generations[1].edges);
  });

  test("flips y, so the drawing stands as it does on screen", () => {
    const { positions } = sheet.generations[base - 1];
    const lines = linesOf(pathOf(svg, "ink"));
    const edge = lines.findIndex(([, y1]) => Math.abs(y1) > 1);
    const [x1, y1] = [positions[edge * 6], positions[edge * 6 + 1]];
    expect(lines[edge][0]).toBeCloseTo(x1, 1);
    expect(lines[edge][1]).toBeCloseTo(-y1, 1);
  });

  test("lifts the pen only where the drawing breaks off: one subpath per break, plus one", () => {
    const { positions, edges } = sheet.generations[base - 1];
    let breaks = 0;
    for (let edge = 1; edge < edges; edge++) {
      const joined =
        Math.abs(positions[edge * 6] - positions[edge * 6 - 3]) < 1e-3 &&
        Math.abs(positions[edge * 6 + 1] - positions[edge * 6 - 2]) < 1e-3;
      if (!joined) breaks++;
    }
    expect(pathOf(svg, "ink").split("M").length - 1).toBe(breaks + 1);
  });

  test("hatches the thick rhombs in ink at the angle and spacing it was given, inside each rhomb", () => {
    const states = statesAt(sheet, untouched, base);
    const thick = Array.from(sheet.thick).filter((tile) => states[tile] === INK);
    const lines = linesOf(pathOf(svg, "hatch"));
    expect(lines.length).toBeGreaterThan(thick.length);

    const radians = (54 * Math.PI) / 180;
    for (const [x1, y1, x2, y2] of lines) {
      // Back in world units (y up): along 54°, and on a line a whole number of spacings from the centre.
      const [dx, dy] = [x2 - x1, -(y2 - y1)];
      // Coordinates are written to the hundredth, which tilts the shortest pieces at the rhombs' corners.
      if (Math.hypot(dx, dy) > 2) expect(Math.abs(Math.sin(Math.atan2(dy, dx) - radians))).toBeLessThan(0.01);
      const across = -Math.sin(radians) * x1 + Math.cos(radians) * -y1;
      const spacing = 1.2 / (200 / 250);
      expect(Math.abs(across / spacing - Math.round(across / spacing))).toBeLessThan(0.02);

      const [mx, my] = [(x1 + x2) / 2, -(y1 + y2) / 2];
      const inside = thick.some((tile) => {
        const n = sheet.tileGeneration[tile];
        return holds(sheet.tiles[n - 1].corners, tile - sheet.tileStarts[n - 1], mx, my);
      });
      expect(inside).toBe(true);
    }
  });

  test("hatches nothing when hatching is off", () => {
    expect(pathOf(penroseSvg(drawingAt({ hatch: null })), "hatch")).toBe("");
  });

  test("draws in the line's colour, and never writes NaN", () => {
    const picked = penroseSvg(drawingAt({ line: "#e4572e" }));
    expect(picked).toContain('stroke="#e4572e"');
    expect(picked).not.toContain('stroke="#000000"');
    expect(picked).not.toContain("NaN");
    expect(svg).not.toContain("NaN");
  });

  test("leaves out what the pen hasn't drawn yet", () => {
    const halfway = penroseSvg(drawingAt({ drawn: sheet.edgeStarts[base - 1] + 10 }));
    expect(linesOf(pathOf(halfway, "ink"))).toHaveLength(10);
  });
});

describe("planeSvg", () => {
  const drawing = {
    view: { x: 37, y: -12, zoom: 1.4 },
    width: 1100,
    height: 800,
    pinX: 552,
    pinY: 408,
    depth: depthFor(0, 1.4, 1100, 800),
    line: "#141414",
    hatch: { angle: -45, strength: 0.35 }
  };

  test("is the Stage's view, its longer side 200 mm, every line cut at its edge", () => {
    const svg = planeSvg(drawing);
    expect(svg).toContain('width="200mm" height="145.45mm" viewBox="0 0 200 145.45"');
    const numbers = [...svg.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map((match) => [
      Number(match[1]),
      Number(match[2])
    ]);
    expect(numbers.length).toBeGreaterThan(1000);
    for (const [x, y] of numbers) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(200);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(145.46);
    }
  });

  test("hatching is its own layer under the ink, left out when it is off", () => {
    const svg = planeSvg(drawing);
    expect(svg.indexOf('id="hatch"')).toBeLessThan(svg.indexOf('id="ink"'));
    expect(/id="hatch"[^>]*>\s*<path d="M/.test(svg)).toBe(true);
    expect(/id="hatch"[^>]*>\s*<\/g>/.test(planeSvg({ ...drawing, hatch: null }))).toBe(true);
  });
});
