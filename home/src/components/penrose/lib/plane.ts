/*
 * The Penrose tiling on a plane that never ends, as the pen plotter sketch drew it (`esper-tiles/Pen_Plotter/Penrose`):
 * Robinson triangles, deflated from a sun of ten so large that no visitor reaches its rim, only where the view is, and
 * only as deep as keeps the rhombs a hand's width on the screen.
 *
 * Every triangle is half a rhomb. An acute one (36° at its apex A) is half a thin rhomb, an obtuse one (108° at A) half
 * a thick one. Its legs A–B and A–C are rhomb edges; its base B–C is the rhomb's diagonal, shared with its mirror twin,
 * and is never drawn. World units are screen pixels at zoom 1, with y running down as on the screen.
 */

export const PHI = (1 + Math.sqrt(5)) / 2;

/** A rhomb's edge at zoom 1, in pixels, `ROOT_LEVELS` deflations below the sun. */
const BASE_EDGE = 40;
const ROOT_LEVELS = 40;
/** The sun's triangles' legs: about 9.2e9 units, thousands of screens wide even at the furthest zoom out. */
export const ROOT_EDGE = BASE_EDGE * PHI ** ROOT_LEVELS;

/** The band of on-screen edge lengths that sets how deep to deflate: wider than φ, or the depth would flicker. */
export const EDGE_PX = { low: 24, high: 64 };
const MAX_DEPTH = 70;
/** A soft limit on the triangles in view: a very large Stage keeps its rhombs larger to stay within it. */
const MAX_TRIANGLES = 30_000;

/** How far the view zooms out and in: far beyond either and floating point would show. */
export const ZOOM = { min: 1e-3, max: 1e5 };

/** Acute (half a thin rhomb) or obtuse (half a thick one). */
export const THIN = 0;
export const THICK = 1;

/** A Robinson triangle: its kind, apex A, and base corners B and C. */
export interface Triangle {
  kind: typeof THIN | typeof THICK;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  cx: number;
  cy: number;
}

/** The sun: ten acute triangles round the origin, every other one mirrored so their bases pair up into rhombs. */
export function sun(): Triangle[] {
  const roots: Triangle[] = [];
  for (let i = 0; i < 10; i++) {
    let b = [ROOT_EDGE * Math.cos(((2 * i - 1) * Math.PI) / 10), ROOT_EDGE * Math.sin(((2 * i - 1) * Math.PI) / 10)];
    let c = [ROOT_EDGE * Math.cos(((2 * i + 1) * Math.PI) / 10), ROOT_EDGE * Math.sin(((2 * i + 1) * Math.PI) / 10)];
    if (i % 2 === 0) [b, c] = [c, b];
    roots.push({ kind: THIN, ax: 0, ay: 0, bx: b[0], by: b[1], cx: c[0], cy: c[1] });
  }
  return roots;
}

/**
 * One deflation: each triangle into smaller ones, its legs shorter by φ. The order of each child's corners matters:
 * A must stay each child's apex, or the next deflation splits it the wrong way.
 */
export function deflate(t: Triangle): Triangle[] {
  if (t.kind === THIN) {
    // P on the leg A–B, |AB|/φ from A.
    const px = t.ax + (t.bx - t.ax) / PHI;
    const py = t.ay + (t.by - t.ay) / PHI;
    return [
      { kind: THIN, ax: t.cx, ay: t.cy, bx: px, by: py, cx: t.bx, cy: t.by },
      { kind: THICK, ax: px, ay: py, bx: t.cx, by: t.cy, cx: t.ax, cy: t.ay }
    ];
  }
  // Q on the leg B–A and R on the base B–C, both 1/φ of the way from B.
  const qx = t.bx + (t.ax - t.bx) / PHI;
  const qy = t.by + (t.ay - t.by) / PHI;
  const rx = t.bx + (t.cx - t.bx) / PHI;
  const ry = t.by + (t.cy - t.by) / PHI;
  return [
    { kind: THICK, ax: rx, ay: ry, bx: t.cx, by: t.cy, cx: t.ax, cy: t.ay },
    { kind: THICK, ax: qx, ay: qy, bx: rx, by: ry, cx: t.bx, cy: t.by },
    { kind: THIN, ax: rx, ay: ry, bx: qx, by: qy, cx: t.ax, cy: t.ay }
  ];
}

/** Where the Stage looks: the world point at its centre crossing, and pixels per world unit. */
export interface View {
  x: number;
  y: number;
  zoom: number;
}

export const START_VIEW: View = { x: 0, y: 0, zoom: 1 };

/** The rhombs' edge on screen at `depth` deflations below the sun, at `zoom`. */
export function edgePx(depth: number, zoom: number): number {
  return (ROOT_EDGE * zoom) / PHI ** depth;
}

/**
 * How deep to deflate to keep the rhombs' edges inside `EDGE_PX` on a `width` × `height` Stage, starting from
 * `depth`: it only moves once they leave the band, so zooming back and forth across a boundary doesn't flicker.
 */
export function depthFor(depth: number, zoom: number, width: number, height: number): number {
  const low = Math.max(EDGE_PX.low, Math.sqrt((width * height) / (0.4 * MAX_TRIANGLES)));
  let next = Math.min(Math.max(0, Math.round(depth)), MAX_DEPTH);
  let apparent = edgePx(next, zoom);
  while (apparent > EDGE_PX.high && next < MAX_DEPTH) {
    next++;
    apparent /= PHI;
  }
  while (apparent < low && next > 0) {
    next--;
    apparent *= PHI;
  }
  return next;
}

/** A rectangle in world units. */
export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The world `view` shows on a Stage `width` × `height` pixels whose centre crossing is at (`pinX`, `pinY`). */
export function worldRect(view: View, width: number, height: number, pinX: number, pinY: number): Rect {
  return {
    left: view.x - pinX / view.zoom,
    top: view.y - pinY / view.zoom,
    right: view.x + (width - pinX) / view.zoom,
    bottom: view.y + (height - pinY) / view.zoom
  };
}

/**
 * Every triangle `depth` deflations below the sun that reaches into `rect`, widened by one of their own edges so a
 * rhomb partly in view comes whole. Triangles wholly outside are dropped at every level: children lie inside their
 * parent, so nothing in view is lost.
 */
export function trianglesIn(rect: Rect, depth: number): Triangle[] {
  const margin = ROOT_EDGE / PHI ** depth;
  const left = rect.left - margin;
  const right = rect.right + margin;
  const top = rect.top - margin;
  const bottom = rect.bottom + margin;
  const found: Triangle[] = [];
  const visit = (t: Triangle, level: number) => {
    if (
      Math.max(t.ax, t.bx, t.cx) < left ||
      Math.min(t.ax, t.bx, t.cx) > right ||
      Math.max(t.ay, t.by, t.cy) < top ||
      Math.min(t.ay, t.by, t.cy) > bottom
    ) {
      return;
    }
    if (level === depth) {
      found.push(t);
      return;
    }
    for (const child of deflate(t)) visit(child, level + 1);
  };
  for (const root of sun()) visit(root, 0);
  return found;
}

/** Thick and thin rhombs among `triangles`, two triangles each. Their ratio tends to φ. */
export function rhombCounts(triangles: readonly Triangle[]): { thick: number; thin: number } {
  let thick = 0;
  for (const t of triangles) if (t.kind === THICK) thick++;
  return { thick: thick / 2, thin: (triangles.length - thick) / 2 };
}

/**
 * Section lines across the thick rhombs among `triangles`: lines at `angle` degrees clockwise from +x on the screen,
 * `spacing` world units apart, through the world's origin, so they run on unbroken across a rhomb's diagonal and stay
 * fixed to the tiling as it pans. Calls `line` with each one's ends in world units.
 */
export function hatchThick(
  triangles: readonly Triangle[],
  angle: number,
  spacing: number,
  line: (x1: number, y1: number, x2: number, y2: number) => void
): void {
  const radians = (angle * Math.PI) / 180;
  const dx = Math.cos(radians);
  const dy = Math.sin(radians);
  const xs = [0, 0, 0];
  const ys = [0, 0, 0];
  const across = [0, 0, 0];
  for (const t of triangles) {
    if (t.kind !== THICK) continue;
    xs[0] = t.ax;
    ys[0] = t.ay;
    xs[1] = t.bx;
    ys[1] = t.by;
    xs[2] = t.cx;
    ys[2] = t.cy;
    // How far each corner is across the hatching, along its normal.
    for (let i = 0; i < 3; i++) across[i] = -dy * xs[i] + dx * ys[i];
    const first = Math.ceil(Math.min(across[0], across[1], across[2]) / spacing);
    const last = Math.floor(Math.max(across[0], across[1], across[2]) / spacing);
    for (let k = first; k <= last; k++) {
      const level = k * spacing;
      let ends = 0;
      let x1 = 0;
      let y1 = 0;
      for (let i = 0; i < 3 && ends < 2; i++) {
        const j = (i + 1) % 3;
        const a = across[i] - level;
        const b = across[j] - level;
        // Half-open, so a line through a corner is counted once.
        if (a < 0 !== b < 0) {
          const s = a / (a - b);
          const x = xs[i] + (xs[j] - xs[i]) * s;
          const y = ys[i] + (ys[j] - ys[i]) * s;
          if (ends === 0) {
            x1 = x;
            y1 = y;
          } else {
            line(x1, y1, x, y);
          }
          ends++;
        }
      }
    }
  }
}

/** A position as a whole number of hundredths of `unit`, for matching shared corners. */
function corner(x: number, y: number, unit: number): string {
  return `${Math.round(x / unit / 1e-2)},${Math.round(y / unit / 1e-2)}`;
}

/**
 * The rhomb edges among `triangles`, each once though two triangles share it: x1, y1, x2, y2 for each. `edge` is the
 * rhombs' edge length, for matching corners that floating point puts a hair apart.
 */
export function uniqueEdges(triangles: readonly Triangle[], edge: number): Float64Array {
  const seen = new Set<string>();
  const out: number[] = [];
  const add = (x1: number, y1: number, x2: number, y2: number) => {
    const a = corner(x1, y1, edge);
    const b = corner(x2, y2, edge);
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(x1, y1, x2, y2);
  };
  for (const t of triangles) {
    add(t.ax, t.ay, t.bx, t.by);
    add(t.ax, t.ay, t.cx, t.cy);
  }
  return Float64Array.from(out);
}

/**
 * The part of the segment from (x1, y1) to (x2, y2) inside `rect` (Liang–Barsky), or null if none of it is.
 */
export function clipSegment(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  rect: Rect
): [number, number, number, number] | null {
  const dx = x2 - x1;
  const dy = y2 - y1;
  let from = 0;
  let to = 1;
  const sides: [number, number][] = [
    [-dx, x1 - rect.left],
    [dx, rect.right - x1],
    [-dy, y1 - rect.top],
    [dy, rect.bottom - y1]
  ];
  for (const [p, q] of sides) {
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    const r = q / p;
    if (p < 0) from = Math.max(from, r);
    else to = Math.min(to, r);
    if (from > to) return null;
  }
  return [x1 + dx * from, y1 + dy * from, x1 + dx * to, y1 + dy * to];
}
