"use client";

import type { ReactNode } from "react";
import { usePlayback, useSlotSetters } from "./contract";
import { ZoneMarks } from "./ZoneMarks";

/**
 * The framed region where the open Tab's content runs, with its zone marks in the margin around it. The
 * frame is focusable: it holds the keyboard for the Sketch, and it is the element that goes fullscreen.
 *
 * On wide screens the frame is ruled onto the Paper. The Stage draws the Rail's edge, on the Paper's heavy
 * line at 288px, and keeps 24px from that edge to the frame (the edge's own pixel included), so the frame's
 * left and top sides land on heavy lines. The right and bottom margins, one square at least, grow by up to
 * 47px so the frame spans whole pairs of heavy squares: its right and bottom sides land on heavy lines too,
 * and its centre, where every Sketch is centred and the zone marks' centring marks point, is a heavy-line
 * crossing. A browser without CSS mod() keeps plain 24px margins. While a sheet is open (a Sketch, a Genuary cover
 * or a Day) the Stage is marked `data-sheet`, and adds bold rules every 120px that cross there.
 */
export function Stage({ children }: { children: ReactNode }) {
  const { setStage } = useSlotSetters();
  const { sheet } = usePlayback();

  return (
    <main className="min-h-0 min-w-0 p-3 wide:col-start-2 wide:row-span-2 wide:row-start-1 wide:border-l wide:p-6 wide:pr-[calc(1.5rem-1px+mod(100vw-21rem,3rem))] wide:pb-[calc(1.5rem-1px+mod(100dvh,3rem))] wide:pl-[calc(1.5rem-1px)]">
      <div className="relative h-full w-full">
        <div
          ref={setStage}
          data-stage=""
          data-sheet={sheet ? sheet.kind : undefined}
          role="region"
          aria-label="Stage"
          tabIndex={0}
          className="relative h-full w-full overflow-hidden border border-ink">
          {children}
        </div>
        <ZoneMarks />
      </div>
    </main>
  );
}
