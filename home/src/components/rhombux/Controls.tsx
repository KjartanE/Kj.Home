"use client";

import type { Dispatch, SetStateAction } from "react";
import { Action, Actions } from "@/components/ui/action";
import { ControlGroup, Field, Hint, Readout } from "@/components/ui/controls";
import { NumberField } from "@/components/ui/number-field";
import { SelectField } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { formatNumber, readNumber } from "@/lib/format";
import { LOOK_NAMES } from "./draw";
import type { Rules } from "./fill";
import { GAME_NAMES, LEVELS, type Progress } from "./games";
import type { RhombuxSettings } from "./settings";

/** What each game asks, under its name. */
const AIMS = {
  roll: "a footprint wherever it comes to rest",
  goal: "onto the goal, sitting as its phantom does",
  block: "stand the block on its end on the goal",
  fill: "cover every triangle, then end on the goal"
} as const;

/** How Fill ended, as rhombux grades it. */
const ENDINGS = { perfect: "perfect", full: "all, some over", partial: "tiles left" } as const;

/** What each of Fill's rules asks, as a legend under its name. */
const RULE_NOTES: Record<Rules, string> = {
  plain: "every tile once is a perfect clear",
  twice: "a tile with rings wants a visit for each ring",
  thrice: "two rings, two visits · three rings, three"
};

/** Whether a perfect clear can still be made, as the Controls say it. */
function perfectly(perfect: boolean | null): string {
  if (perfect === null) return "can't tell";
  return perfect ? "still possible" : "not from here";
}

interface ControlsProps {
  settings: RhombuxSettings;
  onChange: Dispatch<SetStateAction<RhombuxSettings>>;
  progress: Progress;
  /** Fill: whether a perfect clear can still be made (null: too many ways to tell); undefined elsewhere. */
  perfect?: boolean | null;
  canUndo: boolean;
  onUndo: () => void;
  onStartOver: () => void;
  onLevel: (level: number) => void;
  onClear: () => void;
  onHint: () => void;
  onCentre: () => void;
}

/** The game and how it stands, then the look, then the view. */
export function Controls({
  settings,
  onChange,
  progress,
  perfect,
  canUndo,
  onUndo,
  onStartOver,
  onLevel,
  onClear,
  onHint,
  onCentre
}: ControlsProps) {
  const set =
    <K extends keyof RhombuxSettings>(key: K) =>
    (value: RhombuxSettings[K]) =>
      onChange((previous) => ({ ...previous, [key]: value }));

  return (
    <>
      <ControlGroup title="game">
        <SelectField label="game" wide value={settings.game} options={GAME_NAMES} onChange={set("game")} />
        <Hint>{AIMS[settings.game]}</Hint>
        {progress.name === "roll" ? (
          <>
            <Readout label="footprints">{progress.footprints}</Readout>
            <Actions>
              <Action onClick={onClear}>clear</Action>
              <Action onClick={onStartOver}>start over</Action>
            </Actions>
            <Hint>keys: arrows roll · or w a s d · c clear · r start over</Hint>
          </>
        ) : (
          <>
            <Field label="level">
              <NumberField
                aria-label="level"
                value={progress.seed}
                onChange={onLevel}
                min={LEVELS.min}
                max={LEVELS.max}
                format={(value) => formatNumber(value)}
                parse={readNumber}
              />
            </Field>
            {progress.name === "fill" ? (
              <>
                <Readout label="rules">{progress.rules}</Readout>
                <Hint>{RULE_NOTES[progress.rules]}</Hint>
                <Readout label="covered">{`${progress.covered} of ${progress.tiles}`}</Readout>
                <Readout label="moves">
                  {progress.done ? `${progress.moves} · ${ENDINGS[progress.done]}` : progress.moves}
                </Readout>
                {perfect !== undefined && !progress.done && <Readout label="perfect">{perfectly(perfect)}</Readout>}
              </>
            ) : (
              <>
                <Readout label="moves">{progress.done ? `${progress.moves} · there` : progress.moves}</Readout>
                <Readout label="fewest">{progress.fewest}</Readout>
              </>
            )}
            <Actions>
              <Action onClick={onUndo} disabled={!canUndo}>
                undo
              </Action>
              <Action onClick={onStartOver}>start over</Action>
              <Action onClick={() => onLevel(progress.seed + 1)} disabled={progress.seed >= LEVELS.max}>
                next level
              </Action>
              {progress.name === "fill" && (
                <Action onClick={onHint} disabled={progress.done !== null || perfect !== true}>
                  hint
                </Action>
              )}
            </Actions>
            <Hint>
              {progress.name === "fill"
                ? "keys: arrows roll · or w a s d · u undo · r start over · n next level · h hint"
                : "keys: arrows roll · or w a s d · u undo · r start over · n next level"}
            </Hint>
          </>
        )}
      </ControlGroup>
      <ControlGroup title="look">
        <SelectField label="look" wide value={settings.look} options={LOOK_NAMES} onChange={set("look")} />
        <div>
          <Switch checked={settings.grid} onCheckedChange={set("grid")}>
            grid
          </Switch>
        </div>
      </ControlGroup>
      <ControlGroup title="view">
        <Actions>
          <Action onClick={onCentre}>centre</Action>
        </Actions>
        <Hint className="pointer-coarse:hidden">click to roll that way · drag to pan · scroll to zoom</Hint>
        <Hint className="hidden pointer-coarse:block">
          swipe or tap to roll · two-finger drag to pan · pinch to zoom
        </Hint>
        <Hint>keys: home centre</Hint>
      </ControlGroup>
    </>
  );
}
