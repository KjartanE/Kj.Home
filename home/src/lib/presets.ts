/**
 * The Preset in use, by name: the first of `presets` whose every value `settings` hold. Undefined when the settings
 * hold none of them, whether none was picked or one was picked and then changed.
 */
export function presetInUse<S extends object>(
  presets: Readonly<Record<string, Partial<S>>>,
  settings: S
): string | undefined {
  return Object.keys(presets).find((name) => {
    const preset = presets[name];
    return (Object.keys(preset) as (keyof S)[]).every((key) => settings[key] === preset[key]);
  });
}
