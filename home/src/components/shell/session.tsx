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
import { ALL_TABS, getSketch } from "@/constants/sketches";
import { browserStorage, savedState } from "@/lib/saved-state";
import { rememberTab } from "@/lib/start-tab";

/**
 * The open Sketch's link to the Chrome: playback (pause, reset) and the elements it renders into
 * (the Stage, the Rail's Controls slot and status line). Provided once by the Shell.
 */

interface Playback {
  /** The open Sketch's slug, or null on About and unknown addresses. */
  slug: string | null;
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

export function SessionProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const tab = pathname.slice(1);
  const slug = getSketch(tab) ? tab : null;
  const reducedMotion = usePrefersReducedMotion();

  // Pause is chosen per open: a choice made on one tab never carries over to the next.
  const [pauseChoice, setPauseChoice] = useState<{ path: string; paused: boolean } | null>(null);
  const chosen = pauseChoice?.path === pathname ? pauseChoice.paused : null;
  const paused = chosen ?? reducedMotion;
  const [resetKey, setResetKey] = useState(0);

  const setPaused = useCallback((next: boolean) => setPauseChoice({ path: pathname, paused: next }), [pathname]);
  const reset = useCallback(() => {
    if (slug) savedState.clear(slug);
    setResetKey((key) => key + 1);
  }, [slug]);

  const playback = useMemo<Playback>(
    () => ({ slug, paused, pausedForReducedMotion: paused && chosen === null, setPaused, resetKey, reset }),
    [slug, paused, chosen, setPaused, resetKey, reset]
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
 */
export function useStageKeydown(onKeydown: (event: KeyboardEvent) => void): void {
  const stage = useStage();
  const handler = useRef(onKeydown);
  useEffect(() => {
    handler.current = onKeydown;
  }, [onKeydown]);
  useEffect(() => {
    if (!stage) return;
    const listener = (event: KeyboardEvent) => handler.current(event);
    stage.addEventListener("keydown", listener);
    return () => stage.removeEventListener("keydown", listener);
  }, [stage]);
}

/** Renders the Sketch's Controls into the Rail, below its Caption. */
export function SketchControls({ children }: { children: ReactNode }) {
  const { controls } = useSlots();
  return controls ? createPortal(children, controls) : null;
}

/** Renders one plain line (loading, an error) into the Rail's status line. Render it only while there is something to say. */
export function SketchStatus({ children }: { children: ReactNode }) {
  const { status } = useSlots();
  return status ? createPortal(<p>{children}</p>, status) : null;
}
