"use client";

import { useCallback, useEffect, useRef } from "react";
import { NO_WEBGL, SketchControls, SketchStatus, usePausedRef, useSketchFailure } from "@/components/shell/contract";
import { useSavedState } from "@/hooks/useSavedState";
import { Controls } from "./Controls";
import { Plate, type PlateSettings } from "./Plate";

const DEFAULTS: PlateSettings = {
  n: 3,
  m: 5,
  a: 100,
  b: 100,
  colourOne: "#000000",
  opacityOne: 1,
  colourTwo: "#000000",
  opacityTwo: 1
};

/** A vibrating plate's nodal pattern, two modes trading places over time. */
export default function ChladniSketch() {
  const [settings, setSettings] = useSavedState("chladni", DEFAULTS, 1);
  const pausedRef = usePausedRef();
  const containerRef = useRef<HTMLDivElement>(null);
  const plateRef = useRef<Plate | null>(null);
  const [failure, fail] = useSketchFailure();

  const change = useCallback(
    (next: Partial<PlateSettings>) => setSettings((current) => ({ ...current, ...next })),
    [setSettings]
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
    plateRef.current?.configure(settings);
  }, [settings]);

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} className="absolute inset-0 flex items-center justify-center" />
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
