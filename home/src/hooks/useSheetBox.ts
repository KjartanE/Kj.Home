"use client";

import { useEffect, useState } from "react";
import { observeBox } from "@/lib/observe-size";
import { heavyRule, heavyRuleNear } from "@/lib/ruling";

/**
 * A sheet laid over the Stage, measured: its size in CSS pixels, the heavy crossing nearest its centre (the pin), and
 * how far apart the heavy rules are. In the frame on a wide screen the pin is the Stage's centre crossing, where every
 * Sketch is centred, so cells and plates laid out from it in whole heavy squares land on the Paper's heavy rules.
 * Fractions of a pixel, as the ruling is.
 */
export interface SheetBox {
  width: number;
  height: number;
  pinX: number;
  pinY: number;
  heavy: number;
}

/** The box of `element` (a sheet filling the Stage), or null until it has been measured. Follows resizes and fullscreen. */
export function useSheetBox(element: HTMLElement | null): SheetBox | null {
  const [box, setBox] = useState<SheetBox | null>(null);
  useEffect(() => {
    if (!element) return;
    return observeBox(element, ({ left, top, width, height }) => {
      const heavy = heavyRule();
      // Fullscreen, the Stage is ruled from its own centre; otherwise the Paper is ruled from the page's corner.
      const fullscreen = document.fullscreenElement?.contains(element) ?? false;
      setBox({
        width,
        height,
        pinX: fullscreen ? Math.floor(width / 2) : heavyRuleNear(left, width, heavy),
        pinY: fullscreen ? Math.floor(height / 2) : heavyRuleNear(top, height, heavy),
        heavy
      });
    });
  }, [element]);
  return box;
}
