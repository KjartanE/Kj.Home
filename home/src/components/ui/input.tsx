import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * A text or number field: a 1px ink box drawn on the Paper's rules. It is 25px tall and 1px wider than its
 * column, so all four sides fall on rules, and its -1px bottom margin keeps the row 24px. Its text stands on
 * the same rule as the row's label.
 */
const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          "-mb-px h-[calc(1.5rem+1px)] w-[calc(100%+1px)] min-w-0 border border-ink bg-transparent px-[calc(0.5rem-1px)] pt-0 pb-px leading-[calc(1.5rem-2px)] text-ink placeholder:text-ink-soft disabled:cursor-default disabled:text-ink-soft",
          className
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
Input.displayName = "Input";

export { Input };
