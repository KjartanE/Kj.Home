"use client";

import dynamic from "next/dynamic";
import type { ComponentType } from "react";
import type { SketchSlug } from "@/constants/sketches";
import { SketchStatus, usePlayback } from "./contract";

/** The Status line while a Sketch's code loads; a live Day's port loads the same way. */
export function SketchLoading() {
  return <SketchStatus>loading…</SketchStatus>;
}

/** Each Sketch's entry point, loaded on demand and only in the browser. */
const SKETCH_COMPONENTS: Record<SketchSlug, ComponentType> = {
  penrose: dynamic(() => import("@/components/penrose/Sketch"), { ssr: false, loading: SketchLoading }),
  mandelbrot: dynamic(() => import("@/components/mandelbrot/Sketch"), { ssr: false, loading: SketchLoading }),
  pendulum: dynamic(() => import("@/components/pendulum/Sketch"), { ssr: false, loading: SketchLoading }),
  chladni: dynamic(() => import("@/components/chladni/Sketch"), { ssr: false, loading: SketchLoading }),
  spirograph: dynamic(() => import("@/components/spirograph/Sketch"), { ssr: false, loading: SketchLoading }),
  life: dynamic(() => import("@/components/life/Sketch"), { ssr: false, loading: SketchLoading }),
  solar: dynamic(() => import("@/components/solar/Sketch"), { ssr: false, loading: SketchLoading }),
  cube: dynamic(() => import("@/components/cube/Sketch"), { ssr: false, loading: SketchLoading }),
  geometry: dynamic(() => import("@/components/geometry/Sketch"), { ssr: false, loading: SketchLoading }),
  waveform: dynamic(() => import("@/components/waveform/Sketch"), { ssr: false, loading: SketchLoading }),
  butterchurn: dynamic(() => import("@/components/butterchurn/Sketch"), { ssr: false, loading: SketchLoading }),
  lsystem: dynamic(() => import("@/components/lsystem/Sketch"), { ssr: false, loading: SketchLoading }),
  hypercube: dynamic(() => import("@/components/hypercube/Sketch"), { ssr: false, loading: SketchLoading }),
  isocube: dynamic(() => import("@/components/isocube/Sketch"), { ssr: false, loading: SketchLoading }),
  delaunay: dynamic(() => import("@/components/delaunay/Sketch"), { ssr: false, loading: SketchLoading }),
  escher: dynamic(() => import("@/components/escher/Sketch"), { ssr: false, loading: SketchLoading }),
  rhombux: dynamic(() => import("@/components/rhombux/Sketch"), { ssr: false, loading: SketchLoading }),
  staves: dynamic(() => import("@/components/staves/Sketch"), { ssr: false, loading: SketchLoading }),
  runes: dynamic(() => import("@/components/runes/Sketch"), { ssr: false, loading: SketchLoading })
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
