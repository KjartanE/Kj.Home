"use client";

import { useMemo, useState } from "react";
import { PortCanvas } from "@/components/genuary/port/PortCanvas";
import { SketchControls, usePlayback } from "@/components/shell/contract";
import { Action, Actions } from "@/components/ui/action";
import { ControlGroup, Readout } from "@/components/ui/controls";
import { dayTab } from "@/constants/sheets";
import { useSavedState } from "@/hooks/useSavedState";
import { BACKGROUND, JANUARY_SEED, SETTINGS, sketchFor } from "./composition";

const DEFAULTS = { seed: JANUARY_SEED };

/**
 * Genuary 2026, day 3, "Fibonacci forever", live: Fibonacci digits cutting the canvas into rectangles that grow in,
 * batch by batch, over ten seconds. A visitor can have it cut the canvas another way.
 */
export default function Day03() {
  const [saved, setSaved] = useSavedState(dayTab(2026, 3), DEFAULTS, 1);
  const seed = Number.isFinite(saved.seed) ? saved.seed : JANUARY_SEED;
  const sketch = useMemo(() => sketchFor(seed), [seed]);
  // How many new seeds this visit: each builds from the start, playing.
  const [builds, setBuilds] = useState(0);
  const { setPaused } = usePlayback();

  const newSeed = () => {
    setSaved({ seed: 1 + Math.floor(Math.random() * 0x7ffffffe) });
    setBuilds((count) => count + 1);
    setPaused(false);
  };

  return (
    <>
      <PortCanvas
        key={builds}
        sketch={sketch}
        settings={SETTINGS}
        background={BACKGROUND}
        label="The canvas cut again and again by the digits of the Fibonacci numbers, its rectangles growing in"
      />
      <SketchControls>
        <ControlGroup>
          <Readout label="seed">{seed}</Readout>
          <Actions>
            <Action onClick={newSeed}>new seed</Action>
          </Actions>
        </ControlGroup>
      </SketchControls>
    </>
  );
}
