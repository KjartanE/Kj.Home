/** The pendulum's settings: what its Controls change and what its Saved state keeps. */
export interface PendulumSettings {
  /** In pixels per second squared. */
  gravity: number;
  /** The share of the swing's speed kept every sixtieth of a second. */
  damping: number;
  /** How many dots each trail keeps; one is added every frame. */
  trailLength: number;
  /** Seconds for a trail dot to fade out. */
  fadeTime: number;
  /** The elbow joint and its trail, as `#rrggbb`. */
  elbowColor: string;
  /** The bob and its trail, as `#rrggbb`. */
  bobColor: string;
  /** On, the pendulum swings over the Paper's ruling; off, on the plain Paper. */
  grid: boolean;
}

export const DEFAULTS: PendulumSettings = {
  gravity: 981,
  damping: 0.999,
  trailLength: 1000,
  fadeTime: 11.5,
  elbowColor: "#ff6b6b",
  bobColor: "#4ecdc4",
  grid: true
};

export const GRAVITY = { min: 100, max: 2000 };

export const DAMPING = { min: 0.9, max: 1 };

export const TRAIL_LENGTH = { min: 50, max: 1000 };

export const FADE_TIME = { min: 1, max: 15 };
