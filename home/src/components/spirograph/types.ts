export type AnimationMode = "Draw" | "Complete" | "Animate Phase" | "Animate Offset" | "Animate Scale" | "Animate All";

export const ANIMATION_MODES: readonly AnimationMode[] = [
  "Draw",
  "Complete",
  "Animate Phase",
  "Animate Offset",
  "Animate Scale",
  "Animate All"
];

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

  // Static drift
  radialOffset: number;
  phaseOffset: number;
  scaleOffset: number;

  // Animation
  animationMode: AnimationMode;
  animLoopMode: LoopMode;
  holdAtEnd: number;
  duration: number; // seconds

  animPhaseFrom: number;
  animPhaseTo: number;
  animOffsetFrom: number;
  animOffsetTo: number;
  animScaleFrom: number;
  animScaleTo: number;

  // General
  rotations: number;

  // Visual
  lineWidth: number;
  lineColor: string;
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
  gcodeOptimize: boolean;
  gcodePointSkip: number;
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

  animationMode: "Draw",
  animLoopMode: "Once",
  holdAtEnd: 0.3,
  duration: 20,

  animPhaseFrom: 0,
  animPhaseTo: Math.PI * 2,
  animOffsetFrom: 0,
  animOffsetTo: 10,
  animScaleFrom: 0,
  animScaleTo: 0.03,

  rotations: 1,

  lineWidth: 1.5,
  lineColor: "#1a1a2e",
  bgColor: "#f5f0e8",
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
  gcodeMargin: 10,
  gcodeOptimize: true,
  gcodePointSkip: 5
};

/** The settings that are numbers. */
export type NumericParam = {
  [K in keyof SpirographParams]: SpirographParams[K] extends number ? K : never;
}[keyof SpirographParams];

export interface ParamRange {
  min: number;
  max: number;
  step: number;
}

const PHASE: ParamRange = { min: -Math.PI * 2, max: Math.PI * 2, step: 0.01 };
const SCALE: ParamRange = { min: -0.1, max: 0.1, step: 0.0001 };
const OFFSET: ParamRange = { min: -50, max: 50, step: 0.1 };

/** Each number's slider range. Settings from outside (pasted JSON, saved presets) are clamped to it. */
export const PARAM_RANGES: Record<NumericParam, ParamRange> = {
  arm1Radius: { min: 1, max: 600, step: 1 },
  arm1Speed: { min: -50, max: 50, step: 1 },
  arm1Phase: PHASE,
  arm2Radius: { min: 1, max: 500, step: 1 },
  arm2Speed: { min: -80, max: 80, step: 1 },
  arm2Phase: PHASE,
  arm3Radius: { min: 1, max: 400, step: 1 },
  arm3Speed: { min: -100, max: 100, step: 1 },
  arm3Phase: PHASE,
  arm4Radius: { min: 1, max: 300, step: 1 },
  arm4Speed: { min: -150, max: 150, step: 1 },
  arm4Phase: PHASE,

  radialOffset: OFFSET,
  phaseOffset: { min: -90, max: 90, step: 0.1 },
  scaleOffset: SCALE,

  holdAtEnd: { min: 0, max: 0.5, step: 0.01 },
  duration: { min: 1, max: 60, step: 1 },
  animPhaseFrom: { min: 0, max: Math.PI * 2, step: 0.001 },
  animPhaseTo: { min: 0, max: Math.PI * 2, step: 0.001 },
  animOffsetFrom: OFFSET,
  animOffsetTo: OFFSET,
  animScaleFrom: SCALE,
  animScaleTo: SCALE,

  rotations: { min: 1, max: 100, step: 1 },

  lineWidth: { min: 0.1, max: 20, step: 0.1 },
  mechanismAlpha: { min: 0, max: 1, step: 0.01 },

  gcodeWidth: { min: 50, max: 500, step: 1 },
  gcodeHeight: { min: 50, max: 500, step: 1 },
  gcodeFeedRate: { min: 100, max: 5000, step: 50 },
  gcodeTravelSpeed: { min: 500, max: 10000, step: 100 },
  gcodePenUpZ: { min: 0, max: 10, step: 0.5 },
  gcodePenDownZ: { min: -2, max: 5, step: 0.1 },
  gcodeMargin: { min: 0, max: 50, step: 1 },
  gcodePointSkip: { min: 1, max: 20, step: 1 }
};

export const SAVEABLE_KEYS: ReadonlyArray<keyof SpirographParams> = [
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
  "animationMode",
  "animLoopMode",
  "holdAtEnd",
  "duration",
  "animPhaseFrom",
  "animPhaseTo",
  "animOffsetFrom",
  "animOffsetTo",
  "animScaleFrom",
  "animScaleTo",
  "rotations",
  "lineWidth",
  "lineColor",
  "bgColor",
  "showMechanism",
  "mechanismAlpha",
  "gradientLine",
  "glowEffect",
  "gcodeWidth",
  "gcodeHeight",
  "gcodeFeedRate",
  "gcodeTravelSpeed",
  "gcodePenUpZ",
  "gcodePenDownZ",
  "gcodeMargin",
  "gcodeOptimize",
  "gcodePointSkip"
];
