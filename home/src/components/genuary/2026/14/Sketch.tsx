"use client";

import { PortCanvas } from "@/components/genuary/port/PortCanvas";
import { SETTINGS, sketchFor } from "./composition";

const SKETCH = sketchFor(14);

/** Genuary 2026, day 14, "Everything fits perfectly", live: a new packing of an 8 by 8 grid every four seconds. */
export default function Day14() {
  return (
    <PortCanvas
      sketch={SKETCH}
      settings={SETTINGS}
      background="#0a0a12"
      label="Coloured blocks sliding in from the sides to fill an 8 by 8 grid exactly, a new packing every four seconds"
    />
  );
}
