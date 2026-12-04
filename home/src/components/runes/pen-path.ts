/*
 * Pen paths: how a glyph is written down. A small SVG-like language on the glyph's cell, 8 wide and 12 tall, y down,
 * the baseline at y = 12; marks may reach a little outside it.
 *   M x y              move: start a stroke (pairs after it carry on as lines)
 *   L x y [x y …]      line to          H x / V y   horizontal / vertical line to
 *   Q cx cy x y        quadratic curve  C ax ay bx by x y   cubic curve
 *   Z                  close the stroke
 *   O cx cy r          a circle         E cx cy rx ry   an ellipse
 *   D cx cy            a dot
 */

/** A glyph's strokes in cell units: lines as flat x, y pairs, circles, and dots (small filled marks). */
export interface Strokes {
  lines: Float64Array[];
  rings: { x: number; y: number; r: number }[];
  dots: { x: number; y: number }[];
}

const ARGUMENTS: Readonly<Record<string, number>> = { M: 2, L: 2, H: 1, V: 1, Q: 4, C: 6, Z: 0, O: 3, E: 4, D: 2 };

/** Points a curve is drawn with. */
const CURVE_STEPS = 12;
const ELLIPSE_STEPS = 36;

/** `path`'s strokes. Throws on anything that isn't a pen path. */
export function parsePenPath(path: string): Strokes {
  const tokens = path.match(/[A-Za-z]|-?(?:\d+\.?\d*|\.\d+)/g) ?? [];
  const lines: number[][] = [];
  const strokes: Strokes = { lines: [], rings: [], dots: [] };
  let line: number[] | null = null;
  let x = 0,
    y = 0,
    startX = 0,
    startY = 0;
  let command = "";
  let i = 0;
  const number = () => {
    const token = tokens[i++];
    if (token === undefined || /[A-Za-z]/.test(token)) throw new Error(`expected a number in "${path}"`);
    return Number(token);
  };
  const need = (name: string): number[] => {
    if (!line) throw new Error(`${name} before M in "${path}"`);
    return line;
  };
  while (i < tokens.length) {
    if (/[A-Za-z]/.test(tokens[i])) {
      command = tokens[i++].toUpperCase();
      if (!(command in ARGUMENTS)) throw new Error(`unknown command ${command} in "${path}"`);
      if (command === "Z") {
        if (line) line.push(startX, startY);
        x = startX;
        y = startY;
        line = null;
        command = "";
        continue;
      }
    } else if (!command) throw new Error(`stray number in "${path}"`);
    switch (command) {
      case "M":
        x = number();
        y = number();
        startX = x;
        startY = y;
        line = [x, y];
        lines.push(line);
        command = "L";
        break;
      case "L":
        x = number();
        y = number();
        need("L").push(x, y);
        break;
      case "H":
        x = number();
        need("H").push(x, y);
        break;
      case "V":
        y = number();
        need("V").push(x, y);
        break;
      case "Q": {
        const target = need("Q");
        const cx = number(),
          cy = number(),
          ex = number(),
          ey = number();
        for (let k = 1; k <= CURVE_STEPS; k++) {
          const t = k / CURVE_STEPS,
            u = 1 - t;
          target.push(u * u * x + 2 * u * t * cx + t * t * ex, u * u * y + 2 * u * t * cy + t * t * ey);
        }
        x = ex;
        y = ey;
        break;
      }
      case "C": {
        const target = need("C");
        const ax = number(),
          ay = number(),
          bx = number(),
          by = number(),
          ex = number(),
          ey = number();
        for (let k = 1; k <= CURVE_STEPS; k++) {
          const t = k / CURVE_STEPS,
            u = 1 - t;
          target.push(
            u * u * u * x + 3 * u * u * t * ax + 3 * u * t * t * bx + t * t * t * ex,
            u * u * u * y + 3 * u * u * t * ay + 3 * u * t * t * by + t * t * t * ey
          );
        }
        x = ex;
        y = ey;
        break;
      }
      case "O":
        strokes.rings.push({ x: number(), y: number(), r: number() });
        line = null;
        break;
      case "E": {
        const cx = number(),
          cy = number(),
          rx = number(),
          ry = number();
        const oval: number[] = [];
        for (let k = 0; k <= ELLIPSE_STEPS; k++) {
          const angle = (2 * Math.PI * k) / ELLIPSE_STEPS;
          oval.push(cx + rx * Math.cos(angle), cy + ry * Math.sin(angle));
        }
        lines.push(oval);
        line = null;
        break;
      }
      case "D":
        strokes.dots.push({ x: number(), y: number() });
        line = null;
        break;
    }
  }
  strokes.lines = lines.filter((points) => points.length >= 4).map((points) => Float64Array.from(points));
  return strokes;
}
