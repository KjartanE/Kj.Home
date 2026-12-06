"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export interface NumberFieldProps {
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step?: number;
  /** How many steps shift+↑ / shift+↓ (and page up / down) move. */
  bigStep?: number;
  /** Pixels of sideways drag per step. */
  dragPixels?: number;
  /** How the value is printed, and shown to edit. */
  format: (value: number) => string;
  /** The value in what was typed, or null if it isn't one. */
  parse: (text: string) => number | null;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
}

/** Decimals in `step`, when it has a few: values are rounded to them, so steps add up without float noise. */
function decimalsOf(step: number): number | null {
  for (let digits = 0; digits <= 6; digits++) {
    if (Math.abs(step * 10 ** digits - Math.round(step * 10 ** digits)) < 1e-9) return digits;
  }
  return null;
}

/**
 * A sideways drag moves the value once it has gone this far; anything shorter is a click, to type. A finger goes
 * further first, so a tap that wobbles still types.
 */
const DRAG_START_PX = { touch: 8, other: 3 };

/**
 * A number to set exactly, lettered like any value in the Rail (dotted underline on hover, the ink outline while
 * typing): type a value (Enter or leaving the field sets it, Esc puts it back), ↑ ↓ step it (shift: `bigStep`
 * steps), and dragging it sideways, with a mouse, a pen or a finger, sweeps it. Values are kept to `step`s from
 * `min`, inside `min`–`max`.
 */
export function NumberField({
  value,
  onChange,
  min,
  max,
  step = 1,
  bigStep = 10,
  dragPixels = 4,
  format,
  parse,
  disabled,
  className,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy
}: NumberFieldProps) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  // What is being typed, while the field has focus and something has been typed; otherwise the value shows. Kept in
  // a ref too: Esc blurs the field before React renders again, and the blur must see the draft already gone.
  const [draft, setDraftState] = React.useState<string | null>(null);
  const draftRef = React.useRef<string | null>(null);
  const setDraft = (text: string | null) => {
    draftRef.current = text;
    setDraftState(text);
  };
  const drag = React.useRef<{
    pointer: number;
    x: number;
    from: number;
    moving: boolean;
    shift: boolean;
    touch: boolean;
  } | null>(null);
  /** A finger has just swept the value: its lift must not count as a tap, which would open the keyboard. */
  const swept = React.useRef(false);

  const fit = React.useCallback(
    (raw: number) => {
      const clamped = Math.min(max, Math.max(min, raw));
      const snapped = Math.min(max, Math.max(min, min + Math.round((clamped - min) / step) * step));
      const digits = decimalsOf(step);
      return digits === null ? snapped : Number(snapped.toFixed(digits));
    },
    [min, max, step]
  );

  const set = (next: number) => {
    if (next !== value) onChange(next);
  };

  /** Sets what was typed, or puts the value back if it isn't a number. */
  const commit = () => {
    const text = draftRef.current;
    if (text === null) return;
    const typed = parse(text);
    if (typed !== null) set(fit(typed));
    setDraft(null);
  };

  const stepBy = (steps: number) => {
    const typed = draftRef.current === null ? null : parse(draftRef.current);
    set(fit((typed ?? value) + steps * step));
    setDraft(null);
    // Keep it selected, so typing replaces it and the next arrow steps on from here.
    requestAnimationFrame(() => {
      if (document.activeElement === inputRef.current) inputRef.current?.select();
    });
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    const big = event.shiftKey ? bigStep : 1;
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      stepBy((event.key === "ArrowUp" ? 1 : -1) * big);
    } else if (event.key === "PageUp" || event.key === "PageDown") {
      event.preventDefault();
      stepBy((event.key === "PageUp" ? 1 : -1) * bigStep);
    } else if (event.key === "Enter") {
      event.preventDefault();
      commit();
      requestAnimationFrame(() => inputRef.current?.select());
    } else if (event.key === "Escape") {
      event.preventDefault();
      setDraft(null);
      inputRef.current?.blur();
    }
  };

  const editing = () => document.activeElement === inputRef.current;

  // A press on the field (while it isn't being typed in) is a drag to sweep, or a click to type. A mouse or pen's
  // press waits to see which. A finger's tap is left to the browser, which types; its swipes up and down scroll the
  // Rail (touch-pan-y), so only a sideways one sweeps.
  const onPointerDown = (event: React.PointerEvent<HTMLInputElement>) => {
    if (disabled || event.button !== 0 || editing()) return;
    const touch = event.pointerType === "touch";
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Already let go of: the drag simply ends with it.
    }
    swept.current = false;
    drag.current = {
      pointer: event.pointerId,
      x: event.clientX,
      from: value,
      moving: false,
      shift: event.shiftKey,
      touch
    };
  };

  // No focus or text selection on a mouse's press itself: that waits to see whether it was a click.
  const onMouseDown = (event: React.MouseEvent<HTMLInputElement>) => {
    if (drag.current && !drag.current.touch) event.preventDefault();
  };

  const onPointerMove = (event: React.PointerEvent<HTMLInputElement>) => {
    const state = drag.current;
    if (!state || state.pointer !== event.pointerId) return;
    const start = state.touch ? DRAG_START_PX.touch : DRAG_START_PX.other;
    if (!state.moving && Math.abs(event.clientX - state.x) < start) return;
    if (!state.moving && state.touch) {
      // The sweep starts from where the finger is, so the slop it crossed doesn't jump the value.
      state.x = event.clientX;
    }
    state.moving = true;
    if (event.shiftKey !== state.shift) {
      // Shift changes the pace from here on, without a jump.
      Object.assign(state, { x: event.clientX, from: value, shift: event.shiftKey });
    }
    const steps = Math.round((event.clientX - state.x) / dragPixels) * (state.shift ? bigStep : 1);
    set(fit(state.from + steps * step));
  };

  const onPointerUp = (event: React.PointerEvent<HTMLInputElement>) => {
    const state = drag.current;
    if (!state || state.pointer !== event.pointerId) return;
    drag.current = null;
    if (state.touch) swept.current = state.moving;
    else if (!state.moving) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  };

  const onPointerCancel = () => {
    drag.current = null;
  };

  // After a finger's sweep, the browser could still take the lift for a tap and focus the field: not this time.
  const onTouchEnd = (event: React.TouchEvent<HTMLInputElement>) => {
    if (!swept.current) return;
    swept.current = false;
    event.preventDefault();
  };

  return (
    <input
      ref={inputRef}
      role="spinbutton"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      aria-valuenow={value}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuetext={format(value)}
      // Phones: a keyboard with a minus sign when the value can go below zero.
      inputMode={min < 0 ? "text" : "decimal"}
      enterKeyHint="done"
      autoComplete="off"
      spellCheck={false}
      disabled={disabled}
      value={draft ?? format(value)}
      onChange={(event) => setDraft(event.target.value)}
      onFocus={(event) => event.currentTarget.select()}
      onBlur={commit}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onMouseDown={onMouseDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onTouchEnd={onTouchEnd}
      className={cn(
        "block h-6 w-full min-w-0 cursor-ew-resize touch-pan-y bg-transparent p-0 text-right leading-6 text-ink tabular-nums select-none",
        "decoration-dotted underline-offset-[0.25rem] hover:underline focus:cursor-text focus:no-underline focus:select-text",
        "disabled:cursor-default disabled:text-ink-soft disabled:no-underline",
        className
      )}
    />
  );
}
