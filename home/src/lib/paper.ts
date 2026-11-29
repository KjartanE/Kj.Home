import { toHexColor } from "./hex-color";

/**
 * The Paper's colours. The Paper is white with near-black ink, or dark grey with white ink: the dark Paper, which
 * shows while the visitor's system asks for a dark appearance. The ` key swaps between them for the rest of a visit,
 * to check one without changing the system's setting. The Chrome takes these from the tokens in `app/globals.css`,
 * which they must match; Sketches draw in them on their canvases, through `usePaper` in the Sketch contract.
 */
export interface Paper {
  /** True for the dark Paper. */
  dark: boolean;
  /** The surface: what shows where nothing is drawn, such as a Sketch's background with its grid off. */
  paper: string;
  /** Lines and lettering. */
  ink: string;
  /** Quieter lettering, such as labels. */
  inkSoft: string;
}

export const LIGHT_PAPER: Paper = { dark: false, paper: "#ffffff", ink: "#141414", inkSoft: "#5c5c5c" };

export const DARK_PAPER: Paper = { dark: true, paper: "#242424", ink: "#ffffff", inkSoft: "#ababab" };

/** The visitor's system asks for a dark appearance. */
export const DARK_QUERY = "(prefers-color-scheme: dark)";

export type PaperName = "light" | "dark";

/** An override showing on <html> (its data-paper), if `value` reads as one. */
export function readOverride(value: unknown): PaperName | null {
  return value === "light" || value === "dark" ? value : null;
}

/** The Paper that shows: the override, or the system's appearance when there is none. */
export function paperFor(override: PaperName | null, systemDark: boolean): Paper {
  return (override ? override === "dark" : systemDark) ? DARK_PAPER : LIGHT_PAPER;
}

/**
 * The override that shows `name`'s Paper: none if it is the system's appearance anyway, so swapping back hands the
 * page to the system again, and it follows the system if that changes later.
 */
export function overrideFor(name: PaperName, systemDark: boolean): PaperName | null {
  return (name === "dark") === systemDark ? null : name;
}

/** The parts of a key press `swapsPaper` looks at. */
export type PaperKey = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "repeat" | "defaultPrevented"> & {
  target: EventTarget | { tagName?: string; isContentEditable?: boolean } | null;
};

/**
 * Whether a key press swaps the Paper: ` (backquote) on its own, not held down, and not while typing in a field,
 * where it is just a character. Held with Ctrl, Cmd or Alt it stays the browser's and the system's.
 */
export function swapsPaper(event: PaperKey): boolean {
  if (event.key !== "`" || event.ctrlKey || event.metaKey || event.altKey || event.repeat || event.defaultPrevented)
    return false;
  const target = event.target as { tagName?: string; isContentEditable?: boolean } | null;
  return !target?.isContentEditable && !["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName ?? "");
}

const systemDark = () => window.matchMedia(DARK_QUERY).matches;
const shownOverride = () => readOverride(document.documentElement.dataset.paper);

/** The Paper the page is on now: the light one on the server. */
export function currentPaper(): Paper {
  return typeof window === "undefined" ? LIGHT_PAPER : paperFor(shownOverride(), systemDark());
}

const listeners = new Set<() => void>();

/** Calls `onChange` whenever the Paper may have changed: the system switched, or it was swapped. Returns a function that stops it. */
export function subscribePaper(onChange: () => void): () => void {
  const query = window.matchMedia(DARK_QUERY);
  query.addEventListener("change", onChange);
  listeners.add(onChange);
  return () => {
    query.removeEventListener("change", onChange);
    listeners.delete(onChange);
  };
}

/**
 * Shows the other Paper, for the rest of the visit: nothing is remembered, so a reload shows the system's again. The
 * override goes on <html> as data-paper, where the stylesheet's paper-dark variant reads it.
 */
export function swapPaper(): void {
  const override = overrideFor(currentPaper().dark ? "light" : "dark", systemDark());
  const root = document.documentElement;
  if (override) root.dataset.paper = override;
  else delete root.dataset.paper;
  // The browser's own colour has one meta tag per system appearance: an override points both at its Paper.
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    meta.content = paperFor(override, meta.media === DARK_QUERY).paper;
  }
  listeners.forEach((listener) => listener());
}

/** A colour setting's default on each Paper, such as a line that is ink unless the visitor picks a colour. */
export interface PaperDefault {
  light: string;
  dark: string;
}

/**
 * The colour a setting shows and draws on `paper`. Left at its default for either Paper (or unreadable), it is the
 * default for `paper`, so a line that was never given a colour stays ink when the Paper changes. Any other colour is
 * the visitor's own and stays as picked.
 */
export function onPaper(value: unknown, defaults: PaperDefault, paper: Paper): string {
  const hex = toHexColor(value);
  if (hex === null || hex === defaults.light || hex === defaults.dark)
    return paper.dark ? defaults.dark : defaults.light;
  return hex;
}
