import { formatDegrees, formatNumber, toDegrees, toRadians } from "@/lib/format";
import { symmetry } from "./harmonics";
import { ARM_KEYS, DEFAULT_PARAMS, PARAM_RANGES, patternOf, type NumericParam, type Pattern } from "./types";

/*
 * Ways to find patterns: variations, one step each way on a few of the pattern's knobs, and a random pattern.
 */

/** A seeded random number generator (mulberry32), uniform in [0, 1): the same seed gives the same sequence. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * One step from the current pattern: what changes, and how a variations cell names it: what was turned
 * (`arm 3`, `drift`), the setting it lands on (`speed 14`), and both together (`arm 3 speed 14`).
 */
export interface Variation {
  group: string;
  change: string;
  label: string;
  changes: Partial<Pattern>;
}

function variation(group: string, change: string, changes: Partial<Pattern>): Variation {
  return { group, change, label: `${group} ${change}`, changes };
}

/** Something to turn one step up or down: null where the step would leave its range. */
interface Knob {
  speed: boolean;
  /** `steps` steps up, or down when negative; null where that would leave the range. */
  step: (p: Pattern, steps: number) => Variation | null;
}

function inRange(key: NumericParam, value: number): boolean {
  const { min, max } = PARAM_RANGES[key];
  return value >= min - 1e-9 && value <= max + 1e-9;
}

/** `speed` moved `steps` whole numbers, not counting 0: a still arm only moves the curve off-centre. */
export function stepOverZero(speed: number, steps: number): number {
  if (speed === 0) return steps;
  // Number the speeds without 0, …, −2, −1, 1, 2, … as …, −2, −1, 0, 1, …
  const index = (speed > 0 ? speed - 1 : speed) + steps;
  return index >= 0 ? index + 1 : index;
}

function speedKnob(arm: number): Knob {
  const key = ARM_KEYS[arm - 1].speed;
  return {
    speed: true,
    step: (p, steps) => {
      const next = stepOverZero(Math.round(p[key]), steps);
      if (!inRange(key, next)) return null;
      return variation(`arm ${arm}`, `speed ${formatNumber(next)}`, { [key]: next });
    }
  };
}

/** A radius a step longer or shorter: about an eighth, and at least 1. */
const RADIUS_STEP = 1.12;

function radiusKnob(arm: number): Knob {
  const key = ARM_KEYS[arm - 1].radius;
  return {
    speed: false,
    step: (p, steps) => {
      const radius = Math.round(p[key]);
      const scaled = Math.round(radius * RADIUS_STEP ** steps);
      const next = steps > 0 ? Math.max(radius + steps, scaled) : Math.min(radius + steps, scaled);
      if (!inRange(key, next)) return null;
      return variation(`arm ${arm}`, `radius ${next}`, { [key]: next });
    }
  };
}

const PHASE_STEP_DEGREES = 15;

function phaseKnob(arm: number): Knob {
  const key = ARM_KEYS[arm - 1].phase;
  return {
    speed: false,
    step: (p, steps) => {
      let degrees = Math.round(toDegrees(p[key])) + steps * PHASE_STEP_DEGREES;
      // Phases go once round each way: past that, the same angle the short way.
      if (degrees > 360) degrees -= 360;
      if (degrees < -360) degrees += 360;
      const next = toRadians(degrees);
      return variation(`arm ${arm}`, `phase ${formatDegrees(next)}`, { [key]: next });
    }
  };
}

function driftKnob(key: "phaseOffset" | "radialOffset", name: string, size: number, unit: string): Knob {
  return {
    speed: false,
    step: (p, steps) => {
      const next = Math.round((p[key] + steps * size) * 10) / 10;
      if (!inRange(key, next)) return null;
      return variation("drift", `${name} ${formatNumber(next, 1)}${unit}`, { [key]: next });
    }
  };
}

/** The arms that draw, by number. */
function activeArmNumbers(p: Pattern): number[] {
  return [1, 2, ...(p.arm3Enabled ? [3] : []), ...(p.arm4Enabled ? [4] : [])];
}

/**
 * The knobs worth a step, in a fixed order for a given shape of pattern: each arm's speed and radius; the phases
 * of arms 3 and 4 (the first two arms' phases only turn the whole drawing); and with more than one rotation, the
 * phase and radial drift.
 */
function knobsFor(p: Pattern): Knob[] {
  const arms = activeArmNumbers(p);
  const knobs: Knob[] = [];
  for (const arm of arms) knobs.push(speedKnob(arm), radiusKnob(arm));
  for (const arm of arms) if (arm >= 3) knobs.push(phaseKnob(arm));
  if (p.rotations > 1) {
    knobs.push(driftKnob("phaseOffset", "phase", 1, "°"), driftKnob("radialOffset", "radial", 0.5, ""));
  }
  return knobs;
}

/**
 * Where each knob's steps go among the 8 cells around the middle, in reading order (0 is top-left, 7 bottom-right):
 * up and down, right and left, then the diagonals. A step up and its step down are always opposite each other.
 */
const PLACES: ReadonlyArray<readonly [up: number, down: number]> = [
  [1, 6],
  [4, 3],
  [2, 5],
  [0, 7]
];

/**
 * The 8 cells around the middle of the variations sheet, in reading order: four knobs, each a step up and a step
 * down in opposite cells, null where a step would leave its range. Speeds come first (two of them, when there are
 * two), since the harmonics hang on them. The same seed and round pick the same knobs for any pattern with the same
 * arms and drift, so taking a cell and looking again finds the same knob in the same place.
 *
 * Each `round` (a press of `more`) turns other knobs; with four knobs or fewer, every sheet already turns them all,
 * so a round takes bigger steps instead: 2, then 3, then back to 1.
 */
export function variations(p: Pattern, seed: number, round = 0): (Variation | null)[] {
  const knobs = knobsFor(p);
  const few = knobs.length <= PLACES.length;
  const reach = few ? 1 + (round % 3) : 1;
  const random = seededRandom(few ? seed : seed + round);
  const speeds = shuffle(
    knobs.filter((knob) => knob.speed),
    random
  );
  const others = shuffle(
    knobs.filter((knob) => !knob.speed),
    random
  );
  const chosen = [...speeds.slice(0, 2), ...others, ...speeds.slice(2)].slice(0, PLACES.length);

  const cells: (Variation | null)[] = new Array(8).fill(null);
  chosen.forEach((knob, index) => {
    const [up, down] = PLACES[index];
    cells[up] = knob.step(p, reach);
    cells[down] = knob.step(p, -reach);
  });
  return cells;
}

function pick<T>(items: readonly T[], random: () => number): T {
  return items[Math.floor(random() * items.length)];
}

/** One random shape: 2 to 4 arms, each faster than the last and mostly turning the other way, radii shrinking. */
function randomShape(random: () => number): Pattern {
  const count = pick([2, 3, 3, 4], random);
  const shape: Pattern = {
    ...patternOf(DEFAULT_PARAMS),
    radialOffset: 0,
    phaseOffset: 0,
    scaleOffset: 0,
    rotations: 1
  };
  shape.arm3Enabled = count >= 3;
  shape.arm4Enabled = count >= 4;

  let speed = pick([1, 1, 1, 2, -1], random);
  let radius = 220 + Math.floor(random() * 100);
  for (let arm = 1; arm <= count; arm++) {
    const keys = ARM_KEYS[arm - 1];
    if (arm > 1) {
      const sign = random() < 0.65 ? -Math.sign(speed) : Math.sign(speed);
      speed = sign * (Math.abs(speed) + 1 + Math.floor(random() * 6));
      radius = Math.max(8, Math.round(radius * (0.3 + random() * 0.5)));
    }
    shape[keys.speed] = speed;
    shape[keys.radius] = radius;
    // The first two arms' phases only turn the drawing; the others' change it.
    shape[keys.phase] = arm >= 3 && random() >= 0.6 ? toRadians((Math.floor(random() * 24) - 12) * 15) : 0;
  }
  return shape;
}

/** A random closed pattern with at least 3-fold symmetry (asymmetric ones are mostly lopsided blobs). */
export function randomPattern(random: () => number = Math.random): Pattern {
  let shape = randomShape(random);
  for (let attempt = 1; attempt < 40 && symmetry(shape) < 3; attempt++) shape = randomShape(random);
  return shape;
}
