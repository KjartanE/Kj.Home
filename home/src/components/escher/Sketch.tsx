"use client";

import { useEffect, useRef, useState } from "react";
import { SketchControls, SketchStatus, usePaper, useStage, useStageKeydown } from "@/components/shell/contract";
import { useSavedState } from "@/hooks/useSavedState";
import { useStatusLine } from "@/hooks/useStatusLine";
import { downloadBlob } from "@/lib/download";
import { Controls } from "./Controls";
import { EscherView, type EscherStats, type Pose } from "./EscherView";
import { DEFAULTS, homeOf, type EscherSettings } from "./settings";

/** The Rail's readouts change at most this often, however fast the drawing does. */
const STATS_MS = 200;

/** A file name for the view: its scene and curvature, as the source named them. */
function slug(settings: EscherSettings): string {
  return `escher-${settings.scene.toLowerCase().replace(/\s+/g, "-")}-c${settings.curvature.toFixed(2)}`;
}

/** MC Escher: a curvilinear perspective lab, after House of Stairs and Cubic Space Division. */
export default function EscherSketch() {
  const [settings, setSettings] = useSavedState("escher", DEFAULTS, 1);
  const paper = usePaper();
  const stage = useStage();
  const [status, say] = useStatusLine();
  const [failure, setFailure] = useState<string | null>(null);
  const [stats, setStats] = useState<EscherStats | null>(null);
  const [gpu] = useState(() => typeof WebGL2RenderingContext !== "undefined");
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EscherView | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let lastStats = 0;
    const view = new EscherView(
      container,
      {
        onStats: (next) => {
          const now = performance.now();
          if (now - lastStats < STATS_MS && next.gpu) return;
          lastStats = now;
          setStats(next);
        },
        onPose: (pose: Pose) =>
          setSettings((previous) => ({ ...previous, poses: { ...previous.poses, [previous.scene]: pose } })),
        onFov: (fov) => setSettings((previous) => ({ ...previous, fov })),
        onFailure: setFailure
      },
      () => new Worker(new URL("./render.worker.ts", import.meta.url), { type: "module" })
    );
    viewRef.current = view;
    return () => {
      viewRef.current = null;
      view.dispose();
    };
  }, [setSettings]);

  // Declared after the setup above, so on mount it runs once the view exists.
  useEffect(() => {
    viewRef.current?.configure(
      {
        scene: settings.scene,
        params: settings.params[settings.scene],
        solid: settings.solid,
        endless: settings.endless,
        curvature: settings.curvature,
        fov: settings.fov,
        lineWidth: settings.lineWidth,
        fadeLo: settings.fadeLo,
        fadeHi: settings.fadeHi,
        ink: paper.ink,
        paper: paper.paper
      },
      settings.poses[settings.scene]
    );
  }, [settings, paper]);

  // Flying: a key flies while it is held, so its letting go matters too. Focus leaving the Stage lets go of all.
  useEffect(() => {
    if (!stage) return;
    const onKeyUp = (event: KeyboardEvent) => viewRef.current?.hold(event.code, false, event.shiftKey);
    const onBlur = () => viewRef.current?.release();
    stage.addEventListener("keyup", onKeyUp);
    stage.addEventListener("focusout", onBlur);
    return () => {
      stage.removeEventListener("keyup", onKeyUp);
      stage.removeEventListener("focusout", onBlur);
    };
  }, [stage]);

  const home = () => {
    const pose = homeOf(settings.scene);
    viewRef.current?.setPose(pose);
    setSettings((previous) => ({ ...previous, poses: { ...previous.poses, [previous.scene]: pose } }));
  };

  useStageKeydown((event) => {
    if (viewRef.current?.hold(event.code, true, event.shiftKey)) {
      event.preventDefault();
    } else if (event.code === "KeyR" && !event.repeat) {
      event.preventDefault();
      home();
    }
  });

  const savePng = () => {
    void viewRef.current?.png().then((blob) => {
      if (blob) downloadBlob(blob, `${slug(settings)}.png`);
      else say("couldn't save the png");
    });
  };

  const saveSvg = () => {
    const svg = viewRef.current?.svg();
    if (!svg) return;
    downloadBlob(new Blob([svg], { type: "image/svg+xml" }), `${slug(settings)}.svg`);
    say("saved an A3 svg");
  };

  const line = status ?? failure;

  return (
    <div
      ref={containerRef}
      // Drags look around, so they never scroll the page or select text; the Paper shows through the ink.
      className="relative h-full w-full cursor-grab touch-none overflow-hidden select-none"
      style={{ backgroundColor: settings.grid ? undefined : paper.paper }}>
      {line && <SketchStatus>{line}</SketchStatus>}
      <SketchControls>
        <Controls
          settings={settings}
          onChange={setSettings}
          stats={stats}
          gpu={gpu}
          onHome={home}
          onSavePng={savePng}
          onSaveSvg={saveSvg}
        />
      </SketchControls>
    </div>
  );
}
