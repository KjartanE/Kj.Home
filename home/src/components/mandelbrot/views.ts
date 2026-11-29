import { zoomFactor } from "./coordinates";
import { type View, usable } from "./MandelbrotNavigation";
import { readPngText } from "./png";

/**
 * Saved views: Presets of the Mandelbrot, each a view the visitor kept on purpose under a name, in
 * the order they saved them. Kept in their browser, copied and pasted as JSON, and written into
 * every saved png, always with the centre as exact decimal strings.
 */

export interface SavedView extends View {
  name: string;
}

export const NAME_LENGTH = 40;
/** The keyword of the png text chunk holding the view an image shows. */
export const PNG_KEYWORD = "mandelbrot";
const STORAGE_KEY = "mandelbrot-views-v1";

/** A plain decimal "2.35e12" or "1e300" (any size), as log2. */
const FACTOR = /^(\d+(?:\.\d*)?)(?:e([+-]?\d+))?$/i;

function zoomLog2Of(source: Record<string, unknown>): number | null {
  if (typeof source.zoomLog2 === "number") return source.zoomLog2;
  const { zoom } = source;
  const match = FACTOR.exec(typeof zoom === "number" ? String(zoom) : typeof zoom === "string" ? zoom.trim() : "");
  if (!match || !(Number(match[1]) > 0)) return null;
  return Math.log2(Number(match[1])) + Number(match[2] ?? 0) * Math.log2(10);
}

function coordinate(value: unknown): string | null {
  if (typeof value === "string") return value.trim();
  // A number is taken as it prints; usable() turns away the exponent forms ("1e-7").
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

/**
 * One view from JSON from outside (pasted, stored, or read from a png), or null if the explorer
 * can't show it. The zoom may be given as `zoomLog2` or as a `zoom` factor; `name` is used when
 * the input has none.
 */
export function fitView(input: unknown, name: string): SavedView | null {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return null;
  const source = input as Record<string, unknown>;
  const centerX = coordinate(source.centerX);
  const centerY = coordinate(source.centerY);
  const zoomLog2 = zoomLog2Of(source);
  if (centerX === null || centerY === null || zoomLog2 === null) return null;
  const view = { centerX, centerY, zoomLog2 };
  if (usable(view) !== view) return null;
  const given = typeof source.name === "string" ? source.name.trim().slice(0, NAME_LENGTH) : "";
  return { name: given || name, ...view };
}

/**
 * Saved views from JSON text, one view or a list of them; entries that aren't views are left out.
 * Null if the text isn't JSON. Unnamed ones are named by `nameFor(their index among the result)`.
 */
export function parseViews(text: string, nameFor: (index: number) => string): SavedView[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  const views: SavedView[] = [];
  for (const item of Array.isArray(parsed) ? parsed : [parsed]) {
    const view = fitView(item, nameFor(views.length));
    if (view) views.push(view);
  }
  return views;
}

/** A view for other programs and people: the exact centre and zoom, plus the zoom as a readable factor. */
function viewRecord({ centerX, centerY, zoomLog2 }: View) {
  return { centerX, centerY, zoomLog2, zoom: zoomFactor(zoomLog2) };
}

/** The views as the JSON that copy hands out and paste takes back; on one line unless `pretty`. */
export function viewsToJson(views: readonly SavedView[], pretty = true): string {
  return JSON.stringify(
    views.map((view) => ({ name: view.name, ...viewRecord(view) })),
    null,
    pretty ? 2 : undefined
  );
}

/** The text a saved png carries about the view it shows. */
export function viewText(view: View): string {
  return JSON.stringify(viewRecord(view));
}

/** The view a png saved here shows, or null if it isn't one of those. */
export function viewFromPng(png: Uint8Array, name: string): SavedView | null {
  const text = readPngText(png, PNG_KEYWORD);
  return text === null ? null : (parseViews(text, () => name)?.[0] ?? null);
}

export function loadViews(): SavedView[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (parseViews(raw, (index) => `view ${index + 1}`) ?? []) : [];
  } catch {
    return [];
  }
}

export function storeViews(views: readonly SavedView[]): void {
  if (typeof window === "undefined") return;
  try {
    const kept = views.map(({ name, centerX, centerY, zoomLog2 }) => ({ name, centerX, centerY, zoomLog2 }));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(kept));
  } catch {
    // Quota or a blocked store: saved views are a convenience, the explorer works without them.
  }
}
