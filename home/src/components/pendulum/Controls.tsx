"use client";

import type { Dispatch, SetStateAction } from "react";
import { SketchControls } from "@/components/shell/contract";
import { ColorField } from "@/components/ui/color-field";
import { ControlGroup, Hint } from "@/components/ui/controls";
import { SliderField } from "@/components/ui/slider";
import { DAMPING, FADE_TIME, GRAVITY, TRAIL_LENGTH, type PendulumSettings } from "./settings";

interface ControlsProps {
  settings: PendulumSettings;
  onChange: Dispatch<SetStateAction<PendulumSettings>>;
}

/** The pendulum's settings, in the Rail. */
export function Controls({ settings, onChange }: ControlsProps) {
  const set =
    <K extends keyof PendulumSettings>(key: K) =>
    (value: PendulumSettings[K]) =>
      onChange((previous) => ({ ...previous, [key]: value }));

  return (
    <SketchControls>
      <ControlGroup title="physics">
        <SliderField
          label="gravity"
          value={settings.gravity}
          onChange={set("gravity")}
          min={GRAVITY.min}
          max={GRAVITY.max}
          step={10}
        />
        <SliderField
          label="damping"
          value={settings.damping}
          onChange={set("damping")}
          min={DAMPING.min}
          max={DAMPING.max}
          step={0.001}
          format={(value) => value.toFixed(3)}
        />
      </ControlGroup>
      <ControlGroup title="trails">
        <SliderField
          label="length"
          value={settings.trailLength}
          onChange={set("trailLength")}
          min={TRAIL_LENGTH.min}
          max={TRAIL_LENGTH.max}
          step={10}
        />
        <SliderField
          label="fade"
          value={settings.fadeTime}
          onChange={set("fadeTime")}
          min={FADE_TIME.min}
          max={FADE_TIME.max}
          step={0.1}
          format={(value) => `${value.toFixed(1)}s`}
        />
      </ControlGroup>
      <ControlGroup title="colours">
        <ColorField label="elbow" value={settings.elbowColor} onChange={set("elbowColor")} />
        <ColorField label="bob" value={settings.bobColor} onChange={set("bobColor")} />
      </ControlGroup>
      <ControlGroup>
        <Hint>drag: hold · release: swing</Hint>
      </ControlGroup>
    </SketchControls>
  );
}
