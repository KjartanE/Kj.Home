"use client";

import { useState } from "react";
import { SketchStatus } from "@/components/shell/contract";
import { useSavedState } from "@/hooks/useSavedState";
import { Controls } from "./Controls";
import { PendulumScene } from "./PendulumScene";
import { DEFAULTS } from "./settings";

/** Double Pendulum: drag it into place, let go, and watch the trails. */
export default function PendulumSketch() {
  const [settings, setSettings] = useSavedState("pendulum", DEFAULTS, 1);
  const [error, setError] = useState<string | null>(null);

  return (
    <>
      <PendulumScene settings={settings} onError={setError} />
      <Controls settings={settings} onChange={setSettings} />
      {error && <SketchStatus>{error}</SketchStatus>}
    </>
  );
}
