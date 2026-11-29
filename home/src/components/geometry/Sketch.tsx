"use client";

import { useCallback, useEffect, useRef } from "react";
import {
  NO_WEBGL,
  SketchControls,
  SketchStatus,
  usePaper,
  usePausedRef,
  useSketchFailure,
  useStageKeydown
} from "@/components/shell/contract";
import { useSavedState } from "@/hooks/useSavedState";
import { Controls } from "./Controls";
import { Construction } from "./lib/Construction";
import { GeometrySteps } from "./lib/steps";

const DEFAULTS = {
  step: 0,
  /** On, the construction is drawn over the Paper's ruling; off, on the plain Paper. */
  grid: true
};

/** A step index that exists, whatever was saved. */
function toStep(index: number): number {
  return Math.min(Math.max(Math.round(index), 0), GeometrySteps.length - 1);
}

/** Compass constructions and the five Platonic solids, drawn in step by step over a polar grid, each with a note. */
export default function GeometrySketch() {
  // Version 2 reordered and renamed the steps: a saved step from before would land on a different figure.
  const [saved, setSaved] = useSavedState("geometry", DEFAULTS, 2);
  const step = toStep(saved.step);
  const paper = usePaper();
  const pausedRef = usePausedRef();
  const containerRef = useRef<HTMLDivElement>(null);
  const constructionRef = useRef<Construction | null>(null);
  const [failure, fail] = useSketchFailure();

  const goTo = useCallback((index: number) => setSaved((current) => ({ ...current, step: toStep(index) })), [setSaved]);
  const stepBy = useCallback(
    (delta: number) => setSaved((current) => ({ ...current, step: toStep(toStep(current.step) + delta) })),
    [setSaved]
  );
  // What the construction is built with; later changes reach it through `setGrid` and `setPaper`.
  const gridRef = useRef(saved.grid);
  const paperRef = useRef(paper);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let construction: Construction;
    try {
      construction = new Construction(container, {
        grid: gridRef.current,
        paper: paperRef.current,
        isPaused: () => pausedRef.current,
        onSwipe: stepBy
      });
    } catch {
      // No WebGL here: say so in the Rail rather than break the page.
      fail(NO_WEBGL);
      return;
    }

    constructionRef.current = construction;
    return () => {
      constructionRef.current = null;
      construction.dispose();
    };
  }, [pausedRef, stepBy, fail]);

  // Declared after the setup above, so on mount it runs once the construction exists.
  useEffect(() => {
    constructionRef.current?.show(step);
  }, [step]);

  useEffect(() => {
    gridRef.current = saved.grid;
    constructionRef.current?.setGrid(saved.grid);
  }, [saved.grid]);

  useEffect(() => {
    paperRef.current = paper;
    constructionRef.current?.setPaper(paper);
  }, [paper]);

  useStageKeydown((event) => {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      stepBy(-1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      stepBy(1);
    }
  });

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} className="absolute inset-0 touch-none" />
      {failure ? (
        <SketchStatus>{failure}</SketchStatus>
      ) : (
        <SketchControls>
          <Controls
            steps={GeometrySteps}
            step={step}
            onStep={goTo}
            grid={saved.grid}
            onGrid={(grid) => setSaved((current) => ({ ...current, grid }))}
          />
        </SketchControls>
      )}
    </div>
  );
}
