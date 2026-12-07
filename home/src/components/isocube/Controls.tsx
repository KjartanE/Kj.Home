"use client";

import type { Dispatch, SetStateAction } from "react";
import { Action, Actions } from "@/components/ui/action";
import { ControlGroup, Hint, Readout } from "@/components/ui/controls";
import { SliderField } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { formatNumber, readNumber } from "@/lib/format";
import { SPEED, type IsocubeSettings } from "./settings";

interface ControlsProps {
  settings: IsocubeSettings;
  onChange: Dispatch<SetStateAction<IsocubeSettings>>;
  started: boolean;
  length: number;
  eaten: number;
  onStartOver: () => void;
  onCentre: () => void;
  /** Swing the arena a quarter turn: left takes the near side to the left, as q does. */
  onTurn: (quarters: 1 | -1) => void;
}

/** The snake, then the arena it runs in. */
export function Controls({ settings, onChange, started, length, eaten, onStartOver, onCentre, onTurn }: ControlsProps) {
  const set =
    <K extends keyof IsocubeSettings>(key: K) =>
    (value: IsocubeSettings[K]) =>
      onChange((previous) => ({ ...previous, [key]: value }));

  return (
    <>
      <ControlGroup title="snake">
        <Readout label="length">{length}</Readout>
        <Readout label="apples">{eaten}</Readout>
        <SliderField
          label="speed"
          value={settings.speed}
          onChange={set("speed")}
          {...SPEED}
          format={(value) => `${formatNumber(value)}/s`}
          parse={readNumber}
        />
        <Actions>
          <Action onClick={onStartOver} disabled={!started}>
            start over
          </Action>
        </Actions>
        {!started && <Hint>steer to start</Hint>}
        <Hint className="hidden pointer-coarse:block">swipe the way to go</Hint>
        <Hint>keys: w up · s down · a left · d right · or the arrows · space play/pause</Hint>
      </ControlGroup>
      <ControlGroup title="arena">
        <div>
          <Switch checked={settings.grid} onCheckedChange={set("grid")}>
            grid
          </Switch>
        </div>
        <div>
          <Switch checked={settings.plumb} onCheckedChange={set("plumb")}>
            plumb lines
          </Switch>
        </div>
        <Actions>
          <Action onClick={() => onTurn(1)}>turn left</Action>
          <Action onClick={() => onTurn(-1)}>turn right</Action>
          <Action onClick={onCentre}>centre</Action>
        </Actions>
        <Hint className="pointer-coarse:hidden">drag to pan · shift-drag to turn · scroll to zoom</Hint>
        <Hint className="hidden pointer-coarse:block">two-finger drag to pan · pinch to zoom · twist to turn</Hint>
        <Hint>keys: q · e turn · home centre</Hint>
      </ControlGroup>
    </>
  );
}
