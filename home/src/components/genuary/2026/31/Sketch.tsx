"use client";

import { useMemo } from "react";
import { PortGL } from "@/components/genuary/port/PortCanvas";
import { SketchControls } from "@/components/shell/contract";
import { readNumber } from "@/lib/format";
import { ControlGroup, Readout } from "@/components/ui/controls";
import { SliderField } from "@/components/ui/slider";
import { dayTab } from "@/constants/sheets";
import { useSavedState } from "@/hooks/useSavedState";
import { JANUARY, SETTINGS, sketch, type Params } from "./composition";

const SKETCH = sketch();

/** Kjartan's parameters, with the ranges his notes suggest. */
const SLIDERS: { key: keyof Params; label: string; min: number; max: number; step: number; digits: number }[] = [
  { key: "timeScale", label: "speed", min: 0.05, max: 0.3, step: 0.01, digits: 2 },
  { key: "zoom", label: "zoom", min: 1, max: 1.2, step: 0.001, digits: 3 },
  { key: "angularScale", label: "angular", min: 0.1, max: 0.4, step: 0.01, digits: 2 },
  { key: "layer2Phase", label: "layer 2", min: 1, max: 2, step: 0.05, digits: 2 },
  { key: "threshold", label: "edge", min: 0, max: 0.25, step: 0.01, digits: 2 },
  { key: "thresholdWobble", label: "pulse", min: 0, max: 0.5, step: 0.01, digits: 2 },
  { key: "circleRadius", label: "circle", min: 0.5, max: 1, step: 0.01, digits: 2 },
  { key: "centerFalloff", label: "centre", min: 0.05, max: 0.2, step: 0.01, digits: 2 }
];

/** Saved parameters within the ranges. */
function drawable(saved: Params): Params {
  const params = { ...JANUARY };
  for (const { key, min, max } of SLIDERS) {
    const value = saved[key];
    params[key] =
      typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : JANUARY[key];
  }
  return params;
}

/**
 * Genuary 2026, day 31, "GLSL day", live: contours, Kjartan's own shader after Patricio Gonzalez Vivo's Cosmic
 * Ripples, with his parameters, which a visitor can change.
 */
export default function Day31() {
  const [saved, setSaved] = useSavedState(dayTab(2026, 31), JANUARY, 1);
  const params = useMemo(() => drawable(saved), [saved]);

  return (
    <>
      <PortGL
        sketch={SKETCH}
        settings={SETTINGS}
        params={params}
        background="#000000"
        label="Contours, after Patricio Gonzalez Vivo's Cosmic Ripples: thin white lines, bent by noise, spreading out from a dark centre in a soft circle"
      />
      <SketchControls>
        <ControlGroup>
          {SLIDERS.map(({ key, label, min, max, step, digits }) => (
            <SliderField
              key={key}
              label={label}
              value={params[key]}
              min={min}
              max={max}
              step={step}
              format={(value) => String(Number(value.toFixed(digits)))}
              parse={readNumber}
              onChange={(value) => setSaved((previous) => ({ ...previous, [key]: value }))}
            />
          ))}
          <Readout label="after">patricio gonzalez vivo</Readout>
        </ControlGroup>
      </SketchControls>
    </>
  );
}
