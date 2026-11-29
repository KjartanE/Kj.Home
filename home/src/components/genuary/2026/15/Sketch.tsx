"use client";

import { PortGL } from "@/components/genuary/port/PortCanvas";
import { SketchControls } from "@/components/shell/contract";
import { ControlGroup, Hint } from "@/components/ui/controls";
import { SETTINGS, sketch } from "./composition";

const SKETCH = sketch();

/**
 * Genuary 2026, day 15, "Create an invisible object where only the shadows can be seen", live: Kjartan's initials,
 * invisible, turning in a white room, seen only by the red, green and blue shadows they cast.
 */
export default function Day15() {
  return (
    <>
      <PortGL
        sketch={SKETCH}
        settings={SETTINGS}
        background="#000000"
        label="An invisible kj turning in a white room, seen only by its red, green and blue shadows"
      />
      <SketchControls>
        <ControlGroup>
          <Hint>drag to orbit · scroll to zoom</Hint>
        </ControlGroup>
      </SketchControls>
    </>
  );
}
