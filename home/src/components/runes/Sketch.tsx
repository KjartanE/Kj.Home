"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { SketchControls, SketchStatus, usePaper } from "@/components/shell/contract";
import { useSavedState } from "@/hooks/useSavedState";
import { useStatusLine } from "@/hooks/useStatusLine";
import { downloadBlob } from "@/lib/download";
import { bufferSize, observeBox } from "@/lib/observe-size";
import { heavyRule } from "@/lib/ruling";
import { ALPHABETS, alphabetsIn, alphabetWithId, FAMILIES, idOf, spell, type Alphabet } from "./alphabets";
import { Controls, type Spelt } from "./Controls";
import { CELL_WIDTH, ROW_HEIGHT, setCompared, setMessage, setTable, type Setting } from "./layout";
import { NOTES } from "./notes";
import { paintSetting, type Inks, type Placement } from "./paint";
import { pageGCode, pagePlot, pageSvg } from "./saves";
import { DEFAULTS, OPENING_LINE, VIEWS, type Browse, type View } from "./settings";

interface Frame {
  width: number;
  height: number;
  buffer: { width: number; height: number };
}

/** The page keeps two heavy squares of Paper around it, less on a small Stage. */
function marginOf(frame: Frame): number {
  return Math.min(2 * heavyRule(), Math.min(frame.width, frame.height) * 0.06);
}

/** The largest a glyph unit is set at: glyphs about 60 pixels tall. */
const MOST_SCALE = 5;
const LEAST_SCALE = 1.4;

/**
 * `view` of the page, set as large as fits the Stage inside `margin`: a message wrapped in rows and centred; compared
 * rows and the table from the top, as many as fit.
 */
function fit(
  view: View,
  alphabet: Alphabet,
  choices: readonly Alphabet[],
  text: string,
  keys: boolean,
  frame: Frame,
  margin: number
): { setting: Setting; at: Placement } {
  const W = Math.max(frame.width - margin * 2, 1),
    H = Math.max(frame.height - margin * 2, 1);
  const centre = (setting: Setting, scale: number, middle: boolean): { setting: Setting; at: Placement } => ({
    setting,
    at: {
      x: margin + (W - setting.width * scale) / 2,
      y: margin + (middle ? Math.max(0, (H - setting.height * scale) / 2) : 0),
      scale
    }
  });
  // The rows after the alphabet in use, starting a little earlier when it is near the end.
  const rowsFrom = (count: number) => {
    const at = Math.max(0, choices.indexOf(alphabet));
    const start = Math.max(0, Math.min(at, choices.length - count));
    const rows = choices.slice(start, start + count);
    return rows.includes(alphabet) ? rows : [alphabet, ...rows.slice(0, count - 1)];
  };
  if (view === "page") {
    for (let scale = MOST_SCALE; ; scale -= 0.2) {
      const columns = Math.max(4, Math.floor(W / (CELL_WIDTH * scale)));
      const setting = setMessage(alphabet, text, columns, keys);
      if (setting.height * scale <= H || scale - 0.2 < LEAST_SCALE) return centre(setting, scale, true);
    }
  }
  if (view === "compare") {
    const scale = Math.max(LEAST_SCALE, Math.min(3.2, W / (CELL_WIDTH * 16)));
    const rows = Math.max(1, Math.floor(H / (ROW_HEIGHT * scale)));
    const columns = Math.max(4, Math.floor(W / (CELL_WIDTH * scale)));
    return centre(setCompared(rowsFrom(rows), text, columns, keys), scale, false);
  }
  const scale = Math.max(LEAST_SCALE, Math.min(3.2, W / ((alphabet.keys.length + 3) * CELL_WIDTH)));
  const rows = Math.max(1, Math.floor((H - 9 * scale) / (ROW_HEIGHT * scale)));
  return centre(setTable(rowsFrom(rows), alphabet.keys), scale, false);
}

/**
 * Letters and Runes: a message set on a ruled page in any of the alphabets of Huld (ÍB 383 4to), the 1800s book of
 * scripts and runes, each redrawn as pen strokes; compared row by row, or set out as Huld's own table.
 */
export default function RunesSketch() {
  const [settings, setSettings] = useSavedState("runes", DEFAULTS, 1);
  const [status, say] = useStatusLine();
  const paper = usePaper();
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [frame, setFrame] = useState<Frame | null>(null);
  const [fontsReady, setFontsReady] = useState(false);

  const browse: Browse = settings.browse === "all" || FAMILIES.includes(settings.browse) ? settings.browse : "all";
  const view: View = VIEWS.includes(settings.view) ? settings.view : DEFAULTS.view;
  const choices = useMemo(() => {
    const some = alphabetsIn(browse);
    return some.length > 0 ? some : ALPHABETS;
  }, [browse]);
  const alphabet = alphabetWithId(String(settings.alphabet)) ?? alphabetWithId(DEFAULTS.alphabet) ?? ALPHABETS[0];
  const message = typeof settings.message === "string" ? settings.message : "";
  const opening = message.trim().length === 0;
  const text = opening ? OPENING_LINE : message;
  const keys = settings.keys !== false;
  const note = Math.min(Math.max(Math.round(Number(settings.note) || 0), 0), NOTES.length - 1);

  const spelt: Spelt = useMemo(() => {
    const cells = spell(alphabet, text);
    const missing = [...new Set(cells.flatMap((cell) => (cell.kind === "missing" ? [cell.letter] : [])))];
    return { opening, letters: cells.filter((cell) => cell.kind === "glyph").length, missing };
  }, [alphabet, text, opening]);

  const fitted = useMemo(
    () => (frame ? fit(view, alphabet, choices, text, keys, frame, marginOf(frame)) : null),
    [view, alphabet, choices, text, keys, frame]
  );
  const setting = fitted?.setting ?? setMessage(alphabet, text, 24, keys);
  const plot = useMemo(() => pagePlot(setting, settings.plotter), [setting, settings.plotter]);
  const inks: Inks = useMemo(() => ({ ink: paper.ink, soft: paper.inkSoft }), [paper]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    return observeBox(root, (box) => setFrame({ width: box.width, height: box.height, buffer: bufferSize(box) }));
  }, []);

  // Headings and key letters are set in Plex Mono: once it has loaded, the page is drawn again in it.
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
    if (!canvas || !frame || !fitted) return;
    if (canvas.width !== frame.buffer.width) canvas.width = frame.buffer.width;
    if (canvas.height !== frame.buffer.height) canvas.height = frame.buffer.height;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.setTransform(canvas.width / frame.width, 0, 0, canvas.height / frame.height, 0, 0);
    paintSetting(context, fitted.setting, fitted.at, inks, getComputedStyle(canvas).fontFamily);
  }, [frame, fitted, inks, fontsReady]);

  const step = (by: number) => {
    const at = choices.indexOf(alphabet);
    const next = at < 0 ? choices[0] : choices[(at + by + choices.length) % choices.length];
    setSettings((previous) => ({ ...previous, alphabet: idOf(next) }));
  };
  const another = () =>
    setSettings((previous) => ({ ...previous, alphabet: idOf(choices[Math.floor(Math.random() * choices.length)]) }));

  const fileName = (extension: string) =>
    `letters-and-runes_${alphabet.page}-${alphabet.no}_${Date.now()}.${extension}`;
  const title = `Letters and Runes: Huld No. ${alphabet.no}, ${alphabet.name}`;

  const saveSvg = () => {
    downloadBlob(new Blob([pageSvg(setting, title)], { type: "image/svg+xml" }), fileName("svg"));
    say("saved as svg");
  };

  const savePng = () => {
    const canvas = canvasRef.current;
    if (!canvas || !fitted) return;
    // Twice the page's size on the Stage, on the Paper, without the ruling.
    const { scale } = fitted.at;
    const margin = heavyRule();
    const image = document.createElement("canvas");
    image.width = Math.round((setting.width * scale + margin * 2) * 2);
    image.height = Math.round((setting.height * scale + margin * 2) * 2);
    const context = image.getContext("2d");
    if (!context) return;
    context.fillStyle = paper.paper;
    context.fillRect(0, 0, image.width, image.height);
    context.setTransform(2, 0, 0, 2, 0, 0);
    paintSetting(context, setting, { x: margin, y: margin, scale }, inks, getComputedStyle(canvas).fontFamily);
    image.toBlob((blob) => {
      if (blob) downloadBlob(blob, fileName("png"));
    }, "image/png");
    say("saved as png");
  };

  const saveGCode = () => {
    const notes = [
      `Huld No. ${alphabet.no}, ${alphabet.name}, p. ${alphabet.page}`,
      `Set as: ${view}`,
      `Writes: ${text}`
    ];
    downloadBlob(new Blob([pageGCode(setting, settings.plotter, notes)], { type: "text/plain" }), fileName("gcode"));
    say(`saved ${plot.paths.length} ${plot.paths.length === 1 ? "line" : "lines"} as g-code`);
  };

  const label =
    view === "page"
      ? `“${text}” in ${alphabet.name}, Huld No. ${alphabet.no}`
      : view === "compare"
        ? `“${text}” in several of Huld's alphabets, a row each`
        : `Huld's table of alphabets from No. ${alphabet.no}, ${alphabet.name}`;

  return (
    <div ref={rootRef} className="relative h-full w-full">
      <canvas ref={canvasRef} role="img" aria-label={label} className="absolute inset-0 h-full w-full" />
      {status && <SketchStatus>{status}</SketchStatus>}
      <SketchControls>
        <Controls
          settings={{ ...settings, message, browse, view, keys }}
          onChange={setSettings}
          alphabet={alphabet}
          choices={choices}
          spelt={spelt}
          note={note}
          plot={plot}
          onStep={step}
          onAnother={another}
          onSaveSvg={saveSvg}
          onSavePng={savePng}
          onSaveGCode={saveGCode}
        />
      </SketchControls>
    </div>
  );
}
