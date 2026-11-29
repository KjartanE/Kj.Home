import { describe, expect, test } from "bun:test";
import { memoryStorage } from "@/lib/memory-storage";
import {
  defaultName,
  entriesToJson,
  examples,
  fitEntry,
  fitPattern,
  loadCatalogue,
  parseEntries,
  storeCatalogue
} from "./catalogue";
import { DEFAULT_PARAMS, patternOf } from "./types";

describe("fitPattern", () => {
  test("keeps a pattern's settings, clamped to their ranges, and fills the rest with defaults", () => {
    const p = fitPattern({
      arm1Radius: 9999,
      arm2Speed: 2.6,
      arm3Enabled: false,
      lineWidth: 9,
      animationMode: "Draw"
    })!;
    expect(p.arm1Radius).toBe(600);
    expect(p.arm2Speed).toBe(3);
    expect(p.arm3Enabled).toBe(false);
    expect(p.arm4Radius).toBe(DEFAULT_PARAMS.arm4Radius);
    // Only the shape: the line and the motion aren't part of a pattern.
    expect("lineWidth" in p).toBe(false);
    expect("animationMode" in p).toBe(false);
  });

  test("anything without a pattern's settings isn't one", () => {
    expect(fitPattern(null)).toBeNull();
    expect(fitPattern([1, 2])).toBeNull();
    expect(fitPattern("arm1Radius")).toBeNull();
    expect(fitPattern({ lineWidth: 2 })).toBeNull();
    expect(fitPattern({ arm1Radius: "300" })).toBeNull();
  });
});

describe("names", () => {
  test("an unnamed entry is named after its speeds, as a ratio", () => {
    expect(defaultName(patternOf(DEFAULT_PARAMS))).toBe("1:−5:13");
    expect(fitEntry({ arm1Speed: 2, arm2Speed: -4, arm3Enabled: false })!.name).toBe("2:−4");
  });

  test("a given name is trimmed and cut to 40 characters", () => {
    expect(fitEntry({ name: "  star  ", arm1Speed: 1 })!.name).toBe("star");
    expect(fitEntry({ name: "x".repeat(60), arm1Speed: 1 })!.name).toHaveLength(40);
    expect(fitEntry({ name: "   ", arm1Speed: 1 }, "fallback")!.name).toBe("fallback");
  });
});

describe("JSON", () => {
  test("a list round-trips", () => {
    const entries = [fitEntry({ name: "a", arm1Speed: 2 })!, fitEntry({ name: "b", arm2Radius: 50 })!];
    expect(parseEntries(entriesToJson(entries))).toEqual(entries);
    expect(parseEntries(entriesToJson(entries, false))).toEqual(entries);
  });

  test("one entry, or the old Spirograph's copied settings, pastes as one", () => {
    const old = { ...DEFAULT_PARAMS, arm2Speed: -7, animationMode: "Draw", gcodePointSkip: 5 };
    const [entry] = parseEntries(JSON.stringify(old))!;
    expect(entry.arm2Speed).toBe(-7);
    expect(entry.name).toBe("1:−7:13");
  });

  test("items that aren't patterns are left out; text that isn't JSON is null", () => {
    expect(parseEntries('[{"arm1Speed": 3}, 4, "x", {"other": 1}]')).toHaveLength(1);
    expect(parseEntries("{not json")).toBeNull();
  });
});

describe("loadCatalogue", () => {
  const OLD = {
    mine: { arm1Radius: 250, arm2Speed: 6, arm3Enabled: false, lineColor: "#ff0000" },
    "  spaced  ": { arm2Speed: -9 }
  };

  test("starts as the examples, then the old dropdown's presets in the order saved, and stores that", () => {
    const storage = memoryStorage({ "spirograph-presets-v2": JSON.stringify(OLD) });
    const entries = loadCatalogue(() => storage);
    expect(entries.map((entry) => entry.name)).toEqual([
      "classic spirograph",
      "spiral rose",
      "concentric waves",
      "growing flower",
      "hypnotic spiral",
      "mine",
      "spaced"
    ]);
    expect(entries[5].arm2Speed).toBe(6);
    expect(storage.getItem("spirograph-catalogue-v1")).not.toBeNull();
  });

  test("after that, it is what was stored: deleting an example sticks", () => {
    const storage = memoryStorage();
    const entries = loadCatalogue(() => storage);
    storeCatalogue(entries.slice(1), () => storage);
    expect(loadCatalogue(() => storage).map((entry) => entry.name)[0]).toBe("spiral rose");
    storeCatalogue([], () => storage);
    expect(loadCatalogue(() => storage)).toEqual([]);
  });

  test("blocked storage gives the examples for this visit", () => {
    const blocked = () => {
      throw new Error("blocked");
    };
    expect(loadCatalogue(blocked)).toEqual(examples());
    expect(() => storeCatalogue(examples(), blocked)).not.toThrow();
  });
});
