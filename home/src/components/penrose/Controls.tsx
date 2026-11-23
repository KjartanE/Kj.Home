"use client";

import type { Dispatch, SetStateAction } from "react";
import { SketchControls } from "@/components/shell/contract";
import { ControlGroup, Hint } from "@/components/ui/controls";
import { SliderField } from "@/components/ui/slider";
import { DEFLATION, LAYERS, type KaleidoscopeSettings } from "./settings";

interface ControlsProps {
  settings: KaleidoscopeSettings;
  onChange: Dispatch<SetStateAction<KaleidoscopeSettings>>;
}

const twoPlaces = (value: number) => value.toFixed(2);

/** The kaleidoscope's settings, in the Rail. */
export function Controls({ settings, onChange }: ControlsProps) {
  const set =
    <K extends keyof KaleidoscopeSettings>(key: K) =>
    (value: KaleidoscopeSettings[K]) =>
      onChange((previous) => ({ ...previous, [key]: value }));

  return (
    <SketchControls>
      <ControlGroup title="tiling">
        <SliderField
          label="symmetry"
          value={settings.layerCount}
          onChange={set("layerCount")}
          min={LAYERS.min}
          max={LAYERS.max}
        />
        <SliderField
          label="deflation"
          value={settings.deflation}
          onChange={set("deflation")}
          min={DEFLATION.min}
          max={DEFLATION.max}
        />
        <SliderField
          label="speed"
          value={settings.rotationSpeed}
          onChange={set("rotationSpeed")}
          min={0}
          max={0.4}
          step={0.005}
          format={(value) => value.toFixed(3)}
        />
      </ControlGroup>
      <ControlGroup title="colour">
        <SliderField
          label="hue"
          value={settings.baseHue}
          onChange={set("baseHue")}
          min={0}
          max={1}
          step={0.005}
          format={(value) => `${Math.round(value * 360)}°`}
        />
        <SliderField
          label="spread"
          value={settings.hueSpread}
          onChange={set("hueSpread")}
          min={0}
          max={1.5}
          step={0.01}
          format={twoPlaces}
        />
        <SliderField
          label="saturation"
          value={settings.saturation}
          onChange={set("saturation")}
          min={0}
          max={1}
          step={0.01}
          format={twoPlaces}
        />
        <SliderField
          label="lightness"
          value={settings.lightness}
          onChange={set("lightness")}
          min={0.1}
          max={0.9}
          step={0.01}
          format={twoPlaces}
        />
      </ControlGroup>
      <ControlGroup>
        <Hint>click: pulse ripple</Hint>
      </ControlGroup>
    </SketchControls>
  );
}
