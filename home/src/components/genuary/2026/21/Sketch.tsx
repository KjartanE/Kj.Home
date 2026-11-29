"use client";

import { useMemo } from "react";
import { PortCanvas } from "@/components/genuary/port/PortCanvas";
import { SketchControls } from "@/components/shell/contract";
import { Action, Actions } from "@/components/ui/action";
import { ControlGroup, Readout } from "@/components/ui/controls";
import { dayTab } from "@/constants/sheets";
import { useSavedState } from "@/hooks/useSavedState";
import { createRandom, randomSeed } from "@/components/genuary/2026/lib/random";
import { COVER, PALETTE, randomPoster, SETTINGS, sketchFor } from "./composition";

/** January made a new poster on every run; the port opens on its cover's. */
const DEFAULTS: { seed: number | null } = { seed: null };

/** Genuary 2026, day 21, "Bauhaus Poster", live: Bauhaus shapes on a grid, lettered. A visitor can make another. */
export default function Day21() {
  const [saved, setSaved] = useSavedState(dayTab(2026, 21), DEFAULTS, 1);
  const seed = Number.isFinite(saved.seed) ? saved.seed : null;
  const sketch = useMemo(() => sketchFor(seed === null ? COVER : randomPoster(createRandom(seed))), [seed]);

  return (
    <>
      <PortCanvas
        sketch={sketch}
        settings={SETTINGS}
        background={PALETTE.cream}
        label="A Bauhaus poster: squares, circles, quarter circles and triangles in red, yellow, blue and black on cream, lettered BAUHAUS 1919"
      />
      <SketchControls>
        <ControlGroup>
          <Readout label="poster">{seed === null ? "the cover's" : `seed ${seed}`}</Readout>
          <Actions>
            <Action onClick={() => setSaved({ seed: randomSeed() })}>new poster</Action>
          </Actions>
        </ControlGroup>
      </SketchControls>
    </>
  );
}
