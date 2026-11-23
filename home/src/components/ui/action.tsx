import { Children, Fragment, forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * A command written as a word: `reset`, `g-code`. Chrome has no icons and no button boxes.
 * Use `aria-pressed` for an action that is currently on (it reads bold).
 */
export const Action = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement>>(
  ({ className, type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(
        "cursor-pointer whitespace-nowrap text-ink disabled:cursor-default disabled:text-ink-soft aria-pressed:font-bold",
        className
      )}
      {...props}
    />
  )
);
Action.displayName = "Action";

/** A row of Actions joined by ` · `, e.g. `pause · reset · fullscreen`. */
export function Actions({ children, className }: { children: ReactNode; className?: string }) {
  const items = Children.toArray(children);
  return (
    <div className={cn("flex flex-wrap items-baseline", className)}>
      {items.map((item, index) => (
        <Fragment key={index}>
          {index > 0 && (
            <span aria-hidden="true" className="px-[1ch] text-ink-soft">
              ·
            </span>
          )}
          {item}
        </Fragment>
      ))}
    </div>
  );
}
