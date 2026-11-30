"use client";

import * as React from "react";
import * as SliderPrimitive from "@radix-ui/react-slider";

import { cn } from "@/lib/utils";
import { NumberField } from "./number-field";

type SliderProps = React.ComponentPropsWithoutRef<typeof SliderPrimitive.Root> & {
  /** Names the thumb for assistive tech when there is no visible label tied to it. */
  "aria-label"?: string;
  "aria-labelledby"?: string;
};

/**
 * A 1px ink line with a small solid thumb. The track inks the rule 16px down the row, the one its label
 * stands on, and the 9px thumb is centred on it. The whole row height takes clicks and taps.
 */
const Slider = React.forwardRef<React.ElementRef<typeof SliderPrimitive.Root>, SliderProps>(
  ({ className, "aria-label": ariaLabel, "aria-labelledby": ariaLabelledBy, ...props }, ref) => (
    <SliderPrimitive.Root
      ref={ref}
      className={cn(
        "relative flex h-6 w-full cursor-pointer touch-none items-start select-none data-disabled:cursor-default data-disabled:opacity-50",
        className
      )}
      {...props}>
      <SliderPrimitive.Track className="relative mt-4 h-px w-full grow bg-ink" />
      {(props.value ?? props.defaultValue ?? [0]).map((_, index) => (
        <SliderPrimitive.Thumb
          key={index}
          aria-label={ariaLabel}
          aria-labelledby={ariaLabelledBy}
          className="mt-3 block size-[calc(0.5rem+1px)] bg-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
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
  /**
   * Given, the value is a field to set exactly (see `NumberField`): typed, stepped with ↑ ↓, or dragged sideways.
   * It reads a typed value back, or null if it isn't one.
   */
  parse?: (text: string) => number | null;
  /** With `parse`: the steps shift+↑ moves, and the pixels of drag per step. */
  bigStep?: number;
  dragPixels?: number;
  disabled?: boolean;
  className?: string;
}

/**
 * One Controls row: `label  ─────●──  96`, or with `parse`, `label  ─────●── [ 96 ]`. The value starts two squares
 * after the track, on a heavy rule, however few characters it has, so a short one (`5`, `1×`) reads with its slider
 * rather than out at the Rail's edge.
 */
function SliderField({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  format,
  parse,
  bigStep,
  dragPixels,
  disabled,
  className
}: SliderFieldProps) {
  const labelId = React.useId();
  return (
    <div className={cn("grid grid-cols-[10ch_minmax(0,1fr)_6ch] items-start gap-x-4", className)}>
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
      {parse ? (
        <NumberField
          aria-labelledby={labelId}
          value={value}
          onChange={onChange}
          min={min}
          max={max}
          step={step}
          bigStep={bigStep}
          dragPixels={dragPixels}
          format={format ?? String}
          parse={parse}
          disabled={disabled}
          className="text-left"
        />
      ) : (
        <span className="truncate tabular-nums">{format ? format(value) : value}</span>
      )}
    </div>
  );
}

export { Slider, SliderField };
