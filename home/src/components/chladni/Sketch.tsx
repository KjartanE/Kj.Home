"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SketchControls, SketchStatus, usePausedRef } from "@/components/shell/session";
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
  const [failed, setFailed] = useState(false);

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
      let cancelled = false;
      queueMicrotask(() => {
        if (!cancelled) setFailed(true);
      });
      return () => {
        cancelled = true;
      };
    }

    plateRef.current = plate;
    return () => {
      plateRef.current = null;
      plate.dispose();
    };
  }, [pausedRef]);

  // Declared after the setup above, so on mount it runs once the plate exists.
  useEffect(() => {
    plateRef.current?.configure(settings);
  }, [settings]);

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} className="absolute inset-0 flex items-center justify-center" />
      {failed ? (
        <SketchStatus>webgl is not available here</SketchStatus>
      ) : (
        <SketchControls>
          <Controls settings={settings} onChange={change} />
        </SketchControls>
      )}
    </div>
  );
}
