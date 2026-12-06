"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import {
  NO_WEBGL,
  SketchControls,
  SketchStatus,
  usePaper,
  usePausedRef,
  useSketchFailure
} from "@/components/shell/contract";
import { useSavedState } from "@/hooks/useSavedState";
import { Controls } from "./Controls";
import { FILL_ONE, FILL_TWO, LINE, LOOKS, MODE, Plate, type PlateSettings } from "./Plate";

const DEFAULTS: PlateSettings = {
  n: 3,
  m: 5,
  a: 100,
  b: 100,
  look: "lines",
  line: LINE.light,
  fillOne: FILL_ONE.light,
  opacityOne: 1,
  fillTwo: FILL_TWO.light,
  opacityTwo: 1,
  grid: true
};

/** A vibrating plate's nodal lines, inked where sand would gather, as two modes trade places over time. */
export default function ChladniSketch() {
  // Still version 1: n, m, a and b mean what they did. The fills came back as the colour look (2026-12-06) under new
  // names, so a save from before the redesign (black on black by default) doesn't bring its old fills back.
  const [saved, setSaved] = useSavedState("chladni", DEFAULTS, 1);
  // Earlier saves could hold a mode of 0, and a look this Sketch doesn't know (hand-edited) is drawn in lines.
  const settings = useMemo(
    () => ({
      ...saved,
      n: Math.max(MODE.min, saved.n),
      m: Math.max(MODE.min, saved.m),
      look: LOOKS.includes(saved.look) ? saved.look : DEFAULTS.look
    }),
    [saved]
  );
  const paper = usePaper();
  const pausedRef = usePausedRef();
  const containerRef = useRef<HTMLDivElement>(null);
  const plateRef = useRef<Plate | null>(null);
  const [failure, fail] = useSketchFailure();

  const change = useCallback(
    (next: Partial<PlateSettings>) => setSaved((current) => ({ ...current, ...next })),
    [setSaved]
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let plate: Plate;
    try {
      plate = new Plate(container, () => pausedRef.current);
    } catch {
      // No WebGL here: say so in the Rail rather than break the page.
      fail(NO_WEBGL);
      return;
    }

    plateRef.current = plate;
    return () => {
      plateRef.current = null;
      plate.dispose();
    };
  }, [pausedRef, fail]);

  // Declared after the setup above, so on mount it runs once the plate exists.
  useEffect(() => {
    plateRef.current?.configure(settings, paper);
  }, [settings, paper]);

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} className="absolute inset-0" />
      {failure ? (
        <SketchStatus>{failure}</SketchStatus>
      ) : (
        <SketchControls>
          <Controls settings={settings} onChange={change} />
        </SketchControls>
      )}
    </div>
  );
}
