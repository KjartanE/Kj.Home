"use client";

import { PortCanvas } from "@/components/genuary/port/PortCanvas";
import { SETTINGS, sketch } from "./composition";

const SKETCH = sketch();

/** Genuary 2026, day 18, "Unexpected path", live: an island curve drawn out as a route, right angle by right angle. */
export default function Day18() {
  return (
    <PortCanvas
      sketch={SKETCH}
      settings={SETTINGS}
      background="#050508"
      label="An island curve drawn out as a glowing route, every turn a right angle, cyan through magenta to coral"
    />
  );
}
