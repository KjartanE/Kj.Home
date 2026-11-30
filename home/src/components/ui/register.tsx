import Link from "next/link";
import type { CSSProperties, MouseEvent, ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * A register: numbered cells of one heavy square, ruled in ink, as a drawing set lists its sheets.
 *
 * Every rule is drawn once, by one element, so none can double up at a browser zoom that snaps two coincident 1px
 * lines to neighbouring device pixels. A cell draws only its right and bottom rules; the rules above and to the left
 * of a cell are its neighbours', and around the register's top and left sides they belong to whatever it sits
 * against: rules the Rail draws, or the register's own `border-t border-l` when it stands alone. Lay the register out
 * one pixel inside those rules, on 24px tracks (`grid-cols-[repeat(8,1.5rem)] auto-rows-[1.5rem]`, or a row), so
 * each cell's right and bottom rules land on heavy rules.
 */
export function Register({
  label,
  className,
  style,
  children
}: {
  label: string;
  className?: string;
  /** For a column count only known when it renders: `gridTemplateColumns`. */
  style?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <ul aria-label={label} className={className} style={style}>
      {children}
    </ul>
  );
}

interface RegisterCellProps {
  /** What the cell prints: `04`. */
  number: string;
  /** What it is, for its tooltip and screen readers: `04 Lowres`. */
  name: string;
  /** The one showing: inked solid. */
  open?: boolean;
  /** Where it goes; with neither this nor `onClick` it can't be picked yet, and reads soft. */
  href?: string;
  onClick?: () => void;
  /** For a cell whose bottom or right rule something else draws: `border-b-0`, `border-r-0`. */
  className?: string;
}

/**
 * One cell of a register: a heavy square drawing its right and bottom rules. Its number is lettered like the Rail:
 * its foot 17px below the heavy rule above the cell (22px lines, a pixel below that rule), four pixels in from the
 * rule to its left.
 */
export function RegisterCell({ number, name, open = false, href, onClick, className }: RegisterCellProps) {
  const look = cn(
    "block h-full w-full border-r border-b border-ink pl-[calc(0.25rem-1px)] text-left leading-[calc(1.5rem-2px)] tabular-nums",
    open ? "bg-ink font-bold text-paper" : href || onClick ? "cursor-pointer text-ink" : "text-ink-soft",
    className
  );
  // Picking the cell that's already open does nothing.
  const stay = (event: MouseEvent) => {
    if (open) event.preventDefault();
  };
  return (
    <li className="h-6 w-6 shrink-0">
      {href ? (
        <Link
          href={href}
          title={name}
          aria-label={name}
          aria-current={open ? "page" : undefined}
          onClick={stay}
          className={look}>
          {number}
        </Link>
      ) : onClick ? (
        <button type="button" title={name} aria-label={name} aria-pressed={open} onClick={onClick} className={look}>
          {number}
        </button>
      ) : (
        <span title={name} aria-label={name} className={look}>
          {number}
        </span>
      )}
    </li>
  );
}
