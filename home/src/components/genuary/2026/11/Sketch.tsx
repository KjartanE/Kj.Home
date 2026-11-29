"use client";

import { PortGL, type PortSettings } from "@/components/genuary/port/PortCanvas";
import { SketchControls } from "@/components/shell/contract";
import { ControlGroup, Hint } from "@/components/ui/controls";
import { sketch } from "./quine";

const SETTINGS: PortSettings = { dimensions: [2048, 2048], animate: true };
/** Seen from where its cover still was taken (January's camera, orbited by hand), not January's opening view. */
const SKETCH = sketch([4.11, -2.02, -4.9]);

/** Genuary 2026, day 11, "Quine", live: a torus wearing its own source, the port's own file. */
export default function Day11() {
  return (
    <>
      <PortGL
        sketch={SKETCH}
        settings={SETTINGS}
        background="#0a0a0a"
        label="A torus wearing its own source code in white monospace, turning slowly"
      />
      <SketchControls>
        <ControlGroup>
          <Hint>drag to orbit · scroll to zoom</Hint>
        </ControlGroup>
      </SketchControls>
    </>
  );
}
