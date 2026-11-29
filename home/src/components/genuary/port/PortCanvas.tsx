"use client";

import { useEffect, useRef, type RefObject } from "react";
import {
  NO_WEBGL,
  SketchStatus,
  usePausedRef,
  usePlayback,
  useSketchFailure,
  useSketchPaused
} from "@/components/shell/contract";
import { bufferSize, observeBox } from "@/lib/observe-size";
import { advance, DEFAULT_FPS, momentAt, type ClockSettings, type Moment } from "./clock";

/*
 * The port runtime: runs a Day's January sketch on its plate the way canvas-sketch ran it in January, within the
 * Sketch contract. The sketch is set up once, handed the props canvas-sketch handed it, and rendered: once when it
 * opens, at its start; then every animation frame while the sheet plays, and again when the
 * plate changes size. Paused, nothing moves. A sketch that doesn't loop pauses at its end, and play there starts it
 * over. Unmounted, it is unloaded and its frames stop.
 */

/** A port's January settings, as far as the runtime needs them: canvas-sketch's. */
export interface PortSettings extends ClockSettings {
  /** The canvas it was drawn on in January: a 2D port draws in these units, fitted to its plate. */
  dimensions: readonly [number, number];
  /** It moves: rendered every frame while the sheet plays. */
  animate?: boolean;
}

/**
 * What a port's sketch is handed, as canvas-sketch handed it to the January sketch, and the port's own `params`: live
 * settings its Controls change, handed in fresh every frame without setting the sketch up again.
 */
export interface PortProps<Params = undefined> extends Moment {
  canvas: HTMLCanvasElement;
  /** January's dimensions: the units a 2D port draws in. */
  width: number;
  height: number;
  /** The canvas in device pixels. */
  canvasWidth: number;
  canvasHeight: number;
  /** The canvas in CSS pixels, and device pixels to each. */
  viewportWidth: number;
  viewportHeight: number;
  pixelRatio: number;
  /** Seconds a loop lasts (Infinity without one), and frames a second. */
  duration: number;
  fps: number;
  params: Params;
}

/** A 2D port's props: its context is scaled so it draws in January's units. */
export interface Port2DProps<Params = undefined> extends PortProps<Params> {
  context: CanvasRenderingContext2D;
}

export type PortRender<P> = (props: P) => void;

/** A sketch as canvas-sketch took it: set up once, it gives back its render, or its render with resize and unload. */
export type PortSketch<P> = (
  props: P
) => PortRender<P> | { render: PortRender<P>; resize?: PortRender<P>; unload?: PortRender<P> };

interface Size {
  canvasWidth: number;
  canvasHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  pixelRatio: number;
}

/** The longest step the clock takes between two frames, so a tab left in the background resumes rather than leaps. */
const MAX_STEP = 0.25;

/**
 * Runs `sketch` on the canvas: `kind` 2d hands it a 2D context scaled to January's units; webgl hands it only the
 * canvas, for a port that makes its own renderer (as a Three.js one does) and sizes it in `resize`. `sketch` and
 * `settings` should keep their identity between renders: a new sketch is set up afresh, at the moment the clock is at.
 */
function useRunner<P extends PortProps<unknown>>(
  sketch: PortSketch<P>,
  settings: PortSettings,
  kind: "2d" | "webgl",
  params: unknown,
  fail: (message: string) => void
): RefObject<HTMLCanvasElement | null> {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const paramsRef = useRef(params);
  const redrawRef = useRef<() => void>(() => {});
  useEffect(() => {
    paramsRef.current = params;
    // Paused (or still), the moment showing is drawn again with them; playing, the next frame takes them up.
    redrawRef.current();
  }, [params]);
  const pausedRef = usePausedRef();
  const paused = useSketchPaused();
  const { setPaused } = usePlayback();
  const timeRef = useRef(0);
  const wakeRef = useRef<() => void>(() => {});

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = kind === "2d" ? canvas.getContext("2d") : null;
    if (kind === "2d" && !context) return;
    const [width, height] = settings.dimensions;
    const duration = settings.duration ?? Infinity;
    const fps = settings.fps ?? DEFAULT_FPS;
    let moment = momentAt(timeRef.current, settings);
    let size: Size | null = null;
    let instance: { render: PortRender<P>; resize?: PortRender<P>; unload?: PortRender<P> } | null = null;
    let raf = 0;
    let last: number | null = null;
    let disposed = false;

    const props = (sized: Size): P =>
      ({
        ...(context ? { context } : {}),
        canvas,
        width,
        height,
        ...sized,
        ...moment,
        duration,
        fps,
        params: paramsRef.current
      }) as unknown as P;

    const draw = () => {
      if (!size || !instance) return;
      if (context) {
        // January's canvas fitted to this one and centred on it, as canvas-sketch scaled it to the view.
        const scale = Math.min(size.canvasWidth / width, size.canvasHeight / height);
        context.setTransform(1, 0, 0, 1, 0, 0);
        context.setTransform(
          scale,
          0,
          0,
          scale,
          (size.canvasWidth - width * scale) / 2,
          (size.canvasHeight - height * scale) / 2
        );
        context.save();
        instance.render(props(size));
        context.restore();
      } else {
        instance.render(props(size));
      }
    };

    const frame = (now: number) => {
      raf = 0;
      if (disposed || pausedRef.current) {
        last = null;
        return;
      }
      // The first frame after play only starts the clock, so the moment showing isn't rendered twice.
      const delta = last === null ? 0 : Math.min(MAX_STEP, (now - last) / 1000);
      last = now;
      if (delta > 0) {
        const next = advance(moment.time, delta, settings);
        moment = next.moment;
        timeRef.current = moment.time;
        draw();
        // As canvas-sketch did: only the frame that moved the clock sees its step; a redraw (on resize) sees none.
        moment = { ...moment, deltaTime: 0 };
        if (next.finished) {
          // Played to its end: it rests there, paused, and play starts it over.
          last = null;
          setPaused(true);
          return;
        }
      }
      raf = requestAnimationFrame(frame);
    };

    const wake = () => {
      if (disposed || !settings.animate || pausedRef.current || raf) return;
      if (settings.loop === false && moment.time >= duration) {
        moment = momentAt(0, settings);
        timeRef.current = 0;
        draw();
      }
      raf = requestAnimationFrame(frame);
    };
    wakeRef.current = wake;
    redrawRef.current = () => {
      if (!settings.animate || pausedRef.current) draw();
    };

    const stopObserving = observeBox(canvas, (box) => {
      const { width: canvasWidth, height: canvasHeight } = bufferSize(box);
      // A 2D port's buffer is sized here; a WebGL port's renderer sizes its own in `resize`.
      if (context && (canvas.width !== canvasWidth || canvas.height !== canvasHeight)) {
        canvas.width = canvasWidth;
        canvas.height = canvasHeight;
      }
      size = {
        canvasWidth,
        canvasHeight,
        viewportWidth: box.width,
        viewportHeight: box.height,
        pixelRatio: canvasWidth / Math.max(1, box.width)
      };
      if (!instance) {
        try {
          const made = sketch(props(size));
          instance = typeof made === "function" ? { render: made } : made;
        } catch {
          // A WebGL port whose renderer can't start: say so in the Rail rather than break the page.
          disposed = true;
          fail(kind === "webgl" ? NO_WEBGL : "its port couldn't start here");
          return;
        }
      }
      instance.resize?.(props(size));
      draw();
      wake();
    });

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      wakeRef.current = () => {};
      redrawRef.current = () => {};
      stopObserving();
      if (instance && size) instance.unload?.(props(size));
    };
  }, [sketch, settings, kind, pausedRef, setPaused, fail]);

  useEffect(() => {
    wakeRef.current();
  }, [paused]);

  return canvasRef;
}

interface PortCanvasProps<P, Params> {
  sketch: PortSketch<P>;
  settings: PortSettings;
  /** Live settings, handed to every frame as `params`. */
  params?: Params;
  /** What the plate shows before the first frame, and around a canvas of another shape: January's background. */
  background: string;
  /** What the plate shows, for screen readers. */
  label: string;
}

/** A 2D port on its plate: January's canvas-sketch sketch, drawing on a 2D context in January's units. */
export function PortCanvas<Params = undefined>({
  sketch,
  settings,
  params,
  background,
  label
}: PortCanvasProps<Port2DProps<Params>, Params>) {
  const [failure, fail] = useSketchFailure();
  const canvasRef = useRunner(sketch, settings, "2d", params, fail);
  return (
    <>
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={label}
        className="absolute inset-0 block h-full w-full"
        style={{ background }}
      />
      {failure && <SketchStatus>{failure}</SketchStatus>}
    </>
  );
}

/** A WebGL port on its plate: it makes its own renderer on the canvas, and sizes it in `resize`. */
export function PortGL<Params = undefined>({
  sketch,
  settings,
  params,
  background,
  label
}: PortCanvasProps<PortProps<Params>, Params>) {
  const [failure, fail] = useSketchFailure();
  const canvasRef = useRunner(sketch, settings, "webgl", params, fail);
  return (
    <>
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={label}
        className="absolute inset-0 block h-full w-full touch-none"
        style={{ background }}
      />
      {failure && <SketchStatus>{failure}</SketchStatus>}
    </>
  );
}
