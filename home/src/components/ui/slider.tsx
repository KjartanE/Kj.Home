"use client";

import * as React from "react";
import * as SliderPrimitive from "@radix-ui/react-slider";

import { cn } from "@/lib/utils";

type SliderProps = React.ComponentPropsWithoutRef<typeof SliderPrimitive.Root> & {
  /** Names the thumb for assistive tech when there is no visible label tied to it. */
  "aria-label"?: string;
  "aria-labelledby"?: string;
};

/** A 1px ink line with a small solid thumb. The whole row height takes clicks and taps. */
const Slider = React.forwardRef<React.ElementRef<typeof SliderPrimitive.Root>, SliderProps>(
  ({ className, "aria-label": ariaLabel, "aria-labelledby": ariaLabelledBy, ...props }, ref) => (
    <SliderPrimitive.Root
      ref={ref}
      className={cn(
        "relative flex h-6 w-full cursor-pointer touch-none items-center select-none data-disabled:cursor-default data-disabled:opacity-50",
        className
      )}
      {...props}>
      <SliderPrimitive.Track className="relative h-px w-full grow bg-ink" />
      {(props.value ?? props.defaultValue ?? [0]).map((_, index) => (
        <SliderPrimitive.Thumb
          key={index}
          aria-label={ariaLabel}
          aria-labelledby={ariaLabelledBy}
          className="block size-2.5 bg-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        />
      ))}
    </SliderPrimitive.Root>
  )
);
Slider.displayName = SliderPrimitive.Root.displayName;

interface SliderFieldProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step?: number;
  /** How the value is printed beside the slider. Defaults to the number as-is. */
  format?: (value: number) => string;
  disabled?: boolean;
  className?: string;
}

/** One Controls row: `label  ─────●──  96`. */
function SliderField({ label, value, onChange, min, max, step = 1, format, disabled, className }: SliderFieldProps) {
  const labelId = React.useId();
  return (
    <div className={cn("grid grid-cols-[10ch_minmax(0,1fr)_6ch] items-center gap-x-2", className)}>
      <span id={labelId} className="truncate">
        {label}
      </span>
      <Slider
        aria-labelledby={labelId}
        value={[value]}
        onValueChange={([next]) => onChange(next)}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
      />
      <span className="truncate text-right tabular-nums">{format ? format(value) : value}</span>
    </div>
  );
}

export { Slider, SliderField };
