import {
  armSpec,
  drawArm,
  drawFigure,
  figureSpec,
  type ArmSpec,
  type Complexity,
  type FigureSpec,
  type Palette
} from "./grammar";
import { ORNAMENTS, writeLine, type CapName, type Script } from "./parts";
import type { Pen } from "./pen";
import { randomFor, type Random } from "./random";

/*
 * The forms: a stave's skeleton, and where its members go on it. Each draws itself centred on the origin, about 240
 * stave units across, after the manuscript staves it is named for.
 */

const PI = Math.PI;

export type SymmetryName = "mirror" | "rotational" | "positional";

/** What a form draws with: the stave's own choices. */
export interface FormContext {
  /** Keys the form's own draws, so each part's spec is the same however the others turn out. */
  seed: string;
  complexity: Complexity;
  symmetry: SymmetryName;
  palette: Palette;
  writing: boolean;
  script: Script;
}

type Form = (p: Pen, random: Random, context: FormContext) => void;

// ---------- symmetry ----------
// A place is [x, y, angle, flip]: a part drawn there is turned by `angle` and, when `flip`, mirrored across its own
// axis first. Across the vertical axis, a part at [x, y, a] has its mirror image at [-x, y, π - a, flipped]; turned
// half a turn about the centre, it is at [-x, -y, a + π].

type Place = readonly [x: number, y: number, angle: number, flip?: boolean];

export function mirrorOf([x, y, angle, flip = false]: Place): Place {
  return [-x, y, PI - angle, !flip];
}

export function turnOf([x, y, angle, flip = false]: Place): Place {
  return [-x, -y, angle + PI, flip];
}

/**
 * A part at `place` and its partner under the stave's symmetry, the two sharing a spec; under positional symmetry each
 * gets its own, the partner placed as `via` says.
 */
function pair(
  symmetry: SymmetryName,
  key: string,
  place: Place,
  draw: (place: Place, key: string) => void,
  via: "mirror" | "turn" = "mirror"
): void {
  const mirrored = symmetry === "mirror" || (symmetry === "positional" && via === "mirror");
  const partner = mirrored ? mirrorOf(place) : turnOf(place);
  draw(place, symmetry === "positional" ? `${key}a` : key);
  draw(partner, symmetry === "positional" ? `${key}b` : key);
}

function placed(p: Pen, [x, y, angle, flip = false]: Place, draw: () => void): void {
  p.at(x, y, angle, 1, flip, draw);
}

/** A form's specs, each made once for its key from a draw of its own. */
function memoizer(seed: string, form: string) {
  const specs = new Map<string, unknown>();
  return <T>(key: string, make: (random: Random) => T): T => {
    if (!specs.has(key)) specs.set(key, make(randomFor(seed, form, key)));
    return specs.get(key) as T;
  };
}

function rect(p: Pen, w: number, h: number): void {
  p.poly(
    [
      [-w, -h],
      [w, -h],
      [w, h],
      [-w, h]
    ],
    true
  );
}

const corners = [
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1]
] as const;

// ---------- the forms ----------

/** Ægishjálmur, Vegvísir, Salomons insigli: arms out from a centre. */
const wheel: Form = (p, random, { seed, complexity, symmetry, palette }) => {
  const n = random.weighted([
    [8, 6],
    [4, 1.2],
    [6, 1.4],
    [16, complexity >= 4 ? 1.2 : 0]
  ]);
  const length = 100;
  const centre = random.weighted([
    ["point", 3],
    ["ring", 3],
    ["rings", 1],
    ["diamond", 0.7],
    // An eye's lashes are on one side: it stands upright, on the mirror axis, and never in a half-turn stave.
    ["eye", complexity >= 3 && symmetry !== "rotational" ? 0.8 : 0]
  ] as const);
  const rc = { point: 0, ring: 8, rings: 11, diamond: 9, eye: 9 }[centre];
  const startAt = (angle: number) =>
    centre === "diamond" ? rc / (Math.abs(Math.cos(angle)) + Math.abs(Math.sin(angle))) : rc;
  // Under rotational symmetry the arms repeat every one or every two.
  const period = symmetry === "rotational" ? (n >= 8 && random.chance(0.6) ? 2 : 1) : n;
  const memo = memoizer(seed, "wheel");
  for (let i = 0; i < n; i++) {
    const angle = -PI / 2 + (2 * PI * i) / n;
    const short = n === 16 && i % 2 === 1;
    let key = i,
      flip = false,
      selfMirror = false;
    if (symmetry === "rotational") key = i % period;
    if (symmetry === "mirror") {
      const j = (n - i) % n;
      key = Math.min(i, j);
      flip = i > j;
      selfMirror = i === j;
    }
    const spec = memo(`${short ? "s" : "l"}${key}`, (r) => armSpec(r, complexity, palette, { selfMirror }));
    p.at(0, 0, angle, 1, flip, () =>
      drawArm(p, spec, startAt(angle), short ? length * 0.58 : length, palette.size * 1.12)
    );
  }
  if (centre === "ring" || centre === "rings" || centre === "eye") p.circle(0, 0, rc);
  if (centre === "rings") p.circle(0, 0, rc * 0.5);
  if (centre === "diamond")
    p.poly(
      [
        [0, -rc],
        [rc, 0],
        [0, rc],
        [-rc, 0]
      ],
      true
    );
  if (centre === "eye") p.at(0, 0, -PI / 2, 1, false, () => ORNAMENTS.eye(p, rc * 1.7));
  if (complexity >= 3 && random.chance(0.18)) p.circle(0, 0, length * random.range(0.55, 0.68));
};

/**
 * Talbyrðingur, "the hall of magic" (Huld p. 51): a frame within a frame on shared diagonals, wedges from the outer
 * sides to the inner, staves in the bays, writing in the bands and branching staves out of the corners.
 */
const hall: Form = (p, random, { seed, complexity, symmetry, palette, writing, script }) => {
  const W = 230,
    H = W * random.pick([0.5, 0.56, 0.62]);
  const hw = W / 2,
    hh = H / 2;
  const k = random.range(0.4, 0.47),
    iw = k * hw,
    ih = k * hh;
  const s = palette.size * 0.9;
  rect(p, hw, hh);
  rect(p, iw, ih);
  p.line(-hw, -hh, hw, hh);
  p.line(hw, -hh, -hw, hh);
  const a = W * random.range(0.075, 0.1),
    b = H * random.range(0.2, 0.28);
  const wedges = { tb: random.chance(0.85), lr: random.chance(0.8) };
  if (wedges.tb)
    for (const sy of [-1, 1]) {
      p.line(-a, sy * hh, 0, sy * ih);
      p.line(a, sy * hh, 0, sy * ih);
    }
  if (wedges.lr)
    for (const sx of [-1, 1]) {
      p.line(sx * hw, -b, sx * iw, 0);
      p.line(sx * hw, b, sx * iw, 0);
    }
  const memo = memoizer(seed, "hall");
  const figure = (key: string, options: Parameters<typeof figureSpec>[3]) =>
    memo<FigureSpec>(key, (r) => figureSpec(r, complexity, palette, options));
  const stand = (height: number, size: number) => (place: Place, spec: FigureSpec) =>
    placed(p, place, () => drawFigure(p, spec, height, size));

  // Corners: branching arms out along the diagonals.
  const diagonal = Math.atan2(hh, hw);
  const cornerLength = W * random.range(0.2, 0.27);
  const corner = (place: Place, key: string) =>
    placed(p, place, () =>
      drawArm(
        p,
        memo<ArmSpec>(key, (r) => armSpec(r, complexity, palette, { rich: true })),
        0,
        cornerLength,
        s
      )
    );
  pair(symmetry, "c1", [hw, -hh, -diagonal], corner);
  pair(symmetry, "c2", [hw, hh, diagonal], corner);
  if (complexity < 2) return;

  // Long lying staves above and below the inner frame, across the wedges.
  const yU = -(hh + ih) / 2;
  const lengthU = W * random.range(0.24, 0.3);
  if (symmetry === "mirror") {
    stand(lengthU, s)([0, yU, PI / 2], figure("u", { palindrome: true }));
    stand(lengthU, s)([0, -yU, PI / 2], figure("l", { palindrome: true }));
  } else
    pair(
      symmetry,
      "u",
      [0, yU, PI / 2],
      (place, key) => stand(lengthU, s)(place, figure(key, { selfMirror: false })),
      "turn"
    );

  // Upright staves in the side bays.
  const xS = (hw + iw) / 2;
  const hS = H * random.range(0.5, 0.6);
  pair(symmetry, "side", [-xS, 0, 0], (place, key) => stand(hS, s)(place, figure(key, { selfMirror: false })));
  if (complexity < 3) return;

  // Small staves in the inner frame's four triangles.
  const sIn = s * 0.8;
  if (symmetry === "mirror") {
    stand(ih * 0.78, sIn)([0, -ih / 2, 0], figure("it", { selfMirror: true }));
    stand(ih * 0.78, sIn)([0, ih / 2, PI], figure("ib", { selfMirror: true }));
  } else
    pair(
      symmetry,
      "itb",
      [0, -ih / 2, 0],
      (place, key) => stand(ih * 0.78, sIn)(place, figure(key, { selfMirror: true })),
      "turn"
    );
  pair(symmetry, "ilr", [-iw / 2, 0, -PI / 2], (place, key) =>
    stand(iw * 0.6, sIn)(place, figure(key, { selfMirror: false }))
  );

  // Bands of writing along the diagonals, in the top and bottom wedges and in the side bays.
  if (!writing) return;
  const g = 7;
  const words = randomFor(seed, "writing");
  const diagonalLength = Math.hypot(hw - iw, hh - ih);
  const mx = (hw + iw) / 2,
    my = (hh + ih) / 2;
  for (const [sx, sy] of corners) {
    // Reading left to right, set off the diagonal toward the nearer long side.
    const angle = Math.atan2(sy * sx * (hh - ih), hw - iw);
    p.at(sx * mx, sy * my, angle, 1, false, () =>
      p.at(0, sy * g * 1.05, 0, 1, false, () => writeLine(p, script, words, diagonalLength * 0.5, g))
    );
  }
  if (wedges.tb)
    for (const sy of [-1, 1]) {
      const room = 2 * a * (1 - (g * 1.6) / (hh - ih)) - g * 0.4;
      p.at(0, sy * (hh - g * 1.05), 0, 1, false, () => writeLine(p, script, words, room, g));
    }
  const side = wedges.lr ? 1.6 * b * (1 - (g * 1.6) / (hw - iw)) : H * 0.7;
  for (const sx of [-1, 1])
    p.at(sx * (hw - g * 1.05), 0, sx * (PI / 2), 1, false, () => writeLine(p, script, words, side, g));
};

/**
 * Lásabrjótur, Brýnslustafir, Davíðs insigli: a frame whose sides run on past the corners into caps, staves across its
 * sides, and a row of staves, a wheel or an eye inside; sometimes a lettered border.
 */
const frame: Form = (p, random, { seed, complexity, symmetry, palette, writing, script }) => {
  const W = 190,
    H = W * random.pick([0.62, 0.72, 0.84, 1]);
  const hw = W / 2,
    hh = H / 2;
  const s = palette.size;
  const band = complexity >= 3 && random.chance(0.55) ? random.range(11, 14) : 0;
  rect(p, hw, hh);
  if (band) rect(p, hw - band, hh - band);
  const memo = memoizer(seed, "frame");
  const runSpec = (key: string) =>
    memo<ArmSpec>(key, (r) => ({
      cap: r.pick(palette.caps),
      ornaments: complexity >= 3 && r.chance(0.5) ? [{ t: 0.5, kind: r.pick(palette.ornaments), side: 1 }] : [],
      branches: [],
      fan: null,
      bend: 0
    }));
  const figure = (key: string, options: Parameters<typeof figureSpec>[3]) =>
    memo<FigureSpec>(key, (r) => figureSpec(r, complexity, palette, options));

  // The sides run on past the corners and end in caps.
  const run = random.range(16, 24);
  const runOn = (place: Place, key: string) => placed(p, place, () => drawArm(p, runSpec(key), 0, run, s));
  pair(symmetry, "rh1", [hw, -hh, 0], runOn);
  pair(symmetry, "rv1", [hw, -hh, -PI / 2], runOn);
  pair(symmetry, "rh2", [hw, hh, 0], runOn);
  pair(symmetry, "rv2", [hw, hh, PI / 2], runOn);

  // Staves across the middles of the long sides.
  const across = Math.min(hh * 0.55, 36);
  const cross = (place: Place, spec: FigureSpec) => placed(p, place, () => drawFigure(p, spec, across, s));
  if (complexity >= 2) {
    if (symmetry === "mirror") {
      cross([0, -hh, 0], figure("mt", { selfMirror: true }));
      cross([0, hh, PI], figure("mb", { selfMirror: true }));
    } else pair(symmetry, "m", [0, -hh, 0], (place, key) => cross(place, figure(key, { selfMirror: true })), "turn");
    if (complexity >= 4 && H > W * 0.8)
      pair(symmetry, "ms", [hw, 0, PI / 2], (place, key) => cross(place, figure(key, { selfMirror: false })));
  }

  // Inside: a row of staves, a wheel, or an eye.
  const iw = hw - band,
    ih = hh - band;
  const inside = random.weighted([
    ["row", 3],
    ["wheel", complexity >= 2 ? 1.5 : 0],
    ["eye", symmetry === "rotational" ? 0 : 0.6]
  ] as const);
  if (inside === "row") {
    const n = random.weighted([
      [1, 1],
      [2, 1.4],
      [3, 2],
      [4, complexity >= 3 ? 1 : 0]
    ]);
    const height = ih * random.range(0.95, 1.2);
    const each = symmetry === "positional" && complexity >= 3;
    const turned = symmetry === "rotational";
    for (let i = 0; i < n; i++) {
      const x = n === 1 ? 0 : -iw * 0.62 + (iw * 1.24 * i) / (n - 1);
      // Half a turn takes a stave on the left to the right, upside down; one in the middle must read either way up.
      const middle = turned && 2 * i === n - 1;
      const spec = figure(each ? `row${i}` : middle ? "row-middle" : "row", { selfMirror: true, palindrome: middle });
      p.at(x, 0, turned && 2 * i < n - 1 ? PI : 0, 1, false, () => drawFigure(p, spec, height, s * 0.9));
    }
  } else if (inside === "wheel") {
    const r = Math.min(iw, ih) * 0.62;
    const n = random.pick([4, 8, 8]);
    const spoke = memo<ArmSpec>("spoke", (rr) => ({
      cap: rr.pick<CapName>(["ring", "ring", ...palette.caps.filter((cap) => cap !== "hook" && cap !== "spiral")]),
      ornaments: [],
      branches: [],
      fan: null,
      bend: 0
    }));
    for (let i = 0; i < n; i++)
      p.at(0, 0, -PI / 2 + (2 * PI * i) / n, 1, false, () => drawArm(p, spoke, 0, r, s * 0.7));
  } else p.at(0, 0, -PI / 2, 1, false, () => ORNAMENTS.eye(p, Math.min(iw, ih) * 1.3));

  if (band && writing) {
    const g = band * 0.55;
    const words = randomFor(seed, "writing");
    p.at(0, -hh + band / 2, 0, 1, false, () => writeLine(p, script, words, W * 0.55, g));
    p.at(0, hh - band / 2, PI, 1, false, () => writeLine(p, script, words, W * 0.55, g));
    p.at(-hw + band / 2, 0, -PI / 2, 1, false, () => writeLine(p, script, words, H * 0.5, g));
    p.at(hw - band / 2, 0, PI / 2, 1, false, () => writeLine(p, script, words, H * 0.5, g));
  } else if (band)
    // The band's corners closed off, as Davíðs insigli's are.
    for (const [sx, sy] of corners) {
      p.line(sx * (hw - band), sy * hh, sx * (hw - band), sy * (hh - band));
      p.line(sx * hw, sy * (hh - band), sx * (hw - band), sy * (hh - band));
    }
};

/** Svefnþorn, Fengur, Kaupaloki V: a shaft with staves standing on it and hanging from it. */
const spine: Form = (p, random, { seed, complexity, symmetry, palette }) => {
  const hl = 120;
  const s = palette.size;
  p.line(-hl, 0, hl, 0);
  const memo = memoizer(seed, "spine");
  const endSpec = (key: string) =>
    memo<ArmSpec>(key, (r) => ({
      cap: r.pick(palette.caps),
      ornaments: complexity >= 2 ? [{ t: 0.5, kind: r.pick(palette.ornaments), side: 1 }] : [],
      branches: [],
      fan: null,
      bend: 0
    }));
  pair(symmetry, "end", [hl, 0, 0], (place, key) => placed(p, place, () => drawArm(p, endSpec(key), 0, 14, s)), "turn");

  const n = random.int(4, 5 + Number(complexity >= 3) + Number(complexity >= 4) + Number(complexity >= 5));
  const tall = random.range(58, 78);
  interface Standing {
    spec: FigureSpec;
    way: "up" | "down" | "through";
    height: number;
  }
  const figure = (key: string) =>
    memo<Standing>(key, (r) => ({
      spec: figureSpec(r, complexity, palette, { selfMirror: true, ends: r.chance(0.5) ? 2 : 1 }),
      way: r.weighted([
        ["up", 2],
        ["down", 1.2],
        ["through", 1.4]
      ] as const),
      height: tall * r.range(0.8, 1.05)
    }));
  const xs = Array.from({ length: n }, (_, i) => -hl * 0.78 + (hl * 1.56 * i) / (n - 1));
  const stand = (place: Place, f: Standing) => placed(p, place, () => drawFigure(p, f.spec, f.height, s * 0.9));
  const placeOf = (x: number, f: Standing): Place =>
    f.way === "up" ? [x, -f.height / 2, 0] : f.way === "down" ? [x, f.height / 2, PI] : [x, 0, 0];
  for (let i = 0; i < Math.ceil(n / 2); i++) {
    const j = n - 1 - i;
    if (i === j) {
      // The middle stave lies on every axis: under half a turn it must read either way up, across the shaft.
      const f: Standing =
        symmetry === "rotational"
          ? memo<Standing>("fm-turned", (r) => ({
              spec: figureSpec(r, complexity, palette, { palindrome: true }),
              way: "through",
              height: tall
            }))
          : figure(symmetry === "positional" ? `f${i}` : "fm");
      stand(placeOf(xs[i], f), f);
    } else if (symmetry === "positional") {
      for (const q of [i, j]) stand(placeOf(xs[q], figure(`f${q}`)), figure(`f${q}`));
    } else {
      const f = figure(`f${i}`);
      const place = placeOf(xs[j], f);
      stand(place, f);
      stand(symmetry === "mirror" ? mirrorOf(place) : turnOf(place), f);
    }
  }
  // Sometimes it turns up into a branching stave, as Fengur's does: at one end, or at both as the symmetry says.
  if (complexity >= 3 && random.chance(0.35)) {
    const turnUp = (place: Place, key: string) =>
      placed(p, place, () =>
        drawArm(
          p,
          memo<ArmSpec>(key, (r) => armSpec(r, complexity, palette, { rich: true })),
          0,
          70,
          s
        )
      );
    const place: Place = [hl * 0.92, 0, -PI / 2];
    if (symmetry === "positional") turnUp(random.chance(0.5) ? place : mirrorOf(place), "turn");
    else pair(symmetry, "turn", place, turnUp, "turn");
  }
};

/** A strip of street: an axis-aligned box, open (ended with crosses) or closed at either end. */
interface Strip {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  /** Its ends along its length: top then bottom, or left then right. */
  open: readonly [boolean, boolean];
}

/** Róðukross (Huld p. 59): streets between square cells, run out past the edge and ended with small crosses. */
const lattice: Form = (p, random, { complexity, symmetry }) => {
  const m = random.weighted([
    [3, 1],
    [4, 2],
    [5, complexity >= 3 ? 1 : 0]
  ]);
  const c = 200 / (m + 0.3 * (m - 1)),
    g = c * random.range(0.22, 0.3);
  const half = (m * c + (m - 1) * g) / 2;
  const run = c * 0.36;
  const cellStart = (i: number) => -half + i * (c + g);
  const strips: Strip[] = [];
  for (let i = 1; i < m; i++) {
    const v = cellStart(i) - g / 2;
    strips.push({ x0: v - g / 2, x1: v + g / 2, y0: -half - run, y1: half + run, open: [true, true] });
    strips.push({ x0: -half - run, x1: half + run, y0: v - g / 2, y1: v + g / 2, open: [true, true] });
  }
  // Dead-end alleys into the cells, from the street above or from outside, copied as the symmetry says.
  const alleys = complexity <= 1 ? 0 : random.int(complexity - 1, complexity + 2);
  const copies: ((strip: Strip) => Strip)[] = {
    mirror: [(r: Strip): Strip => ({ ...r, x0: -r.x1, x1: -r.x0 })],
    rotational: [
      (r: Strip): Strip => ({ x0: -r.y1, x1: -r.y0, y0: r.x0, y1: r.x1, open: [r.open[1], r.open[0]] }),
      (r: Strip): Strip => ({ x0: -r.x1, x1: -r.x0, y0: -r.y1, y1: -r.y0, open: [r.open[1], r.open[0]] }),
      (r: Strip): Strip => ({ x0: r.y0, x1: r.y1, y0: -r.x1, y1: -r.x0, open: r.open })
    ],
    positional: []
  }[symmetry];
  const taken = new Set<string>();
  for (let n = 0; n < alleys; n++) {
    const row = random.int(0, m - 2);
    const col = random.int(0, m - 1);
    // One alley to a cell, and none on the axis its mirror image would fall on.
    if (taken.has(`${row}:${col}`) || (symmetry === "mirror" && col === m - 1 - col)) continue;
    taken.add(`${row}:${col}`);
    if (symmetry === "mirror") taken.add(`${row}:${m - 1 - col}`);
    const x = cellStart(col) + c * 0.5;
    const alley: Strip = {
      x0: x - g / 2,
      x1: x + g / 2,
      y0: row === 0 ? -half - run : cellStart(row) - g / 2,
      y1: cellStart(row) + c * random.range(0.35, 0.6),
      open: [row === 0, false]
    };
    strips.push(alley, ...copies.map((copy) => copy(alley)));
  }
  outlineStrips(p, strips, g * 0.4);
};

/** Draws the outline of a union of strips; an open end gets Róðukross's small crosses instead of a line. */
function outlineStrips(p: Pen, strips: readonly Strip[], cross: number): void {
  const inside = (x: number, y: number, except: number) =>
    strips.some((r, i) => i !== except && x > r.x0 + 1e-6 && x < r.x1 - 1e-6 && y > r.y0 + 1e-6 && y < r.y1 - 1e-6);
  // The parts of an edge no other strip covers.
  const edge = (ax: number, ay: number, bx: number, by: number, except: number) => {
    const n = Math.max(2, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.5));
    let start: [number, number] | null = null;
    let last: [number, number] = [ax, ay];
    for (let i = 0; i <= n; i++) {
      const x = ax + ((bx - ax) * i) / n,
        y = ay + ((by - ay) * i) / n;
      const hidden = inside(x, y, except);
      if (!hidden) {
        start ??= [x, y];
        last = [x, y];
      }
      if ((hidden || i === n) && start) {
        if (Math.hypot(last[0] - start[0], last[1] - start[1]) > 0.6) p.line(start[0], start[1], last[0], last[1]);
        start = null;
      }
    }
  };
  const mark = (x: number, y: number) => {
    if (inside(x, y, -1)) return;
    p.line(x - cross, y - cross, x + cross, y + cross);
    p.line(x - cross, y + cross, x + cross, y - cross);
  };
  strips.forEach((r, i) => {
    if (r.y1 - r.y0 >= r.x1 - r.x0) {
      edge(r.x0, r.y0, r.x0, r.y1, i);
      edge(r.x1, r.y0, r.x1, r.y1, i);
      for (const [open, y] of [
        [r.open[0], r.y0],
        [r.open[1], r.y1]
      ] as const)
        if (open) {
          mark(r.x0, y);
          mark(r.x1, y);
        } else edge(r.x0, y, r.x1, y, i);
    } else {
      edge(r.x0, r.y0, r.x1, r.y0, i);
      edge(r.x0, r.y1, r.x1, r.y1, i);
      for (const [open, x] of [
        [r.open[0], r.x0],
        [r.open[1], r.x1]
      ] as const)
        if (open) {
          mark(x, r.y0);
          mark(x, r.y1);
        } else edge(x, r.y0, x, r.y1, i);
    }
  });
}

export const FORMS = { wheel, hall, frame, spine, lattice } as const satisfies Record<string, Form>;

export type FormName = keyof typeof FORMS;
