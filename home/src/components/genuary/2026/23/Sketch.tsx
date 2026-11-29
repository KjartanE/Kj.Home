"use client";

import { PortGL } from "@/components/genuary/port/PortCanvas";
import { SETTINGS, sketch } from "./composition";

const SKETCH = sketch();

/** Genuary 2026, day 23, "Transparency", live: a glass cube turning in front of stripes, bending them as it goes. */
export default function Day23() {
  return (
    <PortGL
      sketch={SKETCH}
      settings={SETTINGS}
      background="#ffffff"
      label="A glass cube turning in front of black and white stripes, bending and splitting them into colour at its edges"
    />
  );
}
