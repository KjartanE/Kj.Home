"use client";

import { useEffect, useRef } from "react";
import { usePausedRef } from "@/components/shell/session";
import type { Capture } from "@/lib/three/audio";
import { startMilkdrop, type Milkdrop } from "./visualizer";

interface ButterchurnSceneProps {
  capture: Capture;
  preset: string;
  cycle: boolean;
  /** Cycling moved on to `name` by itself. */
  onCycle: (name: string) => void;
  /** Butterchurn couldn't start here. */
  onFail: (status: string) => void;
}

/** Butterchurn playing one capture, filling the frame. */
export default function ButterchurnScene({ capture, preset, cycle, onCycle, onFail }: ButterchurnSceneProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const milkdropRef = useRef<Milkdrop | null>(null);
  const pausedRef = usePausedRef();
  // The latest props, for the render loop and the start-up below, which only rerun for a new capture.
  const latest = useRef({ preset, cycle, onCycle, onFail });
  useEffect(() => {
    latest.current = { preset, cycle, onCycle, onFail };
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const milkdrop = startMilkdrop(container, capture, {
      preset: latest.current.preset,
      isPaused: () => pausedRef.current,
      isCycling: () => latest.current.cycle,
      onCycle: (name) => latest.current.onCycle(name)
    });
    if (!milkdrop) {
      latest.current.onFail("Butterchurn needs WebGL2, which isn't available here");
      return;
    }
    milkdropRef.current = milkdrop;
    return () => {
      milkdropRef.current = null;
      milkdrop.dispose();
    };
  }, [capture, pausedRef]);

  useEffect(() => {
    milkdropRef.current?.show(preset);
  }, [preset]);

  return <div ref={containerRef} className="absolute inset-0" />;
}
