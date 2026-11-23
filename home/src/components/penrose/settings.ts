/** The kaleidoscope's settings: what its Controls change and what its Saved state keeps. */
export interface KaleidoscopeSettings {
  /** How many copies of the tiling are stacked, each counter-rotating against the one before. */
  layerCount: number;
  /** Radians per second for the slowest moving layer; the others turn by golden-ratio multiples of it. */
  rotationSpeed: number;
  /** Hue of the middle layer, 0 to 1. */
  baseHue: number;
  /** How far the layers' hues fan out around `baseHue`. */
  hueSpread: number;
  saturation: number;
  lightness: number;
  /** How many times the tiling is subdivided. */
  deflation: number;
}

export const DEFAULTS: KaleidoscopeSettings = {
  layerCount: 5,
  rotationSpeed: 0.05,
  baseHue: 0.55,
  hueSpread: 0.65,
  saturation: 0.85,
  lightness: 0.55,
  deflation: 5
};

export const LAYERS = { min: 1, max: 10 };

export const DEFLATION = { min: 3, max: 6 };
