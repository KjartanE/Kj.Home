"use client";

import { useEffect, useRef, useState } from "react";
import { SketchControls, SketchStatus, useStageKeydown } from "@/components/shell/session";
import { Action, Actions } from "@/components/ui/action";
import { ControlGroup, Hint, Readout } from "@/components/ui/controls";
import { Switch } from "@/components/ui/switch";
import { useSavedState } from "@/hooks/useSavedState";
import type { DD } from "./computeOrbit";
import { createExplorer, type Explorer, type OrbitStats } from "./explorer";
import { HoldAction } from "./HoldAction";

/**
 * Saved state: the view exactly as the explorer holds it (the centre as double-double [hi, lo]
 * pairs, and the zoom), so a deep zoom comes back to the same spot, plus the debug palette.
 */
const DEFAULTS: { centerX: DD; centerY: DD; zoom: number; debug: boolean } = {
  centerX: [0, 0],
  centerY: [0, 0],
  zoom: 1,
  debug: false
};

type Step = (explorer: Explorer) => void;

/** The navigation pad, in Rail order. Each one repeats while held. */
const PAD: { glyph: string; label: string; step: Step }[] = [
  { glyph: "←", label: "pan left", step: (explorer) => explorer.move("left") },
  { glyph: "↑", label: "pan up", step: (explorer) => explorer.move("up") },
  { glyph: "↓", label: "pan down", step: (explorer) => explorer.move("down") },
  { glyph: "→", label: "pan right", step: (explorer) => explorer.move("right") },
  { glyph: "+", label: "zoom in", step: (explorer) => explorer.zoomIn() },
  { glyph: "−", label: "zoom out", step: (explorer) => explorer.zoomOut() }
];

/** Keys that step the view; holding one repeats it. */
const STEP_KEYS = new Map<string, Step>([
  ["ArrowLeft", (explorer) => explorer.move("left")],
  ["ArrowUp", (explorer) => explorer.move("up")],
  ["ArrowDown", (explorer) => explorer.move("down")],
  ["ArrowRight", (explorer) => explorer.move("right")],
  ["=", (explorer) => explorer.zoomIn()],
  ["+", (explorer) => explorer.zoomIn()],
  ["-", (explorer) => explorer.zoomOut()]
]);

/** `1.15x`, `2.35e12x`, `4.00x out`. */
function formatZoom(zoom: number): string {
  const magnitude = zoom >= 1 ? zoom : 1 / zoom;
  const text = magnitude < 1e4 ? magnitude.toFixed(2) : magnitude.toExponential(2).replace("e+", "e");
  return zoom >= 1 ? `${text}x` : `${text}x out`;
}

/** A deep-zoom Mandelbrot explorer: drag to pan, scroll to zoom about the cursor. */
export default function MandelbrotSketch() {
  const [saved, setSaved] = useSavedState("mandelbrot", DEFAULTS, 1);
  // The view the explorer opens on. From then on the explorer owns the view and reports where it settles.
  const [opening] = useState(saved);
  const containerRef = useRef<HTMLDivElement>(null);
  const explorerRef = useRef<Explorer | null>(null);
  const [zoom, setZoom] = useState(saved.zoom);
  const [computing, setComputing] = useState(false);
  const [orbit, setOrbit] = useState<OrbitStats | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let explorer: Explorer;
    try {
      explorer = createExplorer(container, opening, {
        onZoom: setZoom,
        onSettle: (view) => setSaved((state) => ({ ...state, ...view })),
        onComputing: setComputing,
        onOrbit: setOrbit
      });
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

    explorerRef.current = explorer;
    return () => {
      explorerRef.current = null;
      explorer.dispose();
    };
  }, [opening, setSaved]);

  // Declared after the setup above, so on mount it runs once the explorer exists.
  const { debug } = saved;
  useEffect(() => {
    explorerRef.current?.setDebug(debug);
  }, [debug]);

  const run = (step: Step) => {
    const explorer = explorerRef.current;
    if (explorer) step(explorer);
  };
  const setDebug = (on: boolean) => setSaved((state) => ({ ...state, debug: on }));
  const resetView = () => run((explorer) => explorer.resetView());

  useStageKeydown((event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const step = STEP_KEYS.get(event.key);
    if (step) {
      run(step);
    } else if (event.key === "r" || event.key === "R") {
      if (!event.repeat) resetView();
    } else if (event.key === "d" || event.key === "D") {
      if (!event.repeat) setSaved((state) => ({ ...state, debug: !state.debug }));
    } else {
      return;
    }
    event.preventDefault();
  });

  return (
    <>
      <div ref={containerRef} className="relative h-full w-full" />
      {failed ? (
        <SketchStatus>webgl is not available here</SketchStatus>
      ) : (
        <>
          {computing && <SketchStatus>computing reference orbit…</SketchStatus>}
          <SketchControls>
            <ControlGroup title="view">
              <Readout label="zoom">{formatZoom(zoom)}</Readout>
              <Actions>
                {PAD.map(({ glyph, label, step }) => (
                  <HoldAction key={label} label={label} onStep={() => run(step)}>
                    {glyph}
                  </HoldAction>
                ))}
              </Actions>
              <Actions>
                <Action onClick={resetView}>reset view</Action>
              </Actions>
            </ControlGroup>
            <ControlGroup>
              <Switch checked={debug} onCheckedChange={setDebug}>
                debug
              </Switch>
              {debug && (
                <>
                  {orbit && (
                    <>
                      <Readout label="orbit">
                        {orbit.length.toLocaleString("en-US")} / {orbit.targetIter.toLocaleString("en-US")}
                      </Readout>
                      <Readout label="reference">
                        {orbit.length < orbit.targetIter ? "escaped early" : "full depth"}
                      </Readout>
                    </>
                  )}
                  <Readout label="red">iter ceiling</Readout>
                  <Readout label="green">clean escape</Readout>
                  <Readout label="cyan">bla-dominated</Readout>
                  <Readout label="blue">direct-qs fallback</Readout>
                  <Readout label="magenta">glitched</Readout>
                </>
              )}
            </ControlGroup>
            <ControlGroup>
              <Hint>drag to pan · scroll to zoom</Hint>
              <Hint>
                keys: ← ↑ ↓ → pan · + − zoom
                <br />r reset view · d debug
              </Hint>
            </ControlGroup>
          </SketchControls>
        </>
      )}
    </>
  );
}
