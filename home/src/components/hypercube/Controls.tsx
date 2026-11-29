"use client";

import type { Dispatch, SetStateAction } from "react";
import { ListenRow, SourceControls } from "@/components/audio/listen";
import { usePaper } from "@/components/shell/contract";
import { Action, Actions } from "@/components/ui/action";
import { ColorField } from "@/components/ui/color-field";
import { ControlGroup, Hint, Readout } from "@/components/ui/controls";
import { SliderField } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import type { AudioInput, AudioInputState } from "@/lib/audio";
import { formatNumber, readNumber } from "@/lib/format";
import { onPaper } from "@/lib/paper";
import { LINE, SIZE, SPEED, type HypercubeSettings } from "./settings";

interface ControlsProps {
  settings: HypercubeSettings;
  onChange: Dispatch<SetStateAction<HypercubeSettings>>;
  audio: AudioInput;
  input: AudioInputState;
  /** The note heard, in hertz, while listening; null when nothing is loud enough to be one. */
  note: number | null;
  onHome: () => void;
  onSquare: () => void;
}

/** How it turns, what it listens to, then how it is drawn. */
export function Controls({ settings, onChange, audio, input, note, onHome, onSquare }: ControlsProps) {
  const paper = usePaper();
  const set =
    <K extends keyof HypercubeSettings>(key: K) =>
    (value: HypercubeSettings[K]) =>
      onChange((previous) => ({ ...previous, [key]: value }));

  return (
    <>
      <ControlGroup title="turn">
        <div>
          <Switch checked={settings.turn} onCheckedChange={set("turn")}>
            turn on its own
          </Switch>
        </div>
        <SliderField
          label="speed"
          value={settings.speed}
          onChange={set("speed")}
          {...SPEED}
          format={(value) => `${formatNumber(value, 1)}×`}
          parse={readNumber}
        />
        <Actions>
          <Action onClick={onHome}>home</Action>
          <Action onClick={onSquare}>square up</Action>
        </Actions>
        <Hint>drag to turn</Hint>
        <Hint>keys: 1–6 turn a plane · shift back · a turn · home · 0 square up</Hint>
      </ControlGroup>
      <ControlGroup title="sound">
        <ListenRow audio={audio} input={input} />
        {input.phase === "live" && <Readout label="note">{note === null ? "none" : `${Math.round(note)} Hz`}</Readout>}
        <Hint>each band of the sound turns its own plane</Hint>
        <Hint>bass xy · low mid xz · mid xw · high mid yz · treble yw · high zw</Hint>
      </ControlGroup>
      <SourceControls audio={audio} input={input} />
      <ControlGroup title="drawing">
        <SliderField
          label="size"
          value={settings.size}
          onChange={set("size")}
          {...SIZE}
          format={(value) => `${formatNumber(value, 2)}×`}
          parse={readNumber}
        />
        <ColorField label="line" value={onPaper(settings.line, LINE, paper)} onChange={set("line")} />
        <div>
          <Switch checked={settings.grid} onCheckedChange={set("grid")}>
            grid
          </Switch>
        </div>
      </ControlGroup>
    </>
  );
}
