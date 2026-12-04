"use client";

import type { Dispatch, SetStateAction } from "react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Action, Actions } from "@/components/ui/action";
import { Field, Hint, Readout } from "@/components/ui/controls";
import { NumberField } from "@/components/ui/number-field";
import { SelectField } from "@/components/ui/select";
import { SliderField } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { formatNumber, readNumber } from "@/lib/format";
import { PLOTTER_RANGES, type Plot, type Plotter } from "@/lib/gcode";
import type { Complexity, Palette } from "./grammar";
import { NOTES } from "./notes";
import type { StaveBookSettings } from "./settings";
import {
  FIRST_NUMBER,
  FORM_NAMES,
  FROM_NUMBER,
  LAST_NUMBER,
  LOOK_NAMES,
  readStaveNumber,
  roman,
  SYMMETRY_NAMES,
  type FormName,
  type LookName,
  type SymmetryName
} from "./stave";

/** What the number drew: the form and symmetry it chose, and the parts it keeps to. */
export interface Drawn {
  form: FormName;
  symmetry: SymmetryName;
  palette: Palette;
}

interface ControlsProps {
  settings: StaveBookSettings;
  onChange: Dispatch<SetStateAction<StaveBookSettings>>;
  look: LookName;
  note: number;
  drawn: Drawn;
  plot: Plot;
  onAnother: () => void;
  onSaveSvg: () => void;
  onSavePng: () => void;
  onSaveGCode: () => void;
}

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

const FORMS = [FROM_NUMBER, ...FORM_NAMES] as const;
const SYMMETRIES = [FROM_NUMBER, ...SYMMETRY_NAMES] as const;

/** The stave and what shapes it, the parts it keeps to, the Notes, the look, then the plotter. */
export function Controls({
  settings,
  onChange,
  look,
  note,
  drawn,
  plot,
  onAnother,
  onSaveSvg,
  onSavePng,
  onSaveGCode
}: ControlsProps) {
  const set =
    <K extends keyof StaveBookSettings>(key: K) =>
    (value: StaveBookSettings[K]) =>
      onChange((previous) => ({ ...previous, [key]: value }));
  const setPlotter = (key: keyof Plotter) => (value: number) =>
    onChange((previous) => ({ ...previous, plotter: { ...previous.plotter, [key]: value } }));
  const step = (by: number) =>
    onChange((previous) => ({
      ...previous,
      number: Math.min(LAST_NUMBER, Math.max(FIRST_NUMBER, previous.number + by))
    }));

  return (
    <Accordion type="multiple" defaultValue={["stave", "parts", "notes", "look"]}>
      <AccordionItem value="stave">
        <AccordionTrigger>stave</AccordionTrigger>
        <AccordionContent>
          <Field label="number">
            <NumberField
              aria-label="stave number"
              value={settings.number}
              onChange={set("number")}
              min={FIRST_NUMBER}
              max={LAST_NUMBER}
              format={(value) => `No. ${roman(value)}`}
              parse={readStaveNumber}
            />
          </Field>
          <Actions>
            <Action disabled={settings.number <= FIRST_NUMBER} onClick={() => step(-1)}>
              ← prev
            </Action>
            <Action disabled={settings.number >= LAST_NUMBER} onClick={() => step(1)}>
              next →
            </Action>
            <Action onClick={onAnother}>another</Action>
          </Actions>
          <SelectField label="form" value={settings.form} options={FORMS} onChange={set("form")} />
          <SelectField label="symmetry" value={settings.symmetry} options={SYMMETRIES} onChange={set("symmetry")} />
          <SliderField
            label="complexity"
            value={settings.complexity}
            onChange={(value) => set("complexity")(Math.min(5, Math.max(1, Math.round(value))) as Complexity)}
            min={1}
            max={5}
            step={1}
          />
          <Readout label="drawn">
            {drawn.form} · {drawn.symmetry}
          </Readout>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="parts">
        <AccordionTrigger>parts</AccordionTrigger>
        <AccordionContent>
          <Readout label="caps">{drawn.palette.caps.join(" · ")}</Readout>
          <Readout label="ornaments">{drawn.palette.ornaments.join(" · ")}</Readout>
          <Hint>a stave keeps to a few parts, as the manuscripts&apos; staves do</Hint>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="notes">
        <AccordionTrigger>notes</AccordionTrigger>
        <AccordionContent>
          <Readout label="note">
            {note + 1} / {NOTES.length}
          </Readout>
          <Actions>
            <Action disabled={note === 0} onClick={() => set("note")(note - 1)}>
              ← prev
            </Action>
            <Action disabled={note === NOTES.length - 1} onClick={() => set("note")(note + 1)}>
              next →
            </Action>
          </Actions>
          <p className="text-ink-soft">{NOTES[note]}</p>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="look">
        <AccordionTrigger>look</AccordionTrigger>
        <AccordionContent>
          <SelectField label="look" value={look} options={LOOK_NAMES} onChange={set("look")} />
          <Switch checked={settings.writing} onCheckedChange={set("writing")}>
            writing
          </Switch>
          <Switch checked={settings.page} onCheckedChange={set("page")}>
            page of four
          </Switch>
          <Actions>
            <Action onClick={onSaveSvg}>save svg</Action>
            <Action onClick={onSavePng}>save png</Action>
          </Actions>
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
    </Accordion>
  );
}
