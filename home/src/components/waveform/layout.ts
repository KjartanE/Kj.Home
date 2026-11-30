/**
 * How the Stage around the canvas is ruled (see `globals.css`). Each rule is a 1px band, placed here by its top edge
 * on the page.
 * - `frame`: in the frame on a wide screen. The Paper's heavy rules run from the page's corner, and the Stage adds
 *   bold ones crossing at its middle (`calc(50% + 3.75rem - 0.5px)` starts a band half a pixel before it).
 * - `fullscreen`: the Stage rules itself, heavy and bold, from bands that start at its middle (`calc(50% + 0.75rem)`,
 *   `calc(50% + 3.75rem)`).
 * - `paper`: narrow screens, where only the Paper's heavy rules show, from the page's corner.
 */
export type Ruling = "frame" | "fullscreen" | "paper";

/** A box on the page in CSS pixels: fractional where the browser has snapped the layout to device pixels. */
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** A rule the Waveform rests on: a 1px band on the page. */
export interface Rule {
  /** The band's top edge on the page, in CSS pixels. */
  at: number;
  /**
   * Whether the Stage's own background draws it, placed from the Stage's middle, rather than the Paper's, placed
   * from the page's corner. Where the Stage's box falls between device pixels, Firefox snaps the box first, and the
   * Stage's rules move with its middle.
   */
  stage: boolean;
}

/**
 * Where the Waveform draws, in CSS pixels on the page. The lines and the spectrum run the canvas's full width and
 * scale with it, as they always have; what they rest on at silence is put on rules. The left channel's zero is the
 * rule through the crossing the Waveform centres on, the Stage's bold one; the right channel's is a heavy rule
 * above it, and the spectrum's floor a bold rule below (a heavy one where no bold one is near enough or fits).
 */
export interface WaveLayout {
  /** How far a full-scale sample moves a line from its zero. */
  amplitude: number;
  leftZero: Rule;
  rightZero: Rule;
  spectrumFloor: Rule;
}

/** Of the rules `step` apart through `origin`, the one nearest `target`. */
function nearest(target: number, step: number, origin: number): number {
  return origin + Math.round((target - origin) / step) * step;
}

/** Of the rules `step` apart through `origin` that lie from `from` to `to`, the one nearest `target`; null if none. */
function nearestWithin(target: number, step: number, origin: number, from: number, to: number): number | null {
  const first = origin + Math.ceil((from - origin) / step) * step;
  const last = origin + Math.floor((to - origin) / step) * step;
  return first > last ? null : Math.min(Math.max(nearest(target, step, origin), first), last);
}

/**
 * The row of the crossing the Waveform centres on: the Stage's bold one, or on a narrow screen the Paper's heavy one
 * nearest the middle.
 */
function crossing({ top, height }: Box, ruling: Ruling, heavy: number): number {
  const middle = top + height / 2;
  if (ruling === "frame") return middle - 0.5;
  if (ruling === "fullscreen") return middle;
  return nearest(middle - 0.5, heavy, 0);
}

/**
 * The layout for a canvas filling `box`, drawn over `ruling`: the Paper's heavy rules `heavy` pixels apart (1.5rem),
 * an open Sketch's bold rules every fifth.
 */
export function waveLayout(box: Box, ruling: Ruling, heavy: number): WaveLayout {
  const bold = 5 * heavy;
  const halfWidth = box.width / 2;
  const cross = crossing(box, ruling, heavy);
  // The crossing is the Stage's own except on narrow screens; the heavy rules are the Paper's from the page's
  // corner, except fullscreen, where the Stage draws them from its middle.
  const crossRule = (at: number): Rule => ({ at, stage: ruling !== "paper" });
  const heavyRule = (at: number): Rule => ({ at, stage: ruling === "fullscreen" });
  const heavyOrigin = ruling === "fullscreen" ? cross : 0;
  // The last band on the canvas.
  const bottom = box.top + box.height - 1;

  // A heavy rule above the left channel's zero, as near as the ruling allows to 0.1 of the half-width.
  const rightZero = nearestWithin(cross - 0.1 * halfWidth, heavy, heavyOrigin, box.top, cross - heavy / 2);

  // Where the spectrum's floor always was, half the half-width down: on the nearest bold rule if that is a bold
  // square or more down and still on the canvas, otherwise on the nearest heavy one.
  const floorTarget = cross + halfWidth / 2;
  const boldFloor =
    ruling !== "paper" && Math.round(halfWidth / 2 / bold) >= 1
      ? nearestWithin(floorTarget, bold, cross, cross + bold, bottom)
      : null;
  const heavyFloor = nearestWithin(floorTarget, heavy, heavyOrigin, cross + heavy / 2, bottom);

  // On a canvas too small for one, a rule falls back on the crossing.
  return {
    amplitude: 0.8 * halfWidth,
    leftZero: crossRule(cross),
    rightZero: rightZero === null ? crossRule(cross) : heavyRule(rightZero),
    spectrumFloor:
      boldFloor !== null ? crossRule(boldFloor) : heavyFloor !== null ? heavyRule(heavyFloor) : crossRule(cross)
  };
}
