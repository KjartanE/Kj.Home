"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { PortCanvas } from "@/components/genuary/port/PortCanvas";
import { SketchControls } from "@/components/shell/contract";
import { ControlGroup, Field } from "@/components/ui/controls";
import { Input } from "@/components/ui/input";
import { dayTab } from "@/constants/sheets";
import { useSavedState } from "@/hooks/useSavedState";
import { createRandom } from "@/components/genuary/2026/lib/random";
import { BACKGROUND, createParticles, retarget, SETTINGS, sketchFor, wordTargets } from "./composition";

const SEED = 5;
const WORD = "GENUARY";
const LONGEST = 12;

const DEFAULTS = { word: WORD };

/** A word as it can be lettered: capitals, no longer than twelve, January's when empty. */
function letterable(word: unknown): string {
  const text = typeof word === "string" ? word.trim().toUpperCase().slice(0, LONGEST) : "";
  return text || WORD;
}

/**
 * Genuary 2026, day 5, "Write “Genuary”", live: particles drifting into the word, holding it and drifting off, every
 * sixteen seconds. A visitor can write another word; the particles flow to it.
 */
export default function Day05() {
  const [saved, setSaved] = useSavedState(dayTab(2026, 5), DEFAULTS, 1);
  const word = letterable(saved.word);
  const [draft, setDraft] = useState<string | null>(null);
  // Made once, from the word it opens on: a new word sends the same particles to it.
  const [opening] = useState(() => {
    const random = createRandom(SEED);
    return { particles: createParticles(wordTargets(word, 2048, 2048), random), random };
  });
  const sketch = useMemo(() => sketchFor(opening.particles, opening.random), [opening]);
  const wordId = useId();

  // A new word sends every particle to a place in it, from wherever it is.
  const lettered = useRef(word);
  useEffect(() => {
    if (lettered.current === word) return;
    lettered.current = word;
    retarget(opening.particles, wordTargets(word, 2048, 2048), opening.random);
  }, [opening, word]);

  return (
    <>
      <PortCanvas
        sketch={sketch}
        settings={SETTINGS}
        background={BACKGROUND}
        label={`Particles drifting together into the word ${word} and apart again`}
      />
      <SketchControls>
        <ControlGroup>
          <Field label="word" htmlFor={wordId}>
            <Input
              id={wordId}
              value={draft ?? word}
              maxLength={LONGEST}
              spellCheck={false}
              autoComplete="off"
              onChange={(event) => setDraft(event.target.value)}
              onBlur={() => {
                if (draft !== null) setSaved({ word: letterable(draft) });
                setDraft(null);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
              }}
            />
          </Field>
        </ControlGroup>
      </SketchControls>
    </>
  );
}
