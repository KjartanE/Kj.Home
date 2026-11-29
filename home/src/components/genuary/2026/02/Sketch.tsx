"use client";

import { useMemo } from "react";
import { PortCanvas, type PortSettings } from "@/components/genuary/port/PortCanvas";
import { SketchControls } from "@/components/shell/contract";
import { ControlGroup } from "@/components/ui/controls";
import { SliderField } from "@/components/ui/slider";
import { dayTab } from "@/constants/sheets";
import { useSavedState } from "@/hooks/useSavedState";
import { BACKGROUND, CYCLE, sketchFor } from "./composition";

const SETTINGS: PortSettings = { dimensions: [2048, 2048], animate: true };

const DEFAULTS = { cycle: CYCLE };
const CYCLES = { min: 1, max: 8, step: 0.5 };

/**
 * Genuary 2026, day 2, "Twelve principles of animation", live: eight rectangles growing in from the sides, each with
 * its own easing, inverting wherever they overlap. A visitor sets how long each takes to grow in.
 */
export default function Day02() {
  const [settings, setSettings] = useSavedState(dayTab(2026, 2), DEFAULTS, 1);
  const cycle = Number.isFinite(settings.cycle)
    ? Math.min(CYCLES.max, Math.max(CYCLES.min, settings.cycle))
    : DEFAULTS.cycle;
  const sketch = useMemo(() => sketchFor(cycle), [cycle]);

  return (
    <>
      <PortCanvas
        sketch={sketch}
        settings={SETTINGS}
        background={BACKGROUND}
        label="Rectangles growing in from the sides, each with its own easing, inverting where they overlap"
      />
      <SketchControls>
        <ControlGroup>
          <SliderField
            label="cycle"
            value={cycle}
            {...CYCLES}
            format={(value) => `${value} s`}
            onChange={(value) => setSettings((previous) => ({ ...previous, cycle: value }))}
          />
        </ControlGroup>
      </SketchControls>
    </>
  );
}
