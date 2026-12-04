import { PLOTTER, type Plotter } from "@/lib/gcode";
import type { Family } from "./alphabets";

/** How the page sets the message: in one alphabet; in many, a row each; or Huld's own table of them. */
export type View = "page" | "compare" | "table";
export const VIEWS: readonly View[] = ["page", "compare", "table"];

/** The bank's families to browse, or all of them. */
export type Browse = Family | "all";

/** Shown while the message field is empty: Huld's own title, "Huld, that is, scripts and runes". */
export const OPENING_LINE = "Huld það er letur og rúnar";

/** The Letters and Runes Sketch's settings: what its Controls change and what its Saved state keeps. */
export interface RunesSettings {
  message: string;
  /** The alphabet in use, by its page and number (`idOf`). */
  alphabet: string;
  browse: Browse;
  view: View;
  /** Each glyph's letter under it, as Huld writes the key. */
  keys: boolean;
  /** The Note shown, from 0. */
  note: number;
  plotter: Plotter;
}

export const DEFAULTS: RunesSettings = {
  message: "",
  // Opens on No. 137, Kistúrúnir: box runes, a cipher script.
  alphabet: "30-137",
  browse: "all",
  view: "page",
  keys: true,
  note: 0,
  plotter: PLOTTER
};
