import { createContext } from "react";
import type { Moment } from "./clock";

/**
 * A live Day's port as its export Controls (`save png · record`, in development only) take it: while it is held, it is
 * out of the clock's hands and drawn at January's full size, one moment at a time, as canvas-sketch drew a sketch it
 * exported. A Day is exported as its port draws it, so the runtime offers this; a port that draws for itself has none.
 */
export interface Exporter {
  /** January's canvas, which an export is the size of. */
  dimensions: readonly [number, number];
  fps: number;
  /** Seconds a loop lasts, or Infinity without one. */
  duration: number;
  loop: boolean;
  /** It moves: there is something to record. */
  animate: boolean;
  /** What the plate shows behind the drawing, onto which an export is flattened. */
  background(): string;
  /** The canvas, holding what was last drawn: read it straight after `draw`, before the browser shows it. */
  canvas: HTMLCanvasElement;
  /** The moment showing. */
  now(): Moment;
  /** Takes the port out of the clock's hands, at full size, until `release`. False if it isn't running yet. */
  hold(): boolean;
  /** While held: draws `moment` at full size. */
  draw(moment: Moment): void;
  /** Hands the port back to the clock, at the moment last drawn, at its plate's size. */
  release(): void;
}

/** Where a port offers its Exporter to the Day's export Controls, in development; elsewhere, nothing is offered. */
export const ExporterSlot = createContext<((exporter: Exporter | null) => void) | null>(null);
