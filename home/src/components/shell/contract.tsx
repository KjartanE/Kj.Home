"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type RefObject
} from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { ALL_TABS, getSketch, type SketchSlug } from "@/constants/sketches";
import { browserStorage, savedState } from "@/lib/saved-state";
import { rememberTab } from "@/lib/start-tab";

/**
 * The Sketch contract: everything a Sketch may use from the Chrome (playback, the Stage, the Rail's
 * Controls slot and status line, keys, failures), and the ShellProvider behind it.
 */

interface Playback {
  /** The open Sketch's slug, or null on About and unknown addresses. */
  slug: SketchSlug | null;
  paused: boolean;
  /** True while the Sketch is paused only because the visitor's system asks for reduced motion. */
  pausedForReducedMotion: boolean;
  setPaused: (paused: boolean) => void;
  /** Changes on every reset; the Sketch is keyed by it, so a reset is a fresh mount. */
  resetKey: number;
  /** Forgets the open Sketch's saved state and starts it again from its defaults. */
  reset: () => void;
}

interface Slots {
  stage: HTMLDivElement | null;
  controls: HTMLDivElement | null;
  status: HTMLDivElement | null;
}

interface SlotSetters {
  setStage: (element: HTMLDivElement | null) => void;
  setControls: (element: HTMLDivElement | null) => void;
  setStatus: (element: HTMLDivElement | null) => void;
}

const PlaybackContext = createContext<Playback | null>(null);
const SlotsContext = createContext<Slots>({ stage: null, controls: null, status: null });
const SlotSettersContext = createContext<SlotSetters | null>(null);

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(onChange: () => void) {
  const query = window.matchMedia(REDUCED_MOTION);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia(REDUCED_MOTION).matches,
    () => false
  );
}

export function ShellProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const tab = pathname.slice(1);
  const slug = getSketch(tab)?.slug ?? null;
  const reducedMotion = usePrefersReducedMotion();

  // Pause is never remembered: every time a tab opens, and on reset, the Sketch starts from the
  // visitor's motion preference. Cleared while rendering, so the new Sketch never sees an old choice.
  const [pauseChoice, setPauseChoice] = useState<boolean | null>(null);
  const [openPath, setOpenPath] = useState(pathname);
  if (openPath !== pathname) {
    setOpenPath(pathname);
    setPauseChoice(null);
  }
  const paused = pauseChoice ?? reducedMotion;
  const [resetKey, setResetKey] = useState(0);

  const reset = useCallback(() => {
    if (slug) savedState.clear(slug);
    setPauseChoice(null);
    setResetKey((key) => key + 1);
  }, [slug]);

  const playback = useMemo<Playback>(
    () => ({
      slug,
      paused,
      pausedForReducedMotion: paused && pauseChoice === null,
      setPaused: setPauseChoice,
      resetKey,
      reset
    }),
    [slug, paused, pauseChoice, resetKey, reset]
  );

  const [stage, setStage] = useState<HTMLDivElement | null>(null);
  const [controls, setControls] = useState<HTMLDivElement | null>(null);
  const [status, setStatus] = useState<HTMLDivElement | null>(null);
  const slots = useMemo(() => ({ stage, controls, status }), [stage, controls, status]);
  const setters = useMemo(() => ({ setStage, setControls, setStatus }), []);

  useEffect(() => {
    if (ALL_TABS.includes(tab)) rememberTab(browserStorage, tab);
  }, [tab]);

  // Opening a tab (or loading the page) hands the keyboard to the Stage.
  useEffect(() => {
    stage?.focus({ preventScroll: true });
  }, [pathname, stage]);

  return (
    <SlotSettersContext.Provider value={setters}>
      <SlotsContext.Provider value={slots}>
        <PlaybackContext.Provider value={playback}>{children}</PlaybackContext.Provider>
      </SlotsContext.Provider>
    </SlotSettersContext.Provider>
  );
}

export function usePlayback(): Playback {
  const playback = useContext(PlaybackContext);
  if (!playback) throw new Error("usePlayback must be used inside the Shell");
  return playback;
}

export function useSlots(): Slots {
  return useContext(SlotsContext);
}

export function useSlotSetters(): SlotSetters {
  const setters = useContext(SlotSettersContext);
  if (!setters) throw new Error("useSlotSetters must be used inside the Shell");
  return setters;
}

/* ---------- The Sketch contract ---------- */

/** Whether the open Sketch is paused. When paused, nothing may move on its own. */
export function useSketchPaused(): boolean {
  return usePlayback().paused;
}

/** `useSketchPaused`, as a ref for render loops that read it every frame. */
export function usePausedRef(): RefObject<boolean> {
  const paused = useSketchPaused();
  const ref = useRef(paused);
  useEffect(() => {
    ref.current = paused;
  }, [paused]);
  return ref;
}

/** The Stage element (the frame the Sketch renders in), or null before it mounts. */
export function useStage(): HTMLDivElement | null {
  return useSlots().stage;
}

/**
 * Keyboard shortcuts for the open Sketch. They fire only while focus is inside the Stage,
 * so keys pressed in the Rail never reach the Sketch. Never listen on window or document.
 * Keys held with Ctrl, Cmd or Alt never reach the handler: those stay the browser's (reload, back, zoom).
 */
export function useStageKeydown(onKeydown: (event: KeyboardEvent) => void): void {
  const stage = useStage();
  const handler = useRef(onKeydown);
  useEffect(() => {
    handler.current = onKeydown;
  }, [onKeydown]);
  useEffect(() => {
    if (!stage) return;
    const listener = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      handler.current(event);
    };
    stage.addEventListener("keydown", listener);
    return () => stage.removeEventListener("keydown", listener);
  }, [stage]);
}

/** Renders the Sketch's Controls into the Rail, below its Caption. */
export function SketchControls({ children }: { children: ReactNode }) {
  const { controls } = useSlots();
  return controls ? createPortal(children, controls) : null;
}

/** The status line for a Sketch that needs WebGL where the browser can't give it. */
export const NO_WEBGL = "webgl is not available here";

/** The status line for a Sketch that needs WebGL2 where the browser can't give it. */
export const NO_WEBGL2 = "webgl2 is not available here";

/**
 * A failure the open Sketch reports on its status line, such as `NO_WEBGL`. `fail` may be called
 * from inside an effect: the update waits a tick, and is dropped if the Sketch has closed by then.
 */
export function useSketchFailure(): [string | null, (message: string) => void] {
  const [failure, setFailure] = useState<string | null>(null);
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);
  const fail = useCallback((message: string) => {
    queueMicrotask(() => {
      if (open.current) setFailure(message);
    });
  }, []);
  return [failure, fail];
}

/** Renders one plain line (loading, an error) into the Rail's status line. Render it only while there is something to say. */
export function SketchStatus({ children }: { children: ReactNode }) {
  const { status } = useSlots();
  return status ? createPortal(<p>{children}</p>, status) : null;
}
