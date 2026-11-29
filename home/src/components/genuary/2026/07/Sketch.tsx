"use client";

import { useMemo, useState, type PointerEvent } from "react";
import { PortCanvas } from "@/components/genuary/port/PortCanvas";
import { SketchControls, usePlayback } from "@/components/shell/contract";
import { ControlGroup, Hint } from "@/components/ui/controls";
import { SliderField } from "@/components/ui/slider";
import { dayTab } from "@/constants/sheets";
import { useSavedState } from "@/hooks/useSavedState";
import { createRandom } from "@/components/genuary/2026/lib/random";
import { addAgent, createWorld, GRID_SIZE, SETTINGS, sketchFor, UPDATES_PER_SECOND } from "./composition";

const SEED = 7;
const SPEEDS = { min: 5, max: 60, step: 5 };
const DEFAULTS = { speed: UPDATES_PER_SECOND };

/**
 * Genuary 2026, day 7, "Boolean algebra", live: six agents, one per boolean operation, rewriting a grid of bits as they
 * wander it. A visitor sets how fast they go, and can add more.
 */
export default function Day07() {
  const [saved, setSaved] = useSavedState(dayTab(2026, 7), DEFAULTS, 1);
  const speed = Number.isFinite(saved.speed)
    ? Math.min(SPEEDS.max, Math.max(SPEEDS.min, saved.speed))
    : UPDATES_PER_SECOND;
  const [world] = useState(() => createWorld(createRandom(SEED)));
  const sketch = useMemo(() => sketchFor(world), [world]);
  // Handed to every frame, so a change of speed doesn't start it over.
  const params = useMemo(() => ({ speed }), [speed]);
  const { setPaused } = usePlayback();

  // An agent where the plate is pressed; adding one plays it.
  const press = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const cell = (offset: number, length: number) =>
      Math.min(GRID_SIZE - 1, Math.max(0, Math.floor((offset / length) * GRID_SIZE)));
    addAgent(world, cell(event.clientX - box.left, box.width), cell(event.clientY - box.top, box.height));
    setPaused(false);
  };

  return (
    <div className="absolute inset-0 cursor-crosshair" onPointerDown={press}>
      <PortCanvas
        sketch={sketch}
        settings={SETTINGS}
        params={params}
        background="#050505"
        label="Agents for six boolean operations rewriting a grid of bits in their colours as they wander it"
      />
      <SketchControls>
        <ControlGroup>
          <SliderField
            label="speed"
            value={speed}
            {...SPEEDS}
            format={(value) => `${value}/s`}
            onChange={(value) => setSaved((previous) => ({ ...previous, speed: value }))}
          />
          <Hint>click to add an agent</Hint>
        </ControlGroup>
      </SketchControls>
    </div>
  );
}
