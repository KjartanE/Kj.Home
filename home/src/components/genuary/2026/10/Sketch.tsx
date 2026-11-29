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

type Tunable = "waveFrequencyA" | "waveFrequencyB" | "modulationDepth" | "modulationFreq" | "numLayers" | "amplitude";

/** What a visitor can set, its range and steps, and how it reads in the Rail. */
const TUNABLE: { key: Tunable; label: string; min: number; max: number; step: number }[] = [
  { key: "waveFrequencyA", label: "freq a", min: 1, max: 12, step: 1 },
  { key: "waveFrequencyB", label: "freq b", min: 1, max: 12, step: 1 },
  { key: "modulationDepth", label: "mod depth", min: 0, max: 2, step: 0.05 },
  { key: "modulationFreq", label: "mod freq", min: 1, max: 24, step: 1 },
  { key: "numLayers", label: "layers", min: 1, max: 8, step: 1 },
  { key: "amplitude", label: "amplitude", min: 0.2, max: 3, step: 0.1 }
];

const DEFAULTS: Record<Tunable, number> = Object.fromEntries(TUNABLE.map(({ key }) => [key, JANUARY[key]])) as Record<
  Tunable,
  number
>;

/** Saved settings in range, over January's. */
function paramsOf(saved: Record<Tunable, number>): Params {
  const params = { ...JANUARY };
  for (const { key, min, max } of TUNABLE) {
    const value = saved[key];
    params[key] = Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : JANUARY[key];
  }
  return params;
}

/**
 * Genuary 2026, day 10, "Polar coordinates", live: polar curves of mixed sines and cosines over a polar grid, looping
 * every twenty seconds. A visitor sets January's parameters while it runs.
 */
export default function Day10() {
  const [saved, setSaved] = useSavedState(dayTab(2026, 10), DEFAULTS, 1);
  const params = useMemo(() => paramsOf(saved), [saved]);

  return (
    <>
      <PortCanvas
        sketch={SKETCH}
        settings={SETTINGS}
        params={params}
        background="#0a0b14"
        label="Glowing polar curves of mixed sines and cosines over a faint polar grid, with roses inside"
      />
      <SketchControls>
        <ControlGroup title="waves">
          {TUNABLE.map(({ key, label, min, max, step }) => (
            <SliderField
              key={key}
              label={label}
              value={params[key]}
              min={min}
              max={max}
              step={step}
              format={(value) => (step < 1 ? value.toFixed(2) : String(value))}
              onChange={(value) => setSaved((previous) => ({ ...previous, [key]: value }))}
            />
          ))}
        </ControlGroup>
      </SketchControls>
    </>
  );
}
