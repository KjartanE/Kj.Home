"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SketchControls, SketchStatus } from "@/components/shell/contract";
import { useSavedState } from "@/hooks/useSavedState";
import { Controls } from "./Controls";
import { SpirographScene } from "./SpirographScene";
import { DEFAULT_PARAMS, type SpirographParams } from "./types";

/** How long a status line ("copied settings", an error) stays in the Rail, unless the next one replaces it. */
const STATUS_MS = 5000;

function useStatusLine(): [string | null, (message: string | null) => void] {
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

export default function SpirographSketch() {
  const [params, setParams] = useSavedState("spirograph", DEFAULT_PARAMS, 1);
  const [status, say] = useStatusLine();

  const set = useCallback(
    <K extends keyof SpirographParams>(key: K, value: SpirographParams[K]) => {
      setParams((prev) => ({ ...prev, [key]: value }));
    },
    [setParams]
  );

  const apply = useCallback(
    (settings: Partial<SpirographParams>) => {
      setParams((prev) => ({ ...prev, ...settings }));
    },
    [setParams]
  );

  return (
    <>
      <SpirographScene params={params} />
      {status && <SketchStatus>{status}</SketchStatus>}
      <SketchControls>
        <Controls params={params} set={set} apply={apply} say={say} />
      </SketchControls>
    </>
  );
}
