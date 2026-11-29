"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** How long a status line ("copied settings", an error) stays in the Rail, unless the next one replaces it. */
const STATUS_MS = 5000;

/** A Sketch's passing messages for the Status line: `say("saved")` shows it for a few seconds, `say(null)` clears it. */
export function useStatusLine(): [string | null, (message: string | null) => void] {
  const [status, setStatus] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimeout(timer.current);
    };
  }, []);

  const say = useCallback((message: string | null) => {
    if (!mounted.current) return;
    clearTimeout(timer.current);
    setStatus(message);
    if (message) timer.current = setTimeout(() => setStatus(null), STATUS_MS);
  }, []);

  return [status, say];
}
