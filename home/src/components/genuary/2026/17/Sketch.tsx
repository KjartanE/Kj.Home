"use client";

import { useId, useMemo } from "react";
import { PortCanvas } from "@/components/genuary/port/PortCanvas";
import { SketchControls } from "@/components/shell/contract";
import { ColorField } from "@/components/ui/color-field";
import { ControlGroup, Field } from "@/components/ui/controls";
import { Select, SelectContent, SelectField, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SliderField } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { dayTab } from "@/constants/sheets";
import { useSavedState } from "@/hooks/useSavedState";
import { toHexColor } from "@/lib/hex-color";
import { presetInUse } from "@/lib/presets";
import { JANUARY, MOTIFS, SETTINGS, sketchFor, type Motif, type Settings } from "./composition";
import { GROUP_NAMES, getGroup } from "./wallpaper-groups";

/** It opens as its cover still: p6m, long straight lines, 270 px cells (matched against the still). */
const DEFAULTS: Settings = {
  ...JANUARY,
  group: "p6m",
  motifType: "straightLine",
  cellSize: 270,
  motifScale: 7.25,
  strokeWidth: 3,
  showGrid: false
};

/** January's example groups, each with the motif that shows it best. */
const EXAMPLES: Record<string, Partial<Settings>> = {
  "p1, translations only": { group: "p1", cellSize: 150, motifType: "F" },
  "p2, 180° turns": { group: "p2", cellSize: 180, motifType: "arrow" },
  "pm, parallel mirrors": { group: "pm", cellSize: 160, motifType: "F" },
  "p4, 90° turns": { group: "p4", cellSize: 200, motifType: "arrow" },
  "p4m, square and mirrors": { group: "p4m", cellSize: 200, motifType: "L" },
  "p6, 60° turns": { group: "p6", cellSize: 200, motifType: "arrow" },
  "p6m, hexagons and mirrors": { group: "p6m", cellSize: 200, motifType: "triangle" },
  "p3m1, 120° and mirrors": { group: "p3m1", cellSize: 200, motifType: "L" }
};
const EXAMPLE_NAMES = Object.keys(EXAMPLES);

const within = (value: number, min: number, max: number, fallback: number) =>
  Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

/** Saved settings as they can be drawn. */
function drawable(saved: Settings): Settings {
  return {
    group: GROUP_NAMES.includes(saved.group) ? saved.group : DEFAULTS.group,
    cellSize: within(saved.cellSize, 80, 400, DEFAULTS.cellSize),
    showGrid: saved.showGrid,
    backgroundColor: toHexColor(saved.backgroundColor) ?? DEFAULTS.backgroundColor,
    strokeColor: toHexColor(saved.strokeColor) ?? DEFAULTS.strokeColor,
    fillColor: toHexColor(saved.fillColor) ?? DEFAULTS.fillColor,
    motifType: MOTIFS.some((m) => m.value === saved.motifType) ? saved.motifType : DEFAULTS.motifType,
    strokeWidth: within(saved.strokeWidth, 1, 10, DEFAULTS.strokeWidth),
    motifScale: within(saved.motifScale, 0.25, 20, DEFAULTS.motifScale)
  };
}

/**
 * Genuary 2026, day 17, "Wallpaper group", live: a motif repeated across the plane by one of the seventeen wallpaper
 * groups. A visitor picks the group, the motif and its look, as January's controls did.
 */
export default function Day17() {
  const [saved, setSaved] = useSavedState(dayTab(2026, 17), DEFAULTS, 1);
  const settings = useMemo(() => drawable(saved), [saved]);
  const sketch = useMemo(() => sketchFor(settings), [settings]);
  const groupId = useId();
  const motifId = useId();
  const set = (change: Partial<Settings>) => setSaved((previous) => ({ ...previous, ...change }));

  return (
    <>
      <PortCanvas
        sketch={sketch}
        settings={SETTINGS}
        background={settings.backgroundColor}
        label={`A motif repeated across the plane by the ${settings.group} wallpaper group`}
      />
      <SketchControls>
        <ControlGroup title="symmetry">
          <Field label="group" htmlFor={groupId}>
            <Select value={settings.group} onValueChange={(group) => set({ group })}>
              <SelectTrigger id={groupId}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {GROUP_NAMES.map((name) => (
                  <SelectItem key={name} value={name}>
                    {name} · {getGroup(name).orbifold}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <SliderField
            label="cell"
            value={settings.cellSize}
            min={80}
            max={400}
            step={10}
            format={(value) => `${value} px`}
            onChange={(cellSize) => set({ cellSize })}
          />
          <div>
            <Switch checked={settings.showGrid} onCheckedChange={(showGrid) => set({ showGrid })}>
              lattice
            </Switch>
          </div>
        </ControlGroup>
        <ControlGroup title="motif">
          <Field label="motif" htmlFor={motifId}>
            <Select value={settings.motifType} onValueChange={(value) => set({ motifType: value as Motif })}>
              <SelectTrigger id={motifId}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MOTIFS.map(({ value, label }) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <SliderField
            label="line"
            value={settings.strokeWidth}
            min={1}
            max={10}
            step={0.5}
            format={(value) => `${value} px`}
            onChange={(strokeWidth) => set({ strokeWidth })}
          />
          <SliderField
            label="scale"
            value={settings.motifScale}
            min={0.25}
            max={20}
            step={0.25}
            format={(value) => `${value}×`}
            onChange={(motifScale) => set({ motifScale })}
          />
        </ControlGroup>
        <ControlGroup title="colours">
          <ColorField
            label="ground"
            value={settings.backgroundColor}
            onChange={(backgroundColor) => set({ backgroundColor })}
          />
          <ColorField label="line" value={settings.strokeColor} onChange={(strokeColor) => set({ strokeColor })} />
          <ColorField label="fill" value={settings.fillColor} onChange={(fillColor) => set({ fillColor })} />
        </ControlGroup>
        <ControlGroup title="examples">
          <SelectField
            label="example"
            wide
            value={presetInUse(EXAMPLES, settings) ?? ""}
            options={EXAMPLE_NAMES}
            placeholder="none"
            onChange={(name) => set(EXAMPLES[name])}
          />
        </ControlGroup>
      </SketchControls>
    </>
  );
}
