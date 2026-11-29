"use client";

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { SavedStateKey } from "@/constants/sheets";
import { savedState } from "@/lib/saved-state";

const WRITE_DELAY_MS = 300;

/**
 * A Sketch's settings and view, or a live Day's: restored from the visitor's browser when it opens,
 * saved shortly after each change and when it closes. `key` is where they are kept: a Sketch's slug,
 * or a live Day's address (`genuary/2026/01`), which its reset forgets.
 *
 * `defaults` must be a module constant. Saved values are fitted against it, so a setting the
 * Sketch no longer has is dropped and a new one starts at its default. Bump `version` when a
 * setting changes meaning, so older saves are thrown away instead.
 *
 * Only usable in components rendered on the client (Sketches load with `ssr: false`).
 */
export function useSavedState<T>(key: SavedStateKey, defaults: T, version = 1): [T, Dispatch<SetStateAction<T>>] {
  // The epoch at mount: if it is reset while this instance is still closing, its final save is dropped.
  const [epoch] = useState(() => savedState.epoch(key));
  const [value, setValue] = useState<T>(() => savedState.read(key, version, defaults));
  const restored = useRef(value);
  const unsaved = useRef<{ value: T } | null>(null);

  useEffect(() => {
    if (value === restored.current) return;
    unsaved.current = { value };
    const timer = setTimeout(() => {
      savedState.write(key, version, value, epoch);
      unsaved.current = null;
    }, WRITE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [key, version, epoch, value]);

  useEffect(
    () => () => {
      if (unsaved.current) savedState.write(key, version, unsaved.current.value, epoch);
    },
    [key, version, epoch]
  );

  return [value, setValue];
}
