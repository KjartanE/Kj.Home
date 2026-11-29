"use client";

import { useEffect, useRef, type MutableRefObject } from "react";
import { NO_WEBGL, usePaper, usePausedRef } from "@/components/shell/contract";
import type { BrushMode } from "./lib/brush";
import { PenroseDrawing, type Progress } from "./PenroseDrawing";
import type { PenroseSettings } from "./settings";

interface PatchProps {
  settings: PenroseSettings;
  brush: BrushMode;
  onProgress: (progress: Progress) => void;
  /** Set to the drawing while it is on the Stage, for the Controls' redraw, finish and save. */
  drawingRef: MutableRefObject<PenroseDrawing | null>;
  /** Told when the drawing can't start (no WebGL). */
  onFail: (message: string) => void;
}

/** The patch the L-system's pen grows, generation after generation, and the visitor's hand refines. */
export function Patch({ settings, brush, onProgress, drawingRef, onFail }: PatchProps) {
  const paper = usePaper();
  const pausedRef = usePausedRef();
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let drawing: PenroseDrawing;
    try {
      drawing = new PenroseDrawing(container, () => pausedRef.current, onProgress);
    } catch {
      // No WebGL here: say so in the Rail rather than break the page.
      onFail(NO_WEBGL);
      return;
    }

    drawingRef.current = drawing;
    return () => {
      drawingRef.current = null;
      drawing.dispose();
    };
  }, [pausedRef, onProgress, onFail, drawingRef]);

  // Declared after the setup above, so on mount they run once the drawing exists.
  useEffect(() => {
    drawingRef.current?.configure(settings, paper);
  }, [settings, paper, drawingRef]);

  useEffect(() => {
    drawingRef.current?.setBrush(brush);
  }, [brush, drawingRef]);

  // Drags draw on the tiling, so they never scroll the page or select text.
  return <div ref={containerRef} className="absolute inset-0 touch-none select-none" />;
}
