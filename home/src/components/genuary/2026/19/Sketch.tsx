"use client";

import { useId, useMemo } from "react";
import { PortCanvas } from "@/components/genuary/port/PortCanvas";
import { SketchControls } from "@/components/shell/contract";
import { Action, Actions } from "@/components/ui/action";
import { ControlGroup, Field, Readout } from "@/components/ui/controls";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { dayTab } from "@/constants/sheets";
import { useSavedState } from "@/hooks/useSavedState";
import { createRandom, randomSeed } from "@/components/genuary/2026/lib/random";
import {
  BACKGROUND,
  buildGrid,
  coverTiles,
  randomTiles,
  SETTINGS,
  sketchFor,
  SYMMETRIES,
  type Symmetry
} from "./composition";

interface Saved {
  symmetry: Symmetry;
  /** The tiles' seed; none for the cover's tiles. */
  seed: number | null;
  gridLines: boolean;
}

/** January picked new tiles on every run; the port opens on its cover's, mirrored both ways as they were. */
const DEFAULTS: Saved = { symmetry: "mirror-both", seed: null, gridLines: false };

/**
 * Genuary 2026, day 19, "16x16", live: a 16 by 16 grid of tiles whose arcs, bars and dots join into black paths. A
 * visitor picks new tiles and their symmetry.
 */
export default function Day19() {
  const [saved, setSaved] = useSavedState(dayTab(2026, 19), DEFAULTS, 1);
  const symmetry = SYMMETRIES.includes(saved.symmetry) ? saved.symmetry : DEFAULTS.symmetry;
  const seed = Number.isFinite(saved.seed) ? saved.seed : null;
  const gridLines = saved.gridLines === true;
  const grid = useMemo(
    () => buildGrid(seed === null ? coverTiles : randomTiles(createRandom(seed)), symmetry),
    [seed, symmetry]
  );
  const sketch = useMemo(() => sketchFor(grid, gridLines), [grid, gridLines]);
  const symmetryId = useId();
  const set = (change: Partial<Saved>) => setSaved((previous) => ({ ...previous, ...change }));

  return (
    <>
      <PortCanvas
        sketch={sketch}
        settings={SETTINGS}
        background={BACKGROUND}
        label="A 16 by 16 grid of tiles whose arcs, bars and dots join into black paths on white"
      />
      <SketchControls>
        <ControlGroup title="tiles">
          <Field label="symmetry" htmlFor={symmetryId}>
            <Select value={symmetry} onValueChange={(value) => set({ symmetry: value as Symmetry })}>
              <SelectTrigger id={symmetryId}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SYMMETRIES.map((name) => (
                  <SelectItem key={name} value={name}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Readout label="tiles">{seed === null ? "the cover's" : `seed ${seed}`}</Readout>
          <Actions>
            <Action onClick={() => set({ seed: randomSeed() })}>new tiles</Action>
          </Actions>
          <div>
            <Switch checked={gridLines} onCheckedChange={(on) => set({ gridLines: on })}>
              grid lines
            </Switch>
          </div>
        </ControlGroup>
      </SketchControls>
    </>
  );
}
