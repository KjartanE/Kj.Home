"use client";

import { useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import {
  NO_WEBGL2,
  SketchControls,
  SketchStatus,
  usePaper,
  useSketchFailure,
  useStageKeydown
} from "@/components/shell/contract";
import { Action, Actions } from "@/components/ui/action";
import { ControlGroup, Hint, Readout } from "@/components/ui/controls";
import { SelectField } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useSavedState } from "@/hooks/useSavedState";
import { useStatusLine } from "@/hooks/useStatusLine";
import { downloadBlob } from "@/lib/download";
import { formatZoom } from "./coordinates";
import {
  createExplorer,
  LOOKS,
  type Explorer,
  type Look,
  type OrbitStats,
  type PassStats,
  type Point
} from "./explorer";
import { HoldAction } from "./HoldAction";
import { HOME } from "./MandelbrotNavigation";
import { SavedViews } from "./SavedViews";
import { viewFromPng } from "./views";

/**
 * Saved state: the view exactly as the explorer holds it (the centre as decimal strings, exact at
 * any depth, and the zoom as log2), so a deep zoom comes back to the same spot, plus the look
 * and the debug palette. Version 2: version 1 kept the centre as double-double pairs, good only
 * to about 1e28.
 */
const DEFAULTS: { centerX: string; centerY: string; zoomLog2: number; look: Look; debug: boolean } = {
  ...HOME,
  look: "ink",
  debug: false
};
const SAVED_STATE_VERSION = 2;

/** A step of the view; `fast` (Shift held) makes zoom steps 8× instead of 1.2×. */
type Step = (explorer: Explorer, fast: boolean) => void;

/** The navigation pad, in Rail order. Each one repeats while held. */
const PAD: { glyph: string; label: string; step: Step }[] = [
  { glyph: "←", label: "pan left", step: (explorer) => explorer.move("left") },
  { glyph: "↑", label: "pan up", step: (explorer) => explorer.move("up") },
  { glyph: "↓", label: "pan down", step: (explorer) => explorer.move("down") },
  { glyph: "→", label: "pan right", step: (explorer) => explorer.move("right") },
  { glyph: "+", label: "zoom in", step: (explorer, fast) => explorer.zoomIn(fast) },
  { glyph: "−", label: "zoom out", step: (explorer, fast) => explorer.zoomOut(fast) }
];

/**
 * Keys that step the view; holding one repeats it. Shift makes zoom keys 8×: on US layouts `+`
 * and `_` are the shifted `=` and `-`, so they are listed too.
 */
const STEP_KEYS = new Map<string, Step>([
  ["ArrowLeft", (explorer) => explorer.move("left")],
  ["ArrowUp", (explorer) => explorer.move("up")],
  ["ArrowDown", (explorer) => explorer.move("down")],
  ["ArrowRight", (explorer) => explorer.move("right")],
  ["=", (explorer, fast) => explorer.zoomIn(fast)],
  ["+", (explorer, fast) => explorer.zoomIn(fast)],
  ["-", (explorer, fast) => explorer.zoomOut(fast)],
  ["_", (explorer, fast) => explorer.zoomOut(fast)]
]);

/** Debug Readout labels for each pass's GPU time. */
const PASS_LABELS: Record<PassStats["kind"], string> = { preview: "preview", full: "full res", supersample: "2× res" };

/** "nucleus, period 998", "centre, escapes at 3,085" or "centre, 40,376 iterations". */
function describeReference({ kind, period, length }: OrbitStats): string {
  if (kind === "periodic") return `nucleus, period ${period.toLocaleString("en-US")}`;
  if (kind === "escaped") return `centre, escapes at ${(length - 1).toLocaleString("en-US")}`;
  return `centre, ${(length - 1).toLocaleString("en-US")} iterations`;
}

/**
 * The centre, and the point under the pointer: the last one it was over, shown faint once it has
 * left the Stage (so the Rail doesn't jump as it crosses to it).
 */
interface Position {
  centre: Point;
  cursor: Point | null;
  hovering: boolean;
}

/** A coordinate in a Readout: long ones wrap anywhere, and the space standing in for a minus stays. */
function Coordinate({ children }: { children: ReactNode }) {
  return <span className="break-all whitespace-pre-wrap">{children}</span>;
}

/** A deep-zoom Mandelbrot explorer: drag to pan, scroll or pinch to zoom about the cursor, double-tap to zoom in. */
export default function MandelbrotSketch() {
  const [saved, setSaved] = useSavedState("mandelbrot", DEFAULTS, SAVED_STATE_VERSION);
  // The view the explorer opens on. From then on the explorer owns the view and reports where it settles.
  const [opening] = useState(saved);
  const containerRef = useRef<HTMLDivElement>(null);
  const explorerRef = useRef<Explorer | null>(null);
  const [zoomLog2, setZoomLog2] = useState(saved.zoomLog2);
  const [computing, setComputing] = useState<{ fraction: number | null } | null>(null);
  const [orbit, setOrbit] = useState<OrbitStats | null>(null);
  const [passes, setPasses] = useState<Partial<Record<PassStats["kind"], PassStats>>>({});
  const [contextLost, setContextLost] = useState<"lost" | "gone" | null>(null);
  const [position, setPosition] = useState<Position | null>(null);
  const [failure, fail] = useSketchFailure();
  const [status, say] = useStatusLine();
  const paper = usePaper();

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let explorer: Explorer;
    try {
      explorer = createExplorer(container, opening, {
        onZoom: setZoomLog2,
        onSettle: (view) => setSaved((state) => ({ ...state, ...view })),
        onComputing: setComputing,
        onOrbit: setOrbit,
        onPass: (pass) => setPasses((last) => ({ ...last, [pass.kind]: pass })),
        onContextLost: setContextLost,
        onCoordinates: ({ centre, cursor }) =>
          setPosition((last) => ({ centre, cursor: cursor ?? last?.cursor ?? null, hovering: cursor !== null }))
      });
    } catch {
      // No WebGL2 here: say so in the Rail rather than break the page.
      fail(NO_WEBGL2);
      return;
    }

    explorerRef.current = explorer;
    return () => {
      explorerRef.current = null;
      explorer.dispose();
    };
  }, [opening, setSaved, fail]);

  // Declared after the setup above, so on mount it runs once the explorer exists.
  const { debug } = saved;
  useEffect(() => {
    explorerRef.current?.setDebug(debug);
  }, [debug]);

  // A saved look this Sketch doesn't know (an older or hand-edited save) opens in ink.
  const look = LOOKS.includes(saved.look) ? saved.look : DEFAULTS.look;
  useEffect(() => {
    explorerRef.current?.setLook(look);
  }, [look]);

  useEffect(() => {
    explorerRef.current?.setPaper(paper.paper, paper.ink);
  }, [paper]);

  const run = (step: Step, fast = false) => {
    const explorer = explorerRef.current;
    if (explorer) step(explorer, fast);
  };
  const setDebug = (on: boolean) => setSaved((state) => ({ ...state, debug: on }));
  const setLook = (next: Look) => setSaved((state) => ({ ...state, look: next }));
  const resetView = () => run((explorer) => explorer.resetView());

  const savePng = () => {
    const explorer = explorerRef.current;
    if (!explorer) return;
    say("saving a png once the image is finished…");
    explorer.saveImage().then(
      ({ png, width, height }) => {
        downloadBlob(png, `mandelbrot_${Date.now()}.png`);
        say(`saved a ${width}×${height} png`);
      },
      (error: Error) => say(`no png: ${error.message}`)
    );
  };

  // A png saved here carries its view: dropping one on the Stage goes back there.
  const onDragOver = (event: DragEvent) => {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  };
  const onDrop = (event: DragEvent) => {
    const file = event.dataTransfer.files[0];
    if (!file) return;
    event.preventDefault();
    file.arrayBuffer().then(
      (buffer) => {
        const view = viewFromPng(new Uint8Array(buffer), file.name);
        if (!view) {
          say("that file has no view in it");
          return;
        }
        explorerRef.current?.goTo(view);
        say("went to the png's view");
      },
      () => say("couldn't read that file")
    );
  };

  useStageKeydown((event) => {
    const step = STEP_KEYS.get(event.key);
    if (step) {
      run(step, event.shiftKey);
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
      <div ref={containerRef} className="relative h-full w-full" onDragOver={onDragOver} onDrop={onDrop} />
      {failure ? (
        <SketchStatus>{failure}</SketchStatus>
      ) : (
        <>
          {computing && (
            <SketchStatus>
              computing reference orbit…{computing.fraction === null ? "" : ` ${Math.floor(computing.fraction * 100)}%`}
            </SketchStatus>
          )}
          {contextLost === "lost" && <SketchStatus>webgl context lost, waiting for it back…</SketchStatus>}
          {contextLost === "gone" && <SketchStatus>webgl context lost: reset to start again</SketchStatus>}
          {status && <SketchStatus>{status}</SketchStatus>}
          <SketchControls>
            <ControlGroup title="view">
              <Readout label="zoom">{formatZoom(zoomLog2)}</Readout>
              <Actions>
                {PAD.map(({ glyph, label, step }) => (
                  <HoldAction key={label} label={label} onStep={(fast) => run(step, fast)}>
                    {glyph}
                  </HoldAction>
                ))}
              </Actions>
              <Actions>
                <Action onClick={resetView}>reset view</Action>
                <Action onClick={savePng}>save png</Action>
              </Actions>
            </ControlGroup>
            {/* After the pad, so its buttons stay put as deeper zooms lengthen the coordinates. */}
            {position && (
              <ControlGroup>
                <Readout label="centre x">
                  <Coordinate>{position.centre.x}</Coordinate>
                </Readout>
                <Readout label="centre y">
                  <Coordinate>{position.centre.y}</Coordinate>
                </Readout>
                {position.cursor && (
                  <>
                    <Readout label="cursor x" className={position.hovering ? undefined : "text-ink-soft"}>
                      <Coordinate>{position.cursor.x}</Coordinate>
                    </Readout>
                    <Readout label="cursor y" className={position.hovering ? undefined : "text-ink-soft"}>
                      <Coordinate>{position.cursor.y}</Coordinate>
                    </Readout>
                  </>
                )}
              </ControlGroup>
            )}
            <ControlGroup>
              <SelectField label="look" wide value={look} options={LOOKS} onChange={setLook} />
            </ControlGroup>
            <SavedViews explorer={explorerRef} say={say} />
            <ControlGroup>
              <Switch checked={debug} onCheckedChange={setDebug}>
                debug
              </Switch>
              {debug && (
                <>
                  {(["preview", "full", "supersample"] as const).map((kind) => {
                    const pass = passes[kind];
                    return (
                      pass && (
                        <Readout key={kind} label={PASS_LABELS[kind]}>
                          {pass.gpuMs === null ? "untimed" : `${pass.gpuMs.toFixed(1)} ms`} · {pass.width}×{pass.height}
                        </Readout>
                      )
                    );
                  })}
                  {orbit && (
                    <>
                      <Readout label="reference">{describeReference(orbit)}</Readout>
                      <Readout label="precision">{orbit.bits} bits</Readout>
                      <Readout label="bla">{orbit.levels} levels</Readout>
                    </>
                  )}
                  <Readout label="red">iteration ceiling</Readout>
                  <Readout label="grey">cardioid or bulb</Readout>
                  <Readout label="green">perturbation</Readout>
                  <Readout label="cyan">bla skips</Readout>
                  <Readout label="blue">rebased</Readout>
                  <Readout label="brightness">cost</Readout>
                </>
              )}
            </ControlGroup>
            <ControlGroup>
              <Hint className="pointer-coarse:hidden">
                drag to pan · scroll to zoom · double-click to zoom in · hold shift for 8× zoom steps
              </Hint>
              <Hint className="hidden pointer-coarse:block">
                drag to pan · pinch to zoom · double-tap to zoom in · two-finger tap to zoom out
              </Hint>
              <Hint>drop a png saved here to go back to its view</Hint>
              <Hint>
                keys: ← ↑ ↓ → pan · + − zoom
                <br />r reset view · s save view
                <br />d debug
              </Hint>
            </ControlGroup>
          </SketchControls>
        </>
      )}
    </>
  );
}
