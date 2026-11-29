"use client";

import { useEffect, useMemo, useState } from "react";
import { PortCanvas, type Port2DProps, type PortSettings, type PortSketch } from "@/components/genuary/port/PortCanvas";
import { SketchStatus } from "@/components/shell/contract";
import { createRandom } from "@/components/genuary/2026/lib/random";
import { BACKGROUND, drawPortrait } from "./composition";

/** The photo, published without its metadata (Kjartan's, 2026-11-27: OK to show). */
const PHOTO = "/genuary/2026/inputs/13-photo.avif";
/** January's canvas: the photo's shape at 2048 wide, 2048 by 2040, shown on a square plate. */
const WIDTH = 2048;
const HEIGHT = 2040;
const SETTINGS: PortSettings = { dimensions: [2048, 2048] };
const SEED = 13;

/**
 * The portrait drawn once, at January's size, when the photo has loaded (a resize only scales it); and whether it
 * couldn't be.
 */
function usePortrait(): [HTMLCanvasElement | null, boolean] {
  const [portrait, setPortrait] = useState<HTMLCanvasElement | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const image = new Image();
    image.src = PHOTO;
    image
      .decode()
      .then(() => {
        if (cancelled) return;
        const source = document.createElement("canvas");
        source.width = WIDTH;
        source.height = HEIGHT;
        const sourceContext = source.getContext("2d", { willReadFrequently: true });
        const canvas = document.createElement("canvas");
        canvas.width = WIDTH;
        canvas.height = HEIGHT;
        const context = canvas.getContext("2d");
        if (!sourceContext || !context) return setFailed(true);
        sourceContext.drawImage(image, 0, 0, WIDTH, HEIGHT);
        drawPortrait(context, WIDTH, HEIGHT, sourceContext.getImageData(0, 0, WIDTH, HEIGHT), createRandom(SEED));
        setPortrait(canvas);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return [portrait, failed];
}

/** Genuary 2026, day 13, "Self portrait", live: Kjartan and Esper redrawn from their edges. */
export default function Day13() {
  const [portrait, failed] = usePortrait();
  const sketch = useMemo<PortSketch<Port2DProps> | null>(
    () =>
      portrait
        ? () =>
            ({ context, width, height }) => {
              context.fillStyle = BACKGROUND;
              context.fillRect(0, 0, width, height);
              context.drawImage(portrait, 0, (height - HEIGHT) / 2, WIDTH, HEIGHT);
            }
        : null,
    [portrait]
  );

  return sketch ? (
    <PortCanvas
      sketch={sketch}
      settings={SETTINGS}
      background={BACKGROUND}
      label="A portrait of Kjartan and Esper the cat redrawn as strokes along its edges, in the photo's colours"
    />
  ) : (
    <>
      <div className="absolute inset-0" style={{ background: BACKGROUND }} />
      <SketchStatus>{failed ? "its photo couldn't load" : "loading…"}</SketchStatus>
    </>
  );
}
