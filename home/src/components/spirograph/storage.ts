import type { AnimationMode, LoopMode, NumericParam, SpirographParams } from "./types";
import { ANIMATION_MODES, DEFAULT_PARAMS, LOOP_MODES, PARAM_RANGES, SAVEABLE_KEYS } from "./types";
import type { Preset } from "./presets";

const STORAGE_KEY = "spirograph-presets-v2";

export type SavedPresets = Record<string, Preset>;

export function loadSavedPresets(): SavedPresets {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as SavedPresets) : {};
  } catch {
    return {};
  }
}

export function saveSavedPresets(presets: SavedPresets) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(presets));
  } catch {
    // quota or JSON failure — ignore; presets are non-critical.
  }
}

export function getSaveable(params: SpirographParams): Preset {
  const out: Preset = {};
  for (const key of SAVEABLE_KEYS) {
    (out[key] as unknown) = params[key];
  }
  return out;
}

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

function fitParam(key: keyof SpirographParams, value: unknown): unknown {
  const fallback = DEFAULT_PARAMS[key];
  if (typeof fallback === "number") {
    if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
    const { min, max, step } = PARAM_RANGES[key as NumericParam];
    const clamped = Math.min(max, Math.max(min, value));
    return Number.isInteger(step) ? Math.round(clamped) : clamped;
  }
  if (typeof fallback === "boolean") return typeof value === "boolean" ? value : undefined;
  if (key === "animationMode") return ANIMATION_MODES.includes(value as AnimationMode) ? value : undefined;
  if (key === "animLoopMode") return LOOP_MODES.includes(value as LoopMode) ? value : undefined;
  return typeof value === "string" && HEX_COLOR.test(value) ? value : undefined; // lineColor, bgColor
}

/**
 * The settings in JSON from outside (pasted, or a stored preset) that the Spirograph can use:
 * known keys with the right type, numbers clamped to their slider range. Everything else is dropped.
 */
export function fitParams(input: unknown): Preset {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return {};
  const source = input as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(DEFAULT_PARAMS) as (keyof SpirographParams)[]) {
    const value = fitParam(key, source[key]);
    if (value !== undefined) out[key] = value;
  }
  return out as Preset;
}
