"use client";

import { useCallback, useSyncExternalStore, type ReactNode } from "react";
import { Action, Actions } from "@/components/ui/action";
import { captionOf, setSizeOf, sheetNumberOf } from "@/constants/sheets";
import { cn } from "@/lib/utils";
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
 * The Rail below the Tabs: the open sheet's title block (its Caption, Sheet number, status line and who drew
 * it), the actions every sheet shares, then its own Controls. The sheet is a Sketch, a Genuary year's cover or a
 * Day: a Day is titled by its prompt, with the prompt's longer line under it. On narrow screens the whole panel
 * scrolls, so the title block never squeezes the Controls out.
 *
 * On wide screens everything here is lettered onto the Paper's ruling, one 24px lane per line between two
 * heavy rules: the title block's lines are drawn on heavy rules, sections are one empty lane apart, and only
 * the Controls scroll. They snap to their rows, and their height is trimmed to whole lanes, so they always
 * come to rest in their lanes.
 */
export function RailDetails() {
  const { sheet, still, paused, pausedForReducedMotion, setPaused, reset } = usePlayback();
  const { stage } = useSlots();
  const { setControls, setStatus } = useSlotSetters();
  const canFullscreen = useCanFullscreen();
  const caption = sheet ? captionOf(sheet) : null;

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
      aria-label={sheet?.kind === "sketch" ? "Sketch" : "Genuary"}
      className={
        sheet
          ? "flex max-h-[40dvh] min-h-0 flex-col overflow-y-auto border-t border-ink wide:col-start-1 wide:row-start-2 wide:max-h-none wide:overflow-visible"
          : // Nothing to show, but on wide screens it still rules the line under the Tabs.
            "hidden wide:col-start-1 wide:row-start-2 wide:block wide:border-t"
      }>
      {sheet && caption && (
        // One empty lane below the line under the Tabs (the line's own pixel included), so the title block
        // starts on a heavy rule.
        <div className="shrink-0 px-3 pt-[calc(1.5rem-1px)] wide:px-6">
          {/* 1px wider and taller than its lanes, so its right and bottom sides land on heavy rules too. */}
          <div className="-mb-px grid w-[calc(100%+1px)] grid-cols-[minmax(0,1fr)_4.5rem] border-r border-b border-ink">
            <Cell label="title">
              <h1 className="font-bold">{caption.title}</h1>
            </Cell>
            <Cell label="sheet">
              <p className="tabular-nums">
                <span aria-hidden="true">
                  {sheetNumberOf(sheet)} / {setSizeOf(sheet)}
                </span>
                <span className="sr-only">
                  {sheet.kind === "cover" ? "cover sheet" : `${Number(sheetNumberOf(sheet))} of ${setSizeOf(sheet)}`}
                </span>
              </p>
            </Cell>
            {caption.line && (
              <Cell label={caption.line.label} className="col-span-2">
                <p>{caption.line.text}</p>
              </Cell>
            )}
            <Cell label="tech" className="col-span-2">
              <p>{caption.tech.join(" · ")}</p>
            </Cell>
            <Cell label="status">
              {/* The sheet's own status line (loading, an error) when it has one; otherwise whether it moves. */}
              <div ref={setStatus} className="peer" />
              <p className="hidden peer-empty:block">
                {still
                  ? "still"
                  : pausedForReducedMotion
                    ? "paused because reduce motion is on"
                    : paused
                      ? "paused"
                      : "running"}
              </p>
            </Cell>
            <Cell label="drawn">
              <p>kj</p>
            </Cell>
          </div>
          <Actions className="mt-6">
            {!still && <Action onClick={() => setPaused(!paused)}>{paused ? "play" : "pause"}</Action>}
            {/* A cover has nothing to start over. */}
            {sheet.kind !== "cover" && <Action onClick={reset}>reset</Action>}
            {canFullscreen && <Action onClick={enterFullscreen}>fullscreen</Action>}
          </Actions>
        </div>
      )}
      <div
        ref={setControls}
        className="shrink-0 px-3 pb-6 *:snap-start wide:mb-[mod(100dvh,24px)] wide:min-h-0 wide:flex-1 wide:shrink wide:snap-y wide:snap-mandatory wide:overflow-y-auto wide:px-6"
      />
    </aside>
  );
}

/**
 * One cell of the title block, ruled along its top and left (the block rules the right and bottom). Its small
 * capital label takes the first lane and each line of its value one lane after that, so a cell is 48px tall
 * with one line of value and 72px with two, and every cell line is a heavy rule.
 */
function Cell({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div className={cn("relative min-w-0 border-t border-l pt-[23px] pr-2 pl-[7px]", className)}>
      <span className="absolute top-1 left-[7px] text-label text-ink-soft uppercase">{label}</span>
      {children}
    </div>
  );
}
