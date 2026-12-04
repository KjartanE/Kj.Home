import type { Pen } from "./pen";
import type { Random } from "./random";

/*
 * The parts staves are made of, named after what the manuscripts draw: caps end a line, ornaments sit on one. Each
 * is drawn at the origin with its line running along +x, at detail size `s` (a cap's length, about).
 */

const PI = Math.PI;

type Part = (p: Pen, s: number) => void;

/** What a line ends in: drawn at its end, pointing on along +x, the line arriving from -x. */
export const CAPS = {
  bar(p, s) {
    p.line(0, -0.5 * s, 0, 0.5 * s);
  },
  bars(p, s) {
    p.line(0, -0.5 * s, 0, 0.5 * s);
    p.line(-0.3 * s, -0.38 * s, -0.3 * s, 0.38 * s);
  },
  ring(p, s) {
    p.circle(0.27 * s, 0, 0.27 * s);
  },
  fork(p, s) {
    p.line(0, 0, 0.7 * s, -0.45 * s);
    p.line(0, 0, 0.7 * s, 0.45 * s);
  },
  // Ψ: a round cup with a middle tine, as on Salomons insigli's arms
  psi(p, s) {
    const r = 0.36 * s,
      e = 0.3 * s;
    p.arc(r, 0, r, PI / 2, 1.5 * PI);
    p.line(r, r, r + e, r);
    p.line(r, -r, r + e, -r);
    p.line(0, 0, r + e + 0.06 * s, 0);
  },
  // the arch Lásabrjótur's staves stand on, when it ends a line pointing down
  cup(p, s) {
    const r = 0.42 * s;
    p.arc(r, 0, r, PI / 2, 1.5 * PI);
  },
  // an arch over the end, opening back toward the centre
  umbrella(p, s) {
    const r = 0.44 * s;
    p.arc(-r, 0, r, -PI / 2, PI / 2);
  },
  crescent(p, s) {
    const r = 0.3 * s;
    p.arc(r, 0, r, 0.9, 2 * PI - 0.9);
  },
  hook(p, s) {
    const r = 0.3 * s;
    p.arc(0, -r, r, PI / 2, -PI);
  },
  spiral(p, s) {
    const r0 = 0.34 * s;
    const points: [number, number][] = [];
    for (let i = 0; i <= 60; i++) {
      const t = i / 60,
        angle = PI / 2 - t * 2.4 * PI,
        r = r0 * (1 - 0.62 * t);
      points.push([r * Math.cos(angle), -r0 + r * Math.sin(angle)]);
    }
    p.poly(points);
  },
  // E: three straight tines, as Herðslustafir's arms end
  comb(p, s) {
    const h = 0.42 * s,
      l = 0.36 * s;
    p.line(0, -h, 0, h);
    p.line(0, -h, l, -h);
    p.line(0, 0, l, 0);
    p.line(0, h, l, h);
  },
  rake(p, s) {
    const h = 0.55 * s,
      l = 0.28 * s;
    p.line(0, -h, 0, h);
    for (let i = 0; i < 5; i++) p.line(0, -h + (h * i) / 2, l, -h + (h * i) / 2);
  },
  cross(p, s) {
    p.line(0, 0, 0.5 * s, 0);
    p.line(0.2 * s, -0.32 * s, 0.2 * s, 0.32 * s);
  },
  x(p, s) {
    const d = 0.2 * s;
    p.line(-d, -d, d, d);
    p.line(-d, d, d, -d);
  },
  star(p, s) {
    const r = 0.3 * s;
    for (let k = 0; k < 3; k++) {
      const angle = (k * PI) / 3;
      p.line(r - r * Math.cos(angle), -r * Math.sin(angle), r + r * Math.cos(angle), r * Math.sin(angle));
    }
  },
  // Vegvísir's lower arm: a bar with its ends turned back and short bars hanging between
  gate(p, s) {
    const h = 0.6 * s,
      b = 0.4 * s;
    p.poly([
      [-b, -h],
      [0, -h],
      [0, h],
      [-b, h]
    ]);
    p.line(0, -0.2 * s, -0.26 * s, -0.2 * s);
    p.line(0, 0.2 * s, -0.26 * s, 0.2 * s);
  },
  tree(p, s) {
    p.line(0, 0, 0.8 * s, 0);
    for (const x of [0.12, 0.42]) {
      p.line(x * s, 0, (x + 0.26) * s, -0.34 * s);
      p.line(x * s, 0, (x + 0.26) * s, 0.34 * s);
    }
  },
  // an arc of tines across the end, as at Talbyrðingur's upper right corner
  fan(p, s) {
    const r = 0.55 * s,
      c = -0.22 * s;
    p.line(0, 0, c + r, 0);
    p.arc(c, 0, r, -0.95, 0.95);
    for (let i = 0; i < 5; i++) {
      const angle = -0.8 + (1.6 * i) / 4;
      const x0 = c + r * Math.cos(angle),
        y0 = r * Math.sin(angle);
      p.line(x0, y0, x0 + 0.2 * s * Math.cos(angle), y0 + 0.2 * s * Math.sin(angle));
    }
  },
  sun(p, s) {
    const r = 0.22 * s;
    p.circle(r, 0, r);
    for (let i = 0; i < 7; i++) {
      const angle = -1.6 + (3.2 * i) / 6;
      p.line(
        r + r * 1.35 * Math.cos(angle),
        r * 1.35 * Math.sin(angle),
        r + r * 2.1 * Math.cos(angle),
        r * 2.1 * Math.sin(angle)
      );
    }
  },
  lolli(p, s) {
    p.line(0, -0.3 * s, 0, 0.3 * s);
    p.line(0, 0, 0.3 * s, 0);
    p.circle(0.47 * s, 0, 0.17 * s);
  }
} satisfies Record<string, Part>;

export type CapName = keyof typeof CAPS;

/** What sits on a line: drawn centred on it, the line running along x. */
export const ORNAMENTS = {
  bar(p, s) {
    p.line(0, -0.42 * s, 0, 0.42 * s);
  },
  bars2(p, s) {
    for (const x of [-0.13, 0.13]) p.line(x * s, -0.4 * s, x * s, 0.4 * s);
  },
  bars3(p, s) {
    for (const x of [-0.24, 0, 0.24]) p.line(x * s, -0.38 * s, x * s, 0.38 * s);
  },
  // Svefnþorn's run of bars
  ladder(p, s) {
    for (const x of [-0.39, -0.13, 0.13, 0.39]) p.line(x * s, -0.32 * s, x * s, 0.32 * s);
  },
  bead(p, s) {
    p.circle(0, 0, 0.2 * s);
  },
  oval(p, s) {
    p.ellipse(0, 0, 0.36 * s, 0.17 * s);
  },
  diamond(p, s) {
    p.poly(
      [
        [-0.3 * s, 0],
        [0, -0.24 * s],
        [0.3 * s, 0],
        [0, 0.24 * s]
      ],
      true
    );
  },
  parens(p, s) {
    const r = 0.38 * s;
    p.arc(-0.16 * s + r, 0, r, PI - 0.75, PI + 0.75);
    p.arc(0.16 * s - r, 0, r, -0.75, 0.75);
  },
  moon(p, s) {
    const r = 0.4 * s;
    p.arc(-r + 0.1 * s, 0, r, -0.85, 0.85);
  },
  vee(p, s) {
    p.line(0, 0, 0.28 * s, -0.34 * s);
    p.line(0, 0, 0.28 * s, 0.34 * s);
  },
  xx(p, s) {
    const d = 0.2 * s;
    p.line(-d, -d, d, d);
    p.line(-d, d, d, -d);
  },
  box(p, s) {
    const d = 0.18 * s;
    p.poly(
      [
        [-d, -d],
        [d, -d],
        [d, d],
        [-d, d]
      ],
      true
    );
  },
  // an eye across the line, lashes outward, as Þjófastafir's eyes
  eye(p, s) {
    const w = 0.42 * s,
      b = 0.15 * s;
    for (const side of [1, -1]) {
      const lid: [number, number][] = [];
      for (let i = 0; i <= 16; i++) {
        const y = -w + (2 * w * i) / 16;
        lid.push([side * b * (1 - (y / w) ** 2), y]);
      }
      p.poly(lid);
    }
    p.circle(0, 0, 0.06 * s);
    for (let i = 1; i < 8; i++) {
      const y = -w + (2 * w * i) / 8,
        x = b * (1 - (y / w) ** 2);
      p.line(x + 0.03 * s, y * 1.04, x + 0.19 * s, y * 1.2);
    }
  },
  flag(p, s) {
    p.poly([
      [-0.24 * s, 0],
      [0, -0.48 * s],
      [0.24 * s, 0]
    ]);
  },
  half(p, s) {
    p.line(0, 0, 0, -0.45 * s);
  },
  stalk(p, s) {
    p.line(0, 0, 0, -0.3 * s);
    p.circle(0, -0.44 * s, 0.14 * s);
  }
} satisfies Record<string, Part>;

export type OrnamentName = keyof typeof ORNAMENTS;

/** Parts that are not their own mirror image across the line they sit on. */
export const ONE_SIDED: ReadonlySet<CapName | OrnamentName> = new Set(["hook", "spiral", "flag", "half", "stalk"]);

/** Ornaments that read the same from either end of their line. */
export const END_SYMMETRIC: ReadonlySet<OrnamentName> = new Set([
  "bar",
  "bars2",
  "bars3",
  "ladder",
  "bead",
  "oval",
  "diamond",
  "parens",
  "xx",
  "box"
]);

/** How often each cap is drawn into a stave's palette: Ψ and the arch most, as in the manuscripts. */
export const CAP_WEIGHTS: readonly (readonly [CapName, number])[] = [
  ["psi", 3],
  ["cup", 2.6],
  ["bar", 2],
  ["ring", 2],
  ["crescent", 1.8],
  ["comb", 1.6],
  ["umbrella", 1.4],
  ["hook", 1.3],
  ["fork", 1.1],
  ["bars", 1],
  ["cross", 1],
  ["lolli", 0.8],
  ["gate", 0.7],
  ["fan", 0.6],
  ["rake", 0.6],
  ["tree", 0.6],
  ["sun", 0.6],
  ["spiral", 0.5],
  ["star", 0.5],
  ["x", 0.4]
];

export const ORNAMENT_WEIGHTS: readonly (readonly [OrnamentName, number])[] = [
  ["bar", 3],
  ["bars2", 2],
  ["bead", 2],
  ["bars3", 1.4],
  ["parens", 1.2],
  ["moon", 1],
  ["diamond", 1],
  ["ladder", 0.8],
  ["oval", 0.8],
  ["vee", 0.8],
  ["stalk", 0.8],
  ["half", 0.6],
  ["eye", 0.5],
  ["xx", 0.5],
  ["flag", 0.4],
  ["box", 0.4]
];

// ---------- writing ----------
// Strings of a made-up script fill the bands the manuscripts fill with runes: box, moon and ring scripts after Huld's
// Kistúrúnir, Mánarúnir and Hringaletur. They spell nothing, and no rune shape is drawn.

type Mark = (p: Pen, g: number) => void;

const MARKS = {
  v: (p, g) => p.line(0, -g / 2, 0, g / 2),
  h: (p, g) => p.line(-g / 2, 0, g / 2, 0),
  d: (p, g) => p.line(-g / 2, -g / 2, g / 2, g / 2),
  e: (p, g) => p.line(-g / 2, g / 2, g / 2, -g / 2),
  o: (p, g) => p.circle(0, 0, g * 0.12),
  t: (p, g) => p.line(0, -g / 2, 0, 0),
  l: (p, g) => p.line(-g / 2, 0, 0, 0),
  q: (p, g) =>
    p.poly(
      [
        [-g * 0.2, -g * 0.2],
        [g * 0.2, -g * 0.2],
        [g * 0.2, g * 0.2],
        [-g * 0.2, g * 0.2]
      ],
      true
    )
} satisfies Record<string, Mark>;

type MarkName = keyof typeof MARKS;
const MARK_NAMES = Object.keys(MARKS) as MarkName[];

type Tail = "v" | "c" | "x" | "b";

interface ScriptGlyph {
  marks: MarkName[];
  tail: Tail;
}

/** A stave's own script: a family and a dozen distinct glyphs in it. */
export interface Script {
  family: "box" | "moon" | "ring";
  glyphs: ScriptGlyph[];
}

export function scriptFor(random: Random): Script {
  const family = random.weighted<Script["family"]>([
    ["box", 3],
    ["moon", 2],
    ["ring", 1.5]
  ]);
  const seen = new Set<string>();
  const glyphs: ScriptGlyph[] = [];
  while (glyphs.length < 12) {
    const marks = Array.from({ length: random.int(1, 2) }, () => random.pick(MARK_NAMES)).sort();
    const tail = random.pick<Tail>(["v", "c", "x", "b"]);
    const id = marks.join("") + tail;
    if (seen.has(id)) continue;
    seen.add(id);
    glyphs.push({ marks, tail });
  }
  return { family, glyphs };
}

function drawGlyph(p: Pen, script: Script, glyph: ScriptGlyph, g: number): void {
  if (script.family === "box") {
    const d = g / 2;
    p.poly(
      [
        [-d, -d],
        [d, -d],
        [d, d],
        [-d, d]
      ],
      true
    );
    for (const mark of glyph.marks) MARKS[mark](p, g * 0.86);
    return;
  }
  if (script.family === "moon") {
    // an oval, a crescent or a half-moon, with a mark
    const rx = g * 0.38,
      ry = g * 0.5;
    if (glyph.tail === "v" || glyph.tail === "b") {
      p.ellipse(0, 0, rx, ry);
      for (const mark of glyph.marks) MARKS[mark](p, g * 0.5);
      return;
    }
    const open = glyph.tail === "c" ? 1 : -1;
    const half = (k: number) => {
      const points: [number, number][] = [];
      for (let i = 0; i <= 20; i++) {
        const angle = PI / 2 + (PI * i) / 20;
        points.push([-open * Math.abs(k * rx * Math.cos(angle)), ry * Math.sin(angle)]);
      }
      p.poly(points);
    };
    half(1);
    if (glyph.tail === "x") p.line(0, -ry, 0, ry);
    else half(0.35);
    p.at(open * g * 0.16, 0, 0, 1, false, () => MARKS[glyph.marks[0]](p, g * 0.42));
    return;
  }
  // a ring on a stem with a mark above, like Hringaletur's
  p.circle(0, g * 0.24, g * 0.24);
  p.line(0, 0, 0, -g * 0.5);
  if (glyph.tail === "v") p.line(-g * 0.2, -g * 0.3, g * 0.2, -g * 0.3);
  if (glyph.tail === "c") {
    p.line(-g * 0.2, -g * 0.22, g * 0.2, -g * 0.22);
    p.line(-g * 0.15, -g * 0.4, g * 0.15, -g * 0.4);
  }
  if (glyph.tail === "x") {
    p.line(-g * 0.18, -g * 0.48, g * 0.18, -g * 0.16);
    p.line(-g * 0.18, -g * 0.16, g * 0.18, -g * 0.48);
  }
  if (glyph.tail === "b") p.circle(g * 0.2, -g * 0.42, g * 0.09);
  if (glyph.marks.includes("o")) p.circle(0, g * 0.24, g * 0.07);
}

/** As many glyphs of `script` as fit along `length`, centred on the origin, reading along +x. */
export function writeLine(p: Pen, script: Script, random: Random, length: number, g: number): void {
  const step = g * 1.35;
  const n = Math.max(0, Math.floor((length + g * 0.35) / step));
  const start = -((n - 1) * step) / 2;
  for (let i = 0; i < n; i++) {
    const glyph = random.pick(script.glyphs);
    p.at(start + i * step, 0, 0, 1, false, () => drawGlyph(p, script, glyph, g));
  }
}
