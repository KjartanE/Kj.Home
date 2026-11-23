import butterchurnPresets from "butterchurn-presets";

/** The Milkdrop Presets Butterchurn ships with, by name. */
export const PRESETS = butterchurnPresets.getPresets();

/** Every Preset's name, in the pack's order (what prev and next step through). */
export const PRESET_NAMES: readonly string[] = Object.keys(PRESETS);

/** What a first visit, or a reset, opens on. */
export const DEFAULT_PRESET = PRESET_NAMES[22] ?? PRESET_NAMES[0];

export function isPreset(name: string): boolean {
  return Object.hasOwn(PRESETS, name);
}

/** The Preset `step` places along from `name`, wrapping around the pack. */
export function stepPreset(name: string, step: number): string {
  const count = PRESET_NAMES.length;
  const index = Math.max(0, PRESET_NAMES.indexOf(name));
  return PRESET_NAMES[(((index + step) % count) + count) % count];
}

/** Any Preset other than `name`. */
export function randomPreset(name: string): string {
  const others = PRESET_NAMES.filter((other) => other !== name);
  return others[Math.floor(Math.random() * others.length)] ?? name;
}
