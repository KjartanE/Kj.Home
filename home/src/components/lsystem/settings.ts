import { PLOTTER, type Plotter } from "@/lib/gcode";
import { DARK_PAPER, LIGHT_PAPER, type PaperDefault } from "@/lib/paper";
import { SYSTEMS } from "./systems";

/** The L-System Sketch's settings: what its Controls change and what its Saved state keeps. */
export interface LSystemSettings {
  /** The system drawn, by name (see `SYSTEMS`). */
  system: string;
  /** Degrees each turn turns. Picking a system sets it to the system's own. */
  angle: number;
  /** How many times the axiom is rewritten. Picking a system sets it to the system's own. */
  generations: number;
  /** The pen's width on the Stage, in CSS pixels. */
  lineWidth: number;
  /** The pen's colour, as `#rrggbb`: ink unless the visitor picks one (see `LINE`). */
  line: string;
  /** On, the drawing is over the Paper's ruling; off, on the plain Paper. */
  grid: boolean;
  /** The plotter the G-code is for. */
  plotter: Plotter;
}

const KOCH = SYSTEMS[0];

export const DEFAULTS: LSystemSettings = {
  system: KOCH.name,
  angle: KOCH.angle,
  generations: KOCH.generations,
  lineWidth: 1,
  line: LIGHT_PAPER.ink,
  grid: true,
  plotter: PLOTTER
};

/** The line's default on each Paper: the Paper's own ink. */
export const LINE: PaperDefault = { light: LIGHT_PAPER.ink, dark: DARK_PAPER.ink };

export const ANGLE = { min: 0, max: 360, step: 1 };
export const LINE_WIDTH = { min: 0.5, max: 4, step: 0.5 };
