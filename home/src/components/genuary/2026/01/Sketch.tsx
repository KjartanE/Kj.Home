"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { SketchControls } from "@/components/shell/contract";
import { ColorField } from "@/components/ui/color-field";
import { ControlGroup } from "@/components/ui/controls";
import { SliderField } from "@/components/ui/slider";
import { dayTab } from "@/constants/sheets";
import { useSavedState } from "@/hooks/useSavedState";
import { toHexColor } from "@/lib/hex-color";
import { bufferSize, observeBox, type PageBox } from "@/lib/observe-size";
import { BACKGROUND, CANVAS_SIDE, composition, DEFAULTS, OUTLINE, type Settings, type Tile } from "./composition";

/** How many gliders a chain may have: at a dozen the big cubes' chains already run far off the plate. */
const GLIDERS = { min: 0, max: 12 };

/** Saved settings as they can be drawn: a colour that reads as one, and a whole number of gliders in range. */
function drawable(settings: Settings): Settings {
  const gliders = Number.isFinite(settings.gliders) ? Math.round(settings.gliders) : DEFAULTS.gliders;
  return {
    colour: toHexColor(settings.colour) ?? DEFAULTS.colour,
    gliders: Math.min(GLIDERS.max, Math.max(GLIDERS.min, gliders))
  };
}

/**
 * Paints the tiles on the canvas, one unit of its buffer to a device pixel: January's black, then January's 2048
 * canvas scaled to fill this one and centred on it, every tile filled and outlined as January painted them.
 */
function paint(canvas: HTMLCanvasElement, box: PageBox, tiles: readonly Tile[]) {
  const { width, height } = bufferSize(box);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const context = canvas.getContext("2d");
  if (!context) return;
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.fillStyle = BACKGROUND;
  context.fillRect(0, 0, width, height);
  const scale = Math.min(width, height) / CANVAS_SIDE;
  context.setTransform(scale, 0, 0, scale, (width - CANVAS_SIDE * scale) / 2, (height - CANVAS_SIDE * scale) / 2);
  context.strokeStyle = OUTLINE.colour;
  context.lineWidth = OUTLINE.width;
  for (const tile of tiles) {
    context.beginPath();
    tile.points.forEach(([x, y], index) => (index === 0 ? context.moveTo(x, y) : context.lineTo(x, y)));
    context.closePath();
    context.fillStyle = tile.fill;
    context.fill();
    context.stroke();
  }
}

/**
 * Genuary 2026, day 1, "One color, one shape", live: isometric cubes and their chains of gliders, every face one
 * rhombus, every shade one colour fading toward black. It draws January's picture on its plate and stays still; a visitor
 * picks the colour and how far the chains run.
 */
export default function Day01() {
  const [settings, setSettings] = useSavedState(dayTab(2026, 1), DEFAULTS, 1);
  const { colour, gliders } = drawable(settings);
  const tiles = useMemo(() => composition({ colour, gliders }), [colour, gliders]);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [box, setBox] = useState<PageBox | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas) return observeBox(canvas, setBox);
  }, []);

  useEffect(() => {
    if (canvasRef.current && box) paint(canvasRef.current, box, tiles);
  }, [box, tiles]);

  return (
    <>
      <canvas
        ref={canvasRef}
        role="img"
        aria-label="Isometric cubes and chains of gliders, every face one rhombus, in shades of one colour"
        className="absolute inset-0 block h-full w-full"
        // Black before its first paint, so once loaded the plate doesn't flash the Paper.
        style={{ background: BACKGROUND }}
      />
      <SketchControls>
        <ControlGroup>
          <ColorField
            label="colour"
            value={colour}
            onChange={(hex) => setSettings((previous) => ({ ...previous, colour: hex }))}
          />
          <SliderField
            label="gliders"
            value={gliders}
            min={GLIDERS.min}
            max={GLIDERS.max}
            onChange={(value) => setSettings((previous) => ({ ...previous, gliders: value }))}
          />
        </ControlGroup>
      </SketchControls>
    </>
  );
}
