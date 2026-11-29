"use client";

import { useEffect, useRef } from "react";
import { usePaper, usePausedRef, useSketchPaused } from "@/components/shell/contract";
import { observeSize } from "@/lib/observe-size";
import { onPaper } from "@/lib/paper";
import { drawnRotations, getActiveArms } from "./harmonics";
import { computeBBox, lerp, lerpColor, sampleCurve, screenDensity, slowInOut, TAU, type ExtraDrift } from "./math";
import { playbackDone, playbackProgress } from "./playback";
import { BACKGROUND, LINE_COLOR, PATTERN_KEYS, type SpirographParams } from "./types";

interface SpirographSceneProps {
  params: SpirographParams;
  /** Counts presses of `draw`: each new count draws the pattern once with the pen, then rests on it again. */
  penPass: number;
  /** Told whether nothing would move even if playing: the pattern still and no pen pass under way. */
  onIdle?: (idle: boolean) => void;
}

const GRADIENT_COLORS = ["#667eea", "#764ba2", "#f093fb", "#f5576c"];

/** The most points a still drawing is sampled at, and a moving one, which is sampled again every frame. */
const STILL_POINTS = 400_000;
const MOVING_POINTS = 60_000;

/** The most the clock moves between two frames, so a backgrounded browser tab resumes where it left off. */
const MAX_STEP_MS = 250;

/** How long one pass of the motion (or the pen) lasts, in ms. */
function passMs(p: SpirographParams): number {
  return Math.max(0.1, p.duration) * 1000;
}

/** Changing any of these changes the still drawing. */
function shapeSignature(p: SpirographParams): string {
  return PATTERN_KEYS.map((key) => String(p[key])).join("|");
}

/** Whether the motion moves anything on its own at `elapsed` ms. */
function motionLive(p: SpirographParams, elapsed: number): boolean {
  return p.motion !== "still" && !playbackDone(elapsed, passMs(p), p.animLoopMode);
}

/**
 * The Spirograph's canvas, filling its parent. It opens on the finished drawing and animates only while something
 * moves: a pen pass (`penPass`), or a motion other than still until a single pass has ended. Otherwise it draws once
 * per change of settings, size or Paper. Mount it again (a new `key`) to start the motion from the beginning.
 */
export function SpirographScene({ params, penPass, onIdle }: SpirographSceneProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const paused = useSketchPaused();
  const pausedRef = usePausedRef();
  const paper = usePaper();

  // The render loop outlives renders: it reads the latest params and Paper from here,
  // and is woken through wakeRef when they (or pause) change.
  const paramsRef = useRef(params);
  const paperRef = useRef(paper);
  const wakeRef = useRef<(() => void) | null>(null);
  const onIdleRef = useRef(onIdle);
  // The pen pass: under way or not, and its own clock. Only a press after this scene mounted starts one.
  const penRef = useRef({ active: false, elapsed: 0 });
  const penPassAtMount = useRef(penPass);

  useEffect(() => {
    onIdleRef.current = onIdle;
  }, [onIdle]);

  useEffect(() => {
    paramsRef.current = params;
    wakeRef.current?.();
  }, [params]);

  useEffect(() => {
    paperRef.current = paper;
    wakeRef.current?.();
  }, [paper]);

  useEffect(() => {
    wakeRef.current?.();
  }, [paused]);

  useEffect(() => {
    if (penPass === penPassAtMount.current) return;
    penRef.current = { active: true, elapsed: 0 };
    wakeRef.current?.();
  }, [penPass]);

  useEffect(() => {
    const root = rootRef.current;
    const canvas = canvasRef.current;
    if (!root || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let disposed = false;
    let rafId = 0;
    let width = 0;
    let height = 0;
    let dpr = 1;

    let points: Float64Array = new Float64Array(0);
    let pointCount = 0;
    let scale = 1;
    let lastStillSignature = "";
    let lastIdle: boolean | null = null;

    // Motion clock: milliseconds of unpaused play. It stands still while paused.
    let elapsed = 0;
    let lastNow: number | null = null;

    const fitCanvas = () => {
      dpr = window.devicePixelRatio || 1;
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };

    /** The scale that fits the curve, centred on the hub, inside 90% of the canvas's shorter side. */
    const fitToCanvas = () => {
      const box = computeBBox(points);
      const halfW = Math.max(Math.abs(box.minX), Math.abs(box.maxX), 1);
      const halfH = Math.max(Math.abs(box.minY), Math.abs(box.maxY), 1);
      const available = Math.min(width, height) * 0.45;
      scale = Math.min(available / halfW, available / halfH);
    };

    const drawCurve = (p: SpirographParams, lineColor: string, lastIndex: number) => {
      if (lastIndex <= 0 || pointCount === 0) return;
      ctx.lineWidth = p.lineWidth;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      if (p.glowEffect) {
        ctx.shadowColor = lineColor;
        ctx.shadowBlur = 15;
      } else {
        ctx.shadowBlur = 0;
      }

      if (p.gradientLine) {
        const segmentSize = Math.max(1, Math.floor(lastIndex / 800));
        for (let i = 0; i < lastIndex; i += segmentSize) {
          const end = Math.min(i + segmentSize + 1, lastIndex);
          if (end - i < 2) continue;
          const along = i / Math.max(1, pointCount - 1);
          const ci = along * (GRADIENT_COLORS.length - 1);
          const lower = Math.floor(ci);
          const upper = Math.min(lower + 1, GRADIENT_COLORS.length - 1);
          ctx.strokeStyle = lerpColor(GRADIENT_COLORS[lower], GRADIENT_COLORS[upper], ci - lower);
          ctx.beginPath();
          ctx.moveTo(points[i * 2] * scale, points[i * 2 + 1] * scale);
          for (let j = i + 1; j < end; j++) ctx.lineTo(points[j * 2] * scale, points[j * 2 + 1] * scale);
          ctx.stroke();
        }
      } else {
        ctx.strokeStyle = lineColor;
        ctx.beginPath();
        ctx.moveTo(points[0] * scale, points[1] * scale);
        for (let i = 1; i <= lastIndex; i++) ctx.lineTo(points[i * 2] * scale, points[i * 2 + 1] * scale);
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
    };

    /** The arms at `progress` (0 to 1) of `rotations`, as the pen's linkage. */
    const drawMechanism = (p: SpirographParams, progress: number, rotations: number) => {
      const angle = progress * rotations * TAU;
      const rotation = progress * rotations;
      const phaseDrift = ((p.phaseOffset * Math.PI) / 180) * rotation;
      const scaleDrift = 1 + p.scaleOffset * rotation;

      ctx.globalAlpha = p.mechanismAlpha;
      ctx.strokeStyle = "#ff6b6b";
      ctx.lineWidth = 1.25;

      let armX = 0;
      let armY = 0;
      for (const arm of getActiveArms(p)) {
        const armAngle = angle * arm.speed + arm.phase + phaseDrift;
        const armRadius = arm.radius * scaleDrift;

        ctx.beginPath();
        ctx.arc(armX * scale, armY * scale, armRadius * scale, 0, TAU);
        ctx.stroke();

        const nextX = armX + armRadius * Math.cos(armAngle);
        const nextY = armY + armRadius * Math.sin(armAngle);

        ctx.beginPath();
        ctx.moveTo(armX * scale, armY * scale);
        ctx.lineTo(nextX * scale, nextY * scale);
        ctx.stroke();

        ctx.fillStyle = "#ff6b6b";
        ctx.beginPath();
        ctx.arc(armX * scale, armY * scale, 3, 0, TAU);
        ctx.fill();

        armX = nextX;
        armY = nextY;
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#ff3366";
      ctx.beginPath();
      ctx.arc(armX * scale, armY * scale, 6, 0, TAU);
      ctx.fill();
    };

    /** A track in faint ink, filled in half-strength ink as far as the drawing has got. */
    const drawProgressBar = (progress: number, ink: string) => {
      const barWidth = width * 0.3;
      const barHeight = 3;
      const barX = (width - barWidth) / 2;
      const barY = height - 28;
      ctx.fillStyle = ink;
      ctx.globalAlpha = 0.15;
      ctx.fillRect(barX, barY, barWidth, barHeight);
      ctx.globalAlpha = 0.5;
      ctx.fillRect(barX, barY, barWidth * progress, barHeight);
      ctx.globalAlpha = 1;
    };

    /** The still drawing's points, sampled again only when the shape changes. */
    const stillPoints = (p: SpirographParams) => {
      const signature = shapeSignature(p);
      if (signature === lastStillSignature) return;
      const rotations = drawnRotations(p);
      points = sampleCurve(p, rotations, screenDensity(p, rotations, STILL_POINTS));
      pointCount = points.length / 2;
      lastStillSignature = signature;
      fitToCanvas();
    };

    /** Draws the picture at the clocks' current time. */
    const draw = () => {
      if (width === 0 || height === 0) return;
      if ((window.devicePixelRatio || 1) !== dpr) fitCanvas();
      const p = paramsRef.current;
      const paper = paperRef.current;
      const pen = penRef.current;

      // How much of the curve shows, whether the linkage shows with it, and how far the bar along the bottom is.
      let shown = 1;
      let linkage: number | null = null;
      let bar: number | null = null;

      if (pen.active || p.motion === "still" || p.motion === "draw") {
        stillPoints(p);
        if (pen.active || p.motion === "draw") {
          const progress = pen.active
            ? Math.min(1, pen.elapsed / passMs(p))
            : playbackProgress(elapsed, passMs(p), p.holdAtEnd, p.animLoopMode);
          shown = slowInOut(progress, 1.5);
          if (p.showMechanism && progress < 1) linkage = shown;
          bar = progress;
        }
      } else {
        const progress = playbackProgress(elapsed, passMs(p), p.holdAtEnd, p.animLoopMode);
        const eased = slowInOut(progress, 1.5);
        const sweeps = (drift: "phase" | "offset" | "scale") => p.motion === drift || p.motion === "all";
        const extra: ExtraDrift = {
          phase: sweeps("phase") ? lerp(p.animPhaseFrom, p.animPhaseTo, eased) * (180 / Math.PI) : 0,
          offset: sweeps("offset") ? lerp(p.animOffsetFrom, p.animOffsetTo, eased) : 0,
          scale: sweeps("scale") ? lerp(p.animScaleFrom, p.animScaleTo, eased) : 0
        };
        // A swept drift turns, grows or spirals the curve as it goes: all the rotations show.
        points = sampleCurve(p, p.rotations, screenDensity(p, p.rotations, MOVING_POINTS), extra);
        pointCount = points.length / 2;
        lastStillSignature = "";
        fitToCanvas();
        bar = progress;
      }

      // A clear canvas shows the Paper's ruling; off the grid, the background colour covers it. In device
      // pixels, so a canvas a fraction of a CSS pixel over keeps no stale column.
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (p.grid) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      } else {
        ctx.fillStyle = onPaper(p.bgColor, BACKGROUND, paper);
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.translate(width / 2, height / 2);

      drawCurve(p, onPaper(p.lineColor, LINE_COLOR, paper), Math.floor(shown * (pointCount - 1)));
      if (linkage !== null) drawMechanism(p, linkage, drawnRotations(p));

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (bar !== null) drawProgressBar(bar, paper.ink);
    };

    const frame = (now: number) => {
      rafId = 0;
      if (disposed) return;
      const p = paramsRef.current;
      const pen = penRef.current;
      // Nothing moves while paused, once a pen pass is over, or in a still motion (or once its single pass has ended).
      const live = pen.active || motionLive(p, elapsed);
      const moving = live && !pausedRef.current;
      if (moving && lastNow !== null) {
        const step = Math.min(now - lastNow, MAX_STEP_MS);
        if (pen.active) {
          pen.elapsed += step;
          if (pen.elapsed >= passMs(p)) pen.active = false;
        } else {
          elapsed += step;
        }
      }
      lastNow = moving ? now : null;
      draw();

      const idle = !(pen.active || motionLive(p, elapsed));
      if (idle !== lastIdle) {
        lastIdle = idle;
        onIdleRef.current?.(idle);
      }
      if (moving) wake();
    };

    const wake = () => {
      if (!disposed && rafId === 0) rafId = requestAnimationFrame(frame);
    };

    const unobserve = observeSize(root, (w, h) => {
      width = w;
      height = h;
      fitCanvas();
      if (pointCount > 0) fitToCanvas();
      draw(); // resizing cleared the canvas: repaint before the browser shows it
    });
    wakeRef.current = wake;
    wake();

    return () => {
      disposed = true;
      wakeRef.current = null;
      cancelAnimationFrame(rafId);
      unobserve();
    };
  }, [pausedRef]);

  return (
    <div ref={rootRef} className="relative h-full w-full">
      <canvas ref={canvasRef} className="absolute inset-0 block" />
    </div>
  );
}
