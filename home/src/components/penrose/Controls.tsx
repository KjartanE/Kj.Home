"use client";

import type { Dispatch, SetStateAction } from "react";
import { usePaper } from "@/components/shell/contract";
import { Action, Actions } from "@/components/ui/action";
import { ColorField } from "@/components/ui/color-field";
import { ControlGroup, Field, Hint, Readout } from "@/components/ui/controls";
import { SliderField } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { formatNumber } from "@/lib/format";
import { onPaper } from "@/lib/paper";
import { otherWay, type BrushMode } from "./lib/brush";
import type { Progress } from "./PenroseDrawing";
import type { PlaneStats } from "./Plane";
import { ITERATIONS, LINE, SPEEDS, speedStep, type PenroseSettings } from "./settings";

interface ControlsProps {
  settings: PenroseSettings;
  onChange: Dispatch<SetStateAction<PenroseSettings>>;
  progress: Progress;
  /** The patch couldn't be drawn here (no WebGL): only the plane can be. */
  patchFailed: boolean;
  /** What the plane shows, once it has drawn. */
  stats: PlaneStats | null;
  onRedraw: () => void;
  onFinish: () => void;
  brush: BrushMode;
  onBrush: (mode: BrushMode) => void;
  onSaveSvg: () => void;
}

const BRUSH_MODES: readonly BrushMode[] = ["finer", "coarser"];

/** A zoom as the Rail prints it: `1×`, `2.4×`, `1.2e3×`. */
function formatZoom(zoom: number): string {
  if (zoom >= 1000 || zoom < 0.01) {
    const [mantissa, exponent] = zoom.toExponential(1).split("e");
    return `${mantissa}e${Number(exponent)}×`;
  }
  return `${formatNumber(zoom, zoom < 10 ? 2 : 1)}×`;
}

/** The pen and the hand on the patch, then the tiling they draw; on the plane, only the tiling. */
export function Controls({
  settings,
  onChange,
  progress,
  patchFailed,
  stats,
  onRedraw,
  onFinish,
  brush,
  onBrush,
  onSaveSvg
}: ControlsProps) {
  const paper = usePaper();
  const set =
    <K extends keyof PenroseSettings>(key: K) =>
    (value: PenroseSettings[K]) =>
      onChange((previous) => ({ ...previous, [key]: value }));
  const patch = !settings.plane && !patchFailed;

  return (
    <>
      {patch && (
        <ControlGroup title="pen">
          <Readout label="generation">
            {progress.generation} / {settings.iterations}
          </Readout>
          <Readout label="progress">{progress.percent}%</Readout>
          <SliderField
            label="speed"
            value={speedStep(settings.speed)}
            min={0}
            max={SPEEDS.length - 1}
            format={(step) => `${SPEEDS[step]}×`}
            onChange={(step) => set("speed")(SPEEDS[step])}
          />
          <Actions>
            {/* The hand's work goes with the sheet: the pen starts again on a blank one. */}
            <Action onClick={onRedraw} title="draw it again from a blank sheet">
              redraw
            </Action>
            <Action onClick={onFinish} disabled={progress.percent === 100}>
              finish
            </Action>
          </Actions>
        </ControlGroup>
      )}
      {/* A legend: what each way of dragging does. The toggle picks the plain drag's way; shift takes the other. */}
      {patch && (
        <ControlGroup title="hand">
          <Field label="drag">
            <Actions>
              {BRUSH_MODES.map((mode) => (
                <Action key={mode} aria-pressed={brush === mode} onClick={() => onBrush(mode)}>
                  {mode}
                </Action>
              ))}
            </Actions>
          </Field>
          <Field label="shift-drag">
            <span className="text-ink-soft">{otherWay(brush)}</span>
          </Field>
          {settings.iterations >= ITERATIONS.max && (
            <Hint>at {ITERATIONS.max} iterations, finer only undoes coarser</Hint>
          )}
        </ControlGroup>
      )}
      <ControlGroup title="tiling">
        <div>
          <Switch checked={settings.plane} onCheckedChange={set("plane")}>
            infinite plane
          </Switch>
        </div>
        {settings.plane ? (
          <>
            <Readout label="zoom">{stats ? formatZoom(stats.zoom) : "…"}</Readout>
            <Readout label="rhombs">{stats ? Math.round(stats.thick + stats.thin).toLocaleString("en") : "…"}</Readout>
            <Readout label="thick:thin">
              {stats && stats.thin > 0 ? formatNumber(stats.thick / stats.thin, 3) : "…"}
            </Readout>
          </>
        ) : (
          <SliderField
            label="iterations"
            value={settings.iterations}
            onChange={set("iterations")}
            min={ITERATIONS.min}
            max={ITERATIONS.max}
          />
        )}
        <ColorField label="line" value={onPaper(settings.line, LINE, paper)} onChange={set("line")} />
        <div>
          <Switch checked={settings.grid} onCheckedChange={set("grid")}>
            grid
          </Switch>
        </div>
        <div>
          <Switch checked={settings.hatch} onCheckedChange={set("hatch")}>
            hatch
          </Switch>
        </div>
        <Actions>
          <Action onClick={onSaveSvg} disabled={!settings.plane && patchFailed}>
            save svg
          </Action>
        </Actions>
        {settings.plane ? (
          <>
            <Hint>drag to pan · scroll to zoom</Hint>
            <Hint>keys: home centre</Hint>
          </>
        ) : (
          <Hint>keys: ← → iterations</Hint>
        )}
      </ControlGroup>
    </>
  );
}
