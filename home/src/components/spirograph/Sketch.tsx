"use client";

import { useCallback, useState } from "react";
import { SketchControls, SketchStatus, usePaper, useStageKeydown } from "@/components/shell/contract";
import { useSavedState } from "@/hooks/useSavedState";
import { useStatusLine } from "@/hooks/useStatusLine";
import { onPaper } from "@/lib/paper";
import { useCatalogue } from "./CatalogueControls";
import { Controls, type View } from "./Controls";
import { randomPattern } from "./explore";
import { SpirographScene } from "./SpirographScene";
import { CatalogueView, VariationsView } from "./StageViews";
import { DEFAULT_PARAMS, LINE_COLOR, type SpirographParams } from "./types";

export default function SpirographSketch() {
  const [params, setParams] = useSavedState("spirograph", DEFAULT_PARAMS, 1);
  const [status, say] = useStatusLine();
  const paper = usePaper();
  // Each restart is a fresh scene, its clock back at the start.
  const [pass, setPass] = useState(0);
  // Each press of draw runs the pen once over the drawing.
  const [penPass, setPenPass] = useState(0);
  // Whether nothing would move even if playing: the Status line then reads still.
  const [idle, setIdle] = useState(true);
  // What the Stage shows; not saved, so every visit opens on the drawing.
  const [view, setView] = useState<View>("pattern");
  // Which knobs the variations turn: a new pick each visit, and another (or bigger steps) with each `more`.
  const [seed] = useState(() => 1 + Math.floor(Math.random() * 1_000_000));
  const [round, setRound] = useState(0);

  const set = useCallback(
    <K extends keyof SpirographParams>(key: K, value: SpirographParams[K]) => {
      setParams((prev) => ({ ...prev, [key]: value }));
    },
    [setParams]
  );

  const apply = useCallback(
    (settings: Partial<SpirographParams>) => {
      setParams((prev) => ({ ...prev, ...settings }));
    },
    [setParams]
  );

  const catalogue = useCatalogue(params, apply, say);

  const toggleView = (target: Exclude<View, "pattern">) =>
    setView((current) => (current === target ? "pattern" : target));
  const more = () => setRound((current) => current + 1);
  const random = () => {
    apply(randomPattern());
    // The sheet of saved patterns wouldn't show it; the variations re-centre on it.
    setView((current) => (current === "catalogue" ? "pattern" : current));
    say(null);
  };
  const draw = () => {
    setView("pattern");
    setPenPass((count) => count + 1);
  };
  const open = (index: number) => {
    catalogue.open(index);
    // From the sheet of saved patterns, to the drawing; the variations re-centre on it.
    setView((current) => (current === "catalogue" ? "pattern" : current));
  };

  useStageKeydown((event) => {
    if (event.repeat) return;
    const key = event.key.toLowerCase();
    if (key === "v") toggleView("variations");
    else if (key === "m" && view === "variations") more();
    else if (key === "r") random();
    else if (key === "s") catalogue.save();
    else if (key === "a") toggleView("catalogue");
    else if (key === "d") draw();
    else if (event.key === "Escape" && view !== "pattern") setView("pattern");
    else return;
    event.preventDefault();
  });

  const ink = onPaper(params.lineColor, LINE_COLOR, paper);
  const line = status ?? (idle ? "still" : null);

  return (
    <div className="relative h-full w-full">
      {/* Kept mounted under the sheets, so a motion carries on where it was. */}
      <div className={view === "pattern" ? "h-full w-full" : "hidden"}>
        <SpirographScene key={pass} params={params} penPass={penPass} onIdle={setIdle} />
      </div>
      {view === "variations" && (
        <VariationsView
          params={params}
          seed={seed}
          round={round}
          ink={ink}
          onTake={apply}
          onBack={() => setView("pattern")}
        />
      )}
      {view === "catalogue" && (
        <CatalogueView entries={catalogue.entries} selected={catalogue.selected} ink={ink} onOpen={open} />
      )}
      {line && <SketchStatus>{line}</SketchStatus>}
      <SketchControls>
        <Controls
          params={params}
          set={set}
          say={say}
          view={view}
          onToggleView={toggleView}
          onMore={more}
          onRandom={random}
          onDraw={draw}
          onRestart={() => setPass((count) => count + 1)}
          catalogue={catalogue}
          onOpen={open}
        />
      </SketchControls>
    </div>
  );
}
