"use client";

import { useMemo } from "react";
import { PortCanvas } from "@/components/genuary/port/PortCanvas";
import { SketchControls } from "@/components/shell/contract";
import { ControlGroup } from "@/components/ui/controls";
import { SliderField } from "@/components/ui/slider";
import { dayTab } from "@/constants/sheets";
import { useSavedState } from "@/hooks/useSavedState";
import { JANUARY, SETTINGS, sketch, type Params } from "./composition";

const SKETCH = sketch();

const RANGES: { key: keyof Params; label: string; min: number; max: number; step: number }[] = [
  { key: "spacing", label: "spacing", min: 8, max: 96, step: 4 },
  { key: "lineWidth", label: "line", min: 1, max: 24, step: 1 },
  { key: "offset", label: "offset", min: 0, max: 240, step: 10 }
];

/** Genuary 2026, day 16, "Order and disorder", live: two sets of circling rings and the moiré between them. */
export default function Day16() {
  const [saved, setSaved] = useSavedState(dayTab(2026, 16), JANUARY, 1);
  const params = useMemo(() => {
    const fitted = { ...JANUARY };
    for (const { key, min, max } of RANGES)
      fitted[key] = Number.isFinite(saved[key]) ? Math.min(max, Math.max(min, saved[key])) : JANUARY[key];
    return fitted;
  }, [saved]);

  return (
    <>
      <PortCanvas
        sketch={SKETCH}
        settings={SETTINGS}
        params={params}
        background="#000000"
        label="Two sets of white rings on black circling the middle, their moiré growing and dissolving"
      />
      <SketchControls>
        <ControlGroup title="rings">
          {RANGES.map(({ key, label, min, max, step }) => (
            <SliderField
              key={key}
              label={label}
              value={params[key]}
              min={min}
              max={max}
              step={step}
              format={(value) => `${value} px`}
              onChange={(value) => setSaved((previous) => ({ ...previous, [key]: value }))}
            />
          ))}
        </ControlGroup>
      </SketchControls>
    </>
  );
}
