import { DARK_PAPER, type PaperDefault } from "@/lib/paper";
import { START_VIEW, type View } from "./lib/plane";

/** The Penrose Sketch's settings: what its Controls change and what its Saved state keeps. */
export interface PenroseSettings {
  /** How many generations the pen grows, one after another, each a rewrite finer than the last and drawn over it. */
  iterations: number;
  /** How fast the pen draws, as a multiple of its usual pace. */
  speed: number;
  /** On, the tiling is drawn over the Paper's ruling; off, on the plain Paper. */
  grid: boolean;
  /** The pen's colour, as `#rrggbb`: ink unless the visitor picks one (see `LINE`). Earlier generations stay in a tint of it. */
  line: string;
  /** On, the thick rhombs in ink are hatched with section lines. */
  hatch: boolean;
  /** On, the tiling is an infinite plane to pan and zoom across instead of the patch the pen grows. */
  plane: boolean;
  /** Where the plane was last looked at. */
  view: View;
}

export const DEFAULTS: PenroseSettings = {
  iterations: 5,
  speed: 1,
  grid: true,
  line: "#000000",
  hatch: true,
  plane: false,
  view: START_VIEW
};

/** The line's default on each Paper: black on white, and the dark Paper's white ink on dark grey. */
export const LINE: PaperDefault = { light: DEFAULTS.line, dark: DARK_PAPER.ink };

export const ITERATIONS = { min: 1, max: 7 };

/** The pen speeds the slider steps through, as multiples of its usual pace. */
export const SPEEDS = [0.25, 0.5, 1, 2, 4, 8, 16];

/** The slider step nearest to `speed`. */
export function speedStep(speed: number): number {
  const target = Number.isFinite(speed) && speed > 0 ? speed : DEFAULTS.speed;
  const distance = (step: number) => Math.abs(Math.log(SPEEDS[step] / target));
  return SPEEDS.reduce((best, _, step) => (distance(step) < distance(best) ? step : best), 0);
}
