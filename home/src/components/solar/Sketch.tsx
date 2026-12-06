"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import {
  NO_WEBGL,
  SketchControls,
  SketchStatus,
  usePaper,
  usePausedRef,
  usePlayback,
  useSketchFailure,
  useStageKeydown
} from "@/components/shell/contract";
import { Action, Actions } from "@/components/ui/action";
import { ControlGroup, Field, Hint, Readout } from "@/components/ui/controls";
import { Input } from "@/components/ui/input";
import { SliderField } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { useSavedState } from "@/hooks/useSavedState";
import { BodyFacts } from "./BodyFacts";
import { findBody } from "./bodies";
import { createSolarScene, type CameraView, type SolarScene } from "./scene";

interface SolarSettings {
  /** Simulated days per second. */
  speed: number;
  orbits: boolean;
  /** On, the scene is drawn over the Paper's ruling; off, on the plain Paper. */
  grid: boolean;
  /** The date the clock last started from, in ms since 1970 (UTC); null starts it at the current time. */
  date: number | null;
  /** The body the camera follows; null follows nothing. */
  following: string | null;
  camera: CameraView;
}

const DEFAULTS: SolarSettings = {
  speed: 5,
  orbits: true,
  grid: true,
  date: null,
  following: null,
  camera: { position: { x: 0, y: 28, z: 52 }, target: { x: 0, y: 0, z: 0 } }
};

const DAY_MS = 86_400_000;
const HOUR = 1 / 24;
const MONTH = 365.25 / 12;

/** The speeds the slider steps through, in simulated days per second. */
const SPEEDS = [
  { days: HOUR, label: "1 h/s" },
  { days: 3 * HOUR, label: "3 h/s" },
  { days: 6 * HOUR, label: "6 h/s" },
  { days: 12 * HOUR, label: "12 h/s" },
  { days: 1, label: "1 d/s" },
  { days: 2, label: "2 d/s" },
  { days: 5, label: "5 d/s" },
  { days: 10, label: "10 d/s" },
  { days: 20, label: "20 d/s" },
  { days: MONTH, label: "1 mo/s" },
  { days: 2 * MONTH, label: "2 mo/s" },
  { days: 3 * MONTH, label: "3 mo/s" },
  { days: 6 * MONTH, label: "6 mo/s" },
  { days: 12 * MONTH, label: "1 yr/s" }
];

/** The slider step nearest to `days` per second. */
function speedStep(days: number): number {
  const target = Number.isFinite(days) && days > 0 ? days : DEFAULTS.speed;
  const distance = (index: number) => Math.abs(Math.log(SPEEDS[index].days / target));
  return SPEEDS.reduce((best, _, index) => (distance(index) < distance(best) ? index : best), 0);
}

/** The range the date field accepts. */
const FIRST_DAY_MS = Date.UTC(1900, 0, 1);
const LAST_DAY_MS = Date.UTC(2100, 11, 31);

function pad(value: number, width = 2): string {
  return String(value).padStart(width, "0");
}

/** `2026-11-22`, in UTC. */
function formatDay(ms: number): string {
  const date = new Date(ms);
  return `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/** `18:04 utc` */
function formatTime(ms: number): string {
  const date = new Date(ms);
  return `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())} utc`;
}

/**
 * `yyyy-mm-dd` as midnight UTC, or null when it isn't a real day in range. The parts may be parted by `.`, `/` or `,`
 * too, as a phone's number pad types them.
 */
function parseDay(text: string): number | null {
  const match = /^\s*(\d{4})[-./,\s]+(\d{1,2})[-./,\s]+(\d{1,2})\s*$/.exec(text);
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number);
  const ms = Date.UTC(year, month - 1, day);
  const date = new Date(ms);
  const real = date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return real && ms >= FIRST_DAY_MS && ms <= LAST_DAY_MS ? ms : null;
}

/* Saved values are typed by their defaults, but a `null` default lets any string, number or boolean through. */

function savedDate(date: SolarSettings["date"]): number | null {
  return typeof date === "number" && Math.abs(date) <= 8.64e15 ? date : null;
}

function savedFollowing(following: SolarSettings["following"]): string | null {
  return typeof following === "string" && findBody(following) ? following : null;
}

function savedCamera(camera: CameraView): CameraView {
  const { position: p, target: t } = camera;
  const finite = [p.x, p.y, p.z, t.x, t.y, t.z].every(Number.isFinite);
  // A camera sitting on its target has no direction to orbit in.
  return finite && Math.hypot(p.x - t.x, p.y - t.y, p.z - t.z) > 0.01 ? camera : DEFAULTS.camera;
}

export default function SolarSketch() {
  const [settings, setSettings] = useSavedState("solar", DEFAULTS, 1);
  const { paused, setPaused } = usePlayback();
  const paper = usePaper();
  const pausedRef = usePausedRef();
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<SolarScene | null>(null);
  const dateFieldId = useId();

  // What the scene is built with. Later changes reach it through its handle, never by rebuilding it.
  const [start] = useState(() => ({
    ms: savedDate(settings.date) ?? Date.now(),
    camera: savedCamera(settings.camera),
    speed: SPEEDS[speedStep(settings.speed)].days,
    orbits: settings.orbits,
    grid: settings.grid,
    paper,
    following: savedFollowing(settings.following)
  }));
  /** The simulated time, as the scene last reported it. */
  const [clockMs, setClockMs] = useState(start.ms);
  /**
   * What `go to` shows: the day last gone to (typed, or by ±30 days), or what is being typed. Empty while the clock is
   * today's, live.
   */
  const [dateText, setDateText] = useState(() => {
    const saved = savedDate(settings.date);
    return saved === null ? "" : formatDay(saved);
  });
  /** The day last gone to, as `go to` shows it: what it goes back to when what's typed doesn't read as a day. */
  const goneToRef = useRef(dateText);
  const [hovered, setHovered] = useState<string | null>(null);
  const [failure, fail] = useSketchFailure();

  const following = savedFollowing(settings.following);
  const step = speedStep(settings.speed);
  const speed = SPEEDS[step].days;

  // A layout effect, so teardown runs while the canvas is still in the document: OrbitControls
  // removes its key listener from the canvas's root node, which is no longer the document later.
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let scene: SolarScene;
    try {
      scene = createSolarScene({
        container,
        startMs: start.ms,
        view: start.camera,
        speed: start.speed,
        orbitsVisible: start.orbits,
        grid: start.grid,
        paper: start.paper,
        following: start.following,
        isPaused: () => pausedRef.current,
        onHover: setHovered,
        onSelect: (body) => setSettings((saved) => ({ ...saved, following: body })),
        onTime: setClockMs,
        onViewSettle: (camera) => setSettings((saved) => ({ ...saved, camera }))
      });
    } catch {
      // No WebGL here: say so in the Rail rather than take the page down. Trying is the only way to find out.
      fail(NO_WEBGL);
      return;
    }
    sceneRef.current = scene;
    return () => {
      sceneRef.current = null;
      scene.dispose();
    };
  }, [start, pausedRef, setSettings, fail]);

  useEffect(() => {
    sceneRef.current?.setSpeed(speed);
  }, [speed]);

  useEffect(() => {
    sceneRef.current?.setOrbitsVisible(settings.orbits);
  }, [settings.orbits]);

  useEffect(() => {
    sceneRef.current?.setGrid(settings.grid);
  }, [settings.grid]);

  useEffect(() => {
    sceneRef.current?.setPaper(paper);
  }, [paper]);

  useEffect(() => {
    sceneRef.current?.follow(following);
  }, [following]);

  const follow = (body: string | null) => setSettings((saved) => ({ ...saved, following: body }));

  /** Starts the clock again at `ms`; `saved` is what the visitor's next visit starts from. */
  /** Sends the clock to `ms`, saved as `saved` (null: today, live). Typed, `go to` keeps the text as typed. */
  const restartAt = (ms: number, saved: number | null, typed = false) => {
    sceneRef.current?.setTime(ms);
    setClockMs(ms);
    goneToRef.current = saved === null ? "" : formatDay(saved);
    if (!typed) setDateText(goneToRef.current);
    setSettings((current) => ({ ...current, date: saved }));
  };

  const shiftDays = (days: number) => {
    const ms = (sceneRef.current?.time() ?? clockMs) + days * DAY_MS;
    restartAt(ms, ms);
  };

  // The clock goes to a day as soon as what's typed reads as one.
  const typeDate = (text: string) => {
    setDateText(text);
    const ms = parseDay(text);
    if (ms !== null) restartAt(ms, ms, true);
  };

  useStageKeydown((event) => {
    if (event.code === "Space") {
      event.preventDefault();
      if (!event.repeat) setPaused(!paused);
    } else if (event.key === "Escape" && following) {
      follow(null);
    } else if (event.key === "p") {
      sceneRef.current?.view("plane");
    } else if (event.key === "t") {
      sceneRef.current?.view("tilt");
    }
  });

  const shown = following ?? hovered;

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} className="absolute inset-0" />
      {failure ? (
        <SketchStatus>{failure}</SketchStatus>
      ) : (
        <SketchControls>
          <ControlGroup>
            <Readout label="date">{formatDay(clockMs)}</Readout>
            <Readout label="time">{formatTime(clockMs)}</Readout>
            {/* The day last gone to, the clock playing on from it; leaving the field (Enter, Esc) tidies what's
                typed back to it. */}
            <Field label="go to" htmlFor={dateFieldId}>
              <Input
                id={dateFieldId}
                value={dateText}
                placeholder="yyyy-mm-dd"
                inputMode="decimal"
                enterKeyHint="go"
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => typeDate(event.target.value)}
                onBlur={() => setDateText(goneToRef.current)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === "Escape") event.currentTarget.blur();
                }}
              />
            </Field>
            <Actions>
              <Action onClick={() => restartAt(Date.now(), null)}>today</Action>
              <Action onClick={() => shiftDays(-30)}>−30 days</Action>
              <Action onClick={() => shiftDays(30)}>+30 days</Action>
            </Actions>
          </ControlGroup>
          <ControlGroup>
            <SliderField
              label="speed"
              value={step}
              min={0}
              max={SPEEDS.length - 1}
              format={(index) => SPEEDS[index].label}
              onChange={(index) => setSettings((saved) => ({ ...saved, speed: SPEEDS[index].days }))}
            />
            <div>
              <Switch
                checked={settings.orbits}
                onCheckedChange={(orbits) => setSettings((saved) => ({ ...saved, orbits }))}>
                orbits
              </Switch>
            </div>
            <div>
              <Switch checked={settings.grid} onCheckedChange={(grid) => setSettings((saved) => ({ ...saved, grid }))}>
                grid
              </Switch>
            </div>
            <Actions>
              <Action onClick={() => sceneRef.current?.view("plane")}>plane</Action>
              <Action onClick={() => sceneRef.current?.view("tilt")}>tilt</Action>
            </Actions>
          </ControlGroup>
          <ControlGroup>
            <Hint>drag to orbit · right-drag to pan · scroll to zoom · click a body to follow it</Hint>
            <Hint>keys: space play/pause · esc unfollow · p plane · t tilt</Hint>
          </ControlGroup>
          {shown && (
            <BodyFacts
              name={shown}
              following={following !== null}
              onFollow={(body) => follow(body)}
              onUnfollow={() => follow(null)}
            />
          )}
        </SketchControls>
      )}
    </div>
  );
}
