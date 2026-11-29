"use client";

import { useMemo, useState } from "react";
import { PortGL } from "@/components/genuary/port/PortCanvas";
import { SketchControls, usePlayback } from "@/components/shell/contract";
import { readNumber } from "@/lib/format";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Action, Actions } from "@/components/ui/action";
import { ColorField } from "@/components/ui/color-field";
import { Hint } from "@/components/ui/controls";
import { SelectField } from "@/components/ui/select";
import { SliderField } from "@/components/ui/slider";
import { dayTab } from "@/constants/sheets";
import { useSavedState } from "@/hooks/useSavedState";
import { toHexColor } from "@/lib/hex-color";
import {
  JANUARY,
  PRESETS,
  SETTINGS,
  sketch,
  THEMES,
  type FrameParams,
  type Params,
  type Stop,
  type Template
} from "./composition";

const RANGES = {
  feed: { min: 0, max: 0.1, step: 0.001 },
  kill: { min: 0, max: 0.073, step: 0.001 },
  brushSize: { min: 1, max: 20, step: 0.1 }
};

const within = (value: unknown, { min, max }: { min: number; max: number }, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

/** Saved parameters as they can be drawn: the rates within January's ranges, five colour stops. */
function drawable(saved: Params): Params {
  const stops = Array.isArray(saved.stops) && saved.stops.length === 5 ? saved.stops : JANUARY.stops;
  return {
    feed: within(saved.feed, RANGES.feed, JANUARY.feed),
    kill: within(saved.kill, RANGES.kill, JANUARY.kill),
    brushSize: within(saved.brushSize, RANGES.brushSize, JANUARY.brushSize),
    stops: stops.map((stop, i) => ({
      color: toHexColor(stop?.color) ?? JANUARY.stops[i].color,
      threshold: within(stop?.threshold, { min: 0, max: 1 }, JANUARY.stops[i].threshold)
    }))
  };
}

const PRESET_NAMES = PRESETS.map(({ name }) => name);
const THEME_NAMES = THEMES.map(({ name }) => name);

/** Whether the stops are a palette's, so its name shows in the palette's dropdown. */
const isPalette = (stops: Stop[], palette: Stop[]) =>
  palette.every(
    (stop, i) => stops[i].color.toLowerCase() === stop.color.toLowerCase() && stops[i].threshold === stop.threshold
  );

const plain = (digits: number) => (value: number) => String(Number(value.toFixed(digits)));

/**
 * Genuary 2026, day 27, "Lifeform", live: Gray-Scott reaction-diffusion on the GPU, growing from January's seeds. A
 * visitor sets its rates and colours as January's controls did, starts it again, and paints more seed by dragging.
 */
export default function Day27() {
  const [saved, setSaved] = useSavedState(dayTab(2026, 27), JANUARY, 1);
  const params = useMemo(() => drawable(saved), [saved]);
  // It starts as January's did, from five seeds; a visitor starts it again from those, the cube, or nothing.
  const [start, setStart] = useState<FrameParams["start"]>({ template: "seeds", count: 0 });
  const live = useMemo<FrameParams>(() => ({ ...params, start }), [params, start]);
  const { setPaused } = usePlayback();
  // Made once: the setter is stable.
  const SKETCH = useMemo(() => sketch({ onPaint: () => setPaused(false) }), [setPaused]);
  const set = (change: Partial<Params>) => setSaved((previous) => ({ ...previous, ...change }));
  const again = (template: Template) => {
    setStart((previous) => ({ template, count: previous.count + 1 }));
    setPaused(false);
  };

  return (
    <>
      <PortGL
        sketch={SKETCH}
        settings={SETTINGS}
        params={live}
        background="#000000"
        label="Reaction-diffusion growing from five seeds, coloured black, green, yellow, red and white by concentration"
      />
      <SketchControls>
        <Accordion type="multiple" defaultValue={["presets", "reaction"]}>
          <AccordionItem value="presets">
            <AccordionTrigger>presets</AccordionTrigger>
            <AccordionContent>
              <SelectField
                label="preset"
                wide
                value={PRESETS.find(({ feed, kill }) => params.feed === feed && params.kill === kill)?.name ?? ""}
                options={PRESET_NAMES}
                format={(name) => name.toLowerCase()}
                placeholder="none"
                onChange={(name) => {
                  const preset = PRESETS.find((entry) => entry.name === name);
                  if (preset) set({ feed: preset.feed, kill: preset.kill });
                }}
              />
            </AccordionContent>
          </AccordionItem>

          <AccordionItem value="reaction">
            <AccordionTrigger>reaction</AccordionTrigger>
            <AccordionContent>
              <SliderField
                label="feed"
                value={params.feed}
                {...RANGES.feed}
                format={plain(3)}
                parse={readNumber}
                onChange={(feed) => set({ feed })}
              />
              <SliderField
                label="kill"
                value={params.kill}
                {...RANGES.kill}
                format={plain(3)}
                parse={readNumber}
                onChange={(kill) => set({ kill })}
              />
              <SliderField
                label="brush"
                value={params.brushSize}
                {...RANGES.brushSize}
                format={plain(1)}
                parse={readNumber}
                onChange={(brushSize) => set({ brushSize })}
              />
              <Hint>drag on it to paint</Hint>
              <Actions>
                <Action onClick={() => again("cube")}>cube</Action>
                <Action onClick={() => again("seeds")}>seeds</Action>
                <Action onClick={() => again("clear")}>clear</Action>
              </Actions>
            </AccordionContent>
          </AccordionItem>

          <AccordionItem value="colours">
            <AccordionTrigger>colours</AccordionTrigger>
            <AccordionContent>
              <SelectField
                label="palette"
                wide
                value={THEMES.find(({ colors }) => isPalette(params.stops, colors))?.name ?? ""}
                options={THEME_NAMES}
                format={(name) => name.toLowerCase()}
                placeholder="none"
                onChange={(name) => {
                  const theme = THEMES.find((entry) => entry.name === name);
                  if (theme) set({ stops: theme.colors });
                }}
              />
              {params.stops.map((stop, i) => (
                <div key={i}>
                  <ColorField
                    label={`stop ${i + 1}`}
                    value={stop.color}
                    onChange={(color) => set({ stops: params.stops.map((s, j) => (j === i ? { ...s, color } : s)) })}
                  />
                  <SliderField
                    label="from"
                    value={stop.threshold}
                    min={0}
                    max={1}
                    step={0.01}
                    format={plain(2)}
                    parse={readNumber}
                    onChange={(threshold) =>
                      set({ stops: params.stops.map((s, j) => (j === i ? { ...s, threshold } : s)) })
                    }
                  />
                </div>
              ))}
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </SketchControls>
    </>
  );
}
