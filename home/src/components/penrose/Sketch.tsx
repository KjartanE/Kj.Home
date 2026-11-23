"use client";

import { useState } from "react";
import { SketchStatus } from "@/components/shell/contract";
import { useSavedState } from "@/hooks/useSavedState";
import { Controls } from "./Controls";
import { PenroseScene } from "./PenroseScene";
import { DEFAULTS } from "./settings";

/** Penrose Tiling: stacked tilings counter-rotating into a kaleidoscope. */
export default function PenroseSketch() {
  const [settings, setSettings] = useSavedState("penrose", DEFAULTS, 1);
  const [error, setError] = useState<string | null>(null);

  return (
    <>
      <PenroseScene settings={settings} onError={setError} />
      <Controls settings={settings} onChange={setSettings} />
      {error && <SketchStatus>{error}</SketchStatus>}
    </>
  );
}
