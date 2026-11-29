"use client";

import { useMemo } from "react";
import { PortCanvas } from "@/components/genuary/port/PortCanvas";
import { SketchControls } from "@/components/shell/contract";
import { Action, Actions } from "@/components/ui/action";
import { ControlGroup, Readout } from "@/components/ui/controls";
import { dayTab } from "@/constants/sheets";
import { useSavedState } from "@/hooks/useSavedState";
import { createRandom, randomSeed } from "@/components/genuary/2026/lib/random";
import { randomCells, RECORDED, SETTINGS, sketchFor } from "./composition";

/** January's cells were random each run; the port opens on the recorded run's. */
const DEFAULTS: { seed: number | null } = { seed: null };

/**
 * Genuary 2026, day 26, "Recursive Grids", live: three nests of rectangles leaning one way and another, each at its
 * own phase and pace. A visitor can give them others.
 */
export default function Day26() {
  const [saved, setSaved] = useSavedState(dayTab(2026, 26), DEFAULTS, 1);
  const seed = Number.isFinite(saved.seed) ? saved.seed : null;
  const sketch = useMemo(() => {
    if (seed === null) return sketchFor(RECORDED);
    const random = createRandom(seed);
    return sketchFor(randomCells(() => random.value()));
  }, [seed]);

  return (
    <>
      <PortCanvas
        sketch={sketch}
        settings={SETTINGS}
        background="#111111"
        label="Three tall cells of rectangles nested inside themselves, each nest leaning one way and another as it goes"
      />
      <SketchControls>
        <ControlGroup>
          <Readout label="phases">{seed === null ? "january's" : `seed ${seed}`}</Readout>
          <Actions>
            <Action onClick={() => setSaved({ seed: randomSeed() })}>new phases</Action>
          </Actions>
        </ControlGroup>
      </SketchControls>
    </>
  );
}
