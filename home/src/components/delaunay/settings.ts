import type { AccentMetric } from "./pipeline";

/** What the facets are filled with: nothing (the Paper), the photo's greys, or its colours. */
export type Fills = "none" | "tone" | "colour";

/** The Delaunay Sketch's settings: what its Controls change and what its Saved state keeps. */
export interface DelaunaySettings {
  /** Points laid, besides the frame's. */
  count: number;
  /** 0 scatters them evenly; 1 only where the photo has edges. */
  bias: number;
  /** How far an edge reaches out to draw points, in pixels of the 256-pixel analysis. */
  softness: number;
  seed: number;
  /** How many times busy facets are split again. */
  passes: number;
  /** How busy a facet must be to be split. */
  detail: number;
  /** The smallest facet that may be split, in square units of an 800-unit drawing. */
  minArea: number;
  fills: Fills;
  hatch: boolean;
  /** The hatching's angle, degrees clockwise from across. */
  angle: number;
  /** Its spacing for the darkest facets and for the lightest hatched, in units of an 800-unit drawing. */
  closest: number;
  widest: number;
  /** Facets lighter than this aren't hatched. */
  lightest: number;
  /** Facets darker than this are cross-hatched; 0 for none. */
  crossBelow: number;
  wire: boolean;
  /** The wire's share of the ink. */
  wireInk: number;
  accents: boolean;
  accentPick: AccentMetric;
  /** The share of facets picked out. */
  accentAmount: number;
  accentColour: string;
  /** On, the photo shows faintly under the drawing. */
  underlay: boolean;
  /** On, the drawing is over the Paper's ruling; off, on the plain Paper. */
  grid: boolean;
}

/**
 * The plotter sketch's opening settings, but hatched, with a light wire and no fills (Kjartan's pick, look B), and the
 * hatching closer than the source's (3 to 24) so it reads as the mock did at the Stage's size.
 */
export const DEFAULTS: DelaunaySettings = {
  count: 1500,
  bias: 0.6,
  softness: 2,
  seed: 1337,
  passes: 2,
  detail: 0.08,
  minArea: 250,
  fills: "none",
  hatch: true,
  angle: 45,
  closest: 2,
  widest: 16,
  lightest: 0.95,
  crossBelow: 0,
  wire: true,
  wireInk: 0.3,
  accents: false,
  accentPick: "brightest",
  accentAmount: 0.06,
  accentColour: "#d4af37",
  underlay: false,
  grid: true
};

/** Every drawing is worked out at this size on its longer side, then fitted to the Stage. */
export const DRAWING_SIZE = 800;

export const RANGES = {
  count: { min: 50, max: 6000, step: 50 },
  bias: { min: 0, max: 1, step: 0.05 },
  softness: { min: 0, max: 8, step: 1 },
  seed: { min: 0, max: 999_999, step: 1 },
  passes: { min: 0, max: 4, step: 1 },
  detail: { min: 0.01, max: 0.3, step: 0.01 },
  minArea: { min: 20, max: 2000, step: 10 },
  angle: { min: 0, max: 180, step: 1 },
  closest: { min: 1, max: 20, step: 0.5 },
  widest: { min: 4, max: 60, step: 1 },
  lightest: { min: 0, max: 1, step: 0.01 },
  crossBelow: { min: 0, max: 1, step: 0.01 },
  wireInk: { min: 0.05, max: 1, step: 0.05 },
  accentAmount: { min: 0.01, max: 0.3, step: 0.01 }
} as const;
