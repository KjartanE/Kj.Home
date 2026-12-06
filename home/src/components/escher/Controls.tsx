"use client";

import type { Dispatch, SetStateAction } from "react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Action, Actions } from "@/components/ui/action";
import { Hint, Readout } from "@/components/ui/controls";
import { SelectField } from "@/components/ui/select";
import { SliderField } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { formatNumber, readNumber } from "@/lib/format";
import { drawsEndless, type EscherStats } from "./EscherView";
import { SCENE_NAMES, SCENES } from "./lib/scenes";
import { RANGES, SCENE_LABELS, type EscherSettings } from "./settings";

interface ControlsProps {
  settings: EscherSettings;
  onChange: Dispatch<SetStateAction<EscherSettings>>;
  stats: EscherStats | null;
  /** This is a phone that can go fullscreen and steer by its motion there. */
  motionHere: boolean;
  onHome: () => void;
  onSavePng: () => void;
  onSaveSvg: () => void;
}

const SCENE_NOTES = {
  "Scaffold Study": "the lattice of House of Stairs' study",
  "Cubic Lattice": "Cubic Space Division: endless every way",
  "Stair Tube": "stairs on the floor, walls and ceiling",
  "Grid Room": "a room ruled on all six faces"
} as const;

/** Scene settings whose names in the source are longer than the Rail's label column. */
const SHORT_LABELS: Record<string, string> = { colsX: "columns", width: "width", radius: "radius" };

/** The scene, the lens, the scene's own structure, the pen, then the view and saving. */
export function Controls({ settings, onChange, stats, motionHere, onHome, onSavePng, onSaveSvg }: ControlsProps) {
  const set =
    <K extends keyof EscherSettings>(key: K) =>
    (value: EscherSettings[K]) =>
      onChange((previous) => ({ ...previous, [key]: value }));
  const scene = SCENES[settings.scene];
  const endless = drawsEndless(settings.scene);
  const setParam = (key: string) => (value: number) =>
    onChange((previous) => ({
      ...previous,
      params: { ...previous.params, [previous.scene]: { ...previous.params[previous.scene], [key]: value } }
    }));

  return (
    <Accordion type="multiple" defaultValue={["scene", "lens", "view"]}>
      <AccordionItem value="scene">
        <AccordionTrigger>scene</AccordionTrigger>
        <AccordionContent>
          <SelectField
            label="scene"
            wide
            value={settings.scene}
            options={SCENE_NAMES}
            format={(name) => SCENE_LABELS[name]}
            onChange={set("scene")}
          />
          <Hint>{SCENE_NOTES[settings.scene]}</Hint>
          <div>
            <Switch checked={settings.solid || endless} onCheckedChange={set("solid")} disabled={endless}>
              solid
            </Switch>
          </div>
          {scene.params.map((param) => (
            <SliderField
              key={param.key}
              label={SHORT_LABELS[param.key] ?? param.label.toLowerCase()}
              value={settings.params[settings.scene][param.key] ?? param.value}
              onChange={(value) => setParam(param.key)(param.int ? Math.round(value) : value)}
              min={param.min}
              max={param.max}
              step={param.int ? 1 : param.step}
              format={(value) => formatNumber(value, param.int ? 0 : 1)}
              parse={readNumber}
            />
          ))}
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="lens">
        <AccordionTrigger>lens</AccordionTrigger>
        <AccordionContent>
          <Readout label="drawing">{stats ? `${stats.mode} · k ${formatNumber(stats.k, 2)}` : "…"}</Readout>
          <SliderField
            label="curvature"
            value={settings.curvature}
            onChange={set("curvature")}
            {...RANGES.curvature}
            format={(value) => formatNumber(value, 3)}
            parse={readNumber}
          />
          <SliderField
            label="view"
            value={settings.fov}
            onChange={set("fov")}
            {...RANGES.fov}
            format={(value) => `${formatNumber(value)}°`}
            parse={readNumber}
          />
          <Hint>{"0 classical · 0.5 stereographic, Escher's arcs · 1 fisheye"}</Hint>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="pen">
        <AccordionTrigger>pen</AccordionTrigger>
        <AccordionContent>
          <SliderField
            label="line"
            value={settings.lineWidth}
            onChange={set("lineWidth")}
            {...RANGES.lineWidth}
            format={(value) => formatNumber(value, 1)}
            parse={readNumber}
          />
          <SliderField
            label="fade from"
            value={settings.fadeLo}
            onChange={set("fadeLo")}
            {...RANGES.fadeLo}
            format={(value) => formatNumber(value, 1)}
            parse={readNumber}
            disabled={!endless}
          />
          <SliderField
            label="fade to"
            value={settings.fadeHi}
            onChange={set("fadeHi")}
            {...RANGES.fadeHi}
            format={(value) => formatNumber(value, 1)}
            parse={readNumber}
            disabled={!endless}
          />
          <Hint>the endless lattice fades out where its bays are this small, in px</Hint>
          <div>
            <Switch checked={settings.grid} onCheckedChange={set("grid")}>
              grid
            </Switch>
          </div>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="view">
        <AccordionTrigger>view</AccordionTrigger>
        <AccordionContent>
          {stats && (
            <Readout label="drawn">
              {stats.gpu
                ? `on the gpu · ${formatNumber(stats.ms, 1)} ms`
                : `${stats.paths.toLocaleString("en")} paths · ${Math.round(stats.ms)} ms${stats.preview ? " · rough" : ""}`}
            </Readout>
          )}
          <Actions>
            <Action onClick={onHome}>home</Action>
            <Action onClick={onSavePng}>save png</Action>
            <Action onClick={onSaveSvg}>save svg</Action>
          </Actions>
          {motionHere && (
            <>
              <div>
                <Switch checked={settings.motion} onCheckedChange={set("motion")}>
                  motion
                </Switch>
              </div>
              <Hint>in fullscreen, turn the phone to look</Hint>
            </>
          )}
          <Hint className="pointer-coarse:hidden">drag to look · scroll to widen the view</Hint>
          <Hint className="hidden pointer-coarse:block">drag to look · pinch to fly · two-finger drag to slide</Hint>
          <Hint>keys: w a s d fly · q down · e up · shift faster · r home</Hint>
          <Hint>svg: A3, endless scenes in three depth bands</Hint>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}
