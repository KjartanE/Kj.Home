import {
  CAP_WEIGHTS,
  CAPS,
  END_SYMMETRIC,
  ONE_SIDED,
  ORNAMENT_WEIGHTS,
  ORNAMENTS,
  type CapName,
  type OrnamentName
} from "./parts";
import type { Pen } from "./pen";
import type { Random } from "./random";

/*
 * Arms and figures, the stave's members. An arm runs out to a free end, carrying ornaments, and ends in a cap, or in
 * a small fan of arms (the recursion); it may bend or branch. A figure is a small upright stave, a stem with a cap at
 * either end and ornaments between, as in Lásabrjótur's frame.
 */

const PI = Math.PI;

/** How busy a stave is, 1 (the bare form) to 5. */
export type Complexity = 1 | 2 | 3 | 4 | 5;

/** One stave's vocabulary: the few caps and ornaments it keeps to, and the size its details are drawn at. */
export interface Palette {
  caps: CapName[];
  ornaments: OrnamentName[];
  size: number;
}

export function paletteFor(random: Random, complexity: Complexity): Palette {
  return {
    caps: random.some(CAP_WEIGHTS, 2 + Number(complexity >= 3) + Number(complexity >= 5)),
    ornaments: random.some(ORNAMENT_WEIGHTS, 1 + Number(complexity >= 2) + Number(complexity >= 4)),
    size: random.range(12, 14.5)
  };
}

/** `names` without the parts that aren't their own mirror image, or `fallback` if none are left. */
function symmetric<T extends CapName | OrnamentName>(names: readonly T[], fallback: T): T[] {
  const kept = names.filter((name) => !ONE_SIDED.has(name));
  return kept.length > 0 ? kept : [fallback];
}

/** How many ornaments an arm carries at each complexity. */
const ORNAMENT_COUNTS: Readonly<Record<Complexity, readonly (readonly [number, number])[]>> = {
  1: [
    [0, 2],
    [1, 2]
  ],
  2: [
    [1, 3],
    [2, 1]
  ],
  3: [
    [1, 2],
    [2, 2]
  ],
  4: [
    [2, 2],
    [3, 1.5]
  ],
  5: [
    [2, 1],
    [3, 2],
    [4, 1]
  ]
};

interface Placed<T> {
  /** Where along its line, from 0 at the start to 1 at the end. */
  t: number;
  kind: T;
  /** Which side a one-sided part stands on. */
  side: 1 | -1;
}

interface Branch {
  t: number;
  angle: number;
  /** A share of the arm's length. */
  length: number;
  cap: CapName;
  ornament: OrnamentName | null;
  /** A branch to each side, or one. */
  pair: boolean;
  side: 1 | -1;
}

export interface ArmSpec {
  cap: CapName;
  ornaments: Placed<OrnamentName>[];
  branches: Branch[];
  /** The fan of arms it ends in instead of a cap. */
  fan: { count: number; spread: number; length: number; arms: ArmSpec[] } | null;
  /** The angle it turns through along its length: 0 for a straight arm. */
  bend: number;
}

interface ArmOptions {
  /** It lies on the mirror axis, so it must be its own mirror image. */
  selfMirror?: boolean;
  /** A corner's arm: it branches and bends more. */
  rich?: boolean;
  depth?: number;
}

export function armSpec(
  random: Random,
  complexity: Complexity,
  palette: Palette,
  { selfMirror = false, rich = false, depth = 0 }: ArmOptions = {}
): ArmSpec {
  const caps = selfMirror ? symmetric(palette.caps, "bar") : palette.caps;
  const ornaments = selfMirror ? symmetric(palette.ornaments, "bar") : palette.ornaments;
  const count = random.weighted(ORNAMENT_COUNTS[complexity]);
  // Ornaments gather toward the tip, as Vegvísir's do, unless there are many.
  const from = count >= 3 ? 0.4 : 0.55;
  const spec: ArmSpec = {
    cap: random.pick(caps),
    ornaments: Array.from({ length: count }, (_, i) => ({
      t: from + ((0.9 - from) * (i + 0.5)) / count + random.range(-0.04, 0.04) / count,
      kind: random.pick(ornaments),
      side: random.chance(0.5) ? 1 : -1
    })),
    branches: [],
    fan: null,
    bend: rich && !selfMirror && random.chance(0.35) ? (random.chance(0.5) ? 1 : -1) * random.range(0.5, 1.1) : 0
  };
  const branching = rich ? [0, 0.4, 0.75, 1, 1, 1][complexity] : [0, 0, 0.1, 0.3, 0.45, 0.6][complexity];
  if (depth === 0 && random.chance(branching)) {
    const branches = rich && complexity >= 3 ? random.int(1, 2) + Number(complexity >= 5) : 1;
    for (let i = 0; i < branches; i++) {
      spec.branches.push({
        t: branches === 1 ? random.range(0.45, 0.7) : 0.3 + (0.5 * i) / (branches - 1) + random.range(-0.04, 0.04),
        angle: random.pick([PI / 4, PI / 3, PI / 2]),
        length: random.range(0.26, 0.4),
        cap: random.pick(caps),
        ornament: complexity >= 4 && random.chance(0.5) ? random.pick(ornaments) : null,
        pair: selfMirror || random.chance(0.6),
        side: random.chance(0.5) ? 1 : -1
      });
    }
  }
  if (depth === 0 && complexity >= 4 && random.chance(rich ? 0.35 : complexity === 5 ? 0.3 : 0.15)) {
    const fanCount = random.int(2, 3);
    spec.fan = {
      count: fanCount,
      spread: random.range(0.45, 0.8),
      length: random.range(0.34, 0.46),
      // Mirror pairs share a spec; the middle arm of an odd fan lies on the arm's own axis.
      arms: Array.from({ length: Math.ceil(fanCount / 2) }, (_, j) =>
        armSpec(random, Math.min(complexity, 3) as Complexity, palette, {
          depth: 1,
          selfMirror: selfMirror || (fanCount % 2 === 1 && j === (fanCount - 1) / 2)
        })
      )
    };
  }
  return spec;
}

/** An arm from `from` to `to` along +x, with its ornaments, branches and cap, details at size `s`. */
export function drawArm(p: Pen, spec: ArmSpec, from: number, to: number, s: number): void {
  const length = to - from;
  const r = Math.abs(spec.bend) > 1e-3 ? length / spec.bend : 0;
  // Where a share t of the way along is, and which way the arm heads there.
  const along = (t: number): [number, number, number] => {
    if (!r) return [from + length * t, 0, 0];
    const u = (length * t) / r;
    return [from + r * Math.sin(u), r - r * Math.cos(u), u];
  };
  if (!r) p.line(from, 0, to, 0);
  else {
    const steps = Math.max(8, Math.ceil(length / 2));
    p.poly(
      Array.from({ length: steps + 1 }, (_, i) => {
        const [x, y] = along(i / steps);
        return [x, y] as [number, number];
      })
    );
  }
  const on = (t: number, draw: () => void, flip = false, turn = 0) => {
    const [x, y, heading] = along(t);
    p.at(x, y, heading + turn, 1, flip, draw);
  };
  for (const o of spec.ornaments) on(o.t, () => ORNAMENTS[o.kind](p, s), o.side < 0);
  for (const b of spec.branches) {
    const reach = b.length * length;
    for (const side of b.pair ? ([1, -1] as const) : [b.side])
      on(
        b.t,
        () => {
          p.line(0, 0, reach, 0);
          const ornament = b.ornament;
          if (ornament) p.at(reach * 0.55, 0, 0, 0.75, false, () => ORNAMENTS[ornament](p, s));
          p.at(reach, 0, 0, 0.8, false, () => CAPS[b.cap](p, s));
        },
        side < 0,
        side * b.angle
      );
  }
  if (spec.fan) {
    const { count, spread, arms } = spec.fan;
    const reach = spec.fan.length * length;
    for (let j = 0; j < count; j++) {
      const angle = count === 1 ? 0 : -spread + (2 * spread * j) / (count - 1);
      // Arms the same distance from the middle are mirror pairs, and share a spec.
      on(1, () => drawArm(p, arms[Math.min(j, count - 1 - j)], 0, reach, s * 0.8), j > count - 1 - j, angle);
    }
    return;
  }
  on(1, () => CAPS[spec.cap](p, s));
}

export interface FigureSpec {
  top: CapName;
  bottom: CapName | null;
  ornaments: { t: number; kind: OrnamentName }[];
}

interface FigureOptions {
  /** It stands on the mirror axis, so it must be its own mirror image across its stem. */
  selfMirror?: boolean;
  /** It lies across the mirror axis, so it must read the same from either end. */
  palindrome?: boolean;
  /** With 1, it has no cap at its foot. */
  ends?: 1 | 2;
}

export function figureSpec(
  random: Random,
  complexity: Complexity,
  palette: Palette,
  { selfMirror = true, palindrome = false, ends = 2 }: FigureOptions = {}
): FigureSpec {
  const caps = selfMirror || palindrome ? symmetric(palette.caps, "bar") : palette.caps;
  const ornaments = selfMirror ? symmetric(palette.ornaments, "bar") : palette.ornaments;
  const top = random.pick(caps);
  if (palindrome) {
    const even = ornaments.filter((name) => END_SYMMETRIC.has(name));
    const pool: OrnamentName[] = even.length > 0 ? even : ["bar", "bead"];
    const kind = random.pick(pool);
    const placed = random.chance(0.6)
      ? [
          { t: 0.28, kind },
          { t: 0.72, kind }
        ]
      : [];
    if (placed.length === 0 || random.chance(0.5)) placed.push({ t: 0.5, kind: random.pick(pool) });
    return { top, bottom: top, ornaments: placed };
  }
  const count = Math.min(
    3,
    random.weighted(ORNAMENT_COUNTS[Math.max(1, complexity - 1) as Complexity]) + Number(random.chance(0.3))
  );
  return {
    top,
    bottom:
      ends === 2
        ? random.weighted<CapName | null>([...caps.map((cap) => [cap, 1] as const), ["cup", 1.5], [null, 0.6]])
        : null,
    ornaments: Array.from({ length: count }, (_, i) => ({
      t: 0.25 + (0.5 * (i + 0.5)) / count,
      kind: random.weighted<OrnamentName>([
        ...ornaments.map((name) => [name, 2] as const),
        ["bead", 1],
        ["eye", complexity >= 3 ? 0.6 : 0]
      ])
    }))
  };
}

/** A figure `height` tall, centred on the origin, its top toward -y. */
export function drawFigure(p: Pen, spec: FigureSpec, height: number, s: number): void {
  p.line(0, height / 2, 0, -height / 2);
  for (const o of spec.ornaments) p.at(0, height / 2 - height * o.t, -PI / 2, 1, false, () => ORNAMENTS[o.kind](p, s));
  p.at(0, -height / 2, -PI / 2, 1, false, () => CAPS[spec.top](p, s));
  const bottom = spec.bottom;
  if (bottom) p.at(0, height / 2, PI / 2, 1, false, () => CAPS[bottom](p, s));
}
