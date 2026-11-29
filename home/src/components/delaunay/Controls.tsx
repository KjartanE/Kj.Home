"use client";

import type { Dispatch, SetStateAction } from "react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Action, Actions } from "@/components/ui/action";
import { ColorField } from "@/components/ui/color-field";
import { Hint, Readout } from "@/components/ui/controls";
import { SelectField } from "@/components/ui/select";
import { SliderField } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { formatNumber, readNumber } from "@/lib/format";
import type { AccentMetric } from "./pipeline";
import { RANGES, type DelaunaySettings, type Fills } from "./settings";

interface ControlsProps {
  settings: DelaunaySettings;
  onChange: Dispatch<SetStateAction<DelaunaySettings>>;
  /** What is triangulated: `esper`, or the name of the visitor's own image. */
  image: string;
  points: number;
  facets: number;
  lines: number;
  onEsper: () => void;
  onLoad: () => void;
  onReseed: () => void;
  onSavePng: () => void;
  onSaveSvg: () => void;
}

const FILLS: readonly Fills[] = ["none", "tone", "colour"];
const PICKS: readonly AccentMetric[] = ["brightest", "darkest", "edges"];

const percent = (value: number) => `${formatNumber(value * 100)}%`;
const readPercent = (text: string) => {
  const value = readNumber(text);
  return value === null ? null : value / 100;
};

/** The image, the points laid on it and how they are refined, then how the facets are drawn, then saving. */
export function Controls({
  settings,
  onChange,
  image,
  points,
  facets,
  lines,
  onEsper,
  onLoad,
  onReseed,
  onSavePng,
  onSaveSvg
}: ControlsProps) {
  const set =
    <K extends keyof DelaunaySettings>(key: K) =>
    (value: DelaunaySettings[K]) =>
      onChange((previous) => ({ ...previous, [key]: value }));
  const slider = (
    key: keyof typeof RANGES,
    label: string,
    format: (value: number) => string = (value) => formatNumber(value, 2),
    parse: (text: string) => number | null = readNumber,
    disabled = false
  ) => (
    <SliderField
      label={label}
      value={settings[key]}
      onChange={set(key)}
      {...RANGES[key]}
      format={format}
      parse={parse}
      disabled={disabled}
    />
  );

  return (
    <Accordion type="multiple" defaultValue={["image", "drawing"]}>
      <AccordionItem value="image">
        <AccordionTrigger>image</AccordionTrigger>
        <AccordionContent>
          <Readout label="showing">{image}</Readout>
          <Actions>
            <Action onClick={onEsper} aria-pressed={image === "esper"}>
              esper
            </Action>
            <Action onClick={onLoad}>load image</Action>
          </Actions>
          <Hint>or drop one on the Stage · it stays in your browser</Hint>
          <div>
            <Switch checked={settings.underlay} onCheckedChange={set("underlay")}>
              underlay
            </Switch>
          </div>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="points">
        <AccordionTrigger>points</AccordionTrigger>
        <AccordionContent>
          <Readout label="mesh">
            {points.toLocaleString("en")} points · {facets.toLocaleString("en")} facets
          </Readout>
          {slider("count", "points", (value) => formatNumber(value))}
          {slider("bias", "to edges", percent, readPercent)}
          {slider("softness", "edge reach", (value) => formatNumber(value))}
          {slider("seed", "seed", (value) => formatNumber(value))}
          <Actions>
            <Action onClick={onReseed}>reseed</Action>
          </Actions>
          <p className="pt-6 text-ink-soft">refine</p>
          {slider("passes", "passes", (value) => formatNumber(value))}
          {slider("detail", "detail", (value) => formatNumber(value, 2), readNumber, settings.passes === 0)}
          {slider("minArea", "min area", (value) => formatNumber(value), readNumber, settings.passes === 0)}
          <Hint>keys: r reseed</Hint>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="drawing">
        <AccordionTrigger>drawing</AccordionTrigger>
        <AccordionContent>
          <SelectField label="fills" value={settings.fills} options={FILLS} onChange={set("fills")} />
          <div className="pt-6">
            <Switch checked={settings.hatch} onCheckedChange={set("hatch")}>
              hatch
            </Switch>
          </div>
          {slider("angle", "angle", (value) => `${formatNumber(value)}°`, readNumber, !settings.hatch)}
          {slider("closest", "closest", (value) => formatNumber(value, 1), readNumber, !settings.hatch)}
          {slider("widest", "widest", (value) => formatNumber(value), readNumber, !settings.hatch)}
          {slider("lightest", "lightest", percent, readPercent, !settings.hatch)}
          {slider("crossBelow", "cross under", percent, readPercent, !settings.hatch)}
          {settings.hatch && <Readout label="lines">{lines.toLocaleString("en")}</Readout>}
          <div className="pt-6">
            <Switch checked={settings.wire} onCheckedChange={set("wire")}>
              wire
            </Switch>
          </div>
          {slider("wireInk", "wire ink", percent, readPercent, !settings.wire)}
          <div className="pt-6">
            <Switch checked={settings.accents} onCheckedChange={set("accents")}>
              accents
            </Switch>
          </div>
          {settings.accents && (
            <>
              <SelectField label="pick" value={settings.accentPick} options={PICKS} onChange={set("accentPick")} />
              {slider("accentAmount", "amount", percent, readPercent)}
              <ColorField label="colour" value={settings.accentColour} onChange={set("accentColour")} />
            </>
          )}
          <div className="pt-6">
            <Switch checked={settings.grid} onCheckedChange={set("grid")}>
              grid
            </Switch>
          </div>
          <Hint>hatching follows the Paper: on the dark Paper it shades the light parts</Hint>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="save">
        <AccordionTrigger>save</AccordionTrigger>
        <AccordionContent>
          <Actions>
            <Action onClick={onSavePng}>save png</Action>
            <Action onClick={onSaveSvg}>save svg</Action>
          </Actions>
          <Hint>svg: 200 mm, a layer for each kind of line</Hint>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}
