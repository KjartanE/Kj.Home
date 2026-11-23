"use client";

import dynamic from "next/dynamic";
import type { ComponentType } from "react";
import type { SketchSlug } from "@/constants/sketches";
import { SketchStatus, usePlayback } from "./contract";

function Loading() {
  return <SketchStatus>loading…</SketchStatus>;
}

/** Each Sketch's entry point, loaded on demand and only in the browser. */
const SKETCH_COMPONENTS: Record<SketchSlug, ComponentType> = {
  penrose: dynamic(() => import("@/components/penrose/Sketch"), { ssr: false, loading: Loading }),
  mandelbrot: dynamic(() => import("@/components/mandelbrot/Sketch"), { ssr: false, loading: Loading }),
  pendulum: dynamic(() => import("@/components/pendulum/Sketch"), { ssr: false, loading: Loading }),
  chladni: dynamic(() => import("@/components/chladni/Sketch"), { ssr: false, loading: Loading }),
  spirograph: dynamic(() => import("@/components/spirograph/Sketch"), { ssr: false, loading: Loading }),
  life: dynamic(() => import("@/components/life/Sketch"), { ssr: false, loading: Loading }),
  solar: dynamic(() => import("@/components/solar/Sketch"), { ssr: false, loading: Loading }),
  cube: dynamic(() => import("@/components/cube/Sketch"), { ssr: false, loading: Loading }),
  geometry: dynamic(() => import("@/components/geometry/Sketch"), { ssr: false, loading: Loading }),
  waveform: dynamic(() => import("@/components/waveform/Sketch"), { ssr: false, loading: Loading }),
  butterchurn: dynamic(() => import("@/components/butterchurn/Sketch"), { ssr: false, loading: Loading })
};

/**
 * Runs one Sketch on the Stage. Keyed by slug and reset count, so switching tabs or pressing
 * reset always unmounts the old instance completely and mounts a fresh one.
 */
export function SketchHost({ slug }: { slug: SketchSlug }) {
  const { resetKey } = usePlayback();
  const Sketch = SKETCH_COMPONENTS[slug];
  return <Sketch key={`${slug}:${resetKey}`} />;
}
