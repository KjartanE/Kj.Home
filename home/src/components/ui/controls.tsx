import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Building blocks for a Sketch's Controls in the Rail. All plain ink on Paper. */

/** A titled group of Controls, separated from the previous group by a gap. */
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
    <section className={cn("space-y-1.5 pt-3", className)}>
      {title && <h2 className="text-ink-soft">{title}</h2>}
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
    <div className={cn("grid grid-cols-[10ch_minmax(0,1fr)] items-center gap-x-2", className)}>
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
    <div className={cn("grid grid-cols-[10ch_minmax(0,1fr)] gap-x-2", className)}>
      <span className="truncate text-ink-soft">{label}</span>
      <span className="tabular-nums">{children}</span>
    </div>
  );
}

/** A quiet line of guidance, such as keyboard shortcuts: `keys: space play · s step`. */
export function Hint({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("text-ink-soft", className)}>{children}</p>;
}
