"use client";

import { PortGL } from "@/components/genuary/port/PortCanvas";
import { SETTINGS, sketch } from "./composition";

const SKETCH = sketch();

/** Genuary 2026, day 12, "Boxes only", live: a cube of 132,651 wireframe boxes, the camera closing in on its centre. */
export default function Day12() {
  return (
    <PortGL
      sketch={SKETCH}
      settings={SETTINGS}
      background="#0a0a12"
      label="A cube of wireframe boxes turning slowly as the camera closes in on the pink box at its centre"
    />
  );
}
