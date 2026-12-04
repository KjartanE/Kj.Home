"use client";

import type { Dispatch, SetStateAction } from "react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Action, Actions } from "@/components/ui/action";
import { Hint, Readout } from "@/components/ui/controls";
import { Input } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select";
import { SliderField } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { formatNumber, readNumber } from "@/lib/format";
import { PLOTTER_RANGES, type Plot, type Plotter } from "@/lib/gcode";
import { ALPHABETS, FAMILIES, idOf, type Alphabet } from "./alphabets";
import { NOTES } from "./notes";
import { VIEWS, type Browse, type RunesSettings } from "./settings";

/** What the page writes: how many letters, and which the alphabet can't. */
export interface Spelt {
  opening: boolean;
  letters: number;
  missing: string[];
}

interface ControlsProps {
  settings: RunesSettings;
  onChange: Dispatch<SetStateAction<RunesSettings>>;
  alphabet: Alphabet;
  /** The alphabets to browse: the bank, or one family of it, in the book's order. */
  choices: readonly Alphabet[];
  spelt: Spelt;
  note: number;
  plot: Plot;
  onStep: (by: number) => void;
  onAnother: () => void;
  onSaveSvg: () => void;
  onSavePng: () => void;
  onSaveGCode: () => void;
}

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

const BROWSE: readonly Browse[] = ["all", ...FAMILIES];

/** The message, the alphabet and the bank to browse, how the page is set, the Notes, then the plotter. */
export function Controls({
  settings,
  onChange,
  alphabet,
  choices,
  spelt,
  note,
  plot,
  onStep,
  onAnother,
  onSaveSvg,
  onSavePng,
  onSaveGCode
}: ControlsProps) {
  const set =
    <K extends keyof RunesSettings>(key: K) =>
    (value: RunesSettings[K]) =>
      onChange((previous) => ({ ...previous, [key]: value }));
  const setPlotter = (key: keyof Plotter) => (value: number) =>
    onChange((previous) => ({ ...previous, plotter: { ...previous.plotter, [key]: value } }));
  const byId = new Map(ALPHABETS.map((each) => [idOf(each), each]));
  const options = choices.some((each) => each === alphabet)
    ? choices.map(idOf)
    : [idOf(alphabet), ...choices.map(idOf)];

  return (
    <Accordion type="multiple" defaultValue={["message", "alphabet", "page", "notes"]}>
      <AccordionItem value="message">
        <AccordionTrigger>message</AccordionTrigger>
        <AccordionContent>
          <Input
            aria-label="message"
            value={settings.message}
            placeholder="type a message"
            spellCheck={false}
            autoComplete="off"
            onChange={(event) => set("message")(event.target.value.slice(0, 400))}
          />
          <Readout label="writes">
            {spelt.opening ? "Huld's own title" : `${spelt.letters} ${spelt.letters === 1 ? "letter" : "letters"}`}
          </Readout>
          {spelt.missing.length > 0 && <Readout label="lacks">{spelt.missing.join(" ")}</Readout>}
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="alphabet">
        <AccordionTrigger>alphabet</AccordionTrigger>
        <AccordionContent>
          <SelectField
            label="alphabet"
            value={idOf(alphabet)}
            options={options}
            format={(id) => {
              const each = byId.get(id);
              return each ? `${each.no} ${each.name}` : id;
            }}
            onChange={set("alphabet")}
          />
          <Actions>
            <Action onClick={() => onStep(-1)}>← prev</Action>
            <Action onClick={() => onStep(1)}>next →</Action>
            <Action onClick={onAnother}>another</Action>
          </Actions>
          <Readout label="page">Huld p. {alphabet.page}</Readout>
          <Readout label="kind">{alphabet.family}</Readout>
          <SelectField label="browse" value={settings.browse} options={BROWSE} onChange={set("browse")} />
          <Hint>
            {choices.length} of {ALPHABETS.length} in the bank
          </Hint>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="page">
        <AccordionTrigger>page</AccordionTrigger>
        <AccordionContent>
          <SelectField label="set as" value={settings.view} options={VIEWS} onChange={set("view")} />
          <Switch checked={settings.keys} onCheckedChange={set("keys")}>
            key letters
          </Switch>
          <Actions>
            <Action onClick={onSaveSvg}>save svg</Action>
            <Action onClick={onSavePng}>save png</Action>
          </Actions>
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
          <Hint>sizes in mm · rates in mm/min · the glyphs only: lettering isn&apos;t plotted</Hint>
          <Actions>
            <Action onClick={onSaveGCode}>save g-code</Action>
          </Actions>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}
