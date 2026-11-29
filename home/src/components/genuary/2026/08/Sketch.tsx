"use client";

import { useMemo } from "react";
import { PortCanvas } from "@/components/genuary/port/PortCanvas";
import { SketchControls } from "@/components/shell/contract";
import { Action, Actions } from "@/components/ui/action";
import { ControlGroup, Readout } from "@/components/ui/controls";
import { dayTab } from "@/constants/sheets";
import { useSavedState } from "@/hooks/useSavedState";
import { randomSeed } from "@/components/genuary/2026/lib/random";
import { SETTINGS, sketchFor } from "./composition";

/** January built a new city each time; the port opens on this one. */
const DEFAULTS = { seed: 8 };

/** Genuary 2026, day 8, "A City", live: a generative skyline in greys. A visitor can build another. */
export default function Day08() {
  const [saved, setSaved] = useSavedState(dayTab(2026, 8), DEFAULTS, 1);
  const seed = Number.isFinite(saved.seed) ? saved.seed : DEFAULTS.seed;
  const sketch = useMemo(() => sketchFor(seed), [seed]);

  return (
    <>
      <PortCanvas
        sketch={sketch}
        settings={SETTINGS}
        background="#ffffff"
        label="A generative city skyline in greys, its far buildings pale and its near ones black"
      />
      <SketchControls>
        <ControlGroup>
          <Readout label="seed">{seed}</Readout>
          <Actions>
            <Action onClick={() => setSaved({ seed: randomSeed() })}>new city</Action>
          </Actions>
        </ControlGroup>
      </SketchControls>
    </>
  );
}
