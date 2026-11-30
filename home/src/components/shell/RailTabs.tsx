"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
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
 * Narrow screens run it across the top in two strips: the name, with the open Set named on the right as a pick of the
 * Sets, then the open Set's Tabs, a register that scrolls sideways, filling its strip's lane between the strip's own
 * rule and the line under the Tabs.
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

  // On narrow screens the Tabs' strip scrolls sideways: keep the open Tab in view. Only the strip scrolls.
  useEffect(() => {
    const strip = nav.current?.querySelector<HTMLElement>("[data-strip]");
    const open = strip?.querySelector<HTMLElement>("[aria-current]");
    if (!strip || !open || strip.scrollWidth <= strip.clientWidth) return;
    const hidden =
      open.offsetLeft < strip.scrollLeft || open.offsetLeft + open.offsetWidth > strip.scrollLeft + strip.clientWidth;
    // Scrolled to sit as far in from the strip's edge as its padding.
    if (hidden) strip.scrollLeft = open.offsetLeft - Number.parseFloat(getComputedStyle(strip).paddingLeft);
  }, [pathname, openSet]);

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const step = NEXT_KEYS.includes(event.key) ? 1 : PREVIOUS_KEYS.includes(event.key) ? -1 : 0;
    if (!step || !nav.current) return;
    // Only what shows: on narrow screens the Sets' pick, and the Sets themselves while its list is open.
    const stops = Array.from(nav.current.querySelectorAll<HTMLElement>("a, button")).filter(
      (stop) => stop.getClientRects().length > 0
    );
    const current = stops.indexOf(document.activeElement as HTMLElement);
    if (current === -1) return;
    event.preventDefault();
    stops[Math.min(Math.max(current + step, 0), stops.length - 1)].focus();
  };

  return (
    <nav
      ref={nav}
      aria-label="Tabs"
      onKeyDown={onKeyDown}
      // min-w-0: the strips' unbroken lines mustn't widen the page's column: the Tabs scroll inside it instead, and the
      // name gives way to the Sets' pick.
      className="flex min-w-0 flex-col border-b border-ink wide:col-start-1 wide:row-start-1 wide:grid wide:grid-cols-[4.5rem_10.5rem] wide:border-b-0 wide:px-6 wide:pt-6">
      {/*
       * The name and the Sets: on narrow screens one strip, the name on the left and the open Set's pick on the right;
       * on wide ones, the name's lane and the Sets' column.
       */}
      <div className="flex items-baseline gap-x-[2ch] px-3 py-2 whitespace-nowrap wide:contents">
        <Tab
          href={`/${ABOUT_TAB}`}
          label="kjartan einarsson"
          open={pathname === `/${ABOUT_TAB}`}
          className="min-w-0 shrink wide:col-span-2"
        />
        <ul aria-label="Sets" className="hidden wide:col-start-1 wide:row-start-3 wide:block">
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
        <SetPick openSet={openSet} setHref={setHref} />
      </div>
      {/*
       * The rule under the name, across the whole Rail on the heavy line a lane below it, where the index starts and the
       * column rule meets it. Its own pixel overlaps the index's first lane rather than pushing the index down.
       */}
      <div
        aria-hidden="true"
        className="hidden wide:col-span-2 wide:row-start-2 wide:-mx-6 wide:mt-6 wide:-mb-px wide:block wide:border-t wide:border-ink"
      />
      {/*
       * The open Set's Tabs, behind a rule on the heavy line at 96px, taking the Rail's margin out to its edge. On narrow
       * screens the register fills the lane under the strip's own rule, and the line under the Tabs overlaps the strip's
       * last pixel, so it lands where the cells' bottom rule would, as it does under the register on wide screens.
       */}
      <div
        data-strip
        className="relative -mb-px overflow-x-auto border-t border-ink px-3 whitespace-nowrap wide:col-start-2 wide:row-start-3 wide:-mr-6 wide:mb-0 wide:overflow-visible wide:border-t-0 wide:border-l wide:p-0">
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
 * narrow screens it is one row between the strip's rule and the line under the Tabs, so it rules only its left and
 * its cells only their right. It is as wide as its cells rather than the strip, so the strip's padding follows its
 * last cell when the strip scrolls.
 */
function IndexRegister({ label, cells, tab }: { label: string; cells: readonly IndexCell[]; tab: string }) {
  const rows = Math.ceil(cells.length / REGISTER_COLUMNS);
  const lastRow = (rows - 1) * REGISTER_COLUMNS;
  return (
    <Register
      label={label}
      className="flex w-max border-l border-ink wide:mt-px wide:-mb-px wide:grid wide:auto-rows-[1.5rem] wide:grid-cols-[repeat(8,1.5rem)] wide:border-0">
      {cells.map((cell, n) => (
        <RegisterCell
          key={cell.address}
          number={cell.number}
          name={cell.name}
          open={tab === cell.address}
          href={cell.href}
          className={cn(
            "border-b-0 wide:border-b",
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

/** Every Set, as the narrow screens' pick names it: `sketches`, `genuary 2026`. */
const SETS: readonly { key: SetKey; name: string }[] = [
  { key: "sketches", name: "sketches" },
  ...GENUARY.map((entry) => ({ key: coverTab(entry.year), name: `genuary ${entry.year}` }))
];

/**
 * The Sets on narrow screens: the open one named on the right of the name's strip, with a ▾. It opens a list of every
 * Set under it, over the Tabs, drawn as the Rail's dropdowns draw theirs: ink-bordered on the Paper, a lane to each
 * Set, the open one marked ▸. The Sets in it are links, as they are on wide screens. Opening a sheet, a tap outside
 * the list, Escape or the focus moving on closes it.
 */
function SetPick({ openSet, setHref }: { openSet: SetKey; setHref: (set: SetKey) => string }) {
  const pathname = usePathname();
  // Open on the page it was opened on, so opening another sheet closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  const pick = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useId();

  useEffect(() => {
    if (!open) return;
    // Caught on the way down, before a Sketch that keeps its pointer to itself can stop it.
    const onPointerDown = (event: PointerEvent) => {
      if (!pick.current?.contains(event.target as Node)) setOpenOn(null);
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Focus in the list would be lost with it: it goes back to the pick.
      if (pick.current?.contains(document.activeElement)) button.current?.focus();
      setOpenOn(null);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div
      ref={pick}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpenOn(null);
      }}
      className="relative ml-auto shrink-0 wide:hidden">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={list}
        onClick={() => setOpenOn(open ? null : pathname)}
        className="flex cursor-pointer gap-x-[1ch] text-ink">
        {SETS.find((set) => set.key === openSet)?.name}
        <span aria-hidden="true">▾</span>
      </button>
      {/* Picking a Set closes the list, even picking the one showing, whose link does nothing. */}
      <ul
        id={list}
        aria-label="Sets"
        hidden={!open}
        onClick={() => setOpenOn(null)}
        className="absolute top-[calc(100%+2px)] right-0 z-50 min-w-32 border border-ink bg-paper py-1">
        {SETS.map((set) => (
          <li key={set.key}>
            {/* Marked ▸ when open, as the Rail's dropdowns mark the option in use, rather than bold. */}
            <SetLink href={setHref(set.key)} open={set.key === openSet} className="relative pr-2 pl-[3ch] font-normal">
              {set.key === openSet && (
                <span aria-hidden="true" className="absolute left-[1ch]">
                  ▸
                </span>
              )}
              {set.name}
            </SetLink>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SetLink({
  href,
  open,
  name,
  className,
  children
}: {
  href: string;
  open: boolean;
  name?: string;
  className?: string;
  children: ReactNode;
}) {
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
      className={cn("block cursor-pointer text-ink", open && "font-bold", className)}>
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
      {/* On a phone too narrow for the name and the Sets' pick, the name gives way. */}
      <span className="truncate">{label}</span>
    </Link>
  );
}
