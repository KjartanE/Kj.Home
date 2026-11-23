import * as React from "react";

import { cn } from "@/lib/utils";

/** A text or number field: a 1px ink box on Paper. */
const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          "h-7 w-full min-w-0 border border-ink bg-transparent px-2 text-ink placeholder:text-ink-soft disabled:cursor-default disabled:text-ink-soft",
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
