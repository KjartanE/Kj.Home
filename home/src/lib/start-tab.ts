import type { StorageLike } from "./saved-state";

const LAST_TAB_KEY = "kj.home:last-tab";

/** Remembers the open tab so `/` can reopen it. Storage that is missing or blocked is ignored. */
export function rememberTab(getStorage: () => StorageLike | null, tab: string): void {
  try {
    getStorage()?.setItem(LAST_TAB_KEY, tab);
  } catch {
    // Nothing to remember with; `/` falls back to the first-visit tab.
  }
}

/** The tab `/` opens: the last one the visitor had open, if it still exists, otherwise `fallback`. */
export function startTab(getStorage: () => StorageLike | null, knownTabs: readonly string[], fallback: string): string {
  let remembered: string | null | undefined;
  try {
    remembered = getStorage()?.getItem(LAST_TAB_KEY);
  } catch {
    remembered = null;
  }
  return remembered && knownTabs.includes(remembered) ? remembered : fallback;
}
