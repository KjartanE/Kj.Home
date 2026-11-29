"use client";

import { useMemo, useState } from "react";
import { PortCanvas } from "@/components/genuary/port/PortCanvas";
import { createRandom } from "@/components/genuary/2026/lib/random";
import { createWorld, SETTINGS, sketchFor } from "./composition";

/** January's mould grew from random starts; this one grows from a seed, from its first step. */
const SEED = 29;

/** Genuary 2026, day 29, "Genetic evolution and mutation", live: a slime mould's network, a mutation spreading through it. */
export default function Day29() {
  // Made once: a reset mounts the Day again, from its first step.
  const [world] = useState(() => {
    const random = createRandom(SEED);
    return createWorld(() => random.value());
  });
  const sketch = useMemo(() => sketchFor(world), [world]);

  return (
    <PortCanvas
      sketch={sketch}
      settings={SETTINGS}
      background="#0a0a12"
      label="A slime mould's network of veins in blue, an orange mutation spreading through it from one agent"
    />
  );
}
