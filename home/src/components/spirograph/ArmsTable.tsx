"use client";

import { Action } from "@/components/ui/action";
import { Readout } from "@/components/ui/controls";
import { NumberField } from "@/components/ui/number-field";
import { Switch } from "@/components/ui/switch";
import { formatNumber, readNumber, toDegrees, toRadians } from "@/lib/format";
import { closedRotations, closingRotations, formatRotations, formatSymmetry, symmetry } from "./harmonics";
import { ARM_KEYS, PARAM_RANGES, type SpirographParams } from "./types";

type SetParam = <K extends keyof SpirographParams>(key: K, value: SpirographParams[K]) => void;

/**
 * The label column, two squares of gap included, then radius, speed and phase, each 6 characters (two heavy squares),
 * so every number ends on a heavy rule.
 */
const ROW = "grid grid-cols-[calc(10ch+1rem)_6ch_6ch_6ch]";

const degrees = (value: number) => `${formatNumber(value)}°`;

/**
 * The arms as a table, one row each: their radius, speed and phase read down the columns, so the ratios the
 * pattern hangs on read at a glance. Every number is set exactly: typed, stepped with ↑ ↓, or dragged sideways.
 */
export function ArmsTable({ params, set }: { params: SpirographParams; set: SetParam }) {
  return (
    <div role="group" aria-label="arms">
      <div className={ROW} aria-hidden="true">
        <span />
        <span className="text-right text-ink-soft">radius</span>
        <span className="text-right text-ink-soft">speed</span>
        <span className="text-right text-ink-soft">phase</span>
      </div>
      {ARM_KEYS.map((keys, index) => {
        const arm = index + 1;
        const on = keys.enabled ? params[keys.enabled] : true;
        return (
          <div key={arm} className={ROW}>
            {keys.enabled ? (
              <div>
                <Switch checked={on} onCheckedChange={(checked) => set(keys.enabled, checked)}>
                  arm {arm}
                </Switch>
              </div>
            ) : (
              <span>arm {arm}</span>
            )}
            <NumberField
              aria-label={`arm ${arm} radius`}
              value={params[keys.radius]}
              onChange={(value) => set(keys.radius, value)}
              {...PARAM_RANGES[keys.radius]}
              format={formatNumber}
              parse={readNumber}
              dragPixels={2}
              disabled={!on}
            />
            <NumberField
              aria-label={`arm ${arm} speed`}
              value={params[keys.speed]}
              onChange={(value) => set(keys.speed, value)}
              {...PARAM_RANGES[keys.speed]}
              format={formatNumber}
              parse={readNumber}
              dragPixels={8}
              disabled={!on}
            />
            <NumberField
              aria-label={`arm ${arm} phase in degrees`}
              value={toDegrees(params[keys.phase])}
              onChange={(value) => set(keys.phase, toRadians(value))}
              min={-360}
              max={360}
              format={degrees}
              parse={readNumber}
              dragPixels={2}
              disabled={!on}
            />
          </div>
        );
      })}
    </div>
  );
}

/**
 * What the speeds make of the curve: its symmetry, and the rotations it takes to close, with `set` to draw
 * exactly that many when rotations is anything else.
 */
export function Harmonics({ params, set }: { params: SpirographParams; set: SetParam }) {
  const closes = closingRotations(params);
  const whole = closedRotations(params);
  const offer = whole !== null && whole !== params.rotations && whole <= PARAM_RANGES.rotations.max;
  return (
    <>
      <Readout label="symmetry">{formatSymmetry(symmetry(params))}</Readout>
      <Readout label="closes">
        {closes === null ? "never" : formatRotations(closes)}
        {offer && (
          <>
            <span aria-hidden="true" className="px-[1ch] text-ink-soft">
              ·
            </span>
            <Action onClick={() => set("rotations", whole)} title={`set rotations to ${whole}`}>
              set
            </Action>
          </>
        )}
      </Readout>
    </>
  );
}
