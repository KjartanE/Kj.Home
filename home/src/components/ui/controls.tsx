import { Children, Fragment, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Building blocks for a Sketch's Controls in the Rail. All plain ink on Paper, lettered onto its ruling: every
 * row is one 24px lane between two heavy rules, rows stack with no gaps between them, and a label's column is
 * 10 characters plus two squares, so values and boxes start on a heavy rule.
 */

/**
 * A titled group of Controls, one empty lane below the previous group. The group and each of its rows are
 * scroll-snap points, so the scrolling Controls always come to rest in their lanes.
 *
 * The title is lettered like the title block's labels, in soft small capitals standing on the same rule, so it reads
 * as the name of the group and not as one more soft label among the rows (`generation`, `zoom`).
 */
export function ControlGroup({
  title,
  children,
  className
}: {
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("snap-start pt-6 *:snap-start", className)}>
      {title && <h2 className="py-1 text-label text-ink-soft uppercase">{title}</h2>}
      {children}
    </section>
  );
}

/** A labelled row for a control that isn't a slider: `palette  [ classic ▾ ]`. */
export function Field({
  label,
  htmlFor,
  children,
  className
}: {
  label: string;
  htmlFor?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("grid grid-cols-[10ch_minmax(0,1fr)] items-start gap-x-4", className)}>
      {htmlFor ? (
        <label htmlFor={htmlFor} className="truncate">
          {label}
        </label>
      ) : (
        <span className="truncate">{label}</span>
      )}
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** A live value the Sketch reports: `zoom  1.2e4`, `generation  120`. */
export function Readout({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("grid grid-cols-[10ch_minmax(0,1fr)] gap-x-4", className)}>
      <span className="truncate text-ink-soft">{label}</span>
      <span className="tabular-nums">{children}</span>
    </div>
  );
}

/** What joins a hint's items: `drag to pan · scroll to zoom`. */
const HINT_SEPARATOR = " · ";

/**
 * A quiet line of guidance, such as keyboard shortcuts: `keys: space play · s step`. Items joined by ` · ` keep
 * together: a hint too long for one line wraps between them, never inside one, so `esc unfollow` is never split.
 */
export function Hint({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p className={cn("text-ink-soft", className)}>
      {Children.map(children, (child) => (typeof child === "string" ? hintItems(child) : child))}
    </p>
  );
}

/** `a · b` as items that each wrap as one, the dot kept at the end of the item before it. */
function hintItems(text: string): ReactNode {
  const items = text.split(HINT_SEPARATOR);
  if (items.length === 1) return text;
  return items.map((item, index) => (
    <Fragment key={index}>
      {index > 0 && " "}
      {/* An item longer than the whole line still wraps inside itself rather than overflow. */}
      <span className="inline-block max-w-full">
        {item}
        {index < items.length - 1 && <span aria-hidden="true">{" ·"}</span>}
      </span>
    </Fragment>
  ));
}
