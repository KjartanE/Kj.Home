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
import { ALL_TABS, isStill, savedStateKeyOf, sheetAt, type Sheet } from "@/constants/sheets";
import { currentPaper, LIGHT_PAPER, subscribePaper, swapPaper, swapsPaper, type Paper } from "@/lib/paper";
import { browserStorage, savedState } from "@/lib/saved-state";
import { rememberTab } from "@/lib/start-tab";

/**
 * The Sketch contract: everything a Sketch may use from the Chrome (playback, the Stage, the Paper's
 * colours, the Rail's Controls slot and status line, keys, failures), and the ShellProvider behind it.
 */

interface Playback {
  /** What's on the Stage: a Sketch, a Genuary year's cover or a Day; null on About and unknown addresses. */
  sheet: Sheet | null;
  /** Nothing on the open sheet moves on its own: the Rail offers no pause, and the Status line reads `still`. */
  still: boolean;
  paused: boolean;
  /** True while the Sketch is paused only because the visitor's system asks for reduced motion. */
  pausedForReducedMotion: boolean;
  setPaused: (paused: boolean) => void;
  /** Changes on every reset; the Sketch is keyed by it, so a reset is a fresh mount. */
  resetKey: number;
  /** Forgets the open sheet's saved state and starts it again from its defaults. */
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
  /** Overrides whether the open sheet is still, or hands it back to the sheet with null (see `useSheetStill`). */
  setStill: (still: boolean | null) => void;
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
  const sheet = useMemo(() => sheetAt(tab), [tab]);
  const reducedMotion = usePrefersReducedMotion();

  // Pause is never remembered: every time a tab opens, and on reset, the Sketch starts from the
  // visitor's motion preference, playing unless they ask for less motion. Cleared while rendering, so
  // the new Sketch never sees an old choice.
  const [pauseChoice, setPauseChoice] = useState<boolean | null>(null);
  // A sheet's own say on whether it is still, while it shows something that doesn't move (a Day's picture).
  const [stillChoice, setStillChoice] = useState<boolean | null>(null);
  const [openPath, setOpenPath] = useState(pathname);
  if (openPath !== pathname) {
    setOpenPath(pathname);
    setPauseChoice(null);
    setStillChoice(null);
  }
  const paused = pauseChoice ?? reducedMotion;
  const still = stillChoice ?? (sheet ? isStill(sheet) : false);
  const [resetKey, setResetKey] = useState(0);

  const reset = useCallback(() => {
    const key = sheet && savedStateKeyOf(sheet);
    if (key) savedState.clear(key);
    setPauseChoice(null);
    setResetKey((count) => count + 1);
  }, [sheet]);

  const playback = useMemo<Playback>(
    () => ({
      sheet,
      still,
      paused,
      pausedForReducedMotion: paused && pauseChoice === null,
      setPaused: setPauseChoice,
      resetKey,
      reset
    }),
    [sheet, still, paused, pauseChoice, resetKey, reset]
  );

  const [stage, setStage] = useState<HTMLDivElement | null>(null);
  const [controls, setControls] = useState<HTMLDivElement | null>(null);
  const [status, setStatus] = useState<HTMLDivElement | null>(null);
  const slots = useMemo(() => ({ stage, controls, status }), [stage, controls, status]);
  const setters = useMemo(() => ({ setStage, setControls, setStatus, setStill: setStillChoice }), []);

  useEffect(() => {
    if (ALL_TABS.includes(tab)) rememberTab(browserStorage, tab);
  }, [tab]);

  // Opening a tab (or loading the page) hands the keyboard to the Stage.
  useEffect(() => {
    stage?.focus({ preventScroll: true });
  }, [pathname, stage]);

  // ` swaps the Paper, to check the other one without changing the system's setting. It is the Chrome's key, not a
  // Sketch's, so it listens on the whole page rather than the Stage; there is nothing on screen for it.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!swapsPaper(event)) return;
      event.preventDefault();
      swapPaper();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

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

/**
 * For a host, or a Sketch with a mode where nothing moves: marks the open sheet still while `still` is true, whatever
 * the sheet says of itself, such as a Day that moves while it shows one of its pictures, or Penrose on its infinite
 * plane; null hands it back to the sheet. Undone on unmount.
 */
export function useSheetStill(still: boolean | null): void {
  const { setStill } = useSlotSetters();
  useEffect(() => {
    setStill(still);
    return () => setStill(null);
  }, [setStill, still]);
}

/**
 * For a host, not a Sketch: sends the Controls of everything inside to `element` instead of straight to the Rail. A
 * Day's sheet renders `element` among its own Controls and its port inside this, so the port's `SketchControls` land
 * there, in that order however late the port loads.
 */
export function ControlsSlot({ element, children }: { element: HTMLDivElement | null; children: ReactNode }) {
  const slots = useSlots();
  const redirected = useMemo(() => ({ ...slots, controls: element }), [slots, element]);
  return <SlotsContext.Provider value={redirected}>{children}</SlotsContext.Provider>;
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
 * The Paper the Sketch is drawn on: its paper and ink colours, and whether it is the dark one. Draw in these
 * wherever the Sketch would otherwise paint white or black. It changes when the visitor's system switches
 * between light and dark: redraw in the new colours without starting the Sketch over.
 */
export function usePaper(): Paper {
  return useSyncExternalStore(subscribePaper, currentPaper, () => LIGHT_PAPER);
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

/** Renders the Sketch's Controls into the Rail, below its Caption, or where its host's `ControlsSlot` puts them. */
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
