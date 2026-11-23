"use client";

import { ColorField } from "@/components/ui/color-field";
import { ControlGroup } from "@/components/ui/controls";
import { SliderField } from "@/components/ui/slider";
import type { PlateSettings } from "./Plate";

interface ControlsProps {
  settings: PlateSettings;
  onChange: (change: Partial<PlateSettings>) => void;
}

const oneDecimal = (value: number) => value.toFixed(1);
const twoDecimals = (value: number) => value.toFixed(2);

/** The plate's modes and amplitudes, then the ink for each side of the vibration. */
export function Controls({ settings, onChange }: ControlsProps) {
  return (
    <>
      <ControlGroup title="plate">
        <SliderField label="n" value={settings.n} min={0} max={100} onChange={(n) => onChange({ n })} />
        <SliderField label="m" value={settings.m} min={0} max={100} onChange={(m) => onChange({ m })} />
        <SliderField
          label="a"
          value={settings.a}
          min={-100}
          max={100}
          step={0.1}
          format={oneDecimal}
          onChange={(a) => onChange({ a })}
        />
        <SliderField
          label="b"
          value={settings.b}
          min={-100}
          max={100}
          step={0.1}
          format={oneDecimal}
          onChange={(b) => onChange({ b })}
        />
      </ControlGroup>
      <ControlGroup title="ink">
        <ColorField label="colour 1" value={settings.colourOne} onChange={(colourOne) => onChange({ colourOne })} />
        <SliderField
          label="opacity 1"
          value={settings.opacityOne}
          min={0}
          max={1}
          step={0.01}
          format={twoDecimals}
          onChange={(opacityOne) => onChange({ opacityOne })}
        />
        <ColorField label="colour 2" value={settings.colourTwo} onChange={(colourTwo) => onChange({ colourTwo })} />
        <SliderField
          label="opacity 2"
          value={settings.opacityTwo}
          min={0}
          max={1}
          step={0.01}
          format={twoDecimals}
          onChange={(opacityTwo) => onChange({ opacityTwo })}
        />
      </ControlGroup>
    </>
  );
}
