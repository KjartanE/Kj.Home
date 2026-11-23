"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { SketchControls, usePausedRef, usePlayback, useStageKeydown } from "@/components/shell/session";
import { Action, Actions } from "@/components/ui/action";
import { ControlGroup, Field, Hint, Readout } from "@/components/ui/controls";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import { SliderField } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { useSavedState } from "@/hooks/useSavedState";
import { cn } from "@/lib/utils";
import { DEFAULT_CELL_SIZE, MAX_CELL_SIZE, MIN_CELL_SIZE, createBoard, type Board, type LifeView } from "./board";
import { PATTERNS, transformPattern, type Pattern, type PatternCategory } from "./engine";

interface LifeSettings {
  /** Generations per second while playing. */
  speed: number;
  grid: boolean;
  view: LifeView;
}

const DEFAULTS: LifeSettings = {
  speed: 10,
  grid: true,
  view: { x: 0, y: 0, cellSize: DEFAULT_CELL_SIZE }
};

const MIN_SPEED = 1;
const MAX_SPEED = 60;

const CATEGORY_LABELS: Record<PatternCategory, string> = {
  "Still life": "still lifes",
  Oscillator: "oscillators",
  Spaceship: "spaceships",
  Gun: "guns",
  Methuselah: "methuselahs"
};

const PATTERN_GROUPS = (Object.keys(CATEGORY_LABELS) as PatternCategory[]).map((category) => ({
  category,
  label: CATEGORY_LABELS[category],
  patterns: PATTERNS.filter((pattern) => pattern.category === category)
}));

/** The pattern picker's value when clicks toggle single cells. */
const NO_PATTERN = "none";

/** A pattern armed for stamping, as the visitor has turned it. */
interface Stamp {
  pattern: Pattern;
  /** Clockwise: 0, 90, 180 or 270. */
  rotation: number;
  flipped: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function savedView(view: LifeView): LifeView {
  // Keep the centre well inside the engine's 32-bit board.
  const coordinate = (value: number) => (Number.isFinite(value) ? clamp(value, -1e9, 1e9) : 0);
  return {
    x: coordinate(view.x),
    y: coordinate(view.y),
    cellSize: Number.isFinite(view.cellSize) ? clamp(view.cellSize, MIN_CELL_SIZE, MAX_CELL_SIZE) : DEFAULT_CELL_SIZE
  };
}

export default function LifeSketch() {
  const [settings, setSettings] = useSavedState("life", DEFAULTS, 1);
  const { paused, setPaused } = usePlayback();
  const pausedRef = usePausedRef();
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boardRef = useRef<Board | null>(null);
  const patternFieldId = useId();

  const speed = clamp(Math.round(settings.speed), MIN_SPEED, MAX_SPEED);
  // What the board is built with. Later changes reach it through its handle, never by rebuilding it.
  const [start] = useState(() => ({ view: savedView(settings.view), speed, grid: settings.grid }));
  const [generation, setGeneration] = useState(0);
  const [population, setPopulation] = useState(0);
  const [zoom, setZoom] = useState(start.view.cellSize);
  const [stamp, setStamp] = useState<Stamp | null>(null);
  const turnedPattern = useMemo(
    () => (stamp ? transformPattern(stamp.pattern, stamp.rotation, stamp.flipped) : null),
    [stamp]
  );

  // A layout effect, so the first board is drawn before the Stage is first painted.
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const board = createBoard({
      canvas,
      container,
      view: start.view,
      speed: start.speed,
      grid: start.grid,
      isRunning: () => !pausedRef.current,
      onStats: (nextGeneration, nextPopulation) => {
        setGeneration(nextGeneration);
        setPopulation(nextPopulation);
      },
      onZoom: setZoom,
      onViewSettle: (view) => setSettings((saved) => ({ ...saved, view }))
    });
    if (!board) return;
    boardRef.current = board;
    return () => {
      boardRef.current = null;
      board.dispose();
    };
  }, [start, pausedRef, setSettings]);

  useEffect(() => {
    boardRef.current?.setSpeed(speed);
  }, [speed]);

  useEffect(() => {
    boardRef.current?.setGrid(settings.grid);
  }, [settings.grid]);

  useEffect(() => {
    boardRef.current?.setStamp(turnedPattern);
  }, [turnedPattern]);

  // Stepping and clearing are for looking closely, so they pause first.
  const step = () => {
    if (!paused) setPaused(true);
    boardRef.current?.step();
  };
  const clear = () => {
    if (!paused) setPaused(true);
    boardRef.current?.clear();
  };
  const randomize = () => boardRef.current?.randomize();
  const recenter = () => boardRef.current?.recenter();

  const arm = (name: string) => {
    const pattern = PATTERNS.find((candidate) => candidate.name === name);
    setStamp(pattern ? { pattern, rotation: 0, flipped: false } : null);
  };
  const turn = (degrees: number) =>
    setStamp((current) => current && { ...current, rotation: (current.rotation + degrees) % 360 });
  const flip = () => setStamp((current) => current && { ...current, flipped: !current.flipped });

  useStageKeydown((event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.code === "Space") {
      event.preventDefault();
      if (!event.repeat) setPaused(!paused);
      return;
    }
    const key = event.key.toLowerCase();
    // Holding s keeps stepping; no other key repeats.
    if (event.repeat && key !== "s") return;
    if (key === "s") step();
    else if (key === "c") clear();
    else if (key === "r") {
      if (stamp) turn(event.shiftKey ? 270 : 90);
      else randomize();
    } else if (key === "f") {
      if (stamp) flip();
    } else if (event.key === "Escape") setStamp(null);
    else if (event.key === "Home") {
      event.preventDefault();
      recenter();
    }
  });

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden">
      <canvas
        ref={canvasRef}
        className={cn(
          "absolute inset-0 block h-full w-full touch-none select-none",
          stamp ? "cursor-crosshair" : "cursor-grab active:cursor-grabbing"
        )}
      />
      <SketchControls>
        <ControlGroup>
          <Readout label="generation">{generation.toLocaleString("en")}</Readout>
          <Readout label="population">{population.toLocaleString("en")}</Readout>
          <Readout label="zoom">{zoom.toFixed(1)} px/cell</Readout>
        </ControlGroup>
        <ControlGroup>
          <SliderField
            label="gen/s"
            value={speed}
            min={MIN_SPEED}
            max={MAX_SPEED}
            onChange={(next) => setSettings((saved) => ({ ...saved, speed: next }))}
          />
          <Switch checked={settings.grid} onCheckedChange={(grid) => setSettings((saved) => ({ ...saved, grid }))}>
            grid
          </Switch>
          <Actions>
            <Action onClick={step}>step</Action>
            <Action onClick={clear}>clear</Action>
            <Action onClick={randomize}>random</Action>
            <Action onClick={recenter}>center</Action>
          </Actions>
        </ControlGroup>
        <ControlGroup>
          <Field label="pattern" htmlFor={patternFieldId}>
            <Select value={stamp?.pattern.name ?? NO_PATTERN} onValueChange={arm}>
              <SelectTrigger id={patternFieldId}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_PATTERN}>none</SelectItem>
                {PATTERN_GROUPS.map((group) => (
                  <SelectGroup key={group.category}>
                    <SelectLabel>{group.label}</SelectLabel>
                    {group.patterns.map((pattern) => (
                      <SelectItem key={pattern.name} value={pattern.name}>
                        {pattern.name.toLowerCase()}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                ))}
              </SelectContent>
            </Select>
          </Field>
          {stamp && (
            <>
              {stamp.pattern.description && <Hint>{stamp.pattern.description}</Hint>}
              <Readout label="turn">
                {stamp.rotation}°{stamp.flipped ? ", flipped" : ""}
              </Readout>
              <Actions>
                <Action onClick={() => turn(90)}>cw</Action>
                <Action onClick={() => turn(270)}>ccw</Action>
                <Action aria-pressed={stamp.flipped} onClick={flip}>
                  flip
                </Action>
                <Action onClick={() => setStamp(null)}>cancel</Action>
              </Actions>
            </>
          )}
        </ControlGroup>
        <ControlGroup>
          {stamp ? (
            <>
              <Hint>click stamps the pattern · drag pans · wheel zooms</Hint>
              <Hint>keys: r turn · shift+r turn back · f flip · esc cancel · space play/pause · s step</Hint>
            </>
          ) : (
            <>
              <Hint>click toggles a cell · drag pans · shift+drag paints · shift+right-drag erases · wheel zooms</Hint>
              <Hint>keys: space play/pause · s step · c clear · r random · home center</Hint>
            </>
          )}
        </ControlGroup>
      </SketchControls>
    </div>
  );
}
