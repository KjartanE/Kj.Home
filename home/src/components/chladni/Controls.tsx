"use client";

import { usePaper } from "@/components/shell/contract";
import { ColorField } from "@/components/ui/color-field";
import { ControlGroup, Hint } from "@/components/ui/controls";
import { SliderField } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { onPaper } from "@/lib/paper";
import { LINE, MODE, type PlateSettings } from "./Plate";

interface ControlsProps {
  settings: PlateSettings;
  onChange: (change: Partial<PlateSettings>) => void;
}

const oneDecimal = (value: number) => value.toFixed(1);

/** The plate's modes and amplitudes, then the ink its nodal lines are drawn in. */
export function Controls({ settings, onChange }: ControlsProps) {
  const paper = usePaper();
  return (
    <>
      <ControlGroup title="plate">
        <SliderField label="n" value={settings.n} {...MODE} onChange={(n) => onChange({ n })} />
        <SliderField label="m" value={settings.m} {...MODE} onChange={(m) => onChange({ m })} />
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
        {/* What the four letters are, on a plate π wide: lines are inked where it doesn't move. Written without π,
            which the Rail's font doesn't have. */}
        <Hint>
          a·sin(nx)·sin(my)
          <br />+ b·sin(mx)·sin(ny) = 0
        </Hint>
      </ControlGroup>
      <ControlGroup title="ink">
        <ColorField label="line" value={onPaper(settings.line, LINE, paper)} onChange={(line) => onChange({ line })} />
        <Switch checked={settings.grid} onCheckedChange={(grid) => onChange({ grid })}>
          grid
        </Switch>
      </ControlGroup>
    </>
  );
}
