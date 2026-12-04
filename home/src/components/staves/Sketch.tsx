"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { SketchControls, SketchStatus, usePaper } from "@/components/shell/contract";
import { useSavedState } from "@/hooks/useSavedState";
import { useStatusLine } from "@/hooks/useStatusLine";
import { downloadBlob } from "@/lib/download";
import { bufferSize, observeBox } from "@/lib/observe-size";
import { heavyRule, heavyRuleNear } from "@/lib/ruling";
import { Controls, type Drawn } from "./Controls";
import type { Complexity } from "./grammar";
import { NOTES } from "./notes";
import { paintStave, placeOnStage, type Inks, type StageFrame } from "./paint";
import { staveGCode, stavePlot } from "./plot";
import { DEFAULTS } from "./settings";
import {
  drawPage,
  drawStave,
  FIRST_NUMBER,
  FROM_NUMBER,
  isForm,
  isLook,
  isSymmetry,
  LAST_NUMBER,
  roman,
  type CellPlace,
  type StaveChoice
} from "./stave";
import { staveSvg } from "./svg";

/** The Stage as a stave is fitted to it, and its canvas buffer. */
interface Frame extends StageFrame {
  buffer: { width: number; height: number };
}

/** A stave keeps two heavy squares of Paper around it, less on a small Stage. */
const MARGIN_SQUARES = 2;

function marginOf(frame: StageFrame): number {
  return Math.min(MARGIN_SQUARES * heavyRule(), Math.min(frame.width, frame.height) * 0.08);
}

/** A whole number from a saved setting, or `fallback`. */
function whole(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.round(value) : fallback;
}

/**
 * Stave Book: Icelandic magic staves built from their parts. A number draws a stave, going on from Huld's thirty: its
 * form, its symmetry and a few caps and ornaments it keeps to, with more members, branches and arms ending in arms as
 * its complexity grows.
 */
export default function StaveBookSketch() {
  const [settings, setSettings] = useSavedState("staves", DEFAULTS, 2);
  const [status, say] = useStatusLine();
  const paper = usePaper();
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [frame, setFrame] = useState<Frame | null>(null);
  const [fontsReady, setFontsReady] = useState(false);

  const number = Math.min(LAST_NUMBER, Math.max(FIRST_NUMBER, whole(settings.number, FIRST_NUMBER)));
  const look = isLook(settings.look) ? settings.look : DEFAULTS.look;
  const note = Math.min(Math.max(whole(settings.note, 0), 0), NOTES.length - 1);
  const choice: StaveChoice = useMemo(
    () => ({
      number,
      form: isForm(settings.form) ? settings.form : FROM_NUMBER,
      symmetry: isSymmetry(settings.symmetry) ? settings.symmetry : FROM_NUMBER,
      complexity: Math.min(5, Math.max(1, whole(settings.complexity, 3))) as Complexity,
      writing: settings.writing !== false,
      look
    }),
    [number, settings.form, settings.symmetry, settings.complexity, settings.writing, look]
  );
  // A page's four staves sit two by two on a wide Stage, one above another on a tall one.
  const across = frame ? frame.width >= frame.height * 0.9 : true;
  const drawing = useMemo(
    () => (settings.page ? drawPage(choice, across) : { ...drawStave(choice), cells: [] as CellPlace[] }),
    [choice, settings.page, across]
  );
  const plot = useMemo(() => stavePlot(drawing, settings.plotter), [drawing, settings.plotter]);
  const placement = useMemo(
    () => (frame ? placeOnStage(drawing, frame, marginOf(frame), settings.page) : null),
    [drawing, frame, settings.page]
  );
  const inks: Inks = useMemo(() => ({ ink: paper.ink, soft: paper.inkSoft }), [paper]);
  const drawn: Drawn = { form: drawing.form, symmetry: drawing.symmetry, palette: drawing.palette };
  const named = settings.page
    ? `Nos. ${roman(number)}–${roman(Math.min(LAST_NUMBER, number + 3))}`
    : `No. ${roman(number)}`;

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

  // A page's numbers are lettered in Plex Mono: once it has loaded, they're drawn again in it.
  useEffect(() => {
    let open = true;
    void document.fonts?.ready.then(() => {
      if (open) setFontsReady(true);
    });
    return () => {
      open = false;
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !frame || !placement) return;
    if (canvas.width !== frame.buffer.width) canvas.width = frame.buffer.width;
    if (canvas.height !== frame.buffer.height) canvas.height = frame.buffer.height;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.setTransform(canvas.width / frame.width, 0, 0, canvas.height / frame.height, 0, 0);
    paintStave(context, drawing, placement, inks, getComputedStyle(canvas).fontFamily, drawing.cells);
  }, [frame, drawing, placement, inks, fontsReady]);

  const another = () =>
    setSettings((previous) => ({
      ...previous,
      number: FIRST_NUMBER + Math.floor(Math.random() * (LAST_NUMBER - FIRST_NUMBER + 1))
    }));

  const fileName = (extension: string) =>
    `stave-book_${settings.page ? "page_" : ""}${roman(number).toLowerCase()}_${Date.now()}.${extension}`;

  const saveSvg = () => {
    downloadBlob(new Blob([staveSvg(drawing, `Stave Book, ${named}`)], { type: "image/svg+xml" }), fileName("svg"));
    say("saved as svg");
  };

  const savePng = () => {
    const canvas = canvasRef.current;
    if (!canvas || !placement) return;
    // Twice the stave's size on the Stage, on the Paper, without the ruling.
    const { box } = drawing;
    const { scale } = placement;
    const margin = heavyRule();
    const width = (box.maxX - box.minX) * scale + margin * 2;
    const height = (box.maxY - box.minY) * scale + margin * 2;
    const image = document.createElement("canvas");
    image.width = Math.round(width * 2);
    image.height = Math.round(height * 2);
    const context = image.getContext("2d");
    if (!context) return;
    context.fillStyle = paper.paper;
    context.fillRect(0, 0, image.width, image.height);
    context.setTransform(2, 0, 0, 2, 0, 0);
    const at = { x: margin - box.minX * scale, y: margin - box.minY * scale, scale };
    paintStave(context, drawing, at, inks, getComputedStyle(canvas).fontFamily, drawing.cells);
    image.toBlob((blob) => {
      if (blob) downloadBlob(blob, fileName("png"));
    }, "image/png");
    say("saved as png");
  };

  const saveGCode = () => {
    const notes = [
      `Stave ${named}`,
      `Form: ${drawn.form}, symmetry: ${drawn.symmetry}, complexity ${choice.complexity}`,
      `Look: ${look}${choice.writing ? ", with writing" : ""}`
    ];
    const text = staveGCode(drawing, settings.plotter, notes);
    downloadBlob(new Blob([text], { type: "text/plain" }), fileName("gcode"));
    say(`saved ${plot.paths.length} ${plot.paths.length === 1 ? "line" : "lines"} as g-code`);
  };

  const label = settings.page
    ? `Four staves, ${named}, ruled into cells`
    : `Stave ${named}: a ${drawn.form} with ${drawn.symmetry} symmetry`;

  return (
    <div ref={rootRef} className="relative h-full w-full">
      <canvas ref={canvasRef} role="img" aria-label={label} className="absolute inset-0 h-full w-full" />
      {status && <SketchStatus>{status}</SketchStatus>}
      <SketchControls>
        <Controls
          settings={{ ...settings, number }}
          onChange={setSettings}
          look={look}
          note={note}
          drawn={drawn}
          plot={plot}
          onAnother={another}
          onSaveSvg={saveSvg}
          onSavePng={savePng}
          onSaveGCode={saveGCode}
        />
      </SketchControls>
    </div>
  );
}
