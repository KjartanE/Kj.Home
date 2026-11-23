"use client";

import { useCallback, useSyncExternalStore } from "react";
import { Action, Actions } from "@/components/ui/action";
import { getSketch } from "@/constants/sketches";
import { usePlayback, useSlots, useSlotSetters } from "./contract";

function subscribeFullscreen(onChange: () => void) {
  document.addEventListener("fullscreenchange", onChange);
  return () => document.removeEventListener("fullscreenchange", onChange);
}

/** Whether the browser can put the Stage fullscreen (not every phone can). */
function useCanFullscreen(): boolean {
  return useSyncExternalStore(
    subscribeFullscreen,
    () => document.fullscreenEnabled,
    () => false
  );
}

/**
 * The Rail below the Tabs: the open Sketch's Caption, its status line, the actions every Sketch
 * shares, then the Sketch's own Controls. Only the Controls scroll.
 */
export function RailDetails() {
  const { slug, paused, pausedForReducedMotion, setPaused, reset } = usePlayback();
  const { stage } = useSlots();
  const { setControls, setStatus } = useSlotSetters();
  const canFullscreen = useCanFullscreen();
  const sketch = slug ? getSketch(slug) : undefined;

  const enterFullscreen = useCallback(() => {
    if (!stage) return;
    stage
      .requestFullscreen()
      // The Stage holds the keyboard in fullscreen, so the Sketch's shortcuts work straight away.
      .then(() => stage.focus({ preventScroll: true }))
      .catch(() => {
        // Refused (no user gesture, or not allowed here): stay as we are.
      });
  }, [stage]);

  return (
    <aside
      aria-label="Sketch"
      className={
        sketch
          ? "flex max-h-[40dvh] min-h-0 flex-col border-t border-ink wide:col-start-1 wide:row-start-2 wide:max-h-none wide:border-r"
          : // Nothing to show, but on wide screens it still carries the Rail's edge down to the bottom.
            "hidden wide:col-start-1 wide:row-start-2 wide:block wide:border-t wide:border-r"
      }>
      {sketch && (
        <div className="shrink-0 space-y-1 px-3 pt-3 wide:px-4">
          <h1 className="font-bold">{sketch.title}</h1>
          <p className="text-ink-soft">{sketch.description}</p>
          <p className="text-ink-soft">{sketch.tech.join(" · ")}</p>
          {pausedForReducedMotion && <p>paused because reduce motion is on</p>}
          <div ref={setStatus} />
          <Actions className="pt-1">
            <Action onClick={() => setPaused(!paused)}>{paused ? "play" : "pause"}</Action>
            <Action onClick={reset}>reset</Action>
            {canFullscreen && <Action onClick={enterFullscreen}>fullscreen</Action>}
          </Actions>
        </div>
      )}
      <div ref={setControls} className="min-h-0 flex-1 overflow-y-auto px-3 pb-4 wide:px-4" />
    </aside>
  );
}
