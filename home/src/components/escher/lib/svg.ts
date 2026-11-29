import type { Polyline } from "./renderer";

/*
 * Rendered polylines as a plotter-ready SVG (`MC_Escher/lib/SvgExporter.js`): in millimetres, A3 landscape, the
 * drawing scaled to fit inside the margins and every path clipped to the printable area, so the pen never leaves the
 * page. Endless scenes write three depth bands, near pens thicker: the woodcut's line-weight falloff.
 */

const PAPER = { w: 420, h: 297, margin: 15, strokeMM: 0.35 };

/** A depth band: lines nearer than `max` (world units from the camera) are drawn `width` mm wide. */
export interface Band {
  max: number;
  width: number;
}

/** The segment clipped to the rectangle (Liang–Barsky), or null when none of it is inside. */
export function clipSegment(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  xmin: number,
  ymin: number,
  xmax: number,
  ymax: number
): [number, number, number, number] | null {
  const dx = x1 - x0;
  const dy = y1 - y0;
  let t0 = 0;
  let t1 = 1;
  const edges: [number, number][] = [
    [-dx, x0 - xmin],
    [dx, xmax - x0],
    [-dy, y0 - ymin],
    [dy, ymax - y0]
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return null;
    } else {
      const r = q / p;
      if (p < 0) {
        if (r > t1) return null;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return null;
        if (r < t1) t1 = r;
      }
    }
  }
  return [x0 + t0 * dx, y0 + t0 * dy, x0 + t1 * dx, y0 + t1 * dy];
}

export function toSvg(
  polylines: readonly Polyline[],
  canvasW: number,
  canvasH: number,
  bands?: readonly Band[]
): string {
  const { w, h, margin, strokeMM } = PAPER;
  const s = Math.min((w - 2 * margin) / canvasW, (h - 2 * margin) / canvasH);
  const ox = (w - canvasW * s) / 2;
  const oy = (h - canvasH * s) / 2;
  const pathFor = (line: Polyline) => {
    let d = "";
    let lastX: number | null = null;
    let lastY: number | null = null;
    for (let i = 0; i < line.length - 1; i++) {
      const c = clipSegment(
        ox + line[i].x * s,
        oy + line[i].y * s,
        ox + line[i + 1].x * s,
        oy + line[i + 1].y * s,
        margin,
        margin,
        w - margin,
        h - margin
      );
      if (!c) continue;
      const [ax, ay, bx, by] = c;
      const carriesOn = lastX !== null && lastY !== null && Math.abs(ax - lastX) < 1e-4 && Math.abs(ay - lastY) < 1e-4;
      if (!carriesOn) d += `M${ax.toFixed(2)} ${ay.toFixed(2)}`;
      d += `L${bx.toFixed(2)} ${by.toFixed(2)}`;
      lastX = bx;
      lastY = by;
    }
    return d ? `<path d="${d}"/>` : "";
  };
  const group = (attributes: string, lines: readonly Polyline[]) =>
    `<g fill="none" stroke="#000" ${attributes} stroke-linecap="round" stroke-linejoin="round">\n` +
    lines.map(pathFor).filter(Boolean).join("\n") +
    `\n</g>`;

  let body: string;
  if (!bands) {
    body = group(`stroke-width="${strokeMM}"`, polylines);
  } else {
    // One layer per depth band; lines split where they cross a band's edge (a vertex's depth is near enough linear
    // along a chord).
    const bandOf = (d: number | undefined) => {
      const v = d ?? 0;
      for (let i = 0; i < bands.length; i++) if (v < bands[i].max) return i;
      return bands.length - 1;
    };
    const buckets: Polyline[][] = bands.map(() => []);
    for (const line of polylines) {
      if (line.length < 2) continue;
      let current: Polyline = [line[0]];
      let band = bandOf(line[0].d);
      for (let i = 1; i < line.length; i++) {
        const point = line[i];
        const next = bandOf(point.d);
        if (next === band) {
          current.push(point);
          continue;
        }
        const previous = line[i - 1];
        const edge = bands[Math.min(band, next)].max;
        const span = (point.d ?? 0) - (previous.d ?? 0);
        const t = span ? Math.min(1, Math.max(0, (edge - (previous.d ?? 0)) / span)) : 0.5;
        const cut = { x: previous.x + (point.x - previous.x) * t, y: previous.y + (point.y - previous.y) * t, d: edge };
        current.push(cut);
        if (current.length > 1) buckets[band].push(current);
        current = [cut, point];
        band = next;
      }
      if (current.length > 1) buckets[band].push(current);
    }
    body = bands.map((entry, i) => group(`id="depth-${i}" stroke-width="${entry.width}"`, buckets[i])).join("\n");
  }
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}">\n` +
    body +
    `\n</svg>\n`
  );
}
