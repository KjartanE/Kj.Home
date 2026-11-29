import { DAYS_IN_JANUARY, GENUARY, type Day, type GenuaryYear, type Picture } from "./genuary";
import {
  ABOUT_TAB,
  FIRST_VISIT_SLUG,
  SKETCHES,
  getSketch,
  sheetNumber,
  type Sketch,
  type SketchSlug
} from "./sketches";

/**
 * What a Tab puts on the Stage, and the Sets the Rail groups Tabs into: the Sketches, and each Genuary year with its
 * cover sheet (sheet 00) and its Days. A Tab's address is its path without the leading slash: `penrose`,
 * `genuary/2026`, `genuary/2026/04`.
 */
export type Sheet =
  | { kind: "sketch"; sketch: Sketch & { slug: SketchSlug } }
  | { kind: "cover"; year: GenuaryYear }
  | { kind: "day"; year: GenuaryYear; day: Day };

/** A Set, by its address in the Rail: the Sketches, or a Genuary year (its cover's address). */
export type SetKey = "sketches" | `genuary/${number}`;

function twoDigits(n: number): string {
  return String(n).padStart(2, "0");
}

export function coverTab(year: number): `genuary/${number}` {
  return `genuary/${year}`;
}

/** A Day's address: `genuary/2026/04`. */
export type DayTab = `genuary/${number}/${string}`;

export function dayTab(year: number, day: number): DayTab {
  return `${coverTab(year)}/${twoDigits(day)}`;
}

/** The sheet a Tab's address opens, or null for About and addresses that open nothing. */
export function sheetAt(tab: string): Sheet | null {
  const sketch = getSketch(tab);
  if (sketch) return { kind: "sketch", sketch };
  const match = /^genuary\/(\d{4})(?:\/(\d{2}))?$/.exec(tab);
  if (!match) return null;
  const year = GENUARY.find((entry) => entry.year === Number(match[1]));
  if (!year) return null;
  if (match[2] === undefined) return { kind: "cover", year };
  const day = year.days.find((entry) => entry.day === Number(match[2]));
  return day ? { kind: "day", year, day } : null;
}

export function tabOf(sheet: Sheet): string {
  switch (sheet.kind) {
    case "sketch":
      return sheet.sketch.slug;
    case "cover":
      return coverTab(sheet.year.year);
    case "day":
      return dayTab(sheet.year.year, sheet.day.day);
  }
}

export function setOf(sheet: Sheet): SetKey {
  return sheet.kind === "sketch" ? "sketches" : coverTab(sheet.year.year);
}

/** Where a Set opens before the visitor has opened anything in it: the first-visit Sketch, or a year's cover. */
export function firstTabOf(set: SetKey): string {
  return set === "sketches" ? FIRST_VISIT_SLUG : set;
}

/** A sheet's Sheet number as printed: a Sketch's place (`05`), a Day's day (`04`), or `00` for a cover. */
export function sheetNumberOf(sheet: Sheet): string {
  switch (sheet.kind) {
    case "sketch":
      return sheetNumber(sheet.sketch.slug);
    case "cover":
      return "00";
    case "day":
      return twoDigits(sheet.day.day);
  }
}

/** How far its Set's Sheet numbers run: the number of Sketches, or the days of January. */
export function setSizeOf(sheet: Sheet): number {
  return sheet.kind === "sketch" ? SKETCHES.length : DAYS_IN_JANUARY;
}

/** What a sheet's Title block prints: its title, a line under it, and its tech. */
export interface Caption {
  title: string;
  /** The line under the title, and what its cell is labelled: a Sketch's or cover's `subject`, a Day's `prompt`. */
  line: { label: "subject" | "prompt"; text: string } | null;
  tech: readonly string[];
}

export function captionOf(sheet: Sheet): Caption {
  switch (sheet.kind) {
    case "sketch":
      return {
        title: sheet.sketch.title,
        line: { label: "subject", text: sheet.sketch.description },
        tech: sheet.sketch.tech
      };
    case "cover":
      return {
        title: `Genuary ${sheet.year.year}`,
        line: { label: "subject", text: sheet.year.description },
        tech: sheet.year.tech
      };
    case "day":
      return {
        title: sheet.day.prompt,
        // Many prompts are only their title: then the prompt is its own line, so every Day prints one.
        line: { label: "prompt", text: sheet.day.brief ?? sheet.day.prompt },
        tech: sheet.day.tech
      };
  }
}

/** What a sheet's Saved state is kept under: a Sketch's slug, or a live Day's address. */
export type SavedStateKey = SketchSlug | DayTab;

/** Where the sheet's Saved state is kept, and what its reset forgets; null for a sheet that keeps none. */
export function savedStateKeyOf(sheet: Sheet): SavedStateKey | null {
  switch (sheet.kind) {
    case "sketch":
      return sheet.sketch.slug;
    case "cover":
      return null;
    case "day":
      return sheet.day.live ? dayTab(sheet.year.year, sheet.day.day) : null;
  }
}

/** The latest Genuary year: where `/genuary` goes. */
export const LATEST_GENUARY: GenuaryYear = GENUARY[GENUARY.length - 1];

/**
 * Whether nothing on the sheet moves on its own: the Rail offers no pause and its Status line reads `still`. A cover
 * and a Day shown by its pictures are still; a Sketch and a live Day say for themselves.
 */
export function isStill(sheet: Sheet): boolean {
  switch (sheet.kind) {
    case "sketch":
      return sheet.sketch.still ?? false;
    case "cover":
      return true;
    case "day":
      return sheet.day.live ? (sheet.day.live.still ?? false) : true;
  }
}

/**
 * ← → through a Genuary year: its cover, then each Day it has, in order. The Tab `by` steps to from `sheet`, or null
 * past either end (and for a Sketch, which has no such order).
 */
export function stepThroughYear(sheet: Sheet, by: 1 | -1): string | null {
  if (sheet.kind === "sketch") return null;
  const { year } = sheet;
  // The cover is place -1, before the first Day.
  const place = sheet.kind === "cover" ? -1 : year.days.indexOf(sheet.day);
  const next = place + by;
  if (next === -1) return coverTab(year.year);
  if (next < -1 || next >= year.days.length) return null;
  return dayTab(year.year, year.days[next].day);
}

export type DaySheet = Extract<Sheet, { kind: "day" }>;

/** What one of a Day's Plates holds: the Day running live from its Port, or one of its Pictures. */
export type DayPlate = { kind: "live" } | { kind: "picture"; picture: Picture; index: number };

/** The Plates a Day shows, one at a time, first to last: its Port's if it runs live, then each of its Pictures'. */
export function platesOf(day: Day): DayPlate[] {
  const pictures = day.pictures.map((picture, index): DayPlate => ({ kind: "picture", picture, index }));
  return day.live ? [{ kind: "live" }, ...pictures] : pictures;
}

/**
 * ← → from the Day's Plate `at`: another of its Plates, or past either end the next or previous sheet of its year, or
 * null past the year's ends.
 */
export function stepFromPlate(sheet: DaySheet, at: number, by: 1 | -1): { plate: number } | { tab: string } | null {
  const next = at + by;
  if (next >= 0 && next < platesOf(sheet.day).length) return { plate: next };
  const tab = stepThroughYear(sheet, by);
  return tab ? { tab } : null;
}

/** Every Tab `/` may reopen. */
export const ALL_TABS: readonly string[] = [
  ABOUT_TAB,
  ...SKETCHES.map((sketch) => sketch.slug),
  ...GENUARY.flatMap((year) => [coverTab(year.year), ...year.days.map((day) => dayTab(year.year, day.day))])
];
