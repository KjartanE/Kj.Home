import { Children, forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * How a word you can press answers a press, without moving: inked solid (Paper on ink, as the open Tab's cell is) for
 * as long as it is held down, so the press shows before the click lands. The solid block is the word's own box, whole
 * squares of the ruling: one lane tall, a square per letter. Phones get it in place of the browser's tap highlight.
 * Disabled, it doesn't answer.
 */
export const PRESS =
  "cursor-pointer [-webkit-tap-highlight-color:transparent] enabled:active:bg-ink enabled:active:text-paper";

/**
 * A command written as a word: `reset`, `g-code`. Chrome has no icons and no button boxes: a mouse over it underlines
 * it, and pressing it inks it solid (`PRESS`). Use `aria-pressed` for an action that is currently on (it reads bold).
 *
 * It takes the pointer a letter's width either side of its word, so a row of them joined by ` · ` can be pressed
 * anywhere but on the dots.
 */
export const Action = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement>>(
  ({ className, type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(
        "relative whitespace-nowrap text-ink underline-offset-[0.25rem] before:absolute before:-inset-x-[1ch] before:inset-y-0",
        PRESS,
        "enabled:hover:underline enabled:active:no-underline",
        "disabled:cursor-default disabled:text-ink-soft aria-pressed:font-bold",
        className
      )}
      {...props}
    />
  )
);
Action.displayName = "Action";

/**
 * A row of Actions joined by ` · `, e.g. `pause · reset · fullscreen`. A row too long for one line wraps between
 * Actions, each ` · ` kept with the Action before it, so no line starts with one.
 */
export function Actions({ children, className }: { children: ReactNode; className?: string }) {
  const items = Children.toArray(children);
  return (
    <div className={cn("flex flex-wrap items-baseline", className)}>
      {items.map((item, index) => (
        <span key={index} className="inline-flex items-baseline whitespace-nowrap">
          {item}
          {index < items.length - 1 && (
            <span aria-hidden="true" className="px-[1ch] text-ink-soft">
              ·
            </span>
          )}
        </span>
      ))}
    </div>
  );
}
