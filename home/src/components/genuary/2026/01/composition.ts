/*
 * Genuary 2026, day 1, "One color, one shape": isometric cubes in one colour, their chains of gliders fading toward
 * black, every face one shape, a rhombus with 60° and 120° corners. Ported from the January sketch (canvas-sketch) and its rhombus helpers
 * (`my-sketches/lib/rhombus.js`), which drew straight onto the canvas; here the drawing is a list of tiles, laid out
 * in the units of the canvas it was drawn on, for the Sketch to paint.
 */

/** The side of the square canvas the drawing was laid out on in January, in its own units. */
export const CANVAS_SIDE = 2048;

/** What paints behind the tiles: January's black. */
export const BACKGROUND = "#000000";

/** The line around every tile, in January's units. */
export const OUTLINE = { colour: "#000000", width: 2 };

export type Point = readonly [number, number];

/** One rhombus of the drawing: its four corners in the canvas's units, and its fill. Tiles are painted in order. */
export interface Tile {
  points: readonly Point[];
  fill: string;
}

/** What a visitor can change: what the Controls set and the Saved state keeps. */
export interface Settings {
  /** The one colour, as `#rrggbb`: the cubes and pluses are painted in it, and their chains of gliders fade from it toward black. */
  colour: string;
  /** Gliders in each chain from the small cubes and the pluses; the big cubes' chains run twice as many. */
  gliders: number;
}

/** January's drawing. */
export const DEFAULTS: Settings = { colour: "#ffffff", gliders: 6 };

const SQRT3 = Math.sqrt(3);

/** `from` a share `t` of the way to `to`, both `#rrggbb`, each channel rounded as January's helper did. */
function lerpColour(from: string, to: string, t: number): string {
  const channel = (hex: string, at: number) => parseInt(hex.slice(at, at + 2), 16);
  return `#${[1, 3, 5]
    .map((at) => Math.round(channel(from, at) + (channel(to, at) - channel(from, at)) * t))
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("")}`;
}

/** The two half diagonals of a rhombus with 60° and 120° corners: to its obtuse corners, and to its acute ones. */
function halves(side: number) {
  return { halfShort: side * 0.5, halfLong: (side * SQRT3) / 2 };
}

/** A rhombus centred on (cx, cy), its acute corners above and below it, then turned by `rotation`. */
function rhombus(cx: number, cy: number, side: number, rotation: number): Point[] {
  const { halfShort, halfLong } = halves(side);
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  const corners: Point[] = [
    [0, -halfLong],
    [halfShort, 0],
    [0, halfLong],
    [-halfShort, 0]
  ];
  return corners.map(([x, y]) => [cos * x - sin * y + cx, sin * x + cos * y + cy]);
}

/** The tiles, in the order they are painted. */
class Drawing {
  readonly tiles: Tile[] = [];

  tile(cx: number, cy: number, side: number, rotation: number, fill: string) {
    this.tiles.push({ points: rhombus(cx, cy, side, rotation), fill });
  }

  /** Two rhombi meeting at their obtuse corners on (x, y). */
  glider(x: number, y: number, side: number, rotation: number, fill: string) {
    const { halfShort } = halves(side);
    for (let i = 0; i < 2; i++) {
      const angle = (i * 2 * Math.PI) / 3 + Math.PI / 6 + rotation;
      this.tile(x + halfShort * Math.cos(angle), y + halfShort * Math.sin(angle), side, angle, fill);
    }
  }

  /** `count` gliders end to end from (x, y), fading from `from` to `to`; `reverse` runs them the other way. */
  chain(
    x: number,
    y: number,
    side: number,
    rotation: number,
    count: number,
    from: string,
    to: string,
    reverse = false
  ) {
    for (let i = 0; i < count; i++) {
      this.glider(x, y, side, rotation, lerpColour(from, to, count > 1 ? i / (count - 1) : 0));
      [x, y] = nextGlider(x, y, side, rotation, reverse);
    }
  }

  /** Three rhombi meeting at their obtuse corners on (x, y): an isometric cube's three faces. */
  cube(x: number, y: number, side: number, rotation: number, fill: string) {
    const { halfShort } = halves(side);
    for (let i = 0; i < 3; i++) {
      const angle = (i * 2 * Math.PI) / 3 + Math.PI / 6 + rotation;
      this.tile(x + halfShort * Math.cos(angle), y + halfShort * Math.sin(angle), side, angle, fill);
    }
  }

  /** A cube with a chain of gliders from three of its corners, the chains behind it. */
  cubeWithGliders(x: number, y: number, side: number, rotation: number, colour: string, fade: string, count: number) {
    const corners: [Point, number][] = [
      [cubeTopRight(x, y, side, rotation), (-2 * Math.PI) / 3],
      [cubeTopLeft(x, y, side, rotation), (2 * Math.PI) / 3],
      [cubeBottom(x, y, side, rotation), 0]
    ];
    for (const [[cx, cy], turn] of corners) this.chain(cx, cy, side, turn + rotation, count, colour, fade);
    this.cube(x, y, side, rotation, colour);
  }

  /** One rhombus lying across (x, y), with a glider at each of its four sides. */
  plus(x: number, y: number, side: number, rotation: number, colour: string) {
    this.tile(x, y, side, rotation, colour);
    const shade = lerpColour(colour, "#000000", 0.1);
    for (const [[gx, gy], turn] of plusGliders(x, y, side, rotation)) this.glider(gx, gy, side, turn, shade);
  }

  /** A plus with a chain of gliders from each of its four gliders, the chains behind it. */
  plusWithGliders(x: number, y: number, side: number, rotation: number, colour: string, fade: string, count: number) {
    const shade = lerpColour(colour, "#000000", 0.2);
    plusGliders(x, y, side, rotation).forEach(([[gx, gy], turn], index) => {
      const [cx, cy] = nextGlider(gx, gy, side, turn, false);
      // The two gliders on its far side run their chains back the other way.
      this.chain(cx, cy, side, turn, count, shade, fade, index >= 2);
    });
    this.plus(x, y, side, rotation, colour);
  }
}

/** Where the glider after the one on (x, y) goes: on the far acute corner of its second rhombus, or of its first. */
function nextGlider(x: number, y: number, side: number, rotation: number, reverse: boolean): Point {
  const { halfShort, halfLong } = halves(side);
  if (reverse) {
    const angle = Math.PI / 6 + rotation;
    const rx = x - halfShort * Math.cos(angle);
    const ry = y - halfShort * Math.sin(angle);
    return [rx + halfLong * Math.sin(angle), ry - halfLong * Math.cos(angle)];
  }
  const angle = (2 * Math.PI) / 3 + Math.PI / 6 + rotation;
  const rx = x + halfShort * Math.cos(angle);
  const ry = y + halfShort * Math.sin(angle);
  return [rx + halfLong * Math.sin(angle), ry - halfLong * Math.cos(angle)];
}

/** The corner a cube's top and right faces share. */
function cubeTopRight(x: number, y: number, side: number, rotation: number): Point {
  const { halfShort, halfLong } = halves(side);
  const angle = Math.PI / 6 + rotation;
  const rx = x + halfShort * Math.cos(angle);
  const ry = y + halfShort * Math.sin(angle);
  return [rx + halfLong * Math.sin(angle), ry - halfLong * Math.cos(angle)];
}

/** The top acute corner of a cube's left face. */
function cubeTopLeft(x: number, y: number, side: number, rotation: number): Point {
  const { halfShort, halfLong } = halves(side);
  const angle = (5 * Math.PI) / 6 + rotation;
  const rx = x + halfShort * Math.cos(angle);
  const ry = y + halfShort * Math.sin(angle);
  return [rx - halfLong * Math.sin(angle), ry + halfLong * Math.cos(angle)];
}

/** The bottom acute corner of a cube's right face. */
function cubeBottom(x: number, y: number, side: number, rotation: number): Point {
  const { halfShort, halfLong } = halves(side);
  const angle = -Math.PI / 6 + rotation;
  const rx = x + halfShort * -Math.cos(angle);
  const ry = y + halfShort * -Math.sin(angle);
  return [rx - halfLong * Math.sin(angle), ry + halfLong * Math.cos(angle)];
}

/**
 * A plus's four gliders and how each is turned: below right, below left, above left and above right of its rhombus,
 * as January's helper placed them.
 */
function plusGliders(x: number, y: number, side: number, rotation: number): [Point, number][] {
  const { halfShort, halfLong } = halves(side);
  const angle = (2 * Math.PI) / 3 + rotation;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const x1 = x + halfShort * cos;
  const y1 = y - halfShort * sin;
  const x2 = x - halfShort * cos;
  const y2 = y + halfShort * sin;
  return [
    [[x1 + halfLong * sin, y1 + (halfLong * cos) / 3], rotation + Math.PI / 6],
    [[x2 - halfLong * sin, y2 - (halfLong * cos) / 3], rotation + (5 * Math.PI) / 6],
    [[x2 - halfLong * sin, y1 - halfLong * cos], rotation + Math.PI / 6],
    [[x1 + halfLong * sin, y1 - halfLong * cos], rotation + (5 * Math.PI) / 6]
  ];
}

/**
 * The drawing for `settings`, as January laid it out on its 2048 canvas: two big cubes on the centre line, one turned
 * a sixth so it reads hollow, four small cubes either side, and a plus above and below, each with its chains.
 */
export function composition({ colour, gliders }: Settings): Tile[] {
  const drawing = new Drawing();
  const size = 50;
  const { halfShort, halfLong } = halves(size);
  const cx = CANVAS_SIDE / 2;
  const cy = CANVAS_SIDE / 2;
  const ax = cx - halfLong * 12;
  const bx = cx + halfLong * 12;
  const ay = cy + halfShort * 24;
  const long = gliders * 2;

  drawing.cubeWithGliders(cx, cy - halfShort * 12, size * 2, Math.PI / 3, colour, "#000000", long);
  drawing.cubeWithGliders(ax, ay - halfShort * 43, size, 0, colour, "#222222", gliders);
  drawing.cubeWithGliders(bx, ay - halfShort * 43, size, 0, colour, "#222222", gliders);
  drawing.plusWithGliders(cx, cy - halfShort * 32, size, Math.PI / 2, colour, "#222222", gliders);
  drawing.cubeWithGliders(cx, cy + halfShort * 12, size * 2, 0, colour, "#000000", long);
  drawing.cubeWithGliders(ax, ay - halfShort * 5, size, Math.PI / 3, colour, "#222222", gliders);
  drawing.cubeWithGliders(bx, ay - halfShort * 5, size, Math.PI / 3, colour, "#222222", gliders);
  drawing.plusWithGliders(cx, cy + halfShort * 32, size, Math.PI / 2 + Math.PI, colour, "#222222", gliders);
  return drawing.tiles;
}
