"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Action } from "@/components/ui/action";

const HOLD_DELAY_MS = 300;
const REPEAT_MS = 50;

/**
 * An Action that repeats while it is held, like a key: one step on press, then a step every
 * 50 ms after a short wait. Enter and Space take one step each. Each step says whether Shift was
 * held when it was pressed.
 */
export function HoldAction({
  label,
  onStep,
  children
}: {
  label: string;
  onStep: (shift: boolean) => void;
  children: ReactNode;
}) {
  const [held, setHeld] = useState(false);
  const step = useRef(onStep);
  const shift = useRef(false);

  useEffect(() => {
    step.current = onStep;
  }, [onStep]);

  useEffect(() => {
    if (!held) return;
    let timer = setTimeout(function repeat() {
      step.current(shift.current);
      timer = setTimeout(repeat, REPEAT_MS);
    }, HOLD_DELAY_MS);
    return () => clearTimeout(timer);
  }, [held]);

  return (
    <Action
      aria-label={label}
      className="touch-manipulation select-none"
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        shift.current = event.shiftKey;
        onStep(event.shiftKey);
        setHeld(true);
      }}
      onPointerUp={() => setHeld(false)}
      onPointerLeave={() => setHeld(false)}
      onPointerCancel={() => setHeld(false)}
      onClick={(event) => {
        // A pointer press already stepped on pointerdown; keyboard activation arrives with no pointer.
        if (event.detail === 0) onStep(event.shiftKey);
      }}>
      {children}
    </Action>
  );
}
