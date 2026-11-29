import type { Pose } from "./EscherView";
import { SCENE_NAMES, SCENES, type SceneName, type SceneParams } from "./lib/scenes";

/** The MC Escher Sketch's settings: what its Controls change and what its Saved state keeps. */
export interface EscherSettings {
  scene: SceneName;
  /** Each scene's own settings, kept while another is showing. */
  params: Record<SceneName, SceneParams>;
  /** Each scene's camera, where the visitor left it. */
  poses: Record<SceneName, Pose>;
  /** 0 classical perspective, 0.5 stereographic (Escher's), 1 fisheye. */
  curvature: number;
  /** Horizontal field of view in degrees. */
  fov: number;
  /** The pen's width on screen, CSS px. */
  lineWidth: number;
  /** Where the endless lattice's ink fades out and where it is full: the projected bay pitch in px. */
  fadeLo: number;
  fadeHi: number;
  /** Members hide what is behind them (the finite scenes; the endless lattice always does). */
  solid: boolean;
  /** The scaffold goes on forever, as the cubic lattice does. */
  endless: boolean;
  /** On, it is drawn over the Paper's ruling; off, on the plain Paper. */
  grid: boolean;
}

/** A scene's camera as its `home`: the source's pose, in radians. */
export function homeOf(scene: SceneName): Pose {
  const { pos, yaw, pitch } = SCENES[scene].camera;
  return { ...pos, yaw: (yaw * Math.PI) / 180, pitch: (pitch * Math.PI) / 180 };
}

const byScene = <T>(make: (scene: SceneName) => T): Record<SceneName, T> =>
  Object.fromEntries(SCENE_NAMES.map((scene) => [scene, make(scene)])) as Record<SceneName, T>;

/** The source's opening: the endless scaffold, stereographic, solid. */
export const DEFAULTS: EscherSettings = {
  scene: "Scaffold Study",
  params: byScene((scene) => Object.fromEntries(SCENES[scene].params.map(({ key, value }) => [key, value]))),
  poses: byScene(homeOf),
  curvature: 0.5,
  fov: 100,
  lineWidth: 1.1,
  fadeLo: 3,
  fadeHi: 10,
  solid: true,
  endless: true,
  grid: false
};

export const RANGES = {
  curvature: { min: 0, max: 1, step: 0.005 },
  fov: { min: 40, max: 170, step: 1 },
  lineWidth: { min: 0.5, max: 4, step: 0.1 },
  fadeLo: { min: 0, max: 20, step: 0.5 },
  fadeHi: { min: 0, max: 30, step: 0.5 }
} as const;

/** The scenes as the Rail names them. */
export const SCENE_LABELS: Record<SceneName, string> = {
  "Scaffold Study": "scaffold",
  "Cubic Lattice": "lattice",
  "Stair Tube": "stairs",
  "Grid Room": "room"
};
