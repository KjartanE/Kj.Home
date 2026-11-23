"use client";

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { SketchSlug } from "@/constants/sketches";
import { savedState } from "@/lib/saved-state";

const WRITE_DELAY_MS = 300;

/**
 * A Sketch's settings and view: restored from the visitor's browser when the Sketch opens,
 * saved shortly after each change and when the Sketch closes.
 *
 * `defaults` must be a module constant. Saved values are fitted against it, so a setting the
 * Sketch no longer has is dropped and a new one starts at its default. Bump `version` when a
 * setting changes meaning, so older saves are thrown away instead.
 *
 * Only usable in components rendered on the client (Sketches load with `ssr: false`).
 */
export function useSavedState<T>(slug: SketchSlug, defaults: T, version = 1): [T, Dispatch<SetStateAction<T>>] {
  // The epoch at mount: if the Sketch is reset while this instance is still closing, its final save is dropped.
  const [epoch] = useState(() => savedState.epoch(slug));
  const [value, setValue] = useState<T>(() => savedState.read(slug, version, defaults));
  const restored = useRef(value);
  const unsaved = useRef<{ value: T } | null>(null);

  useEffect(() => {
    if (value === restored.current) return;
    unsaved.current = { value };
    const timer = setTimeout(() => {
      savedState.write(slug, version, value, epoch);
      unsaved.current = null;
    }, WRITE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [slug, version, epoch, value]);

  useEffect(
    () => () => {
      if (unsaved.current) savedState.write(slug, version, unsaved.current.value, epoch);
    },
    [slug, version, epoch]
  );

  return [value, setValue];
}
