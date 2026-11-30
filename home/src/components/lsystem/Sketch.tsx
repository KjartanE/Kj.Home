"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { SketchControls, SketchStatus, usePaper, useStageKeydown } from "@/components/shell/contract";
import { useSavedState } from "@/hooks/useSavedState";
import { useStatusLine } from "@/hooks/useStatusLine";
import { downloadBlob } from "@/lib/download";
import { bufferSize, observeBox } from "@/lib/observe-size";
import { onPaper } from "@/lib/paper";
import { heavyRule, heavyRuleNear } from "@/lib/ruling";
import { Controls } from "./Controls";
import { drawSystem, generationsLimit, type Drawing } from "./engine";
import { estimatePlot, lsystemGCode } from "./plot";
import { ANGLE, DEFAULTS, LINE } from "./settings";
import { systemNamed, type LSystem } from "./systems";

/** The Stage as the drawing is fitted to it: its size in CSS pixels, its buffer, and where the drawing is centred. */
interface Frame {
  width: number;
  height: number;
  buffer: { width: number; height: number };
  /** The heavy crossing nearest the Stage's centre, from its corner: where the drawing's middle goes. */
  pinX: number;
  pinY: number;
}

/** The drawing keeps two heavy squares of Paper around it, less on a small Stage. */
const MARGIN_SQUARES = 2;

/** Draws `drawing` fitted inside `frame`, centred on its pin, in `ink` on the Paper's ruling or on `background`. */
function paint(
  context: CanvasRenderingContext2D,
  frame: Frame,
  drawing: Drawing,
  ink: string,
  lineWidth: number,
  background: string | null
) {
  const { canvas } = context;
  context.setTransform(1, 0, 0, 1, 0, 0);
  if (background) {
    context.fillStyle = background;
    context.fillRect(0, 0, canvas.width, canvas.height);
  } else {
    context.clearRect(0, 0, canvas.width, canvas.height);
  }
  if (drawing.points === 0) return;

  const margin = Math.min(MARGIN_SQUARES * heavyRule(), Math.min(frame.width, frame.height) * 0.1);
  const { box } = drawing;
  const width = box.maxX - box.minX;
  const height = box.maxY - box.minY;
  const scaleX = width > 1e-9 ? (frame.width - margin * 2) / width : Infinity;
  const scaleY = height > 1e-9 ? (frame.height - margin * 2) / height : Infinity;
  const fitted = Math.min(scaleX, scaleY);
  const scale = Number.isFinite(fitted) && fitted > 0 ? fitted : 1;
  // The middle of the drawing on the pin, unless that would push it off the Stage.
  const left = Math.min(Math.max(frame.pinX - (width * scale) / 2, margin), frame.width - margin - width * scale);
  const top = Math.min(Math.max(frame.pinY - (height * scale) / 2, margin), frame.height - margin - height * scale);
  const offsetX = left - box.minX * scale;
  const offsetY = top - box.minY * scale;

  context.setTransform(canvas.width / frame.width, 0, 0, canvas.height / frame.height, 0, 0);
  context.beginPath();
  const { xy, starts } = drawing;
  for (let i = 0; i < starts.length; i++) {
    const from = starts[i];
    const to = i + 1 < starts.length ? starts[i + 1] : drawing.points;
    context.moveTo(xy[from * 2] * scale + offsetX, xy[from * 2 + 1] * scale + offsetY);
    for (let p = from + 1; p < to; p++) context.lineTo(xy[p * 2] * scale + offsetX, xy[p * 2 + 1] * scale + offsetY);
  }
  context.strokeStyle = ink;
  context.lineWidth = lineWidth;
  context.lineJoin = "round";
  context.lineCap = "round";
  context.stroke();
}

/** L-System: a word rewritten by its rules, generation after generation, drawn by a turtle. */
export default function LSystemSketch() {
  const [settings, setSettings] = useSavedState("lsystem", DEFAULTS, 1);
  const [status, say] = useStatusLine();
  const paper = usePaper();
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [frame, setFrame] = useState<Frame | null>(null);

  const system = systemNamed(settings.system);
  const limit = useMemo(() => generationsLimit(system), [system]);
  const generations = Math.min(Math.max(1, Math.round(settings.generations)), limit);
  const drawing = useMemo(() => drawSystem(system, generations, settings.angle), [system, generations, settings.angle]);
  const plot = useMemo(() => estimatePlot(drawing, settings.plotter), [drawing, settings.plotter]);
  const ink = onPaper(settings.line, LINE, paper);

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

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !frame) return;
    if (canvas.width !== frame.buffer.width) canvas.width = frame.buffer.width;
    if (canvas.height !== frame.buffer.height) canvas.height = frame.buffer.height;
    const context = canvas.getContext("2d");
    if (!context) return;
    paint(context, frame, drawing, ink, settings.lineWidth, settings.grid ? null : paper.paper);
  }, [frame, drawing, ink, settings.lineWidth, settings.grid, paper.paper]);

  const pick = (next: LSystem) =>
    setSettings((previous) => ({
      ...previous,
      system: next.name,
      angle: next.angle,
      generations: next.generations
    }));

  useStageKeydown((event) => {
    const big = event.shiftKey ? 10 : 1;
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      const step = event.key === "ArrowRight" ? 1 : -1;
      setSettings((previous) => ({
        ...previous,
        generations: Math.min(Math.max(1, Math.min(previous.generations, limit) + step), limit)
      }));
    } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      const step = (event.key === "ArrowUp" ? 1 : -1) * big;
      setSettings((previous) => ({
        ...previous,
        angle: Math.min(Math.max(ANGLE.min, Math.round(previous.angle) + step), ANGLE.max)
      }));
    } else {
      return;
    }
    event.preventDefault();
  });

  const saveGCode = () => {
    const { text, lines } = lsystemGCode(drawing, settings.plotter, system, settings.angle, generations);
    downloadBlob(new Blob([text], { type: "text/plain" }), `lsystem_${system.name}_${Date.now()}.gcode`);
    say(`saved ${lines} ${lines === 1 ? "line" : "lines"} as g-code`);
  };

  return (
    <div ref={rootRef} className="relative h-full w-full">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
      {status && <SketchStatus>{status}</SketchStatus>}
      <SketchControls>
        <Controls
          settings={settings}
          onChange={setSettings}
          system={system}
          limit={limit}
          drawing={drawing}
          plot={plot}
          onPick={pick}
          onSaveGCode={saveGCode}
        />
      </SketchControls>
    </div>
  );
}
