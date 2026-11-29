import { describe, expect, test } from "bun:test";
import { presetInUse } from "./presets";

const PRESETS = {
  tight: { force: 0.15, speed: 1 },
  loose: { force: 0.3, speed: 3 },
  slow: { speed: 1 }
};

describe("presetInUse", () => {
  test("names the preset whose every value the settings hold, whatever else they set", () => {
    expect(presetInUse(PRESETS, { force: 0.3, speed: 3, colour: "#ffffff" })).toBe("loose");
  });

  test("a preset picked and then changed is no longer in use", () => {
    expect(presetInUse(PRESETS, { force: 0.31, speed: 3, colour: "#ffffff" })).toBeUndefined();
  });

  test("when several are, the first is", () => {
    expect(presetInUse(PRESETS, { force: 0.15, speed: 1, colour: "#ffffff" })).toBe("tight");
    expect(presetInUse(PRESETS, { force: 0.2, speed: 1, colour: "#ffffff" })).toBe("slow");
  });
});
