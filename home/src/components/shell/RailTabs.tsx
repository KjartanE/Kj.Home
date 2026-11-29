"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { Register, RegisterCell } from "@/components/ui/register";
import { DAYS_IN_JANUARY, GENUARY, type GenuaryYear } from "@/constants/genuary";
import { coverTab, dayTab, firstTabOf, setOf, sheetAt, type SetKey } from "@/constants/sheets";
import { ABOUT_TAB, SKETCHES, sheetNumber } from "@/constants/sketches";
import { cn } from "@/lib/utils";

const NEXT_KEYS = ["ArrowDown", "ArrowRight"];
const PREVIOUS_KEYS = ["ArrowUp", "ArrowLeft"];

/** What the index remembers through a visit: the sheet last open in each Set, and the Set last open. */
interface Visit {
  tab: string;
  set: SetKey;
  last: Partial<Record<SetKey, string>>;
}

/**
 * The Rail's index: the About tab (the name), then the Sets and the open Set's Tabs. Arrow keys step through them.
 *
 * Wide screens letter it onto the ruling in two columns, ruled off above and below like a title block: a rule across
 * the Rail a lane under the name (its own heavy line at 72px), and the line under the Tabs that the Rail's details
 * draw. Between them, the Sets in 72px (`sketches`, then `genuary` as a title block label and each year), and the
 * open Set's Tabs behind a rule on the heavy line at 96px that joins the two, out to the Rail's edge: a register of
 * their Sheet numbers, eight to a row, so the Sketches 01 to 17 take three rows and a Genuary year's 00 (its cover) to
 * 31 fill four. The index is as tall as its longer column. The Rail's edge is drawn by the Stage.
 *
 * Narrow screens run it across the top in two strips that scroll sideways on their own: the name and the Sets, then
 * the open Set's Tabs.
 */
export function RailTabs() {
  const pathname = usePathname();
  const tab = pathname.slice(1);
  const sheet = sheetAt(tab);
  const nav = useRef<HTMLElement>(null);

  // Remembered while rendering, so the Set links point at the right sheet from the first paint after a tab opens.
  const [visit, setVisit] = useState<Visit>({ tab: "", set: "sketches", last: {} });
  if (sheet && visit.tab !== tab) {
    const set = setOf(sheet);
    setVisit({ tab, set, last: { ...visit.last, [set]: tab } });
  }
  // About and unknown addresses keep showing the Set last open.
  const openSet: SetKey = sheet ? setOf(sheet) : visit.set;
  const year = GENUARY.find((entry) => coverTab(entry.year) === openSet);

  // A Set opens on the sheet last open in it, or its first. The open year's link goes back to its cover.
  const setHref = (set: SetKey) =>
    `/${set !== "sketches" && set === openSet ? set : (visit.last[set] ?? firstTabOf(set))}`;

  // On narrow screens the strips scroll sideways: keep the open Set and Tab in view. Only the strips scroll.
  useEffect(() => {
    for (const strip of nav.current?.querySelectorAll<HTMLElement>("[data-strip]") ?? []) {
      const open = strip.querySelector<HTMLElement>("[aria-current]");
      if (!open || strip.scrollWidth <= strip.clientWidth) continue;
      const hidden =
        open.offsetLeft < strip.scrollLeft || open.offsetLeft + open.offsetWidth > strip.scrollLeft + strip.clientWidth;
      if (hidden) strip.scrollLeft = open.offsetLeft - 12;
    }
  }, [pathname, openSet]);

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const step = NEXT_KEYS.includes(event.key) ? 1 : PREVIOUS_KEYS.includes(event.key) ? -1 : 0;
    if (!step || !nav.current) return;
    const links = Array.from(nav.current.querySelectorAll("a"));
    const current = links.indexOf(document.activeElement as HTMLAnchorElement);
    if (current === -1) return;
    event.preventDefault();
    links[Math.min(Math.max(current + step, 0), links.length - 1)].focus();
  };

  return (
    <nav
      ref={nav}
      aria-label="Tabs"
      onKeyDown={onKeyDown}
      // min-w-0: the strips' unbroken lines mustn't widen the page's column; they scroll inside it instead.
      className="flex min-w-0 flex-col border-b border-ink wide:col-start-1 wide:row-start-1 wide:grid wide:grid-cols-[4.5rem_10.5rem] wide:border-b-0 wide:px-6 wide:pt-6">
      {/* The name and the Sets: one strip on narrow screens; on wide ones, the name's lane and the Sets' column. */}
      <div
        data-strip
        className="relative flex items-baseline gap-x-[2ch] overflow-x-auto px-3 py-2 whitespace-nowrap wide:contents">
        <Tab
          href={`/${ABOUT_TAB}`}
          label="kjartan einarsson"
          open={pathname === `/${ABOUT_TAB}`}
          className="wide:col-span-2"
        />
        <ul aria-label="Sets" className="flex items-baseline gap-x-[2ch] wide:col-start-1 wide:row-start-3 wide:block">
          <li>
            <SetLink href={setHref("sketches")} open={openSet === "sketches"}>
              sketches
            </SetLink>
          </li>
          {GENUARY.length > 0 && (
            // A title block label over the years, its foot where a title block label's is: a pixel lower than its
            // lane would put it. Each year's link says `genuary` for itself.
            <li aria-hidden="true" className="text-label text-ink-soft uppercase wide:h-6 wide:pt-px wide:leading-6">
              genuary
            </li>
          )}
          {GENUARY.map((entry) => (
            <li key={entry.year}>
              <SetLink
                href={setHref(coverTab(entry.year))}
                open={openSet === coverTab(entry.year)}
                name={`genuary ${entry.year}`}>
                {entry.year}
              </SetLink>
            </li>
          ))}
        </ul>
      </div>
      {/*
       * The rule under the name, across the whole Rail on the heavy line a lane below it, where the index starts and the
       * column rule meets it. Its own pixel overlaps the index's first lane rather than pushing the index down.
       */}
      <div
        aria-hidden="true"
        className="hidden wide:col-span-2 wide:row-start-2 wide:-mx-6 wide:mt-6 wide:-mb-px wide:block wide:border-t wide:border-ink"
      />
      {/* The open Set's Tabs, behind a rule on the heavy line at 96px, taking the Rail's margin out to its edge. */}
      <div
        data-strip
        className="relative overflow-x-auto border-t border-ink px-3 py-2 whitespace-nowrap wide:col-start-2 wide:row-start-3 wide:-mr-6 wide:overflow-visible wide:border-t-0 wide:border-l wide:p-0">
        {year ? <YearRegister year={year} tab={tab} /> : <SketchRegister tab={tab} />}
      </div>
    </nav>
  );
}

/** A Set's register is eight to a row on wide screens, its last column ending on the Rail's edge. */
const REGISTER_COLUMNS = 8;

/** The lanes the Sets column takes: `sketches`, then the `genuary` label and each year, once there is one. */
const SET_LANES = 1 + (GENUARY.length > 0 ? 1 + GENUARY.length : 0);

/** One cell of the open Set's register: what it prints, what it is, and its address (none for a day not done yet). */
interface IndexCell {
  number: string;
  name: string;
  address: string;
  href?: string;
}

/**
 * The open Set's Tabs: a register of its Sheet numbers, one row on narrow screens.
 *
 * On wide screens it is eight to a row, laid a pixel inside the rules it sits against: the rule under the name above
 * it, the column rule to its left and the Rail's edge right of its last column, so its last column draws no right rule
 * of its own. Below its last row is the line under the Tabs when it is at least as tall as the Sets beside it (the
 * Sketches' three rows, a Genuary year's four), so that row draws no bottom rule; a shorter one closes itself. On
 * narrow screens it rules its own top and left.
 */
function IndexRegister({ label, cells, tab }: { label: string; cells: readonly IndexCell[]; tab: string }) {
  const rows = Math.ceil(cells.length / REGISTER_COLUMNS);
  const lastRow = (rows - 1) * REGISTER_COLUMNS;
  return (
    <Register
      label={label}
      className="flex border-t border-l border-ink wide:mt-px wide:-mb-px wide:grid wide:auto-rows-[1.5rem] wide:grid-cols-[repeat(8,1.5rem)] wide:border-0">
      {cells.map((cell, n) => (
        <RegisterCell
          key={cell.address}
          number={cell.number}
          name={cell.name}
          open={tab === cell.address}
          href={cell.href}
          className={cn(
            n >= lastRow && rows >= SET_LANES && "wide:border-b-0",
            n % REGISTER_COLUMNS === REGISTER_COLUMNS - 1 && "wide:border-r-0"
          )}
        />
      ))}
    </Register>
  );
}

/** The Sketches' Tabs: a register of their Sheet numbers, each cell's tooltip naming its Sketch. */
function SketchRegister({ tab }: { tab: string }) {
  const cells = SKETCHES.map((sketch) => {
    const number = sheetNumber(sketch.slug);
    return { number, name: `${number} ${sketch.title}`, address: sketch.slug, href: `/${sketch.slug}` };
  });
  return <IndexRegister label="sketches" cells={cells} tab={tab} />;
}

/** A Genuary year's Tabs: a register of its days, 00 (the cover) to 31. Days not done yet can't be picked. */
function YearRegister({ year, tab }: { year: GenuaryYear; tab: string }) {
  const cells = Array.from({ length: DAYS_IN_JANUARY + 1 }, (_, n): IndexCell => {
    const number = String(n).padStart(2, "0");
    const address = n === 0 ? coverTab(year.year) : dayTab(year.year, n);
    const day = year.days.find((entry) => entry.day === n);
    const name = n === 0 ? `${number} genuary ${year.year}` : `${number} ${day ? day.prompt : "not yet"}`;
    return { number, name, address, href: n === 0 || day ? `/${address}` : undefined };
  });
  return <IndexRegister label={`genuary ${year.year}`} cells={cells} tab={tab} />;
}

function SetLink({ href, open, name, children }: { href: string; open: boolean; name?: string; children: ReactNode }) {
  const pathname = usePathname();
  // A link to the sheet already showing does nothing.
  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (href === pathname) event.preventDefault();
  };
  return (
    <Link
      href={href}
      aria-label={name}
      aria-current={open ? "true" : undefined}
      onClick={onClick}
      className={cn("block cursor-pointer text-ink", open && "font-bold")}>
      {children}
    </Link>
  );
}

function Tab({ href, label, open, className }: { href: string; label: string; open: boolean; className?: string }) {
  // Clicking the tab that's already open does nothing.
  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (open) event.preventDefault();
  };

  return (
    <Link
      href={href}
      aria-current={open ? "page" : undefined}
      onClick={onClick}
      className={cn("relative flex shrink-0 cursor-pointer text-ink", open && "font-bold", className)}>
      <span
        aria-hidden="true"
        className={cn(
          "w-[2ch] shrink-0 wide:absolute wide:-left-4 wide:inline-block",
          open ? "inline-block" : "hidden"
        )}>
        {open ? "▸" : ""}
      </span>
      {label}
    </Link>
  );
}
