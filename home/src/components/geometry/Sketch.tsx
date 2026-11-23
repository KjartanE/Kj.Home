"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SketchControls, SketchStatus, usePausedRef, useStageKeydown } from "@/components/shell/session";
import { useSavedState } from "@/hooks/useSavedState";
import { Controls } from "./Controls";
import { Construction } from "./lib/Construction";
import { GeometrySteps } from "./lib/steps";

const DEFAULTS = { step: 0 };

/** A step index that exists, whatever was saved. */
function toStep(index: number): number {
  return Math.min(Math.max(Math.round(index), 0), GeometrySteps.length - 1);
}

/** Sacred-geometry figures drawn in step by step over a polar grid. */
export default function GeometrySketch() {
  const [saved, setSaved] = useSavedState("geometry", DEFAULTS, 1);
  const step = toStep(saved.step);
  const pausedRef = usePausedRef();
  const containerRef = useRef<HTMLDivElement>(null);
  const constructionRef = useRef<Construction | null>(null);
  const [failed, setFailed] = useState(false);

  const goTo = useCallback((index: number) => setSaved({ step: toStep(index) }), [setSaved]);
  const stepBy = useCallback(
    (delta: number) => setSaved((current) => ({ step: toStep(toStep(current.step) + delta) })),
    [setSaved]
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let construction: Construction;
    try {
      construction = new Construction(container, { isPaused: () => pausedRef.current, onSwipe: stepBy });
    } catch {
      // No WebGL here: say so in the Rail rather than break the page.
      let cancelled = false;
      queueMicrotask(() => {
        if (!cancelled) setFailed(true);
      });
      return () => {
        cancelled = true;
      };
    }

    constructionRef.current = construction;
    return () => {
      constructionRef.current = null;
      construction.dispose();
    };
  }, [pausedRef, stepBy]);

  // Declared after the setup above, so on mount it runs once the construction exists.
  useEffect(() => {
    constructionRef.current?.show(step);
  }, [step]);

  useStageKeydown((event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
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
      {failed ? (
        <SketchStatus>webgl is not available here</SketchStatus>
      ) : (
        <SketchControls>
          <Controls steps={GeometrySteps} step={step} onStep={goTo} />
        </SketchControls>
      )}
    </div>
  );
}
