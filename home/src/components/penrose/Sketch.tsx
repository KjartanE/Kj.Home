"use client";

import { useCallback, useRef, useState } from "react";
import {
  SketchControls,
  SketchStatus,
  usePaper,
  useSheetStill,
  useSketchFailure,
  useStageKeydown
} from "@/components/shell/contract";
import { useSavedState } from "@/hooks/useSavedState";
import { downloadBlob } from "@/lib/download";
import { onPaper } from "@/lib/paper";
import { Controls } from "./Controls";
import type { BrushMode } from "./lib/brush";
import type { View } from "./lib/plane";
import { Patch } from "./Patch";
import { clampWhole, type PenroseDrawing, type Progress } from "./PenroseDrawing";
import { Plane, type PlaneStats } from "./Plane";
import { DEFAULTS, ITERATIONS, LINE } from "./settings";

/**
 * Penrose Tiling: an L-system's pen grows the tiling one generation at a time, each finer than the last, and the hand
 * refines it; or, set to the infinite plane, the tiling goes on forever under the visitor's pan and zoom.
 */
export default function PenroseSketch() {
  // Version 2: the settings are the pen's now, not the kaleidoscope's.
  const [settings, setSettings] = useSavedState("penrose", DEFAULTS, 2);
  const paper = usePaper();
  // The drawing opens finished, so the Rail does too.
  const [progress, setProgress] = useState<Progress>(() => ({
    generation: clampWhole(settings.iterations, ITERATIONS),
    percent: 100
  }));
  const [brush, setBrush] = useState<BrushMode>("finer");
  const [stats, setStats] = useState<PlaneStats | null>(null);
  const drawingRef = useRef<PenroseDrawing | null>(null);
  const planeSvgRef = useRef<(() => string) | null>(null);
  const [failure, fail] = useSketchFailure();
  // Nothing on the plane moves on its own.
  useSheetStill(settings.plane ? true : null);

  useStageKeydown((event) => {
    if (settings.plane) return;
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    setSettings((previous) => ({ ...previous, iterations: clampWhole(previous.iterations + step, ITERATIONS) }));
  });

  const onView = useCallback((view: View) => setSettings((previous) => ({ ...previous, view })), [setSettings]);

  const saveSvg = () => {
    const svg = settings.plane ? planeSvgRef.current?.() : drawingRef.current?.svg();
    const name = settings.plane ? `penrose_plane_${Date.now()}.svg` : `penrose_${Date.now()}.svg`;
    if (svg) downloadBlob(new Blob([svg], { type: "image/svg+xml" }), name);
  };

  return (
    <div className="relative h-full w-full">
      {settings.plane ? (
        <Plane
          view={settings.view}
          onView={onView}
          onStats={setStats}
          line={onPaper(settings.line, LINE, paper)}
          hatch={settings.hatch}
          background={settings.grid ? null : paper.paper}
          svgRef={planeSvgRef}
        />
      ) : (
        <Patch settings={settings} brush={brush} onProgress={setProgress} drawingRef={drawingRef} onFail={fail} />
      )}
      {/* Without WebGL the patch can't be drawn, but the plane can: its switch stays in the Rail. */}
      {failure && !settings.plane && <SketchStatus>{failure}</SketchStatus>}
      <SketchControls>
        <Controls
          settings={settings}
          onChange={setSettings}
          progress={progress}
          patchFailed={failure !== null}
          stats={stats}
          onRedraw={() => drawingRef.current?.redraw()}
          onFinish={() => drawingRef.current?.finish()}
          brush={brush}
          onBrush={setBrush}
          onSaveSvg={saveSvg}
        />
      </SketchControls>
    </div>
  );
}
