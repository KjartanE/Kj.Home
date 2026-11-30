"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSheetBox, type SheetBox } from "@/hooks/useSheetBox";
import { cn } from "@/lib/utils";
import { defaultName, type Entry } from "./catalogue";
import { variations } from "./explore";
import { drawnRotations, formatSymmetry, symmetry } from "./harmonics";
import { computeBBox, fitScale, sampleCurve, screenDensity } from "./math";
import { catalogueLayout, variationsLayout, type SheetLayout } from "./sheets";
import { patternOf, type Pattern, type SpirographParams } from "./types";

/** The most points a cell's drawing is sampled at. */
const THUMBNAIL_POINTS = 20_000;
/** The finest a cell's line gets, in CSS pixels: half a device pixel on most screens, still visible. */
const THINNEST_LINE = 0.25;
/** Cells this many heavy squares and up (144px) name a variation's symmetry as well as what changed. */
const ROOMY_SQUARES = 6;

/**
 * A pattern drawn small in the line's colour, centred on its hub and fitted to the canvas with `margin` pixels of
 * Paper around it.
 */
function Thumbnail({
  pattern,
  width,
  height,
  margin,
  ink
}: {
  pattern: Pattern;
  width: number;
  height: number;
  margin: number;
  ink: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const rotations = drawnRotations(pattern);
    const xy = sampleCurve(pattern, rotations, screenDensity(pattern, rotations, THUMBNAIL_POINTS));
    const scale = fitScale(computeBBox(xy), Math.min(width, height), margin);
    let length = 0;
    for (let i = 2; i < xy.length; i += 2) length += Math.hypot(xy[i] - xy[i - 2], xy[i + 1] - xy[i - 1]);
    ctx.translate(width / 2, height / 2);
    ctx.strokeStyle = ink;
    // A pen line, made finer as the drawing gets denser, so a pattern of many rotations reads like an engraving
    // instead of a blot: about half the cell is inked at most.
    ctx.lineWidth = Math.max(THINNEST_LINE, Math.min(1, (0.5 * width * height) / Math.max(1, length * scale)));
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(xy[0] * scale, xy[1] * scale);
    for (let i = 2; i < xy.length; i += 2) ctx.lineTo(xy[i] * scale, xy[i + 1] * scale);
    ctx.stroke();
  }, [pattern, width, height, margin, ink]);
  return <canvas ref={canvasRef} aria-hidden="true" className="block" style={{ width, height }} />;
}

interface CellProps {
  x: number;
  y: number;
  size: number;
  /** How far apart the heavy rules are: the strip along its bottom where it is named is one lane. */
  heavy: number;
  /** The drawing; none leaves the cell empty, and it doesn't take clicks. */
  pattern?: Pattern;
  ink: string;
  /** What the cell is, in small capitals in its top-left corner, as the title block labels its cells. */
  corner?: string;
  /** What it is called, along its bottom: the left part, and a quieter right part. */
  label?: ReactNode;
  aside?: string;
  /** Read out for the whole cell. */
  title?: string;
  strong?: boolean;
  onClick?: () => void;
}

/**
 * One cell of a sheet, ruled in ink: 1px wider and taller than its side, so it shares its rules with its
 * neighbours, its drawing above a lane holding its name.
 */
function Cell({ x, y, size, heavy, pattern, ink, corner, label, aside, title, strong, onClick }: CellProps) {
  const box = "absolute border border-ink";
  const style = { left: x, top: y, width: size + 1, height: size + 1 };
  const inside = (
    <>
      {pattern && (
        // Half a heavy square of Paper around the drawing, above the lane where the cell is named.
        <Thumbnail pattern={pattern} width={size - 1} height={size - 1 - heavy} margin={heavy / 2} ink={ink} />
      )}
      {corner && (
        <span
          className={cn(
            "absolute top-1 left-[calc(0.5rem-1px)] text-label text-ink-soft uppercase",
            strong && "font-bold text-ink"
          )}>
          {corner}
        </span>
      )}
      {label !== undefined && (
        <span
          className={cn(
            "absolute inset-x-0 bottom-0 flex h-6 items-baseline gap-[1ch] border-t border-ink px-[calc(0.5rem-1px)] text-left leading-6",
            strong && "font-bold"
          )}>
          <span className="min-w-0 flex-1 truncate text-left">{label}</span>
          {aside && <span className="shrink-0 font-normal text-ink-soft">{aside}</span>}
        </span>
      )}
    </>
  );
  if (!onClick) {
    return (
      <div className={box} style={style}>
        {inside}
      </div>
    );
  }
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={onClick}
      className={cn(box, "cursor-pointer snap-start hover:bg-ink/[0.04]")}
      style={style}>
      {inside}
    </button>
  );
}

/** A sheet over the whole Stage, its cells placed by `layout` once the Stage has been measured. */
function Sheet({
  layout,
  children,
  scrolls = false,
  label
}: {
  layout: (box: SheetBox) => SheetLayout;
  /** The cells, laid out on heavy rules `heavy` pixels apart. */
  children: (sheet: SheetLayout, heavy: number) => ReactNode;
  scrolls?: boolean;
  label: string;
}) {
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const box = useSheetBox(element);
  const sheet = box ? layout(box) : null;
  return (
    <div
      ref={setElement}
      role="region"
      aria-label={label}
      className={cn("absolute inset-0", scrolls ? "snap-y snap-mandatory overflow-y-auto" : "overflow-hidden")}
      style={sheet ? { scrollPaddingTop: sheet.top } : undefined}>
      {box && sheet && (
        <div className="relative" style={{ height: sheet.height }}>
          {children(sheet, box.heavy)}
        </div>
      )}
    </div>
  );
}

interface VariationsViewProps {
  params: SpirographParams;
  seed: number;
  /** Presses of `more`: other knobs, or bigger steps. */
  round: number;
  ink: string;
  /** Takes a variation: its changes become the current pattern. */
  onTake: (changes: Partial<Pattern>) => void;
  /** Back to the drawing, from the middle cell. */
  onBack: () => void;
}

/**
 * The current pattern in the middle of a 3 × 3 sheet, one step each way on four of its knobs around it (opposite
 * cells, opposite steps). Taking one re-centres the sheet on it with the same knobs in the same places.
 */
export function VariationsView({ params, seed, round, ink, onTake, onBack }: VariationsViewProps) {
  const current = useMemo(() => patternOf(params), [params]);
  const cells = useMemo(
    () =>
      variations(current, seed, round).map((variation) =>
        variation ? { variation, pattern: { ...current, ...variation.changes } } : null
      ),
    [current, seed, round]
  );
  return (
    <Sheet
      label="variations"
      layout={({ width, height, pinX, pinY, heavy }) => variationsLayout(width, height, pinX, pinY, heavy)}>
      {({ cell, cells: places }, heavy) => {
        // Small cells have room for what changed, not its symmetry too.
        const roomy = cell >= ROOMY_SQUARES * heavy;
        return places.map(({ x, y }, index) => {
          if (index === 4) {
            return (
              <Cell
                key="current"
                x={x}
                y={y}
                size={cell}
                heavy={heavy}
                pattern={current}
                ink={ink}
                corner="current"
                label={defaultName(current)}
                aside={roomy ? formatSymmetry(symmetry(current)) : undefined}
                title="back to the drawing"
                strong
                onClick={onBack}
              />
            );
          }
          const entry = cells[index < 4 ? index : index - 1];
          if (!entry) return <Cell key={index} x={x} y={y} size={cell} heavy={heavy} ink={ink} />;
          return (
            <Cell
              key={index}
              x={x}
              y={y}
              size={cell}
              heavy={heavy}
              pattern={entry.pattern}
              ink={ink}
              corner={entry.variation.group}
              label={entry.variation.change}
              aside={roomy ? formatSymmetry(symmetry(entry.pattern)) : undefined}
              title={`take ${entry.variation.label}`}
              onClick={() => onTake(entry.variation.changes)}
            />
          );
        });
      }}
    </Sheet>
  );
}

interface CatalogueViewProps {
  entries: Entry[];
  selected: number | null;
  ink: string;
  onOpen: (index: number) => void;
}

/** Every catalogue entry drawn small, numbered in the order saved: pick one to open it. */
export function CatalogueView({ entries, selected, ink, onOpen }: CatalogueViewProps) {
  return (
    <Sheet
      label="catalogue"
      scrolls
      layout={({ width, height, pinX, pinY, heavy }) =>
        catalogueLayout(width, height, pinX, pinY, entries.length, heavy)
      }>
      {({ cell, cells }, heavy) =>
        cells.map(({ x, y }, index) => {
          const entry = entries[index];
          const number = String(index + 1).padStart(2, "0");
          return (
            <Cell
              key={index}
              x={x}
              y={y}
              size={cell}
              heavy={heavy}
              pattern={entry}
              ink={ink}
              corner={number}
              label={entry.name}
              title={`open ${number} ${entry.name}`}
              strong={index === selected}
              onClick={() => onOpen(index)}
            />
          );
        })
      }
    </Sheet>
  );
}
