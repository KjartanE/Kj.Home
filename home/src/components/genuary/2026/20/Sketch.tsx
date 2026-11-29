"use client";

import { useId, useMemo, type ReactNode } from "react";
import { PortCanvas } from "@/components/genuary/port/PortCanvas";
import { SketchControls } from "@/components/shell/contract";
import { formatNumber, readNumber, toDegrees, toRadians } from "@/lib/format";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Action, Actions } from "@/components/ui/action";
import { ColorField } from "@/components/ui/color-field";
import { Field, Hint } from "@/components/ui/controls";
import { NumberField } from "@/components/ui/number-field";
import { Select, SelectContent, SelectField, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SliderField } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { dayTab } from "@/constants/sheets";
import { useSavedState } from "@/hooks/useSavedState";
import { downloadBlob } from "@/lib/download";
import { toHexColor } from "@/lib/hex-color";
import { presetInUse } from "@/lib/presets";
import {
  generateGCode,
  JANUARY,
  LOOP_MODES,
  MODES,
  PRESETS,
  SETTINGS,
  sketch,
  type LoopMode,
  type Mode,
  type Params
} from "./composition";

/**
 * It opens on its cover's arms (January kept no settings; these were found by matching renders against the still,
 * line for line), drawn as January's code draws: paused at the end of its loop, the line whole, so play draws it again.
 */
const DEFAULTS: Params = {
  ...JANUARY,
  arm1Radius: 504.5,
  arm2Radius: 137.5,
  arm2Speed: 7,
  arm3Radius: 179,
  arm3Speed: -34.9
};
const SKETCH = sketch();
const PRESET_NAMES = Object.keys(PRESETS);

type NumberKey = { [K in keyof Params]: Params[K] extends number ? K : never }[keyof Params];
type FlagKey = { [K in keyof Params]: Params[K] extends boolean ? K : never }[keyof Params];

const TURN = Math.PI * 2;

/** Each number's range and step, as January's controls had them. */
const RANGES: Record<NumberKey, { min: number; max: number; step: number }> = {
  arm1Radius: { min: 1, max: 600, step: 0.1 },
  arm1Speed: { min: -50, max: 50, step: 0.01 },
  arm1Phase: { min: -TURN, max: TURN, step: 0.001 },
  arm2Radius: { min: 1, max: 500, step: 0.1 },
  arm2Speed: { min: -80, max: 80, step: 0.01 },
  arm2Phase: { min: -TURN, max: TURN, step: 0.001 },
  arm3Radius: { min: 1, max: 400, step: 0.1 },
  arm3Speed: { min: -100, max: 100, step: 0.01 },
  arm3Phase: { min: -TURN, max: TURN, step: 0.001 },
  arm4Radius: { min: 1, max: 300, step: 0.1 },
  arm4Speed: { min: -150, max: 150, step: 0.01 },
  arm4Phase: { min: -TURN, max: TURN, step: 0.001 },
  radialOffset: { min: -50, max: 50, step: 0.01 },
  phaseOffset: { min: -90, max: 90, step: 0.01 },
  scaleOffset: { min: -0.1, max: 0.1, step: 0.0001 },
  holdAtEnd: { min: 0, max: 0.5, step: 0.01 },
  animPhaseFrom: { min: 0, max: TURN, step: 0.001 },
  animPhaseTo: { min: 0, max: TURN, step: 0.001 },
  animOffsetFrom: { min: -50, max: 50, step: 0.01 },
  animOffsetTo: { min: -50, max: 50, step: 0.01 },
  animScaleFrom: { min: -0.1, max: 0.1, step: 0.0001 },
  animScaleTo: { min: -0.1, max: 0.1, step: 0.0001 },
  rotations: { min: 1, max: 200, step: 1 },
  lineWidth: { min: 0.1, max: 20, step: 0.1 },
  mechanismAlpha: { min: 0, max: 1, step: 0.01 },
  gcodeWidth: { min: 50, max: 500, step: 1 },
  gcodeHeight: { min: 50, max: 500, step: 1 },
  gcodeFeedRate: { min: 100, max: 5000, step: 50 },
  gcodeTravelSpeed: { min: 500, max: 10000, step: 100 },
  gcodePenUpZ: { min: 0, max: 10, step: 0.5 },
  gcodePenDownZ: { min: -2, max: 5, step: 0.1 },
  gcodeMargin: { min: 0, max: 50, step: 1 },
  gcodePointSkip: { min: 1, max: 20, step: 1 }
};

const FLAGS: FlagKey[] = ["arm3Enabled", "arm4Enabled", "showMechanism", "gradientLine", "glowEffect", "gcodeOptimize"];

/** Saved parameters as they can be drawn: each number within January's range, each choice one of its own. */
function drawable(saved: Params): Params {
  const params = { ...DEFAULTS };
  for (const key of Object.keys(RANGES) as NumberKey[]) {
    const value = saved[key];
    const { min, max } = RANGES[key];
    params[key] =
      typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : DEFAULTS[key];
  }
  for (const key of FLAGS) params[key] = typeof saved[key] === "boolean" ? saved[key] : DEFAULTS[key];
  params.animationMode = MODES.includes(saved.animationMode) ? saved.animationMode : DEFAULTS.animationMode;
  params.animLoopMode = LOOP_MODES.includes(saved.animLoopMode) ? saved.animLoopMode : DEFAULTS.animLoopMode;
  params.lineColor = toHexColor(saved.lineColor) ?? DEFAULTS.lineColor;
  params.bgColor = toHexColor(saved.bgColor) ?? DEFAULTS.bgColor;
  return params;
}

const ARMS = [
  { arm: 1, radius: "arm1Radius", speed: "arm1Speed", phase: "arm1Phase" },
  { arm: 2, radius: "arm2Radius", speed: "arm2Speed", phase: "arm2Phase" },
  { arm: 3, radius: "arm3Radius", speed: "arm3Speed", phase: "arm3Phase", enabled: "arm3Enabled" },
  { arm: 4, radius: "arm4Radius", speed: "arm4Speed", phase: "arm4Phase", enabled: "arm4Enabled" }
] as const;

/** The label column, two squares of gap included, then radius, speed and phase, each two heavy squares wide. */
const ROW = "grid grid-cols-[calc(10ch+1rem)_6ch_6ch_6ch]";

const plain = (digits: number) => (value: number) => formatNumber(value, digits);
const degrees = (radians: number) => `${formatNumber(toDegrees(radians), 1)}°`;

type SetParam = <K extends keyof Params>(key: K, value: Params[K]) => void;

/** The arms as a table, one row each: radius, speed and phase (in degrees), the third and fourth switched on or off. */
function Arms({ params, set }: { params: Params; set: SetParam }) {
  return (
    <div role="group" aria-label="arms">
      <div className={ROW} aria-hidden="true">
        <span />
        <span className="text-right text-ink-soft">radius</span>
        <span className="text-right text-ink-soft">speed</span>
        <span className="text-right text-ink-soft">phase</span>
      </div>
      {ARMS.map((keys) => {
        const on = "enabled" in keys ? params[keys.enabled] : true;
        const field = (key: NumberKey, label: string, format: (value: number) => string, dragPixels: number) => (
          <NumberField
            aria-label={`arm ${keys.arm} ${label}`}
            value={params[key]}
            onChange={(value) => set(key, value)}
            {...RANGES[key]}
            format={format}
            parse={readNumber}
            dragPixels={dragPixels}
            disabled={!on}
          />
        );
        return (
          <div key={keys.arm} className={ROW}>
            {"enabled" in keys ? (
              <div>
                <Switch checked={on} onCheckedChange={(checked) => set(keys.enabled, checked)}>
                  arm {keys.arm}
                </Switch>
              </div>
            ) : (
              <span>arm {keys.arm}</span>
            )}
            {field(keys.radius, "radius", plain(1), 2)}
            {field(keys.speed, "speed", plain(2), 8)}
            <NumberField
              aria-label={`arm ${keys.arm} phase in degrees`}
              value={toDegrees(params[keys.phase])}
              onChange={(value) => set(keys.phase, toRadians(value))}
              min={-360}
              max={360}
              step={0.1}
              format={(value) => `${formatNumber(value, 1)}°`}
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
 * Genuary 2026, day 20, "One line", live: a spirograph of up to four arms drawing a single line. A visitor sets the
 * arms, drifts, animation and look as January's controls did, starts from its presets, and saves the line as G-code.
 */
export default function Day20() {
  const [saved, setSaved] = useSavedState(dayTab(2026, 20), DEFAULTS, 1);
  const params = useMemo(() => drawable(saved), [saved]);
  const modeId = useId();
  const loopId = useId();
  const set: SetParam = (key, value) => setSaved((previous) => ({ ...previous, [key]: value }));
  const slider = (key: NumberKey, label: string, format: (value: number) => string): ReactNode => (
    <SliderField
      label={label}
      value={params[key]}
      {...RANGES[key]}
      format={format}
      parse={readNumber}
      onChange={(value) => set(key, value)}
    />
  );
  const flag = (key: FlagKey, label: string) => (
    <div>
      <Switch checked={params[key]} onCheckedChange={(on) => set(key, on)}>
        {label}
      </Switch>
    </div>
  );
  const saveGCode = () => {
    const { text } = generateGCode(params, new Date());
    downloadBlob(new Blob([text], { type: "text/plain" }), `spirograph_${Date.now()}.gcode`);
  };

  return (
    <>
      <PortCanvas
        sketch={SKETCH}
        settings={SETTINGS}
        params={params}
        background={params.bgColor}
        label="A spirograph's single line, drawn by turning arms into rings of circles around a six-fold rosette"
      />
      <SketchControls>
        <Accordion type="multiple" defaultValue={["presets", "arms"]}>
          <AccordionItem value="presets">
            <AccordionTrigger>presets</AccordionTrigger>
            <AccordionContent>
              <SelectField
                label="preset"
                wide
                value={presetInUse(PRESETS, params) ?? ""}
                options={PRESET_NAMES}
                format={(name) => name.toLowerCase()}
                placeholder="none"
                onChange={(name) => setSaved((previous) => ({ ...previous, ...PRESETS[name] }))}
              />
            </AccordionContent>
          </AccordionItem>

          <AccordionItem value="arms">
            <AccordionTrigger>arms</AccordionTrigger>
            <AccordionContent>
              <Arms params={params} set={set} />
              {slider("rotations", "rotations", plain(0))}
            </AccordionContent>
          </AccordionItem>

          <AccordionItem value="drift">
            <AccordionTrigger>drift</AccordionTrigger>
            <AccordionContent>
              {slider("radialOffset", "radial", plain(2))}
              {slider("phaseOffset", "phase", (value) => `${formatNumber(value, 2)}°`)}
              {slider("scaleOffset", "scale", plain(4))}
              <Hint>each per rotation</Hint>
            </AccordionContent>
          </AccordionItem>

          <AccordionItem value="animation">
            <AccordionTrigger>animation</AccordionTrigger>
            <AccordionContent>
              <Field label="mode" htmlFor={modeId}>
                <Select value={params.animationMode} onValueChange={(mode) => set("animationMode", mode as Mode)}>
                  <SelectTrigger id={modeId}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {MODES.map((mode) => (
                      <SelectItem key={mode} value={mode}>
                        {mode.toLowerCase()}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="loop" htmlFor={loopId}>
                <Select value={params.animLoopMode} onValueChange={(loop) => set("animLoopMode", loop as LoopMode)}>
                  <SelectTrigger id={loopId}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {LOOP_MODES.map((loop) => (
                      <SelectItem key={loop} value={loop}>
                        {loop.toLowerCase()}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              {slider("holdAtEnd", "hold", (value) => `${Math.round(value * 100)}%`)}
              {slider("animPhaseFrom", "phase from", degrees)}
              {slider("animPhaseTo", "phase to", degrees)}
              {slider("animOffsetFrom", "radial from", plain(2))}
              {slider("animOffsetTo", "radial to", plain(2))}
              {slider("animScaleFrom", "scale from", plain(4))}
              {slider("animScaleTo", "scale to", plain(4))}
            </AccordionContent>
          </AccordionItem>

          <AccordionItem value="visual">
            <AccordionTrigger>visual</AccordionTrigger>
            <AccordionContent>
              {slider("lineWidth", "line width", plain(1))}
              <ColorField label="line" value={params.lineColor} onChange={(value) => set("lineColor", value)} />
              <ColorField label="ground" value={params.bgColor} onChange={(value) => set("bgColor", value)} />
              {flag("showMechanism", "arms")}
              {slider("mechanismAlpha", "arms alpha", plain(2))}
              {flag("gradientLine", "gradient")}
              {flag("glowEffect", "glow")}
            </AccordionContent>
          </AccordionItem>

          <AccordionItem value="plotter">
            <AccordionTrigger>plotter</AccordionTrigger>
            <AccordionContent>
              {slider("gcodeWidth", "bed width", plain(0))}
              {slider("gcodeHeight", "bed height", plain(0))}
              {slider("gcodeMargin", "margin", plain(0))}
              {slider("gcodeFeedRate", "feed rate", plain(0))}
              {slider("gcodeTravelSpeed", "travel", plain(0))}
              {slider("gcodePenUpZ", "pen up z", plain(1))}
              {slider("gcodePenDownZ", "pen down z", plain(1))}
              {flag("gcodeOptimize", "fewer points")}
              {slider("gcodePointSkip", "every nth", plain(0))}
              <Hint>sizes in mm · rates in mm/min</Hint>
              <Actions>
                <Action onClick={saveGCode}>save g-code</Action>
              </Actions>
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </SketchControls>
    </>
  );
}
