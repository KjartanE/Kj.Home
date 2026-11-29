"use client";

import { useMemo } from "react";
import { PortCanvas } from "@/components/genuary/port/PortCanvas";
import { SketchControls } from "@/components/shell/contract";
import { ControlGroup } from "@/components/ui/controls";
import { SelectField } from "@/components/ui/select";
import { dayTab } from "@/constants/sheets";
import { useSavedState } from "@/hooks/useSavedState";
import { createRandom } from "@/components/genuary/2026/lib/random";
import { PALETTES, SETTINGS, sketchFor } from "./composition";

/**
 * January picked a palette and its glitches at random; the port opens on its cover's palette, the second. Its glitches
 * are fixed: drawn at 12% they barely show, so new ones changed next to nothing.
 */
const DEFAULTS = { palette: 1 };
const SEED = 30;

/** The palettes by their place in `PALETTES`, as the dropdown's options; it numbers them from 1. */
const PLACES = PALETTES.map((_, index) => String(index));

/**
 * Genuary 2026, day 30, "It's not a bug, it's a feature", live: a pattern made only from bugs. A visitor picks its
 * palette, as January's runs did at random.
 */
export default function Day30() {
  const [saved, setSaved] = useSavedState(dayTab(2026, 30), DEFAULTS, 1);
  const palette = Number.isInteger(saved.palette) && PALETTES[saved.palette] ? saved.palette : DEFAULTS.palette;
  const sketch = useMemo(() => sketchFor(PALETTES[palette], createRandom(SEED)), [palette]);

  return (
    <>
      <PortCanvas
        sketch={sketch}
        settings={SETTINGS}
        background={PALETTES[palette][0]}
        label="A tiled pattern of whorls made from XOR, overflow and modulo bugs, its colours split into red and blue fringes"
      />
      <SketchControls>
        <ControlGroup>
          <SelectField
            label="palette"
            value={String(palette)}
            options={PLACES}
            format={(place) => String(Number(place) + 1)}
            onChange={(place) => setSaved((previous) => ({ ...previous, palette: Number(place) }))}
          />
        </ControlGroup>
      </SketchControls>
    </>
  );
}
