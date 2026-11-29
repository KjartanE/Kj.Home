import { DARK_PAPER, type PaperDefault } from "@/lib/paper";

/**
 * What moves on its own: nothing (the finished drawing, the default), the pen drawing it, or one of the drifts
 * swept to and fro. It replaced `animationMode`, whose saved values are dropped, so every visit opens still.
 */
export type Motion = "still" | "draw" | "phase" | "offset" | "scale" | "all";

export const MOTIONS: readonly Motion[] = ["still", "draw", "phase", "offset", "scale", "all"];

export type LoopMode = "Once" | "Loop" | "Ping-Pong";

export const LOOP_MODES: readonly LoopMode[] = ["Once", "Loop", "Ping-Pong"];

export interface Arm {
  radius: number;
  speed: number;
  phase: number;
}

export interface SpirographParams {
  // Arms
  arm1Radius: number;
  arm1Speed: number;
  arm1Phase: number;

  arm2Radius: number;
  arm2Speed: number;
  arm2Phase: number;

  arm3Enabled: boolean;
  arm3Radius: number;
  arm3Speed: number;
  arm3Phase: number;

  arm4Enabled: boolean;
  arm4Radius: number;
  arm4Speed: number;
  arm4Phase: number;

  // Drift, added each rotation
  radialOffset: number;
  phaseOffset: number;
  scaleOffset: number;

  rotations: number;

  // Motion
  motion: Motion;
  animLoopMode: LoopMode;
  holdAtEnd: number;
  duration: number; // seconds

  animPhaseFrom: number;
  animPhaseTo: number;
  animOffsetFrom: number;
  animOffsetTo: number;
  animScaleFrom: number;
  animScaleTo: number;

  // Visual
  lineWidth: number;
  /** Ink unless the visitor picks a colour (see `LINE_COLOR`). */
  lineColor: string;
  /** On, the curve is drawn over the Paper's ruling; off, on `bgColor`. */
  grid: boolean;
  /** The plain Paper unless the visitor picks a colour (see `BACKGROUND`). */
  bgColor: string;
  showMechanism: boolean;
  mechanismAlpha: number;
  gradientLine: boolean;
  glowEffect: boolean;

  // G-code export
  gcodeWidth: number;
  gcodeHeight: number;
  gcodeFeedRate: number;
  gcodeTravelSpeed: number;
  gcodePenUpZ: number;
  gcodePenDownZ: number;
  gcodeMargin: number;
}

export const DEFAULT_PARAMS: SpirographParams = {
  arm1Radius: 300,
  arm1Speed: 1,
  arm1Phase: 0,

  arm2Radius: 180,
  arm2Speed: -5,
  arm2Phase: 0,

  arm3Enabled: true,
  arm3Radius: 90,
  arm3Speed: 13,
  arm3Phase: 0,

  arm4Enabled: false,
  arm4Radius: 45,
  arm4Speed: -21,
  arm4Phase: 0,

  radialOffset: 0,
  phaseOffset: 0,
  scaleOffset: 0,

  rotations: 1,

  motion: "still",
  animLoopMode: "Once",
  holdAtEnd: 0.3,
  duration: 20,

  animPhaseFrom: 0,
  animPhaseTo: Math.PI * 2,
  animOffsetFrom: 0,
  animOffsetTo: 10,
  animScaleFrom: 0,
  animScaleTo: 0.03,

  lineWidth: 1.5,
  lineColor: "#1a1a2e",
  grid: true,
  bgColor: "#ffffff",
  showMechanism: true,
  mechanismAlpha: 0.5,
  gradientLine: false,
  glowEffect: false,

  gcodeWidth: 200,
  gcodeHeight: 200,
  gcodeFeedRate: 1000,
  gcodeTravelSpeed: 3000,
  gcodePenUpZ: 3,
  gcodePenDownZ: 0,
  gcodeMargin: 10
};

/** The line's default on each Paper: a blue-black ink on white, and the dark Paper's white ink on dark grey. */
export const LINE_COLOR: PaperDefault = { light: DEFAULT_PARAMS.lineColor, dark: DARK_PAPER.ink };

/** The background's default on each Paper (it shows with the grid off): the Paper itself. */
export const BACKGROUND: PaperDefault = { light: DEFAULT_PARAMS.bgColor, dark: DARK_PAPER.paper };

/** The settings that are numbers. */
export type NumericParam = {
  [K in keyof SpirographParams]: SpirographParams[K] extends number ? K : never;
}[keyof SpirographParams];

export interface ParamRange {
  min: number;
  max: number;
  step: number;
}

/** Phases are kept in radians and set in whole degrees. */
const PHASE: ParamRange = { min: -Math.PI * 2, max: Math.PI * 2, step: Math.PI / 180 };
const RADIUS: ParamRange = { min: 1, max: 600, step: 1 };
const SPEED: ParamRange = { min: -150, max: 150, step: 1 };
const SCALE: ParamRange = { min: -0.1, max: 0.1, step: 0.0001 };
const OFFSET: ParamRange = { min: -50, max: 50, step: 0.1 };

/** Each number's range. Settings from outside (pasted JSON, catalogue entries) are clamped to it. */
export const PARAM_RANGES: Record<NumericParam, ParamRange> = {
  arm1Radius: RADIUS,
  arm1Speed: SPEED,
  arm1Phase: PHASE,
  arm2Radius: RADIUS,
  arm2Speed: SPEED,
  arm2Phase: PHASE,
  arm3Radius: RADIUS,
  arm3Speed: SPEED,
  arm3Phase: PHASE,
  arm4Radius: RADIUS,
  arm4Speed: SPEED,
  arm4Phase: PHASE,

  radialOffset: OFFSET,
  phaseOffset: { min: -90, max: 90, step: 0.1 },
  scaleOffset: SCALE,

  // Enough for any whole-degree phase drift to close.
  rotations: { min: 1, max: 360, step: 1 },

  holdAtEnd: { min: 0, max: 0.5, step: 0.01 },
  duration: { min: 1, max: 60, step: 1 },
  animPhaseFrom: { min: 0, max: Math.PI * 2, step: Math.PI / 180 },
  animPhaseTo: { min: 0, max: Math.PI * 2, step: Math.PI / 180 },
  animOffsetFrom: OFFSET,
  animOffsetTo: OFFSET,
  animScaleFrom: SCALE,
  animScaleTo: SCALE,

  lineWidth: { min: 0.1, max: 20, step: 0.1 },
  mechanismAlpha: { min: 0, max: 1, step: 0.01 },

  gcodeWidth: { min: 50, max: 500, step: 1 },
  gcodeHeight: { min: 50, max: 500, step: 1 },
  gcodeFeedRate: { min: 100, max: 5000, step: 50 },
  gcodeTravelSpeed: { min: 500, max: 10000, step: 100 },
  gcodePenUpZ: { min: 0, max: 10, step: 0.5 },
  gcodePenDownZ: { min: -2, max: 5, step: 0.1 },
  gcodeMargin: { min: 0, max: 50, step: 1 }
};

/** One arm's three numbers, by arm (1 to 4). */
export const ARM_KEYS = [
  { radius: "arm1Radius", speed: "arm1Speed", phase: "arm1Phase", enabled: null },
  { radius: "arm2Radius", speed: "arm2Speed", phase: "arm2Phase", enabled: null },
  { radius: "arm3Radius", speed: "arm3Speed", phase: "arm3Phase", enabled: "arm3Enabled" },
  { radius: "arm4Radius", speed: "arm4Speed", phase: "arm4Phase", enabled: "arm4Enabled" }
] as const;

/**
 * The settings that make a pattern's shape: the arms, the drift and the rotations. A catalogue entry holds these
 * and nothing else, so opening one leaves the line, the Paper, the plotter and the motion as they are.
 */
export const PATTERN_KEYS = [
  "arm1Radius",
  "arm1Speed",
  "arm1Phase",
  "arm2Radius",
  "arm2Speed",
  "arm2Phase",
  "arm3Enabled",
  "arm3Radius",
  "arm3Speed",
  "arm3Phase",
  "arm4Enabled",
  "arm4Radius",
  "arm4Speed",
  "arm4Phase",
  "radialOffset",
  "phaseOffset",
  "scaleOffset",
  "rotations"
] as const satisfies ReadonlyArray<keyof SpirographParams>;

export type PatternKey = (typeof PATTERN_KEYS)[number];

/** A pattern's shape: see `PATTERN_KEYS`. */
export type Pattern = Pick<SpirographParams, PatternKey>;

/** The shape out of a full set of settings. */
export function patternOf(params: Pattern): Pattern {
  const out = {} as Record<PatternKey, unknown>;
  for (const key of PATTERN_KEYS) out[key] = params[key];
  return out as Pattern;
}
