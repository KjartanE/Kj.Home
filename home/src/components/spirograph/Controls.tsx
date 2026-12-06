"use client";

import { useId, useMemo } from "react";
import { usePaper } from "@/components/shell/contract";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Action, Actions } from "@/components/ui/action";
import { ColorField } from "@/components/ui/color-field";
import { Field, Hint, Readout } from "@/components/ui/controls";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SliderField } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { onPaper } from "@/lib/paper";
import { ArmsTable, Harmonics } from "./ArmsTable";
import { CatalogueControls, type Catalogue } from "./CatalogueControls";
import { formatDegrees, formatNumber, readNumber, toRadians } from "@/lib/format";
import { downloadGCode, estimatePlot } from "./gcode";
import {
  BACKGROUND,
  LINE_COLOR,
  LOOP_MODES,
  MOTIONS,
  PARAM_RANGES,
  type LoopMode,
  type Motion,
  type NumericParam,
  type SpirographParams
} from "./types";

type SetParam = <K extends keyof SpirographParams>(key: K, value: SpirographParams[K]) => void;

/** What the Stage shows: the drawing, or one of the sheets. */
export type View = "pattern" | "variations" | "catalogue";

interface ControlsProps {
  params: SpirographParams;
  set: SetParam;
  say: (message: string | null) => void;
  view: View;
  /** Shows a sheet, or goes back to the drawing if it is showing. */
  onToggleView: (view: Exclude<View, "pattern">) => void;
  /** Other knobs in the variations. */
  onMore: () => void;
  onRandom: () => void;
  /** Draws the pattern once with the pen. */
  onDraw: () => void;
  /** Starts the motion again from the beginning. */
  onRestart: () => void;
  catalogue: Catalogue;
  /** Opens a catalogue entry. */
  onOpen: (index: number) => void;
}

const MOTION_LABELS: Record<Motion, string> = {
  still: "still",
  draw: "draw",
  phase: "animate phase",
  offset: "animate offset",
  scale: "animate scale",
  all: "animate all"
};

const LOOP_LABELS: Record<LoopMode, string> = { Once: "once", Loop: "loop", "Ping-Pong": "ping-pong" };

/** How a value prints in its 6-character column, and how a typed one reads back. */
interface Unit {
  format: (value: number) => string;
  parse: (text: string) => number | null;
}

const plain = (digits = 0, suffix = ""): Unit => ({
  format: (value) => `${formatNumber(value, digits)}${suffix}`,
  parse: readNumber
});

/** A share shown as a percentage: 0.3 is `30%`, and typing 30 means 30%. */
const percent = (digits = 0): Unit => ({
  format: (value) => `${formatNumber(value * 100, digits)}%`,
  parse: (text) => {
    const typed = readNumber(text);
    return typed === null ? null : typed / 100;
  }
});

/** Radians shown and typed in whole degrees. */
const DEGREES: Unit = {
  format: formatDegrees,
  parse: (text) => {
    const typed = readNumber(text);
    return typed === null ? null : toRadians(typed);
  }
};

/** A duration in seconds, or a length in minutes and seconds. */
function formatTime(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)} s`;
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

function formatLength(mm: number): string {
  return mm < 1000 ? `${Math.round(mm)} mm` : `${formatNumber(mm / 1000, 1)} m`;
}

/** The Spirograph's Controls in the Rail: the arms first, then the catalogue, the plotter, and the rest. */
export function Controls({
  params,
  set,
  say,
  view,
  onToggleView,
  onMore,
  onRandom,
  onDraw,
  onRestart,
  catalogue,
  onOpen
}: ControlsProps) {
  const motionId = useId();
  const loopId = useId();
  const paper = usePaper();
  const still = params.motion === "still";
  const sweeps = (drift: "phase" | "offset" | "scale") => params.motion === drift || params.motion === "all";

  const slider = (name: NumericParam, label: string, unit: Unit, disabled = false) => (
    <SliderField
      label={label}
      value={params[name]}
      onChange={(value) => set(name, value)}
      {...PARAM_RANGES[name]}
      format={unit.format}
      parse={unit.parse}
      disabled={disabled}
    />
  );

  const range = (label: string, from: NumericParam, to: NumericParam, unit: Unit) => (
    <>
      <p className="text-ink-soft">{label}</p>
      {slider(from, "from", unit)}
      {slider(to, "to", unit)}
    </>
  );

  const plot = useMemo(() => estimatePlot(params), [params]);

  const exportGCode = () => {
    const result = downloadGCode(params);
    say(result.pointsExported > 0 ? `saved ${result.pointsExported} points as g-code` : "nothing to export");
  };

  return (
    <Accordion type="multiple" defaultValue={["arms", "catalogue"]}>
      <AccordionItem value="arms">
        <AccordionTrigger>arms</AccordionTrigger>
        <AccordionContent>
          <ArmsTable params={params} set={set} />
          <Harmonics params={params} set={set} />
          <Actions className="mt-6">
            <Action aria-pressed={view === "variations"} onClick={() => onToggleView("variations")}>
              variations
            </Action>
            {view === "variations" && <Action onClick={onMore}>more</Action>}
            <Action onClick={onRandom}>random</Action>
          </Actions>
          <Hint className="pointer-coarse:hidden">drag a number to sweep · click to type · ↑ ↓ ±1 · shift ×10</Hint>
          <Hint className="hidden pointer-coarse:block">drag a number sideways to sweep · tap to type</Hint>
          <Hint>keys: v variations · m more · r random · d draw · esc back</Hint>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="drift">
        <AccordionTrigger>drift</AccordionTrigger>
        <AccordionContent>
          <Hint>added each rotation</Hint>
          {slider("radialOffset", "radial", plain(1))}
          {slider("phaseOffset", "phase", plain(1, "°"))}
          {slider("scaleOffset", "scale", percent(2))}
          {slider("rotations", "rotations", plain())}
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="catalogue">
        <AccordionTrigger>catalogue</AccordionTrigger>
        <AccordionContent>
          <CatalogueControls
            catalogue={catalogue}
            onOpen={onOpen}
            params={params}
            showingAll={view === "catalogue"}
            onShowAll={() => onToggleView("catalogue")}
            say={say}
          />
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="plotter">
        <AccordionTrigger>plotter</AccordionTrigger>
        <AccordionContent>
          <Readout label="drawing">
            {formatNumber(plot.widthMm)} × {formatNumber(plot.heightMm)} mm
          </Readout>
          <Readout label="pen travel">{formatLength(plot.lengthMm)}</Readout>
          <Readout label="plot time">{formatTime(plot.seconds)}</Readout>
          {slider("gcodeWidth", "bed width", plain())}
          {slider("gcodeHeight", "bed height", plain())}
          {slider("gcodeMargin", "margin", plain())}
          {slider("gcodeFeedRate", "feed rate", plain())}
          {slider("gcodeTravelSpeed", "travel", plain())}
          {slider("gcodePenUpZ", "pen up z", plain(1))}
          {slider("gcodePenDownZ", "pen down z", plain(1))}
          <Hint>sizes in mm · rates in mm/min</Hint>
          <Actions>
            <Action onClick={exportGCode}>save g-code</Action>
          </Actions>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="visual">
        <AccordionTrigger>visual</AccordionTrigger>
        <AccordionContent>
          {slider("lineWidth", "line width", plain(1))}
          <ColorField
            label="line colour"
            value={onPaper(params.lineColor, LINE_COLOR, paper)}
            onChange={(value) => set("lineColor", value)}
          />
          <div>
            <Switch checked={params.grid} onCheckedChange={(on) => set("grid", on)}>
              grid
            </Switch>
          </div>
          <ColorField
            label="background"
            value={onPaper(params.bgColor, BACKGROUND, paper)}
            onChange={(value) => set("bgColor", value)}
            disabled={params.grid}
          />
          <div>
            <Switch checked={params.gradientLine} onCheckedChange={(on) => set("gradientLine", on)}>
              gradient line
            </Switch>
          </div>
          <div>
            <Switch checked={params.glowEffect} onCheckedChange={(on) => set("glowEffect", on)}>
              glow
            </Switch>
          </div>
          <div>
            <Switch checked={params.showMechanism} onCheckedChange={(on) => set("showMechanism", on)}>
              mechanism
            </Switch>
          </div>
          {slider("mechanismAlpha", "opacity", plain(2), !params.showMechanism)}
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="motion">
        <AccordionTrigger>motion</AccordionTrigger>
        <AccordionContent>
          <Field label="mode" htmlFor={motionId}>
            <Select value={params.motion} onValueChange={(value) => set("motion", value as Motion)}>
              <SelectTrigger id={motionId}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MOTIONS.map((option) => (
                  <SelectItem key={option} value={option}>
                    {MOTION_LABELS[option]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="loop" htmlFor={loopId}>
            <Select
              value={params.animLoopMode}
              onValueChange={(value) => set("animLoopMode", value as LoopMode)}
              disabled={still}>
              <SelectTrigger id={loopId}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LOOP_MODES.map((option) => (
                  <SelectItem key={option} value={option}>
                    {LOOP_LABELS[option]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          {slider("duration", "duration", plain(0, "s"))}
          {slider("holdAtEnd", "hold", percent(), still)}
          {sweeps("phase") && range("phase", "animPhaseFrom", "animPhaseTo", DEGREES)}
          {sweeps("offset") && range("offset", "animOffsetFrom", "animOffsetTo", plain(1))}
          {sweeps("scale") && range("scale", "animScaleFrom", "animScaleTo", percent(2))}
          <Actions>
            <Action onClick={onDraw} title="draw the pattern once with the pen">
              draw
            </Action>
            <Action onClick={onRestart} disabled={still} title="start the motion again from the beginning">
              restart
            </Action>
          </Actions>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}
