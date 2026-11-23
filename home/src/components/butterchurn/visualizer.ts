import butterchurn from "butterchurn";
import type { Capture } from "@/lib/three/audio";
import { observeSize } from "@/lib/observe-size";
import { PRESETS, randomPreset } from "./presets";
import type { Visualizer } from "./types";

/** Butterchurn's own context attributes. Asking with the same ones first means it is handed this very context. */
const CONTEXT_ATTRIBUTES: WebGLContextAttributes = {
  alpha: false,
  antialias: false,
  depth: false,
  stencil: false,
  premultipliedAlpha: false
};

/** The drawing buffer never goes past 2 device pixels per CSS pixel, nor past 1920×1080 (either way up). */
const MAX_PIXEL_RATIO = 2;
const MAX_LONG_SIDE = 1920;
const MAX_SHORT_SIDE = 1080;

/** Butterchurn draws its feedback textures at this multiple of the canvas, for finer detail. */
const TEXTURE_RATIO = 2;
const MESH = { meshWidth: 96, meshHeight: 54 };

/** Each resize reallocates every feedback texture (and Butterchurn never frees the old one), so wait for the size to settle. */
const RESIZE_SETTLE_MS = 150;

/** Cycling: a new random Preset after this much drawn time, blended in over this many seconds. */
const CYCLE_MS = 15_000;
const CYCLE_BLEND_SECONDS = 2.7;

/** A frame longer than this (a hidden tab, a stall) counts as this long toward cycling. */
const MAX_FRAME_MS = 250;

interface Size {
  width: number;
  height: number;
  textureRatio: number;
}

function drawingSize(cssWidth: number, cssHeight: number, maxTextureSize: number): Size {
  const pixelRatio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
  const scale = Math.min(
    pixelRatio,
    MAX_LONG_SIDE / Math.max(cssWidth, cssHeight),
    MAX_SHORT_SIDE / Math.min(cssWidth, cssHeight)
  );
  const width = Math.max(1, Math.round(cssWidth * scale));
  const height = Math.max(1, Math.round(cssHeight * scale));
  // Whole multiples only (Butterchurn sizes buffers from it), and never past what the GPU allows.
  const textureRatio = Math.max(width, height) * TEXTURE_RATIO <= maxTextureSize ? TEXTURE_RATIO : 1;
  return { width, height, textureRatio };
}

export interface Milkdrop {
  /** Cuts straight to Preset `name`. */
  show(name: string): void;
  /** Stops drawing, disconnects the sound, releases the WebGL context and removes the canvas. */
  dispose(): void;
}

export interface MilkdropOptions {
  preset: string;
  /** Read every frame: while true, nothing is drawn. */
  isPaused: () => boolean;
  /** Read every frame: whether to move to a random Preset every so often. */
  isCycling: () => boolean;
  /** Told when cycling has moved on to `name`. */
  onCycle: (name: string) => void;
}

/**
 * Runs Butterchurn on `capture` in a canvas of its own filling `container`.
 * Returns null, leaving nothing behind, when the browser can't give it WebGL2.
 */
export function startMilkdrop(container: HTMLElement, capture: Capture, options: MilkdropOptions): Milkdrop | null {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2", CONTEXT_ATTRIBUTES);
  if (!gl) return null;
  const release = () => {
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    canvas.remove();
  };

  const maxTextureSize: number = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  let size = drawingSize(container.clientWidth, container.clientHeight, maxTextureSize);
  canvas.width = size.width;
  canvas.height = size.height;
  canvas.style.display = "block";
  canvas.style.width = "100%";
  canvas.style.height = "100%";

  let visualizer: Visualizer;
  try {
    // Sizes are already in device pixels, hence a pixel ratio of 1.
    visualizer = butterchurn.createVisualizer(capture.context, canvas, {
      width: size.width,
      height: size.height,
      pixelRatio: 1,
      textureRatio: size.textureRatio,
      ...MESH
    });
    visualizer.connectAudio(capture.output);
    visualizer.loadPreset(PRESETS[options.preset], 0);
  } catch {
    release();
    return null;
  }
  container.appendChild(canvas);

  let current = options.preset;
  let disposed = false;
  let frame = 0;
  let last = performance.now();
  let shownMs = 0;
  let resizeTimer: ReturnType<typeof setTimeout> | undefined;

  const draw = (now: number) => {
    if (disposed) return;
    frame = requestAnimationFrame(draw);
    const elapsed = Math.min(Math.max(now - last, 0), MAX_FRAME_MS);
    last = now;
    if (options.isPaused()) return;

    visualizer.render();

    if (!options.isCycling()) {
      shownMs = 0;
      return;
    }
    shownMs += elapsed;
    if (shownMs < CYCLE_MS) return;
    shownMs = 0;
    current = randomPreset(current);
    visualizer.loadPreset(PRESETS[current], CYCLE_BLEND_SECONDS);
    options.onCycle(current);
  };
  frame = requestAnimationFrame(draw);

  const stopObserving = observeSize(container, (width, height) => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const next = drawingSize(width, height, maxTextureSize);
      if (next.width === size.width && next.height === size.height && next.textureRatio === size.textureRatio) return;
      size = next;
      canvas.width = size.width;
      canvas.height = size.height;
      // Also redraws the current frame at the new size, so a paused picture stays.
      visualizer.setRendererSize(size.width, size.height, { textureRatio: size.textureRatio });
    }, RESIZE_SETTLE_MS);
  });

  return {
    show(name) {
      if (name === current) return;
      current = name;
      shownMs = 0;
      visualizer.loadPreset(PRESETS[name], 0);
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      clearTimeout(resizeTimer);
      stopObserving();
      try {
        visualizer.disconnectAudio(capture.output);
      } catch {
        // Already apart.
      }
      // Butterchurn has no dispose of its own: dropping the context frees everything it allocated.
      release();
    }
  };
}
