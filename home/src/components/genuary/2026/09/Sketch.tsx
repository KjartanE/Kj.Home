"use client";

import { PortCanvas } from "@/components/genuary/port/PortCanvas";
import { SETTINGS, sketch } from "./composition";

const SKETCH = sketch();

/** Genuary 2026, day 9, "Crazy automaton", live: every elementary cellular automaton, 25 at a time. */
export default function Day09() {
  return (
    <PortCanvas
      sketch={SKETCH}
      settings={SETTINGS}
      background="#ffffff"
      label="Elementary cellular automata, 25 rules at a time, each grown row by row from a single cell"
    />
  );
}
