"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type ComponentType, type ReactNode } from "react";
import {
  ControlsSlot,
  SketchControls,
  SketchStatus,
  usePlayback,
  useSheetStill,
  useStageKeydown
} from "@/components/shell/contract";
import { SketchLoading } from "@/components/shell/SketchHost";
import { Action, Actions } from "@/components/ui/action";
import { ControlGroup, Field, Hint, Readout } from "@/components/ui/controls";
import { Register, RegisterCell } from "@/components/ui/register";
import {
  dayTab,
  platesOf,
  sheetAt,
  stepFromPlate,
  type DayPlate,
  type DaySheet,
  type DayTab
} from "@/constants/sheets";
import { useSheetBox } from "@/hooks/useSheetBox";
import { cn } from "@/lib/utils";
import { livePlateBox, picturePlateBox, type PlateBox } from "./layout";
import { ExporterSlot, type Exporter } from "./port/exporter";

/**
 * Each live Day's port, by its address, loaded on demand and only in the browser, as `SketchHost` loads a Sketch. A
 * Day runs live once it is marked `live` in the registry and its port is listed here.
 */
const PORTS: Partial<Record<DayTab, ComponentType>> = {
  "genuary/2026/01": dynamic(() => import("@/components/genuary/2026/01/Sketch"), {
    ssr: false,
    loading: SketchLoading
  }),
  "genuary/2026/02": dynamic(() => import("@/components/genuary/2026/02/Sketch"), {
    ssr: false,
    loading: SketchLoading
  }),
  "genuary/2026/03": dynamic(() => import("@/components/genuary/2026/03/Sketch"), {
    ssr: false,
    loading: SketchLoading
  }),
  "genuary/2026/04": dynamic(() => import("@/components/genuary/2026/04/Sketch"), {
    ssr: false,
    loading: SketchLoading
  }),
  "genuary/2026/05": dynamic(() => import("@/components/genuary/2026/05/Sketch"), {
    ssr: false,
    loading: SketchLoading
  }),
  "genuary/2026/06": dynamic(() => import("@/components/genuary/2026/06/Sketch"), {
    ssr: false,
    loading: SketchLoading
  }),
  "genuary/2026/07": dynamic(() => import("@/components/genuary/2026/07/Sketch"), {
    ssr: false,
    loading: SketchLoading
  }),
  "genuary/2026/08": dynamic(() => import("@/components/genuary/2026/08/Sketch"), {
    ssr: false,
    loading: SketchLoading
  }),
  "genuary/2026/09": dynamic(() => import("@/components/genuary/2026/09/Sketch"), {
    ssr: false,
    loading: SketchLoading
  }),
  "genuary/2026/10": dynamic(() => import("@/components/genuary/2026/10/Sketch"), {
    ssr: false,
    loading: SketchLoading
  }),
  "genuary/2026/11": dynamic(() => import("@/components/genuary/2026/11/Sketch"), {
    ssr: false,
    loading: SketchLoading
  }),
  "genuary/2026/12": dynamic(() => import("@/components/genuary/2026/12/Sketch"), {
    ssr: false,
    loading: SketchLoading
  }),
  "genuary/2026/13": dynamic(() => import("@/components/genuary/2026/13/Sketch"), {
    ssr: false,
    loading: SketchLoading
  }),
  "genuary/2026/14": dynamic(() => import("@/components/genuary/2026/14/Sketch"), {
    ssr: false,
    loading: SketchLoading
  }),
  "genuary/2026/15": dynamic(() => import("@/components/genuary/2026/15/Sketch"), {
    ssr: false,
    loading: SketchLoading
  }),
  "genuary/2026/16": dynamic(() => import("@/components/genuary/2026/16/Sketch"), {
    ssr: false,
    loading: SketchLoading
  }),
  "genuary/2026/17": dynamic(() => import("@/components/genuary/2026/17/Sketch"), {
    ssr: false,
    loading: SketchLoading
  }),
  "genuary/2026/18": dynamic(() => import("@/components/genuary/2026/18/Sketch"), {
    ssr: false,
    loading: SketchLoading
  }),
  "genuary/2026/19": dynamic(() => import("@/components/genuary/2026/19/Sketch"), {
    ssr: false,
    loading: SketchLoading
  }),
  "genuary/2026/20": dynamic(() => import("@/components/genuary/2026/20/Sketch"), {
    ssr: false,
    loading: SketchLoading
  }),
  "genuary/2026/21": dynamic(() => import("@/components/genuary/2026/21/Sketch"), {
    ssr: false,
    loading: SketchLoading
  }),
  "genuary/2026/23": dynamic(() => import("@/components/genuary/2026/23/Sketch"), {
    ssr: false,
    loading: SketchLoading
  }),
  "genuary/2026/25": dynamic(() => import("@/components/genuary/2026/25/Sketch"), {
    ssr: false,
    loading: SketchLoading
  }),
  "genuary/2026/26": dynamic(() => import("@/components/genuary/2026/26/Sketch"), {
    ssr: false,
    loading: SketchLoading
  }),
  "genuary/2026/27": dynamic(() => import("@/components/genuary/2026/27/Sketch"), {
    ssr: false,
    loading: SketchLoading
  }),
  "genuary/2026/28": dynamic(() => import("@/components/genuary/2026/28/Sketch"), {
    ssr: false,
    loading: SketchLoading
  }),
  "genuary/2026/29": dynamic(() => import("@/components/genuary/2026/29/Sketch"), {
    ssr: false,
    loading: SketchLoading
  }),
  "genuary/2026/30": dynamic(() => import("@/components/genuary/2026/30/Sketch"), {
    ssr: false,
    loading: SketchLoading
  }),
  "genuary/2026/31": dynamic(() => import("@/components/genuary/2026/31/Sketch"), {
    ssr: false,
    loading: SketchLoading
  }),
  "genuary/2026/24": dynamic(() => import("@/components/genuary/2026/24/Sketch"), {
    ssr: false,
    loading: SketchLoading
  })
};

/**
 * A live Day's export Controls (`save png · record`), only under `next dev`: in a build this is null, and nothing of them
 * is bundled.
 */
const ExportControls =
  process.env.NODE_ENV === "development"
    ? dynamic(() => import("@/components/genuary/port/ExportControls"), { ssr: false })
    : null;

/**
 * Puts a Day on the Stage, fresh on every reset, as `SketchHost` does a Sketch: reset forgets a live Day's settings and
 * goes back to its first Plate.
 */
export function DayHost({ year, day }: { year: number; day: number }) {
  const { resetKey } = usePlayback();
  const sheet = useMemo(() => sheetAt(dayTab(year, day)), [year, day]);
  if (sheet?.kind !== "day") return null;
  return <DayOnStage key={`${year}/${day}:${resetKey}`} sheet={sheet} />;
}

/**
 * A Day on the Stage, one Plate showing at a time, centred on the Stage's crossing: its port running live first if it
 * has one (and waiting behind its Pictures while they show), then its Pictures, its still first. ← → step through them and on through the year, day by day. A live Day's
 * own Controls come first in the Rail, then its pictures, a step away.
 */
function DayOnStage({ sheet }: { sheet: DaySheet }) {
  const { year, day } = sheet;
  const Port = day.live ? PORTS[dayTab(year.year, day.day)] : undefined;
  const plates = useMemo(() => platesOf(day), [day]);
  const [at, setAt] = useState(0);
  const showing: DayPlate | undefined = plates[at];
  const router = useRouter();
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const box = useSheetBox(element);
  const [portControls, setPortControls] = useState<HTMLDivElement | null>(null);
  // What the port offers its export Controls, in development.
  const [exporter, setExporter] = useState<Exporter | null>(null);
  const { still, paused, setPaused } = usePlayback();
  // A picture doesn't move, whatever the Day does live.
  const showingPicture = showing?.kind === "picture";
  useSheetStill(showingPicture ? true : null);
  // The port waits, mounted, while its pictures show: stepping to one pauses it, and stepping back to it plays it again
  // if it was playing, as it was, warmed up, and with whatever a visitor added.
  const resumeRef = useRef(false);
  const show = (plate: number) => {
    const to = plates[plate];
    if (to?.kind === "picture" && showing?.kind === "live") {
      resumeRef.current = !paused;
      if (!paused) setPaused(true);
    } else if (to?.kind === "live" && showingPicture) {
      if (resumeRef.current) setPaused(false);
      resumeRef.current = false;
    }
    setAt(plate);
  };

  useStageKeydown((event) => {
    if (event.key === " " && !still) {
      event.preventDefault();
      if (!event.repeat) setPaused(!paused);
      return;
    }
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const next = stepFromPlate(sheet, at, event.key === "ArrowRight" ? 1 : -1);
    if (next && "plate" in next) show(next.plate);
    else if (next) router.push(`/${next.tab}`);
  });

  const livePlate: PlateBox | null =
    box && day.live ? livePlateBox(box.width, box.height, box.pinX, box.pinY, ...day.live.dimensions, box.heavy) : null;
  const picturePlate: PlateBox | null =
    box && showing?.kind === "picture"
      ? picturePlateBox(
          box.width,
          box.height,
          box.pinX,
          box.pinY,
          showing.picture.width,
          showing.picture.height,
          box.heavy
        )
      : null;

  return (
    <div ref={setElement} className="absolute inset-0">
      {!showing && <SketchStatus>no pictures yet</SketchStatus>}
      {/* Marked live in the registry but not listed in PORTS: say so rather than leave a bare plate. */}
      {showing?.kind === "live" && !Port && <SketchStatus>its port is missing</SketchStatus>}
      {livePlate && Port && (
        <Plate box={livePlate} hidden={showingPicture}>
          <ControlsSlot element={portControls}>
            <ExporterSlot.Provider value={ExportControls ? setExporter : null}>
              <Port />
            </ExporterSlot.Provider>
          </ControlsSlot>
        </Plate>
      )}
      {picturePlate && showing?.kind === "picture" && (
        <Plate box={picturePlate}>
          {/* The pictures are already small, sized AVIFs: Next's optimizer would only encode them again. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={showing.picture.src}
            alt={`${day.prompt}, Genuary ${year.year} day ${day.day}`}
            decoding="async"
            className="block h-full w-full object-contain"
          />
        </Plate>
      )}
      <SketchControls>
        {/* The port's own Controls, while it shows. */}
        <div ref={setPortControls} className={showingPicture ? "hidden" : "contents"} />
        {ExportControls && exporter && !showingPicture && (
          <ExportControls exporter={exporter} tab={dayTab(year.year, day.day)} />
        )}
        <PicturesControls plates={plates} at={at} onShow={show} />
        <ControlGroup>
          <Hint>{still ? "keys: ← prev · → next" : "keys: space play · ← prev · → next"}</Hint>
        </ControlGroup>
      </SketchControls>
    </div>
  );
}

/**
 * Picks among a Day's Plates: `show  live · pictures` when it runs live, then, while one of several pictures shows, a
 * register of their numbers and which is showing.
 */
function PicturesControls({ plates, at, onShow }: { plates: DayPlate[]; at: number; onShow: (plate: number) => void }) {
  const live = plates.findIndex((plate) => plate.kind === "live");
  const pictures = plates.flatMap((plate, place) => (plate.kind === "picture" ? [{ ...plate, place }] : []));
  const showing = plates[at];
  if (!showing || pictures.length === 0 || (live < 0 && pictures.length < 2)) return null;
  return (
    <ControlGroup title="pictures">
      {live >= 0 && (
        <Field label="show">
          <Actions>
            <Action aria-pressed={showing.kind === "live"} onClick={() => onShow(live)}>
              live
            </Action>
            {/* Already on its pictures, it stays on the one showing. */}
            <Action
              aria-pressed={showing.kind === "picture"}
              onClick={() => showing.kind === "live" && onShow(pictures[0].place)}>
              {pictures.length > 1 ? "pictures" : "picture"}
            </Action>
          </Actions>
        </Field>
      )}
      {showing.kind === "picture" && pictures.length > 1 && (
        <>
          {/*
           * Standing alone, the register rules its own top and left, as wide as its columns (up to ten across), so
           * its top rule stops over its last cell. The pixel under the lane's rule doesn't push the next lane on.
           */}
          <Register
            label="pictures"
            className="-mb-px grid w-max auto-rows-[1.5rem] border-t border-l border-ink"
            style={{ gridTemplateColumns: `repeat(${Math.min(pictures.length, 10)}, 1.5rem)` }}>
            {pictures.map(({ index, place }) => (
              <RegisterCell
                key={index}
                number={String(index + 1).padStart(2, "0")}
                name={`picture ${index + 1}`}
                open={place === at}
                onClick={() => onShow(place)}
              />
            ))}
          </Register>
          <Readout label="showing">
            {showing.index + 1} of {pictures.length}
          </Readout>
        </>
      )}
    </ControlGroup>
  );
}

/**
 * A Plate: a box ruled in ink, whole pairs of heavy squares each way, centred on the pin, so its four sides fall on
 * heavy rules (see `picturePlateBox` and `livePlateBox`). What it holds fills its inside: a picture fitted in it, or a
 * Day's port running live.
 */
function Plate({ box, hidden = false, children }: { box: PlateBox; hidden?: boolean; children: ReactNode }) {
  return (
    <div
      // Hidden, it keeps its size and what it holds: a port waiting behind a picture isn't resized or remounted.
      className={cn("absolute border border-ink", hidden && "invisible")}
      style={{ left: box.x, top: box.y, width: box.width + 1, height: box.height + 1 }}>
      {children}
    </div>
  );
}
