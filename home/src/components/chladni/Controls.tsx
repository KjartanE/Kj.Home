"use client";

import { usePaper } from "@/components/shell/contract";
import { ColorField } from "@/components/ui/color-field";
import { ControlGroup, Hint } from "@/components/ui/controls";
import { SelectField } from "@/components/ui/select";
import { SliderField } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { onPaper } from "@/lib/paper";
import { FILL_ONE, FILL_TWO, LINE, LOOKS, MODE, type PlateSettings } from "./Plate";

interface ControlsProps {
  settings: PlateSettings;
  onChange: (change: Partial<PlateSettings>) => void;
}

const oneDecimal = (value: number) => value.toFixed(1);
const twoDecimals = (value: number) => value.toFixed(2);

/** The plate's modes and amplitudes, then how it is drawn: its nodal lines in ink, or its two sides in colour. */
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
        <SelectField label="look" value={settings.look} options={LOOKS} onChange={(look) => onChange({ look })} />
        {settings.look === "lines" ? (
          <ColorField
            label="line"
            value={onPaper(settings.line, LINE, paper)}
            onChange={(line) => onChange({ line })}
          />
        ) : (
          <>
            <ColorField
              label="colour 1"
              value={onPaper(settings.fillOne, FILL_ONE, paper)}
              onChange={(fillOne) => onChange({ fillOne })}
            />
            <SliderField
              label="opacity 1"
              value={settings.opacityOne}
              min={0}
              max={1}
              step={0.01}
              format={twoDecimals}
              onChange={(opacityOne) => onChange({ opacityOne })}
            />
            <ColorField
              label="colour 2"
              value={onPaper(settings.fillTwo, FILL_TWO, paper)}
              onChange={(fillTwo) => onChange({ fillTwo })}
            />
            <SliderField
              label="opacity 2"
              value={settings.opacityTwo}
              min={0}
              max={1}
              step={0.01}
              format={twoDecimals}
              onChange={(opacityTwo) => onChange({ opacityTwo })}
            />
            <Hint>each side of the vibration in its own colour</Hint>
          </>
        )}
        <Switch checked={settings.grid} onCheckedChange={(grid) => onChange({ grid })}>
          grid
        </Switch>
      </ControlGroup>
    </>
  );
}
