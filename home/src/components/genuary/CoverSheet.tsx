"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SketchControls, useStageKeydown } from "@/components/shell/contract";
import { Hint, ControlGroup, Readout } from "@/components/ui/controls";
import { DAYS_IN_JANUARY, GENUARY, type Day } from "@/constants/genuary";
import { coverTab, dayTab, sheetAt, stepThroughYear } from "@/constants/sheets";
import { useSheetBox } from "@/hooks/useSheetBox";
import { cn } from "@/lib/utils";
import { coverLayout } from "./layout";

/** What a cell's corner adds after the day: how many pictures, when there are several. */
function kindOf(day: Day): string | null {
  return day.pictures.length > 1 ? `${day.pictures.length} pictures` : null;
}

/**
 * A Genuary year's cover sheet (sheet 00): every day of January on the Stage, a cell each, laid out from the Stage's
 * centre crossing so every cell's sides fall on heavy rules. A cell is lettered like a title block cell and like
 * Spirograph's catalogue: the day in its corner lane, the Day's still, and its prompt in a lane along the bottom. Days
 * not done yet are empty cells. Pick one to open it; → opens the first.
 */
export function CoverSheet({ year }: { year: number }) {
  const genuary = GENUARY.find((entry) => entry.year === year);
  const router = useRouter();
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const box = useSheetBox(element);

  useStageKeydown((event) => {
    if (event.key !== "ArrowRight") return;
    const cover = sheetAt(coverTab(year));
    const next = cover && stepThroughYear(cover, 1);
    if (!next) return;
    event.preventDefault();
    router.push(`/${next}`);
  });

  if (!genuary) return null;
  const layout = box ? coverLayout(box.width, box.height, box.pinX, box.pinY, DAYS_IN_JANUARY, box.heavy) : null;

  return (
    <div
      ref={setElement}
      role="region"
      aria-label={`genuary ${year}`}
      className={cn("absolute inset-0", layout?.scrolls ? "snap-y snap-mandatory overflow-y-auto" : "overflow-hidden")}
      style={layout?.scrolls ? { scrollPaddingTop: layout.top } : undefined}>
      {layout && (
        <ol className="relative" style={{ height: layout.height }}>
          {layout.cells.map(({ x, y }, index) => {
            const number = index + 1;
            return (
              <DayCell
                key={number}
                x={x}
                y={y}
                size={layout.cell}
                year={year}
                number={number}
                day={genuary.days.find((day) => day.day === number)}
              />
            );
          })}
        </ol>
      )}
      <SketchControls>
        <ControlGroup>
          <Readout label="done">
            {genuary.days.length} of {DAYS_IN_JANUARY}
          </Readout>
          <Hint>keys: → first day</Hint>
        </ControlGroup>
      </SketchControls>
    </div>
  );
}

interface DayCellProps {
  x: number;
  y: number;
  size: number;
  year: number;
  number: number;
  /** The Day, or nothing yet. */
  day?: Day;
}

/**
 * One day's cell, ruled in ink: 1px wider and taller than its side, so it shares its rules with its neighbours. Its
 * still sits between a lane at the top for its day and a lane at the bottom for its prompt.
 */
function DayCell({ x, y, size, year, number, day }: DayCellProps) {
  const label = String(number).padStart(2, "0");
  const kind = day ? kindOf(day) : null;
  const picture = day?.pictures[0];
  const still = picture?.src;
  const box = "absolute block border border-ink";
  const style = { left: x, top: y, width: size + 1, height: size + 1 };
  const inside = (
    <>
      <span className="absolute top-1 left-[calc(0.5rem-1px)] text-label text-ink-soft uppercase">
        {kind ? `${label} · ${kind}` : label}
      </span>
      {still && (
        // The stills are already small, sized AVIFs: Next's optimizer would only encode them again.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={still}
          alt=""
          loading="lazy"
          decoding="async"
          // A light square in from the cell's sides, half a light square clear of the corner lane and the prompt's.
          className="absolute top-[calc(1.75rem-1px)] left-[calc(0.5rem-1px)] object-contain"
          style={{ width: `calc(${size}px - 1rem + 1px)`, height: `calc(${size}px - 3.5rem)` }}
        />
      )}
      {day && (
        // 22px lines under the lane's 1px rule put the prompt's foot 17px below the rule, as the Rail letters it.
        <span className="absolute inset-x-0 bottom-0 flex h-6 items-baseline border-t border-ink px-[calc(0.5rem-1px)] leading-[calc(1.5rem-2px)]">
          <span className="min-w-0 flex-1 truncate">{day.prompt.toLowerCase()}</span>
        </span>
      )}
    </>
  );
  return (
    <li>
      {day ? (
        <Link
          href={`/${dayTab(year, number)}`}
          title={`${label} ${day.prompt}`}
          aria-label={`${label} ${day.prompt}`}
          className={cn(box, "cursor-pointer snap-start hover:bg-ink/[0.04]")}
          style={style}>
          {inside}
        </Link>
      ) : (
        <span className={cn(box, "text-ink-soft")} style={style} aria-label={`${label} not yet`}>
          {inside}
        </span>
      )}
    </li>
  );
}
