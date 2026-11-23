"use client";

import { useId } from "react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Action, Actions } from "@/components/ui/action";
import { ColorField } from "@/components/ui/color-field";
import { Field, Hint } from "@/components/ui/controls";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SliderField } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { downloadGCode } from "./gcode";
import { PresetControls } from "./PresetControls";
import {
  ANIMATION_MODES,
  LOOP_MODES,
  PARAM_RANGES,
  type AnimationMode,
  type LoopMode,
  type NumericParam,
  type SpirographParams
} from "./types";

type SetParam = <K extends keyof SpirographParams>(key: K, value: SpirographParams[K]) => void;

interface ControlsProps {
  params: SpirographParams;
  set: SetParam;
  apply: (settings: Partial<SpirographParams>) => void;
  say: (message: string | null) => void;
}

const MODE_LABELS: Record<AnimationMode, string> = {
  Draw: "draw",
  Complete: "complete",
  "Animate Phase": "animate phase",
  "Animate Offset": "animate offset",
  "Animate Scale": "animate scale",
  "Animate All": "animate all"
};

const LOOP_LABELS: Record<LoopMode, string> = { Once: "once", Loop: "loop", "Ping-Pong": "ping-pong" };

const ARMS = [
  { arm: 1, radius: "arm1Radius", speed: "arm1Speed", phase: "arm1Phase", enabled: null },
  { arm: 2, radius: "arm2Radius", speed: "arm2Speed", phase: "arm2Phase", enabled: null },
  { arm: 3, radius: "arm3Radius", speed: "arm3Speed", phase: "arm3Phase", enabled: "arm3Enabled" },
  { arm: 4, radius: "arm4Radius", speed: "arm4Speed", phase: "arm4Phase", enabled: "arm4Enabled" }
] as const;

// Printed values fit the slider row's 6ch column.
type Format = (value: number) => string;
const decimals =
  (digits: number): Format =>
  (value) =>
    value.toFixed(digits);
const unit =
  (suffix: string, digits = 0): Format =>
  (value) =>
    `${value.toFixed(digits)}${suffix}`;
const percent: Format = (value) => `${Number((value * 100).toFixed(2))}%`;

/** The Spirograph's Controls in the Rail. */
export function Controls({ params, set, apply, say }: ControlsProps) {
  const modeId = useId();
  const loopId = useId();
  const mode = params.animationMode;
  const still = mode === "Complete";
  const animates = (what: "Phase" | "Offset" | "Scale") => mode === `Animate ${what}` || mode === "Animate All";

  const slider = (name: NumericParam, label: string, format: Format, disabled = false) => (
    <SliderField
      label={label}
      value={params[name]}
      onChange={(value) => set(name, value)}
      {...PARAM_RANGES[name]}
      format={format}
      disabled={disabled}
    />
  );

  const range = (label: string, from: NumericParam, to: NumericParam, format: Format) => (
    <>
      <p className="pt-1 text-ink-soft">{label}</p>
      {slider(from, "from", format)}
      {slider(to, "to", format)}
    </>
  );

  const exportGCode = () => {
    const result = downloadGCode(params);
    say(result.text ? `saved ${result.pointsExported} points as g-code` : "nothing to export");
  };

  return (
    <Accordion type="multiple" defaultValue={["presets", "animation", "arms"]}>
      <AccordionItem value="presets">
        <AccordionTrigger>presets</AccordionTrigger>
        <AccordionContent>
          <PresetControls params={params} apply={apply} say={say} />
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="animation">
        <AccordionTrigger>animation</AccordionTrigger>
        <AccordionContent>
          <Field label="mode" htmlFor={modeId}>
            <Select value={mode} onValueChange={(value) => set("animationMode", value as AnimationMode)}>
              <SelectTrigger id={modeId}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ANIMATION_MODES.map((option) => (
                  <SelectItem key={option} value={option}>
                    {MODE_LABELS[option]}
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
          {slider("duration", "duration", unit("s"), still)}
          {slider("holdAtEnd", "hold", percent, still)}
          {slider("rotations", "rotations", decimals(0))}
          {animates("Phase") && range("phase", "animPhaseFrom", "animPhaseTo", decimals(3))}
          {animates("Offset") && range("offset", "animOffsetFrom", "animOffsetTo", decimals(1))}
          {animates("Scale") && range("scale", "animScaleFrom", "animScaleTo", percent)}
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="arms">
        <AccordionTrigger>arms</AccordionTrigger>
        <AccordionContent>
          {ARMS.map(({ arm, radius, speed, phase, enabled }) => (
            <div key={arm} className="space-y-1.5 pb-1">
              {enabled ? (
                <div>
                  <Switch checked={params[enabled]} onCheckedChange={(on) => set(enabled, on)}>
                    arm {arm}
                  </Switch>
                </div>
              ) : (
                <p className="text-ink-soft">arm {arm}</p>
              )}
              {(!enabled || params[enabled]) && (
                <>
                  {slider(radius, "radius", decimals(0))}
                  {slider(speed, "speed", decimals(0))}
                  {slider(phase, "phase", decimals(2))}
                </>
              )}
            </div>
          ))}
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="drift">
        <AccordionTrigger>drift</AccordionTrigger>
        <AccordionContent>
          <Hint>added each rotation</Hint>
          {slider("radialOffset", "radial", decimals(1))}
          {slider("phaseOffset", "phase", unit("°", 1))}
          {slider("scaleOffset", "scale", percent)}
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="visual">
        <AccordionTrigger>visual</AccordionTrigger>
        <AccordionContent>
          {slider("lineWidth", "line width", decimals(1))}
          <ColorField label="line color" value={params.lineColor} onChange={(value) => set("lineColor", value)} />
          <ColorField label="background" value={params.bgColor} onChange={(value) => set("bgColor", value)} />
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
          {slider("mechanismAlpha", "opacity", decimals(2), !params.showMechanism)}
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="plotter">
        <AccordionTrigger>plotter</AccordionTrigger>
        <AccordionContent>
          {slider("gcodeWidth", "bed width", unit("mm"))}
          {slider("gcodeHeight", "bed height", unit("mm"))}
          {slider("gcodeMargin", "margin", unit("mm"))}
          {slider("gcodeFeedRate", "feed rate", decimals(0))}
          {slider("gcodeTravelSpeed", "travel", decimals(0))}
          {slider("gcodePenUpZ", "pen up z", unit("mm", 1))}
          {slider("gcodePenDownZ", "pen down z", unit("mm", 1))}
          <div>
            <Switch checked={params.gcodeOptimize} onCheckedChange={(on) => set("gcodeOptimize", on)}>
              optimize points
            </Switch>
          </div>
          {slider("gcodePointSkip", "point skip", decimals(0), !params.gcodeOptimize)}
          <Actions className="pt-1">
            <Action onClick={exportGCode}>g-code</Action>
          </Actions>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}
