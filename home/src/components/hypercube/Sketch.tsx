"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAudioInput } from "@/components/audio/listen";
import {
  SketchControls,
  SketchStatus,
  usePaper,
  usePlayback,
  useSheetStill,
  useStageKeydown
} from "@/components/shell/contract";
import { useSavedState } from "@/hooks/useSavedState";
import { bufferSize, observeBox } from "@/lib/observe-size";
import { onPaper } from "@/lib/paper";
import { heavyRuleNear } from "@/lib/ruling";
import { Controls } from "./Controls";
import { DEFAULTS, LINE } from "./settings";
import { ANALYSER, bandLevels, fundamentalOf, harmonicNudges, smooth, soundTurn, type Levels } from "./sound";
import {
  cornerRadius,
  EDGES,
  edgeStyle,
  nearness,
  OPENING,
  PLANES,
  place,
  SQUARE,
  turnBy,
  turnCorners,
  type Plane,
  type Turn
} from "./tesseract";

/** The Stage as the tesseract is drawn on it: its size in CSS pixels, its buffer, and its centre crossing. */
interface Frame {
  width: number;
  height: number;
  buffer: { width: number; height: number };
  pinX: number;
  pinY: number;
}

/** Radians per pixel of drag, and how far the drag's sideways part reaches into w: the plotter sketch's. */
const DRAG = { rate: 0.002, intoW: 0.3 };
/** A flick carries on at this share of the drag's speed, slowing by this much a frame (at 60 a second), until too slow to see. */
const FLICK = { share: 0.3 * 0.02 * 60, keepPerFrame: 0.95, stop: 0.02 };
/** A drag that rested this long before letting go doesn't carry on. */
const REST_MS = 80;
/** Turning on its own, radians a second at speed 1: XY, XW and ZW, as auto-rotate did. */
const AUTO: Partial<Turn> = { XY: 0.24, XW: 0.18, ZW: 0.12 };
/** One press of 1 to 6 turns its plane this far. */
const KEY_TURN = 0.1;
/** The longest frame fed to the motion, so a stall or a hidden tab doesn't make it jump. */
const MAX_FRAME_SECONDS = 0.1;

/** Draws the tesseract weighted by depth: nearer in w, heavier and darker; the far edges dashed; corners as open dots. */
function paint(
  context: CanvasRenderingContext2D,
  frame: Frame,
  turn: Turn,
  size: number,
  ink: string,
  background: string | null
) {
  const { canvas } = context;
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.globalAlpha = 1;
  context.globalCompositeOperation = "source-over";
  if (background) {
    context.fillStyle = background;
    context.fillRect(0, 0, canvas.width, canvas.height);
  } else {
    context.clearRect(0, 0, canvas.width, canvas.height);
  }
  context.setTransform(canvas.width / frame.width, 0, 0, canvas.height / frame.height, 0, 0);

  const unit = Math.min(frame.width, frame.height) * 0.2 * size;
  const corners = place(turnCorners(turn), unit, frame.pinX, frame.pinY);
  // Far edges first, so the near ones cross over them.
  const edges = EDGES.map(([i, j]) => ({ i, j, near: nearness((corners[i].w + corners[j].w) / 2) })).sort(
    (a, b) => a.near - b.near
  );
  context.strokeStyle = ink;
  context.lineCap = "round";
  for (const { i, j, near } of edges) {
    const style = edgeStyle(near);
    context.globalAlpha = style.alpha;
    context.lineWidth = style.width;
    context.setLineDash(style.dashed ? [3, 3] : []);
    context.beginPath();
    context.moveTo(corners[i].x, corners[i].y);
    context.lineTo(corners[j].x, corners[j].y);
    context.stroke();
  }
  context.setLineDash([]);
  context.globalAlpha = 1;

  const order = corners
    .map((corner, index) => ({ corner, near: nearness(corner.w), index }))
    .sort((a, b) => a.near - b.near);
  for (const { corner, near } of order) {
    const radius = cornerRadius(near);
    context.beginPath();
    context.arc(corner.x, corner.y, radius, 0, Math.PI * 2);
    // Open: the dot is cut out of whatever is under it (the Paper shows through), then ringed.
    if (background) {
      context.fillStyle = background;
      context.fill();
    } else {
      context.globalCompositeOperation = "destination-out";
      context.fill();
      context.globalCompositeOperation = "source-over";
    }
    context.lineWidth = 1;
    context.stroke();
  }
}

/** Hyper Cube: a tesseract turned in its six planes by hand, on its own, or by sound. */
export default function HypercubeSketch() {
  const [settings, setSettings] = useSavedState("hypercube", DEFAULTS, 1);
  const paper = usePaper();
  const { paused, setPaused } = usePlayback();
  const { audio, input } = useAudioInput();
  const listening = input.phase === "live";
  // Nothing moves on its own unless it is turning or listening: then it plays and pauses like any moving Sketch.
  const moving = settings.turn || listening;
  useSheetStill(moving ? null : true);

  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [frame, setFrame] = useState<Frame | null>(null);
  const [note, setNote] = useState<number | null>(null);

  const turnRef = useRef<Turn>({ ...OPENING });
  const flickRef = useRef({ x: 0, y: 0 });
  const live = useRef({ settings, paused, moving, ink: "", background: null as string | null });
  const wakeRef = useRef<() => void>(() => {});
  const analyserRef = useRef<{ analyser: AnalyserNode; spectrum: Uint8Array<ArrayBuffer>; levels: Levels } | null>(
    null
  );

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    return observeBox(root, (box) => {
      // Fullscreen, the Stage is ruled from its own centre; otherwise the Paper is ruled from the page's corner.
      const fullscreen = document.fullscreenElement?.contains(root) ?? false;
      setFrame({
        width: box.width,
        height: box.height,
        buffer: bufferSize(box),
        pinX: fullscreen ? box.width / 2 : heavyRuleNear(box.left, box.width),
        pinY: fullscreen ? box.height / 2 : heavyRuleNear(box.top, box.height)
      });
    });
  }, []);

  // Listening: an analyser on the captured sound, read every frame.
  useEffect(() => {
    if (input.phase !== "live") return;
    const { context, output } = input.capture;
    const analyser = context.createAnalyser();
    Object.assign(analyser, ANALYSER);
    output.connect(analyser);
    analyserRef.current = { analyser, spectrum: new Uint8Array(analyser.frequencyBinCount), levels: [] };
    wakeRef.current();
    return () => {
      analyserRef.current = null;
      try {
        output.disconnect(analyser);
      } catch {
        // Stopping the capture already took its nodes apart.
      }
      setNote(null);
    };
  }, [input]);

  // The loop: runs while anything moves, then sleeps until something wakes it.
  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context || !frame) return;
    if (canvas.width !== frame.buffer.width) canvas.width = frame.buffer.width;
    if (canvas.height !== frame.buffer.height) canvas.height = frame.buffer.height;

    let request = 0;
    let last: number | null = null;
    let lastNote = 0;
    const draw = () => {
      const now = live.current;
      paint(context, frame, turnRef.current, now.settings.size, now.ink, now.background);
    };
    const tick = (time: number) => {
      request = 0;
      const seconds = last === null ? 0 : Math.min((time - last) / 1000, MAX_FRAME_SECONDS);
      last = time;
      const { settings: now, paused: held } = live.current;
      const rates: Partial<Record<Plane, number>> = {};
      const add = (plane: Plane, rate: number) => {
        rates[plane] = (rates[plane] ?? 0) + rate;
      };

      if (!held) {
        if (now.turn) for (const plane of PLANES) add(plane, (AUTO[plane] ?? 0) * now.speed);
        const sound = analyserRef.current;
        if (sound) {
          sound.analyser.getByteFrequencyData(sound.spectrum);
          const rate = sound.analyser.context.sampleRate;
          sound.levels = smooth(sound.levels, bandLevels(sound.spectrum, rate), seconds);
          const turns = soundTurn(sound.levels, harmonicNudges(sound.spectrum), now.speed);
          for (const plane of PLANES) add(plane, turns[plane] ?? 0);
          if (time - lastNote > 250) {
            lastNote = time;
            setNote(fundamentalOf(sound.spectrum, rate));
          }
        }
      }
      // A flick carries on after a drag, slowing, unless the Sketch is held still.
      const flick = flickRef.current;
      if (held) {
        flick.x = flick.y = 0;
      } else if (flick.x || flick.y) {
        add("XY", flick.x * FLICK.share * now.speed);
        add("XZ", flick.y * FLICK.share * now.speed);
        add("XW", flick.x * FLICK.share * DRAG.intoW * now.speed);
        add("YW", flick.y * FLICK.share * DRAG.intoW * now.speed);
        const keep = FLICK.keepPerFrame ** (seconds * 60);
        flick.x *= keep;
        flick.y *= keep;
        if (Math.abs(flick.x) < FLICK.stop && Math.abs(flick.y) < FLICK.stop) flick.x = flick.y = 0;
      }

      const by: Partial<Turn> = {};
      for (const plane of PLANES) if (rates[plane]) by[plane] = rates[plane]! * seconds;
      turnRef.current = turnBy(turnRef.current, by);
      draw();

      const going = (!held && (now.turn || analyserRef.current !== null)) || flick.x !== 0 || flick.y !== 0;
      if (going) request = requestAnimationFrame(tick);
      else last = null;
    };
    wakeRef.current = () => {
      if (!request) request = requestAnimationFrame(tick);
    };
    draw();
    wakeRef.current();
    return () => {
      cancelAnimationFrame(request);
      wakeRef.current = () => {};
    };
  }, [frame]);

  // The loop reads these each frame; anything that changes the drawing or sets it moving wakes it.
  useEffect(() => {
    live.current = {
      settings,
      paused,
      moving,
      ink: onPaper(settings.line, LINE, paper),
      background: settings.grid ? null : paper.paper
    };
    wakeRef.current();
  }, [settings, paper, paused, moving]);

  // Dragging turns it: across in XY (and a little XW), down in XZ (and a little YW).
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let drag: { id: number; x: number; y: number; time: number } | null = null;
    const onDown = (event: PointerEvent) => {
      if (drag || (event.pointerType === "mouse" && event.button !== 0)) return;
      canvas.setPointerCapture(event.pointerId);
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp };
      flickRef.current = { x: 0, y: 0 };
      canvas.style.cursor = "grabbing";
    };
    const onMove = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.id) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      const seconds = (event.timeStamp - drag.time) / 1000;
      turnRef.current = turnBy(turnRef.current, {
        XY: dx * DRAG.rate,
        XZ: dy * DRAG.rate,
        XW: dx * DRAG.rate * DRAG.intoW,
        YW: dy * DRAG.rate * DRAG.intoW
      });
      if (seconds > 0) flickRef.current = { x: (dx * DRAG.rate) / seconds, y: (dy * DRAG.rate) / seconds };
      drag = { id: drag.id, x: event.clientX, y: event.clientY, time: event.timeStamp };
      wakeRef.current();
    };
    const onUp = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.id) return;
      // Held still before letting go: no flick.
      if (event.timeStamp - drag.time > REST_MS) flickRef.current = { x: 0, y: 0 };
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
      drag = null;
      canvas.style.cursor = "";
      wakeRef.current();
    };
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    return () => {
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
    };
  }, []);

  const turnTo = useCallback((turn: Turn) => {
    turnRef.current = { ...turn };
    flickRef.current = { x: 0, y: 0 };
    wakeRef.current();
  }, []);

  useStageKeydown((event) => {
    const digit = /^Digit([1-6])$/.exec(event.code);
    if (digit) {
      const plane = PLANES[Number(digit[1]) - 1];
      turnRef.current = turnBy(turnRef.current, { [plane]: event.shiftKey ? -KEY_TURN : KEY_TURN });
      wakeRef.current();
    } else if (event.code === "Digit0") {
      turnTo(SQUARE);
    } else if (event.key === "Home") {
      turnTo(OPENING);
    } else if (event.key.toLowerCase() === "a" && !event.repeat) {
      setSettings((previous) => ({ ...previous, turn: !previous.turn }));
    } else if (event.code === "Space" && moving) {
      if (!event.repeat) setPaused(!paused);
    } else {
      return;
    }
    event.preventDefault();
  });

  return (
    <div ref={rootRef} className="relative h-full w-full touch-none select-none">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full cursor-grab" />
      {input.status && <SketchStatus>{input.status}</SketchStatus>}
      <SketchControls>
        <Controls
          settings={settings}
          onChange={setSettings}
          audio={audio}
          input={input}
          note={note}
          onHome={() => turnTo(OPENING)}
          onSquare={() => turnTo(SQUARE)}
        />
      </SketchControls>
    </div>
  );
}
