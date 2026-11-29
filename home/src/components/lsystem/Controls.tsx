"use client";

import type { Dispatch, SetStateAction } from "react";
import { usePaper } from "@/components/shell/contract";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Action, Actions } from "@/components/ui/action";
import { ColorField } from "@/components/ui/color-field";
import { Hint, Readout } from "@/components/ui/controls";
import { SelectField } from "@/components/ui/select";
import { SliderField } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { formatNumber, readNumber } from "@/lib/format";
import { PLOTTER_RANGES, type Plotter } from "@/lib/gcode";
import { onPaper } from "@/lib/paper";
import type { Drawing } from "./engine";
import type { PlotEstimate } from "./plot";
import { ANGLE, LINE, LINE_WIDTH, type LSystemSettings } from "./settings";
import { SYSTEMS, systemNamed, type LSystem } from "./systems";

const NAMES = SYSTEMS.map(({ name }) => name);

interface ControlsProps {
  settings: LSystemSettings;
  onChange: Dispatch<SetStateAction<LSystemSettings>>;
  system: LSystem;
  /** The most generations this system may be drawn at. */
  limit: number;
  drawing: Drawing;
  plot: PlotEstimate;
  onPick: (system: LSystem) => void;
  onSaveGCode: () => void;
}

const whole = (value: number) => formatNumber(value);
const degrees = (value: number) => `${formatNumber(value, 1)}°`;

/** A duration in seconds, or minutes and hours. */
function formatTime(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)} s`;
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

function formatLength(mm: number): string {
  return mm < 1000 ? `${Math.round(mm)} mm` : `${formatNumber(mm / 1000, 1)} m`;
}

const PLOTTER_ROWS: readonly [keyof Plotter, string, number][] = [
  ["bedWidth", "bed width", 0],
  ["bedHeight", "bed height", 0],
  ["margin", "margin", 0],
  ["feedRate", "feed rate", 0],
  ["travelSpeed", "travel", 0],
  ["penUpZ", "pen up z", 1],
  ["penDownZ", "pen down z", 1]
];

/** The system and how far it grows, its rules, the plotter, then how it is drawn. */
export function Controls({ settings, onChange, system, limit, drawing, plot, onPick, onSaveGCode }: ControlsProps) {
  const paper = usePaper();
  const set =
    <K extends keyof LSystemSettings>(key: K) =>
    (value: LSystemSettings[K]) =>
      onChange((previous) => ({ ...previous, [key]: value }));
  const setPlotter = (key: keyof Plotter) => (value: number) =>
    onChange((previous) => ({ ...previous, plotter: { ...previous.plotter, [key]: value } }));

  return (
    <Accordion type="multiple" defaultValue={["system", "rules"]}>
      <AccordionItem value="system">
        <AccordionTrigger>system</AccordionTrigger>
        <AccordionContent>
          <SelectField
            label="system"
            wide
            value={system.name}
            options={NAMES}
            format={(name) => systemNamed(name).title.toLowerCase()}
            onChange={(name) => onPick(systemNamed(name))}
          />
          <SliderField
            label="angle"
            value={settings.angle}
            onChange={set("angle")}
            {...ANGLE}
            format={degrees}
            parse={readNumber}
          />
          <SliderField
            label="generation"
            value={Math.min(settings.generations, limit)}
            onChange={set("generations")}
            min={1}
            max={limit}
            format={whole}
            parse={readNumber}
            bigStep={1}
          />
          <Readout label="lines">{drawing.segments.toLocaleString("en")}</Readout>
          <Hint>keys: ← → generations · ↑ ↓ angle · shift ×10</Hint>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="rules">
        <AccordionTrigger>rules</AccordionTrigger>
        <AccordionContent>
          <Readout label="axiom">
            <span className="break-all">{system.axiom}</span>
          </Readout>
          {Object.entries(system.rules).map(([symbol, rule]) => (
            <Readout key={symbol} label={symbol}>
              <span className="break-all">{rule || "dropped"}</span>
            </Readout>
          ))}
          <Readout label="draws">{system.draw.join(" ")}</Readout>
          <Hint>+ - turn · [ ] branch</Hint>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="plotter">
        <AccordionTrigger>plotter</AccordionTrigger>
        <AccordionContent>
          <Readout label="drawing">
            {formatNumber(plot.widthMm)} × {formatNumber(plot.heightMm)} mm
          </Readout>
          <Readout label="pen travel">{formatLength(plot.drawMm + plot.travelMm)}</Readout>
          <Readout label="plot time">{formatTime(plot.seconds)}</Readout>
          {PLOTTER_ROWS.map(([key, label, digits]) => (
            <SliderField
              key={key}
              label={label}
              value={settings.plotter[key]}
              onChange={setPlotter(key)}
              {...PLOTTER_RANGES[key]}
              format={(value) => formatNumber(value, digits)}
              parse={readNumber}
            />
          ))}
          <Hint>sizes in mm · rates in mm/min</Hint>
          <Actions>
            <Action onClick={onSaveGCode}>save g-code</Action>
          </Actions>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="visual">
        <AccordionTrigger>visual</AccordionTrigger>
        <AccordionContent>
          <SliderField
            label="line width"
            value={settings.lineWidth}
            onChange={set("lineWidth")}
            {...LINE_WIDTH}
            format={(value) => formatNumber(value, 1)}
          />
          <ColorField label="line colour" value={onPaper(settings.line, LINE, paper)} onChange={set("line")} />
          <div>
            <Switch checked={settings.grid} onCheckedChange={set("grid")}>
              grid
            </Switch>
          </div>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}
