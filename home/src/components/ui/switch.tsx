"use client";

import * as React from "react";
import * as SwitchPrimitives from "@radix-ui/react-switch";

import { cn } from "@/lib/utils";

/**
 * An on/off setting written as `[x] trails` / `[ ] trails`. Pass the label as children;
 * the whole line is the button, so the label is also its accessible name.
 */
const Switch = React.forwardRef<
  React.ElementRef<typeof SwitchPrimitives.Root>,
  React.ComponentPropsWithoutRef<typeof SwitchPrimitives.Root>
>(({ className, children, ...props }, ref) => (
  <SwitchPrimitives.Root
    ref={ref}
    className={cn(
      "inline-flex cursor-pointer items-baseline gap-[1ch] text-left whitespace-nowrap text-ink disabled:cursor-default disabled:text-ink-soft",
      className
    )}
    {...props}>
    <span aria-hidden="true">[{props.checked ? "x" : " "}]</span>
    {children}
  </SwitchPrimitives.Root>
));
Switch.displayName = SwitchPrimitives.Root.displayName;

export { Switch };
