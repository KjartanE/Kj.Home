"use client";

import * as React from "react";
import * as SwitchPrimitives from "@radix-ui/react-switch";

import { cn } from "@/lib/utils";
import { PRESS } from "./action";

/**
 * An on/off setting written as `[x] trails` / `[ ] trails`. Pass the label as children;
 * the whole line is the button, so the label is also its accessible name.
 *
 * It answers like an Action: a mouse over it underlines the label (not the box), pressing it inks the whole line
 * solid, and it takes the pointer a letter's width either side.
 */
const Switch = React.forwardRef<
  React.ElementRef<typeof SwitchPrimitives.Root>,
  React.ComponentPropsWithoutRef<typeof SwitchPrimitives.Root>
>(({ className, children, ...props }, ref) => (
  <SwitchPrimitives.Root
    ref={ref}
    className={cn(
      "group/switch relative inline-flex items-baseline gap-[1ch] text-left whitespace-nowrap text-ink before:absolute before:-inset-x-[1ch] before:inset-y-0",
      PRESS,
      "disabled:cursor-default disabled:text-ink-soft",
      className
    )}
    {...props}>
    <span aria-hidden="true">[{props.checked ? "x" : " "}]</span>
    <span className="underline-offset-[0.25rem] group-active/switch:no-underline group-enabled/switch:group-hover/switch:underline">
      {children}
    </span>
  </SwitchPrimitives.Root>
));
Switch.displayName = SwitchPrimitives.Root.displayName;

export { Switch };
