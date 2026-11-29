"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { PortCanvas, type PortSettings } from "@/components/genuary/port/PortCanvas";
import { SketchControls, SketchStatus } from "@/components/shell/contract";
import { ControlGroup, Field } from "@/components/ui/controls";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SliderField } from "@/components/ui/slider";
import { dayTab } from "@/constants/sheets";
import { useSavedState } from "@/hooks/useSavedState";
import { BACKGROUND, PATTERN_NAMES, sketchFor, type Pattern, type Pixels, type Settings } from "./composition";

const SETTINGS: PortSettings = { dimensions: [2048, 2048] };

/** The photo it samples: its second kept picture is the photo itself, already on the site. */
const PHOTO = "/genuary/2026/04-2.avif";
/** The photo is sampled at this size: each tile averages a wide patch of it, so finer would add nothing. */
const SAMPLED = 512;

/** It opens as its cover still: 64px tiles, January's mix, 5px lines (matched against the still). */
const DEFAULTS: Settings = { tileSize: 64, pattern: "mixed", lineWidth: 5 };

/** The tile sizes the slider steps through: the photo's resolution, coarse to fine. */
const TILE_SIZES = [512, 384, 256, 192, 128, 96, 80, 64, 48, 40, 32, 24];
const LINE_WIDTHS = { min: 1, max: 12 };

/** The grain in the wood stays put: the same each time it is drawn. */
const GRAIN_SEED = 4;

function nearestStep(tileSize: number): number {
  const distance = (step: number) => Math.abs(Math.log(TILE_SIZES[step] / tileSize));
  return TILE_SIZES.reduce((best, _, step) => (distance(step) < distance(best) ? step : best), 0);
}

/** Saved settings as they can be drawn. */
function drawable(saved: Settings): Settings {
  return {
    tileSize: TILE_SIZES[nearestStep(Number.isFinite(saved.tileSize) && saved.tileSize > 0 ? saved.tileSize : 64)],
    pattern: saved.pattern === "mixed" || PATTERN_NAMES.includes(saved.pattern) ? saved.pattern : "mixed",
    lineWidth: Math.min(LINE_WIDTHS.max, Math.max(LINE_WIDTHS.min, Math.round(saved.lineWidth) || 5))
  };
}

/** The photo's pixels, once loaded, at the size it is sampled at; and whether it couldn't be. */
function usePhoto(): [Pixels | null, boolean] {
  const [pixels, setPixels] = useState<Pixels | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const image = new Image();
    image.src = PHOTO;
    image
      .decode()
      .then(() => {
        if (cancelled) return;
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = SAMPLED;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) return setFailed(true);
        context.drawImage(image, 0, 0, SAMPLED, SAMPLED);
        setPixels(context.getImageData(0, 0, SAMPLED, SAMPLED));
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return [pixels, failed];
}

/**
 * Genuary 2026, day 4, "Lowres", live: Esper drawn in kumiko lattice, a hexagon per sample of the photo. A visitor
 * sets the resolution (the tiles' size), the pattern and the lines' width.
 */
export default function Day04() {
  const [saved, setSaved] = useSavedState(dayTab(2026, 4), DEFAULTS, 1);
  const settings = useMemo(() => drawable(saved), [saved]);
  const [photo, failed] = usePhoto();
  const sketch = useMemo(() => (photo ? sketchFor(settings, photo, GRAIN_SEED) : null), [photo, settings]);
  const patternId = useId();
  const set = (change: Partial<Settings>) => setSaved((previous) => ({ ...previous, ...change }));

  return (
    <>
      {sketch ? (
        <PortCanvas
          sketch={sketch}
          settings={SETTINGS}
          background={BACKGROUND}
          label="Esper the cat drawn at low resolution in Japanese kumiko lattice, a hexagon per sample"
        />
      ) : (
        <>
          <div className="absolute inset-0" style={{ background: BACKGROUND }} />
          <SketchStatus>{failed ? "its photo couldn't load" : "loading…"}</SketchStatus>
        </>
      )}
      <SketchControls>
        <ControlGroup>
          <SliderField
            label="tile"
            value={nearestStep(settings.tileSize)}
            min={0}
            max={TILE_SIZES.length - 1}
            format={(step) => `${TILE_SIZES[step]} px`}
            onChange={(step) => set({ tileSize: TILE_SIZES[step] })}
          />
          <Field label="pattern" htmlFor={patternId}>
            <Select value={settings.pattern} onValueChange={(value) => set({ pattern: value as Pattern | "mixed" })}>
              <SelectTrigger id={patternId}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(["mixed", ...PATTERN_NAMES] as const).map((name) => (
                  <SelectItem key={name} value={name}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <SliderField
            label="line"
            value={settings.lineWidth}
            {...LINE_WIDTHS}
            format={(value) => `${value} px`}
            onChange={(value) => set({ lineWidth: value })}
          />
        </ControlGroup>
      </SketchControls>
    </>
  );
}
