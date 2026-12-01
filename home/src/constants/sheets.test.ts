import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { GENUARY, type Day, type GenuaryYear } from "./genuary";
import {
  ALL_TABS,
  captionOf,
  dayTab,
  firstTabOf,
  isStill,
  savedStateKeyOf,
  setOf,
  setSizeOf,
  sheetAt,
  sheetNumberOf,
  stepFromPlate,
  stepThroughYear,
  tabOf,
  platesOf,
  type DaySheet,
  type Sheet
} from "./sheets";
import { SKETCHES } from "./sketches";

describe("addresses", () => {
  test("every Tab but About opens the sheet at its own address", () => {
    for (const tab of ALL_TABS.filter((tab) => tab !== "about")) {
      const sheet = sheetAt(tab);
      expect(sheet).not.toBeNull();
      expect(tabOf(sheet as Sheet)).toBe(tab);
    }
  });

  test("a Sketch, a year's cover and a Day", () => {
    expect(sheetAt("spirograph")?.kind).toBe("sketch");
    expect(sheetAt("genuary/2026")?.kind).toBe("cover");
    const day = sheetAt("genuary/2026/04");
    expect(day?.kind === "day" && day.day.prompt).toBe("Lowres");
  });

  test("addresses that open nothing", () => {
    for (const tab of [
      "about",
      "genuary",
      "genuary/2025",
      "genuary/2026/",
      "genuary/2026/4",
      "genuary/2026/32",
      "blog"
    ])
      expect(sheetAt(tab)).toBeNull();
  });

  test("/ can reopen every cover and Day", () => {
    expect(ALL_TABS).toContain("genuary/2026");
    expect(ALL_TABS).toContain("genuary/2026/31");
    expect(ALL_TABS).toHaveLength(1 + SKETCHES.length + GENUARY.reduce((sum, year) => sum + 1 + year.days.length, 0));
  });
});

describe("Sets and Sheet numbers", () => {
  test("a Sketch is one of the Sketches; a cover and its Days are their year", () => {
    expect(setOf(sheetAt("penrose") as Sheet)).toBe("sketches");
    expect(setOf(sheetAt("genuary/2026") as Sheet)).toBe("genuary/2026");
    expect(setOf(sheetAt("genuary/2026/27") as Sheet)).toBe("genuary/2026");
  });

  test("a Set first opens on the first-visit Sketch, or a year's cover", () => {
    expect(firstTabOf("sketches")).toBe("spirograph");
    expect(firstTabOf("genuary/2026")).toBe("genuary/2026");
  });

  test("numbers print as two digits out of their Set's size", () => {
    const spirograph = sheetAt("spirograph") as Sheet;
    expect([sheetNumberOf(spirograph), setSizeOf(spirograph)]).toEqual(["05", SKETCHES.length]);
    const cover = sheetAt("genuary/2026") as Sheet;
    expect([sheetNumberOf(cover), setSizeOf(cover)]).toEqual(["00", 31]);
    const day = sheetAt("genuary/2026/04") as Sheet;
    expect([sheetNumberOf(day), setSizeOf(day)]).toEqual(["04", 31]);
  });
});

describe("captions", () => {
  test("a Day is titled by its prompt, with the prompt's longer line under it, or the prompt itself where it has none", () => {
    expect(captionOf(sheetAt("genuary/2026/27") as Sheet)).toEqual({
      title: "Lifeform",
      line: { label: "prompt", text: "A shape or structure that behaves as if it’s alive or growing." },
      tech: ["canvas-sketch", "Three.js", "GLSL"]
    });
    expect(captionOf(sheetAt("genuary/2026/12") as Sheet).line).toEqual({ label: "prompt", text: "Boxes only" });
  });

  test("a cover is titled by its year; a Sketch keeps its own caption", () => {
    expect(captionOf(sheetAt("genuary/2026") as Sheet).title).toBe("Genuary 2026");
    expect(captionOf(sheetAt("spirograph") as Sheet).line?.text).toBe("Curves traced by up to four spinning arms");
  });
});

describe("stillness", () => {
  test("covers and Days shown by their pictures are still; Sketches say for themselves", () => {
    expect(isStill(sheetAt("genuary/2026") as Sheet)).toBe(true);
    expect(isStill(sheetAt("genuary/2026/04") as Sheet)).toBe(true);
    expect(isStill(sheetAt("mandelbrot") as Sheet)).toBe(true);
    expect(isStill(sheetAt("penrose") as Sheet)).toBe(false);
  });

  test("a live Day says for itself whether it moves, as a Sketch does", () => {
    const year = GENUARY[0];
    const moving: Day = { ...year.days[1], live: { dimensions: [2048, 2048] } };
    expect(isStill({ kind: "day", year, day: moving })).toBe(false);
    const still: Day = { ...moving, live: { dimensions: [2048, 2048], still: true } };
    expect(isStill({ kind: "day", year, day: still })).toBe(true);
  });
});

describe("a Day's Plates", () => {
  const day01 = sheetAt("genuary/2026/01") as DaySheet;

  test("a live Day shows its Port first, then its pictures, each on a Plate; a Day not yet ported only its pictures", () => {
    expect(platesOf(day01.day).map((plate) => plate.kind)).toEqual(["live", "picture"]);
    const year = GENUARY[0];
    const lowres: Day = { ...year.days[3], live: undefined };
    const plates = platesOf(lowres);
    expect(plates).toHaveLength(7);
    expect(plates[0]).toEqual({ kind: "picture", picture: lowres.pictures[0], index: 0 });
    expect(plates[6]).toEqual({ kind: "picture", picture: lowres.pictures[6], index: 6 });
  });

  test("→ steps through a Day's Plates and then on to the next Day; ← from its first goes back a sheet", () => {
    expect(stepFromPlate(day01, 0, 1)).toEqual({ plate: 1 });
    expect(stepFromPlate(day01, 1, 1)).toEqual({ tab: "genuary/2026/02" });
    expect(stepFromPlate(day01, 1, -1)).toEqual({ plate: 0 });
    expect(stepFromPlate(day01, 0, -1)).toEqual({ tab: "genuary/2026" });
  });

  test("nothing past the end of the year", () => {
    const day31 = sheetAt("genuary/2026/31") as DaySheet;
    const last = platesOf(day31.day).length - 1;
    expect(stepFromPlate(day31, last, 1)).toBeNull();
  });
});

describe("saved state", () => {
  test("a Sketch keeps its settings under its slug and a live Day under its address; other sheets keep none", () => {
    expect(savedStateKeyOf(sheetAt("penrose") as Sheet)).toBe("penrose");
    expect(savedStateKeyOf(sheetAt("genuary/2026/01") as Sheet)).toBe("genuary/2026/01");
    expect(savedStateKeyOf(sheetAt("genuary/2026") as Sheet)).toBeNull();
    const year = GENUARY[0];
    const shownByPictures: Day = { ...year.days[3], live: undefined };
    expect(savedStateKeyOf({ kind: "day", year, day: shownByPictures })).toBeNull();
  });
});

describe("stepping through a year", () => {
  test("the cover, then each Day, and nothing past either end", () => {
    expect(stepThroughYear(sheetAt("genuary/2026") as Sheet, 1)).toBe("genuary/2026/01");
    expect(stepThroughYear(sheetAt("genuary/2026") as Sheet, -1)).toBeNull();
    expect(stepThroughYear(sheetAt("genuary/2026/01") as Sheet, -1)).toBe("genuary/2026");
    expect(stepThroughYear(sheetAt("genuary/2026/04") as Sheet, 1)).toBe("genuary/2026/05");
    expect(stepThroughYear(sheetAt("genuary/2026/31") as Sheet, 1)).toBeNull();
    expect(stepThroughYear(sheetAt("spirograph") as Sheet, 1)).toBeNull();
  });

  test("a year still in progress steps over the days it doesn't have, and stops at the last done", () => {
    const [first, , third] = GENUARY[0].days;
    const year: GenuaryYear = { year: 2027, description: "", tech: [], days: [first, third] };
    expect(stepThroughYear({ kind: "cover", year }, 1)).toBe("genuary/2027/01");
    expect(stepThroughYear({ kind: "day", year, day: first }, 1)).toBe("genuary/2027/03");
    expect(stepThroughYear({ kind: "day", year, day: third }, -1)).toBe("genuary/2027/01");
    expect(stepThroughYear({ kind: "day", year, day: third }, 1)).toBeNull();
  });
});

describe("the Genuary registry", () => {
  test("each year's Days are numbered by day of January, in order, once each", () => {
    for (const year of GENUARY) {
      const days = year.days.map((day) => day.day);
      expect(days).toEqual([...new Set(days)].sort((a, b) => a - b));
      for (const day of days) expect(day >= 1 && day <= 31).toBe(true);
    }
  });

  test("prompts are printed without their full stop", () => {
    for (const year of GENUARY) for (const day of year.days) expect(day.prompt.endsWith(".")).toBe(false);
  });

  test("every live Day has its port, at components/genuary/<year>/<dd>/Sketch.tsx", () => {
    const ports = GENUARY.flatMap((year) =>
      year.days.filter((day) => day.live).map((day) => dayTab(year.year, day.day).replace(/^genuary\//, ""))
    );
    expect(ports).toContain("2026/01");
    for (const port of ports)
      expect(existsSync(join(import.meta.dir, "../components/genuary", port, "Sketch.tsx"))).toBe(true);
  });

  // A Day lands with at least its still: `save png` in its Rail, then `bun run pictures <year>`.
  test("every Day has its pictures, and every picture is in public/", () => {
    const wrong = GENUARY.flatMap((year) =>
      year.days.flatMap((day) => {
        const tab = dayTab(year.year, day.day);
        if (day.pictures.length === 0) return [`${tab} has no pictures`];
        return day.pictures
          .filter((picture) => !existsSync(join(import.meta.dir, "../../public", picture.src)))
          .map((picture) => `${tab}'s ${picture.src} is missing`);
      })
    );
    expect(wrong).toEqual([]);
  });
});
