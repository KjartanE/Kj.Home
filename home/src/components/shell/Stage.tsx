"use client";

import type { ReactNode } from "react";
import { useSlotSetters } from "./session";

/**
 * The framed region where the open Tab's content runs. The frame is focusable: it holds the
 * keyboard for the Sketch, and it is the element that goes fullscreen.
 */
export function Stage({ children }: { children: ReactNode }) {
  const { setStage } = useSlotSetters();

  return (
    <main className="min-h-0 min-w-0 p-3 wide:col-start-2 wide:row-span-2 wide:row-start-1 wide:p-6">
      <div
        ref={setStage}
        data-stage=""
        role="region"
        aria-label="Stage"
        tabIndex={0}
        className="relative h-full w-full overflow-hidden border border-ink outline-offset-4">
        {children}
      </div>
    </main>
  );
}
