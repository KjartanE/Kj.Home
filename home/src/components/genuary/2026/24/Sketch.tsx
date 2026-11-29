"use client";

import { PortCanvas } from "@/components/genuary/port/PortCanvas";
import { SETTINGS, sketch } from "./composition";

const SKETCH = sketch();

/**
 * Genuary 2026, day 24, "Perfectionist's nightmare", live: a well of falling blocks playing itself so that no row ever
 * fills.
 */
export default function Day24() {
  return (
    <PortCanvas
      sketch={SKETCH}
      settings={SETTINGS}
      background="#111318"
      label="White blocks falling into a dark well, stacking so that not one row is ever completed"
    />
  );
}
