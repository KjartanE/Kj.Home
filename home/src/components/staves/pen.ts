/** A ring, in stave units. */
export interface Circle {
  x: number;
  y: number;
  r: number;
}

/** The pen's own frame: x' = a·x + c·y + e, y' = b·x + d·y + f. */
type Matrix = readonly [number, number, number, number, number, number];

/**
 * One pen drawing lines and rings in stave units, through a stack of frames: a part is drawn at the origin, pointing
 * along +x, and `at` puts it where it goes, turned, scaled and mirrored. Lines are kept as flat x, y pairs.
 */
export class Pen {
  readonly lines: number[][] = [];
  readonly rings: Circle[] = [];
  private matrix: Matrix = [1, 0, 0, 1, 0, 0];

  /** Draws `draw` in a frame at (x, y), turned by `angle`, scaled by `scale`, its y mirrored first when `flip`. */
  at(x: number, y: number, angle: number, scale: number, flip: boolean, draw: () => void): void {
    const saved = this.matrix;
    const [a, b, c, d, e, f] = saved;
    const cos = Math.cos(angle),
      sin = Math.sin(angle);
    const sy = flip ? -scale : scale;
    this.matrix = [
      (a * cos + c * sin) * scale,
      (b * cos + d * sin) * scale,
      (c * cos - a * sin) * sy,
      (d * cos - b * sin) * sy,
      a * x + c * y + e,
      b * x + d * y + f
    ];
    draw();
    this.matrix = saved;
  }

  private point(x: number, y: number): [number, number] {
    const [a, b, c, d, e, f] = this.matrix;
    return [a * x + c * y + e, b * x + d * y + f];
  }

  /** How far a unit reaches in the current frame. */
  private unit(): number {
    const [a, b, c, d] = this.matrix;
    return Math.sqrt(Math.abs(a * d - b * c));
  }

  line(x1: number, y1: number, x2: number, y2: number): void {
    this.lines.push([...this.point(x1, y1), ...this.point(x2, y2)]);
  }

  poly(points: readonly (readonly [number, number])[], closed = false): void {
    const line: number[] = [];
    for (const [x, y] of points) line.push(...this.point(x, y));
    if (closed && points.length > 0) line.push(...this.point(points[0][0], points[0][1]));
    if (line.length >= 4) this.lines.push(line);
  }

  /** An arc around (cx, cy) from angle `from` to `to`, either way round. */
  arc(cx: number, cy: number, r: number, from: number, to: number): void {
    const steps = Math.max(6, Math.ceil((Math.abs(to - from) * r * this.unit()) / 2.5));
    const points: [number, number][] = [];
    for (let i = 0; i <= steps; i++) {
      const angle = from + ((to - from) * i) / steps;
      points.push([cx + r * Math.cos(angle), cy + r * Math.sin(angle)]);
    }
    this.poly(points);
  }

  circle(x: number, y: number, r: number): void {
    const [cx, cy] = this.point(x, y);
    this.rings.push({ x: cx, y: cy, r: r * this.unit() });
  }

  ellipse(cx: number, cy: number, rx: number, ry: number): void {
    const points: [number, number][] = [];
    for (let i = 0; i < 40; i++) {
      const angle = (2 * Math.PI * i) / 40;
      points.push([cx + rx * Math.cos(angle), cy + ry * Math.sin(angle)]);
    }
    this.poly(points, true);
  }
}
