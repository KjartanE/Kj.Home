"use client";

import { useEffect, useState } from "react";
import { observeBox } from "@/lib/observe-size";
import { heavyRuleNear } from "@/lib/ruling";

/**
 * A sheet laid over the Stage, measured: its size in whole CSS pixels, and the heavy crossing nearest its centre (the
 * pin). In the frame on a wide screen the pin is the Stage's centre crossing, where every Sketch is centred, so cells
 * and plates laid out from it in whole heavy squares land on the Paper's heavy rules.
 */
export interface SheetBox {
  width: number;
  height: number;
  pinX: number;
  pinY: number;
}

/** The box of `element` (a sheet filling the Stage), or null until it has been measured. Follows resizes and fullscreen. */
export function useSheetBox(element: HTMLElement | null): SheetBox | null {
  const [box, setBox] = useState<SheetBox | null>(null);
  useEffect(() => {
    if (!element) return;
    return observeBox(element, ({ left, top, width, height }) => {
      const w = Math.floor(width);
      const h = Math.floor(height);
      // Fullscreen, the Stage is ruled from its own centre; otherwise the Paper is ruled from the page's corner.
      const fullscreen = document.fullscreenElement?.contains(element) ?? false;
      setBox({
        width: w,
        height: h,
        pinX: fullscreen ? Math.floor(w / 2) : heavyRuleNear(left, w),
        pinY: fullscreen ? Math.floor(h / 2) : heavyRuleNear(top, h)
      });
    });
  }, [element]);
  return box;
}
