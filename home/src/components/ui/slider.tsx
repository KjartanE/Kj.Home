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
 * A finger pressed within this many CSS pixels of the thumb's sides grabs the thumb where it is, and moves it as far
 * as the finger goes; pressed further along, it sets the value under it.
 */
const GRAB_PX = 16;

/** A finger slides once it has gone this far sideways, and further sideways than up or down: else it scrolls. */
const SLIDE_PX = 6;

/** `value` on `min` plus whole `step`s, inside `min`–`max`, rounded to the step's decimals (as Radix keeps it). */
function snap(value: number, min: number, max: number, step: number): number {
  const decimals = (String(step).split(".")[1] ?? "").length;
  const snapped = Number((min + Math.round((value - min) / step) * step).toFixed(decimals));
  return Math.min(max, Math.max(min, snapped));
}

/** A finger on the slider: where it landed, and the value it holds if it grabbed the thumb. */
interface FingerPress {
  pointer: number;
  x: number;
  y: number;
  grabbed: number | null;
  sliding: boolean;
  /** The value it last set, once it has set one. */
  set: number | null;
}

/**
 * A 1px ink line with a small solid thumb. The track inks the rule 16px down the row, the one its label stands on,
 * and the 9px thumb is centred on it. A band a row tall, centred on the track and reaching into the gaps either side,
 * takes presses: a mouse or pen sets the value where it presses, and drags. A finger's press waits to see which way
 * it goes, so a swipe up or down still scrolls the Rail; sideways, it slides (from where it grabbed the thumb, or
 * from under it), and a tap sets the value tapped. Single-thumbed and horizontal, its value given (controlled).
 */
const Slider = React.forwardRef<React.ElementRef<typeof SliderPrimitive.Root>, SliderProps>(
  (
    {
      className,
      "aria-label": ariaLabel,
      "aria-labelledby": ariaLabelledBy,
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
      ...props
    },
    ref
  ) => {
    const finger = React.useRef<FingerPress | null>(null);
    const { min = 0, max = 100, step = 1, disabled, onValueChange, onValueCommit } = props;
    const values = props.value ?? props.defaultValue ?? [min];

    /** The value under `clientX`, along the slider's box, as Radix reads a mouse. */
    const valueAt = (root: HTMLElement, clientX: number) => {
      const rect = root.getBoundingClientRect();
      if (rect.width <= 0) return values[0];
      return snap(min + ((clientX - rect.left) / rect.width) * (max - min), min, max, step);
    };

    const slideTo = (press: FingerPress, next: number) => {
      if (next === (press.set ?? values[0])) return;
      press.set = next;
      onValueChange?.([next]);
    };

    // Every finger is read here and never by Radix, whose own press sets the value at once and can't scroll.
    const fingerDown = (event: React.PointerEvent<HTMLSpanElement>) => {
      onPointerDown?.(event);
      if (event.pointerType !== "touch") return;
      event.preventDefault();
      if (disabled || finger.current) return;
      const thumb = event.currentTarget.querySelector('[role="slider"]')?.getBoundingClientRect();
      const onThumb = thumb && Math.abs(event.clientX - (thumb.left + thumb.width / 2)) <= thumb.width / 2 + GRAB_PX;
      finger.current = {
        pointer: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        grabbed: onThumb ? values[0] : null,
        sliding: false,
        set: null
      };
    };

    const fingerMove = (event: React.PointerEvent<HTMLSpanElement>) => {
      onPointerMove?.(event);
      if (event.pointerType !== "touch") return;
      event.preventDefault();
      const press = finger.current;
      if (!press || press.pointer !== event.pointerId) return;
      const dx = event.clientX - press.x;
      if (!press.sliding) {
        if (Math.abs(dx) < SLIDE_PX || Math.abs(dx) <= Math.abs(event.clientY - press.y)) return;
        press.sliding = true;
      }
      const root = event.currentTarget;
      if (press.grabbed === null) {
        slideTo(press, valueAt(root, event.clientX));
      } else {
        const width = root.getBoundingClientRect().width;
        if (width > 0) slideTo(press, snap(press.grabbed + (dx / width) * (max - min), min, max, step));
      }
    };

    const fingerUp = (event: React.PointerEvent<HTMLSpanElement>) => {
      onPointerUp?.(event);
      if (event.pointerType !== "touch") return;
      event.preventDefault();
      const press = finger.current;
      if (!press || press.pointer !== event.pointerId) return;
      finger.current = null;
      // A tap sets the value tapped, unless it tapped the thumb.
      if (!press.sliding && press.grabbed === null) slideTo(press, valueAt(event.currentTarget, press.x));
      if (press.set !== null) onValueCommit?.([press.set]);
    };

    // The browser took the finger for a scroll: whatever it slid stays.
    const fingerCancel = (event: React.PointerEvent<HTMLSpanElement>) => {
      onPointerCancel?.(event);
      if (finger.current?.pointer === event.pointerId) finger.current = null;
    };

    return (
      <SliderPrimitive.Root
        ref={ref}
        className={cn(
          "pointer-events-none relative flex h-6 w-full cursor-pointer touch-pan-y items-start select-none data-disabled:cursor-default data-disabled:opacity-50",
          className
        )}
        {...props}
        onPointerDown={fingerDown}
        onPointerMove={fingerMove}
        onPointerUp={fingerUp}
        onPointerCancel={fingerCancel}>
        {/* The band that takes presses: a row tall about the track, so stacked sliders' bands meet halfway between
            their tracks, and 0.75rem into the gaps either side, where a press sets the end it is past. */}
        <span aria-hidden className="pointer-events-auto absolute -inset-x-3 top-1 -bottom-1" />
        <SliderPrimitive.Track className="relative mt-4 h-px w-full grow bg-ink" />
        {values.map((_, index) => (
          <SliderPrimitive.Thumb
            key={index}
            aria-label={ariaLabel}
            aria-labelledby={ariaLabelledBy}
            className="pointer-events-auto mt-3 block size-[calc(0.5rem+1px)] bg-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          />
        ))}
      </SliderPrimitive.Root>
    );
  }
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
