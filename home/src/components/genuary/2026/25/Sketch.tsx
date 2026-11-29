"use client";

import { useMemo, useState } from "react";
import { PortCanvas } from "@/components/genuary/port/PortCanvas";
import { SketchControls, usePlayback } from "@/components/shell/contract";
import { readNumber } from "@/lib/format";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Action, Actions } from "@/components/ui/action";
import { ColorField } from "@/components/ui/color-field";
import { SelectField } from "@/components/ui/select";
import { SliderField } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { dayTab } from "@/constants/sheets";
import { useSavedState } from "@/hooks/useSavedState";
import { toHexColor } from "@/lib/hex-color";
import { presetInUse } from "@/lib/presets";
import { createRandom, randomSeed } from "@/components/genuary/2026/lib/random";
import { createLine, JANUARY, PRESETS, SETTINGS, sketchFor, startOver, type Params } from "./composition";

const PRESET_NAMES = Object.keys(PRESETS);

/** January's line grew from random starts; this one grows from a seed, from its first twenty nodes. */
const SEED = 25;

type NumberKey = { [K in keyof Params]: Params[K] extends number ? K : never }[keyof Params];

/** Each number's range and step, as January's controls had them. */
const RANGES: Record<NumberKey, { min: number; max: number; step: number }> = {
  maxForce: { min: 0.05, max: 0.5, step: 0.01 },
  maxSpeed: { min: 0.5, max: 5, step: 0.1 },
  desiredSeparation: { min: 3, max: 30, step: 1 },
  separationCohesionRatio: { min: 0.5, max: 2, step: 0.1 },
  maxEdgeLen: { min: 2, max: 15, step: 1 },
  nodesStart: { min: 5, max: 50, step: 1 },
  rayStart: { min: 5, max: 100, step: 5 },
  maxNodes: { min: 1000, max: 20000, step: 500 },
  strokeWeight: { min: 0.5, max: 5, step: 0.5 },
  fillOpacity: { min: 0, max: 1, step: 0.05 }
};

/** Saved parameters as they can be drawn: each number within January's range. */
function drawable(saved: Params): Params {
  const params = { ...JANUARY };
  for (const key of Object.keys(RANGES) as NumberKey[]) {
    const value = saved[key];
    const { min, max } = RANGES[key];
    params[key] =
      typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : JANUARY[key];
  }
  params.showNodes = saved.showNodes === true;
  params.fillShape = saved.fillShape === true;
  params.backgroundColor = toHexColor(saved.backgroundColor) ?? JANUARY.backgroundColor;
  params.strokeColor = toHexColor(saved.strokeColor) ?? JANUARY.strokeColor;
  params.fillColor = toHexColor(saved.fillColor) ?? JANUARY.fillColor;
  return params;
}

const randomOf = (seed: number) => {
  const random = createRandom(seed);
  return () => random.value();
};

const plain = (digits: number) => (value: number) => String(Number(value.toFixed(digits)));

/**
 * Genuary 2026, day 25, "Organic Geometry", live: a closed line that grows and folds as its nodes push apart and pull
 * together. A visitor sets its forces, growth and look as January's controls did, and starts it over.
 */
export default function Day25() {
  const [saved, setSaved] = useSavedState(dayTab(2026, 25), JANUARY, 1);
  const params = useMemo(() => drawable(saved), [saved]);
  // Made once, from the parameters it opens with; start over makes a new line from the parameters as they stand.
  const [world] = useState(() => ({ line: createLine(params, ...SETTINGS.dimensions, randomOf(SEED)), pending: 0 }));
  const sketch = useMemo(() => sketchFor(world), [world]);
  const { setPaused } = usePlayback();
  const set = <K extends keyof Params>(key: K, value: Params[K]) =>
    setSaved((previous) => ({ ...previous, [key]: value }));
  const slider = (key: NumberKey, label: string, format: (value: number) => string) => (
    <SliderField
      label={label}
      value={params[key]}
      {...RANGES[key]}
      format={format}
      parse={readNumber}
      onChange={(value) => set(key, value)}
    />
  );
  const again = () => {
    startOver(world, params, randomOf(randomSeed()));
    setPaused(false);
  };

  return (
    <>
      <PortCanvas
        sketch={sketch}
        settings={SETTINGS}
        params={params}
        background={params.backgroundColor}
        label="A pale line on near-black growing and folding like coral as its nodes push apart and pull together"
      />
      <SketchControls>
        <Accordion type="multiple" defaultValue={["presets", "forces"]}>
          <AccordionItem value="presets">
            <AccordionTrigger>presets</AccordionTrigger>
            <AccordionContent>
              <SelectField
                label="preset"
                wide
                value={presetInUse(PRESETS, params) ?? ""}
                options={PRESET_NAMES}
                placeholder="none"
                onChange={(name) => setSaved((previous) => ({ ...previous, ...PRESETS[name] }))}
              />
            </AccordionContent>
          </AccordionItem>

          <AccordionItem value="forces">
            <AccordionTrigger>forces</AccordionTrigger>
            <AccordionContent>
              {slider("maxForce", "force", plain(2))}
              {slider("maxSpeed", "speed", plain(1))}
              {slider("desiredSeparation", "separation", plain(0))}
              {slider("separationCohesionRatio", "push/pull", plain(1))}
            </AccordionContent>
          </AccordionItem>

          <AccordionItem value="growth">
            <AccordionTrigger>growth</AccordionTrigger>
            <AccordionContent>
              {slider("maxEdgeLen", "edge", plain(0))}
              {slider("maxNodes", "nodes", plain(0))}
              {slider("nodesStart", "start nodes", plain(0))}
              {slider("rayStart", "start radius", plain(0))}
              <Actions>
                <Action onClick={again}>start over</Action>
              </Actions>
            </AccordionContent>
          </AccordionItem>

          <AccordionItem value="look">
            <AccordionTrigger>look</AccordionTrigger>
            <AccordionContent>
              <ColorField
                label="ground"
                value={params.backgroundColor}
                onChange={(value) => set("backgroundColor", value)}
              />
              <ColorField label="line" value={params.strokeColor} onChange={(value) => set("strokeColor", value)} />
              {slider("strokeWeight", "line width", plain(1))}
              <div>
                <Switch checked={params.showNodes} onCheckedChange={(on) => set("showNodes", on)}>
                  nodes
                </Switch>
              </div>
              <div>
                <Switch checked={params.fillShape} onCheckedChange={(on) => set("fillShape", on)}>
                  fill
                </Switch>
              </div>
              <ColorField label="fill" value={params.fillColor} onChange={(value) => set("fillColor", value)} />
              {slider("fillOpacity", "fill alpha", plain(2))}
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </SketchControls>
    </>
  );
}
