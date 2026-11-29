import { browserStorage, type StorageLike } from "@/lib/saved-state";
import { formatNumber } from "@/lib/format";
import { getActiveArms } from "./harmonics";
import { EXAMPLES } from "./presets";
import { DEFAULT_PARAMS, PARAM_RANGES, PATTERN_KEYS, type NumericParam, type Pattern, type PatternKey } from "./types";

/*
 * The catalogue: the visitor's patterns (Presets), each a shape kept on purpose under a name, in the order they
 * were saved. Kept in their browser, copied and pasted as JSON.
 */

export interface Entry extends Pattern {
  name: string;
}

export const NAME_LENGTH = 40;
const STORAGE_KEY = "spirograph-catalogue-v1";
/** Where the old preset dropdown kept the visitor's presets, by name; read once, when the catalogue starts. */
const OLD_PRESETS_KEY = "spirograph-presets-v2";

function fitValue(key: PatternKey, value: unknown): unknown {
  const fallback = DEFAULT_PARAMS[key];
  if (typeof fallback === "boolean") return typeof value === "boolean" ? value : undefined;
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  const { min, max, step } = PARAM_RANGES[key as NumericParam];
  const clamped = Math.min(max, Math.max(min, value));
  return Number.isInteger(step) ? Math.round(clamped) : clamped;
}

/**
 * The shape in JSON from outside (pasted, stored, or an old preset): known settings with the right type, numbers
 * clamped to their range, the rest at their defaults. Null if it has none of a pattern's settings at all.
 */
export function fitPattern(input: unknown): Pattern | null {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return null;
  const source = input as Record<string, unknown>;
  const out = {} as Record<PatternKey, unknown>;
  let known = 0;
  for (const key of PATTERN_KEYS) {
    const value = fitValue(key, source[key]);
    if (value === undefined) {
      out[key] = DEFAULT_PARAMS[key];
    } else {
      out[key] = value;
      known++;
    }
  }
  return known > 0 ? (out as Pattern) : null;
}

/** An entry's name when none is given: its arms' speeds as a ratio, `1:−5:13`. */
export function defaultName(p: Pattern): string {
  return getActiveArms(p)
    .map((arm) => formatNumber(arm.speed))
    .join(":");
}

/** One entry from JSON from outside, named `name` if it has no name of its own; null if it isn't a pattern. */
export function fitEntry(input: unknown, name?: string): Entry | null {
  const pattern = fitPattern(input);
  if (!pattern) return null;
  const given = (input as { name?: unknown }).name;
  const own = typeof given === "string" ? given.trim().slice(0, NAME_LENGTH) : "";
  return { name: own || name || defaultName(pattern), ...pattern };
}

/** Entries from JSON text, one or a list; items that aren't patterns are left out. Null if the text isn't JSON. */
export function parseEntries(text: string): Entry[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  const entries: Entry[] = [];
  for (const item of Array.isArray(parsed) ? parsed : [parsed]) {
    const entry = fitEntry(item);
    if (entry) entries.push(entry);
  }
  return entries;
}

/** An entry with its name first and its settings in a fixed order. */
function record(entry: Entry): Record<string, unknown> {
  const out: Record<string, unknown> = { name: entry.name };
  for (const key of PATTERN_KEYS) out[key] = entry[key];
  return out;
}

/** The entries as the JSON that copy hands out and paste takes back; on one line unless `pretty`. */
export function entriesToJson(entries: readonly Entry[], pretty = true): string {
  return JSON.stringify(entries.map(record), null, pretty ? 2 : undefined);
}

/** The built-in shapes a new catalogue starts with. */
export function examples(): Entry[] {
  return EXAMPLES.map(({ name, pattern }) => fitEntry(pattern, name)!);
}

/** The presets the old dropdown saved, as entries, in the order saved. */
function oldPresets(raw: string | null): Entry[] {
  if (!raw) return [];
  try {
    const saved: unknown = JSON.parse(raw);
    if (typeof saved !== "object" || saved === null || Array.isArray(saved)) return [];
    return Object.entries(saved).flatMap(([name, preset]) => {
      const entry = fitEntry(preset, name.trim().slice(0, NAME_LENGTH));
      return entry ? [entry] : [];
    });
  } catch {
    return [];
  }
}

/**
 * The visitor's catalogue. The first time, it starts as the built-in examples followed by any presets the old
 * dropdown saved, and is stored straight away, so deleting an example sticks.
 */
export function loadCatalogue(getStorage: () => StorageLike | null = browserStorage): Entry[] {
  try {
    const storage = getStorage();
    if (!storage) return examples();
    const raw = storage.getItem(STORAGE_KEY);
    if (raw !== null) return parseEntries(raw) ?? [];
    const started = [...examples(), ...oldPresets(storage.getItem(OLD_PRESETS_KEY))];
    storage.setItem(STORAGE_KEY, entriesToJson(started, false));
    return started;
  } catch {
    // Blocked storage: the examples, for this visit.
    return examples();
  }
}

export function storeCatalogue(entries: readonly Entry[], getStorage: () => StorageLike | null = browserStorage): void {
  try {
    getStorage()?.setItem(STORAGE_KEY, entriesToJson(entries, false));
  } catch {
    // Quota or a blocked store: the catalogue is a convenience, the Sketch works without it.
  }
}
