"use client";

import { useMemo, useState, type PointerEvent } from "react";
import { PortCanvas } from "@/components/genuary/port/PortCanvas";
import { SketchControls, usePlayback } from "@/components/shell/contract";
import { ControlGroup, Hint } from "@/components/ui/controls";
import { createRandom } from "@/components/genuary/2026/lib/random";
import { createWorld, SETTINGS, shine, SIZE, sketchFor, smileyEdges } from "./composition";

const SEED = 6;

/**
 * Genuary 2026, day 6, "Lights on/off", live: bursts of light from the centre lighting a smiley's edges as they glance
 * off them. A click shines more light from where it lands.
 */
export default function Day06() {
  const [world] = useState(() => createWorld(smileyEdges(), createRandom(SEED), SIZE, SIZE));
  const sketch = useMemo(() => sketchFor(world), [world]);
  const { setPaused } = usePlayback();

  // Light from where the plate is pressed; switching a light on plays it.
  const press = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    shine(world, ((event.clientX - box.left) / box.width) * SIZE, ((event.clientY - box.top) / box.height) * SIZE);
    setPaused(false);
  };

  return (
    <div className="absolute inset-0 cursor-crosshair" onPointerDown={press}>
      <PortCanvas
        sketch={sketch}
        settings={SETTINGS}
        background="#000000"
        label="Bursts of light from the centre lighting up the edges of a smiley as they glance off them"
      />
      <SketchControls>
        <ControlGroup>
          <Hint>click to shine a light</Hint>
        </ControlGroup>
      </SketchControls>
    </div>
  );
}
