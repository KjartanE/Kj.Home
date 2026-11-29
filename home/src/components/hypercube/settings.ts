import { DARK_PAPER, LIGHT_PAPER, type PaperDefault } from "@/lib/paper";

/** The Hyper Cube Sketch's settings: what its Controls change and what its Saved state keeps. */
export interface HypercubeSettings {
  /** On, it turns on its own in three planes, as the plotter sketch's auto-rotate did. */
  turn: boolean;
  /** How fast turning, sound and a flick turn it, as a multiple of the plotter sketch's pace. */
  speed: number;
  /** Its size, as a multiple of a fifth of the Stage's shorter side. */
  size: number;
  /** The pen's colour, as `#rrggbb`: ink unless the visitor picks one (see `LINE`). */
  line: string;
  /** On, it is drawn over the Paper's ruling; off, on the plain Paper. */
  grid: boolean;
}

export const DEFAULTS: HypercubeSettings = {
  turn: false,
  speed: 1,
  size: 1,
  line: LIGHT_PAPER.ink,
  grid: true
};

/** The line's default on each Paper: the Paper's own ink. */
export const LINE: PaperDefault = { light: LIGHT_PAPER.ink, dark: DARK_PAPER.ink };

export const SPEED = { min: 0, max: 5, step: 0.1 };
export const SIZE = { min: 0.5, max: 2, step: 0.05 };
