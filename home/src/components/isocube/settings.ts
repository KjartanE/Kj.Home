/**
 * Where the Stage looks at the arena: a pan in CSS pixels, a zoom on the size that fits it, and the side it is seen
 * from, in quarter turns from the side it opens on (0 to 3).
 */
export interface IsoView {
  panX: number;
  panY: number;
  zoom: number;
  turn: number;
}

/** The Iso Cube Sketch's settings: what its Controls change and what its Saved state keeps. */
export interface IsocubeSettings {
  /** How many cells the snake moves a second (the source: four). */
  speed: number;
  /** On, the arena is drawn over the Paper's ruling; off, on the plain Paper. */
  grid: boolean;
  /** On, a line runs down from each apple and the snake's head to what it hangs over, so its height can be read. */
  plumb: boolean;
  view: IsoView;
}

export const START_VIEW: IsoView = { panX: 0, panY: 0, zoom: 1, turn: 0 };

export const DEFAULTS: IsocubeSettings = { speed: 4, grid: true, plumb: true, view: START_VIEW };

export const SPEED = { min: 1, max: 12, step: 1 };
export const ZOOM = { min: 0.25, max: 4 };
