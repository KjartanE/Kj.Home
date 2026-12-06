"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SketchControls, usePaper, usePlayback, useSheetStill, useStageKeydown } from "@/components/shell/contract";
import { useSavedState } from "@/hooks/useSavedState";
import { watchGestures } from "@/lib/gestures";
import { bufferSize, observeBox } from "@/lib/observe-size";
import type { Paper } from "@/lib/paper";
import { heavyRuleNear } from "@/lib/ruling";
import { Controls } from "./Controls";
import { arena, iso, key, newGame, step, steer, steerToward, type Cell, type Game, type Steer } from "./game";
import { DEFAULTS, START_VIEW, ZOOM, type IsoView } from "./settings";

/** The Stage as the arena is drawn on it: its size in CSS pixels, its buffer, and its centre crossing. */
interface Frame {
  width: number;
  height: number;
  buffer: { width: number; height: number };
  pinX: number;
  pinY: number;
}

/** The apples' one colour, on each Paper: the ink's red, lighter on the dark Paper so it keeps 3:1. */
const APPLE = { light: "#c8372d", dark: "#ff7a6e" };

/** A step longer than this (a stall, a hidden tab) is cut short, so the snake never jumps. */
const MAX_FRAME_SECONDS = 0.25;

/** How much a mouse wheel's notch zooms, at most either way. */
const WHEEL = { rate: 0.0015, most: 1.25 };

const ARROWS: Record<string, Steer> = { ArrowUp: "w", ArrowDown: "s", ArrowLeft: "a", ArrowRight: "d" };

/** A finger steers once it has swiped this far, in CSS pixels, and again each time it goes as far again. */
const SWIPE_PX = 28;

/** The box the arena fills at a unit size, hexagons and all. */
function arenaBox(cells: readonly Cell[]): { minX: number; minY: number; maxX: number; maxY: number } {
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const cell of cells) {
    const [x, y] = iso(cell);
    box.minX = Math.min(box.minX, x - Math.sqrt(3) / 2);
    box.maxX = Math.max(box.maxX, x + Math.sqrt(3) / 2);
    box.minY = Math.min(box.minY, y - 1);
    box.maxY = Math.max(box.maxY, y + 1);
  }
  return box;
}

function rgba(hex: string, alpha: number): string {
  const value = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
}

type Drawn = { cell: Cell; kind: "structure" | "snake" | "head" | "apple" };

/**
 * The arena shaded in ink, back to front: structures in the Paper with their sides in two light tones of ink, the
 * snake dark (its head darkest), the apples the one colour.
 */
function paint(
  context: CanvasRenderingContext2D,
  frame: Frame,
  cubes: Drawn[],
  side: number,
  originX: number,
  originY: number,
  paper: Paper,
  grid: boolean
) {
  const { canvas } = context;
  context.setTransform(1, 0, 0, 1, 0, 0);
  if (grid) {
    context.clearRect(0, 0, canvas.width, canvas.height);
  } else {
    context.fillStyle = paper.paper;
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.setTransform(canvas.width / frame.width, 0, 0, canvas.height / frame.height, 0, 0);
  context.lineJoin = "round";
  const apple = paper.dark ? APPLE.dark : APPLE.light;

  const sorted = [...cubes].sort((a, b) => a.cell[2] - b.cell[2] || a.cell[1] - b.cell[1] || a.cell[0] - b.cell[0]);
  const corner = Array.from({ length: 6 }, (_, k) => [
    Math.cos(Math.PI / 6 + (k * Math.PI) / 3),
    Math.sin(Math.PI / 6 + (k * Math.PI) / 3)
  ]);
  for (const { cell, kind } of sorted) {
    const [ux, uy] = iso(cell);
    const x = originX + ux * side;
    const y = originY + uy * side;
    const at = (k: number): [number, number] => [x + corner[k][0] * side, y + corner[k][1] * side];
    const right: [number, number][] = [[x, y], at(5), at(0), at(1)];
    const left: [number, number][] = [[x, y], at(1), at(2), at(3)];
    const top: [number, number][] = [[x, y], at(3), at(4), at(5)];
    const face = (quad: [number, number][], fill: string | null, stroke: string | null, width = 1) => {
      context.beginPath();
      quad.forEach(([qx, qy], i) => (i ? context.lineTo(qx, qy) : context.moveTo(qx, qy)));
      context.closePath();
      if (fill) {
        context.fillStyle = fill;
        context.fill();
      }
      if (stroke) {
        context.strokeStyle = stroke;
        context.lineWidth = width;
        context.stroke();
      }
    };
    if (kind === "apple") {
      face(right, paper.paper, null);
      face(left, paper.paper, null);
      face(right, rgba(apple, 0.75), paper.ink);
      face(left, rgba(apple, 0.55), paper.ink);
      face(top, apple, paper.ink);
    } else if (kind === "snake" || kind === "head") {
      // The Paper first here too: the snake is solid, and no rule behind it shows through its lighter faces.
      face(left, paper.paper, null);
      face(top, paper.paper, null);
      face(right, paper.ink, paper.paper, 0.75);
      face(left, rgba(paper.ink, 0.85), paper.paper, 0.75);
      face(top, kind === "head" ? paper.ink : rgba(paper.ink, 0.7), paper.paper, 0.75);
    } else {
      // The Paper first, so the tones sit on it and hide what's behind.
      face(right, paper.paper, null);
      face(left, paper.paper, null);
      face(top, paper.paper, null);
      face(right, rgba(paper.ink, 0.24), paper.ink);
      face(left, rgba(paper.ink, 0.1), paper.ink);
      face(top, null, paper.ink);
    }
  }
}

/** Iso Cube: a snake in three dimensions on an isometric cube grid. */
export default function IsocubeSketch() {
  const [settings, setSettings] = useSavedState("isocube", DEFAULTS, 1);
  const paper = usePaper();
  const { paused, setPaused } = usePlayback();
  const structures = useMemo(() => arena(), []);
  const taken = useMemo(() => new Set(structures.map(({ cell }) => key(cell))), [structures]);
  const box = useMemo(() => arenaBox(structures.map(({ cell }) => cell)), [structures]);

  const [game, setGame] = useState<Game>(() => newGame(taken, Math.random));
  const [started, setStarted] = useState(false);
  // Waiting to be steered, nothing moves: the sheet reads still until the game starts.
  useSheetStill(started ? null : true);

  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [frame, setFrame] = useState<Frame | null>(null);
  /** The Stage's frame and the latest drawing, for the gestures, which outlive renders. */
  const frameRef = useRef<Frame | null>(null);
  const drawRef = useRef<() => void>(() => {});
  const viewRef = useRef<IsoView>({ ...settings.view });

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    return observeBox(root, (next) => {
      // Fullscreen, the Stage is ruled from its own centre; otherwise the Paper is ruled from the page's corner.
      const fullscreen = document.fullscreenElement?.contains(root) ?? false;
      const measured = {
        width: next.width,
        height: next.height,
        buffer: bufferSize(next),
        pinX: fullscreen ? next.width / 2 : heavyRuleNear(next.left, next.width),
        pinY: fullscreen ? next.height / 2 : heavyRuleNear(next.top, next.height)
      };
      frameRef.current = measured;
      setFrame(measured);
    });
  }, []);

  /** The cube size that fits the arena on the Stage with a margin, and where its middle goes. */
  const layout = useCallback(
    (view: IsoView) => {
      if (!frame) return null;
      const margin = Math.min(48, Math.min(frame.width, frame.height) * 0.1);
      const fit = Math.min(
        (frame.width - margin * 2) / (box.maxX - box.minX),
        (frame.height - margin * 2) / (box.maxY - box.minY)
      );
      const side = fit * view.zoom;
      return {
        side,
        originX: frame.pinX + view.panX - ((box.minX + box.maxX) / 2) * side,
        originY: frame.pinY + view.panY - ((box.minY + box.maxY) / 2) * side
      };
    },
    [frame, box]
  );

  // Drawn whenever the game, the view, the Stage or the Paper changes.
  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    const place = layout(viewRef.current);
    if (!canvas || !context || !frame || !place) return;
    if (canvas.width !== frame.buffer.width) canvas.width = frame.buffer.width;
    if (canvas.height !== frame.buffer.height) canvas.height = frame.buffer.height;
    const cubes: Drawn[] = [
      ...structures.map(({ cell }): Drawn => ({ cell, kind: "structure" })),
      ...game.apples.map(({ cell }): Drawn => ({ cell, kind: "apple" })),
      ...game.snake.map((cell, index): Drawn => ({ cell, kind: index === 0 ? "head" : "snake" }))
    ];
    paint(context, frame, cubes, place.side, place.originX, place.originY, paper, settings.grid);
  }, [frame, layout, structures, game, paper, settings.grid]);

  useEffect(() => {
    drawRef.current = draw;
    draw();
  }, [draw]);

  // The snake steps at its speed while the game is on and the sheet isn't paused.
  useEffect(() => {
    if (!started || paused) return;
    let request = 0;
    let last: number | null = null;
    let owed = 0;
    const tick = (time: number) => {
      const seconds = last === null ? 0 : Math.min((time - last) / 1000, MAX_FRAME_SECONDS);
      last = time;
      owed += seconds * settings.speed;
      if (owed >= 1) {
        const steps = Math.floor(owed);
        owed -= steps;
        setGame((current) => {
          let next = current;
          for (let n = 0; n < steps; n++) next = step(next, taken, Math.random).game;
          return next;
        });
      }
      request = requestAnimationFrame(tick);
    };
    request = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(request);
  }, [started, paused, settings.speed, taken]);

  const saveView = useCallback((view: IsoView) => setSettings((previous) => ({ ...previous, view })), [setSettings]);

  /** Turns the snake the way a finger swiped on screen, and starts the game if it was waiting. */
  const swipeRef = useRef<(dx: number, dy: number) => void>(() => {});

  // Steering with a finger, panning by dragging (or with two fingers), and zooming with the wheel or a pinch.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let wheelTimer: ReturnType<typeof setTimeout> | undefined;
    /** The view moved in this gesture, so its end is worth saving. */
    let viewMoved = false;
    const pan = (dx: number, dy: number) => {
      const view = viewRef.current;
      viewRef.current = { ...view, panX: view.panX + dx, panY: view.panY + dy };
      viewMoved = true;
      drawRef.current();
    };
    /** Zooms by `factor`, the point at (x, y) on the canvas staying put: the pan scales about it. */
    const zoomAt = (factor: number, x: number, y: number) => {
      const view = viewRef.current;
      const zoom = Math.min(ZOOM.max, Math.max(ZOOM.min, view.zoom * factor));
      const pin = frameRef.current;
      if (zoom === view.zoom || !pin) return false;
      const fromPinX = x - (pin.pinX + view.panX);
      const fromPinY = y - (pin.pinY + view.panY);
      const k = zoom / view.zoom;
      viewRef.current = { zoom, panX: view.panX + fromPinX * (1 - k), panY: view.panY + fromPinY * (1 - k) };
      viewMoved = true;
      drawRef.current();
      return true;
    };
    const stopGestures = watchGestures(
      canvas,
      {
        // A mouse or a pen drags to pan; a finger swipes to steer, and pans with a second finger.
        drag: ({ dx, dy }) => pan(dx, dy),
        swipe: (dx, dy) => swipeRef.current(dx, dy),
        pinch: ({ dx, dy, scale, x, y }) => {
          pan(dx, dy);
          zoomAt(scale, x, y);
        },
        start: () => {
          canvas.style.cursor = "grabbing";
        },
        end: () => {
          canvas.style.cursor = "";
          if (viewMoved) saveView(viewRef.current);
          viewMoved = false;
        }
      },
      { swipeStep: () => SWIPE_PX }
    );
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1);
      const factor = Math.min(WHEEL.most, Math.max(1 / WHEEL.most, Math.exp(-delta * WHEEL.rate)));
      const rect = canvas.getBoundingClientRect();
      if (!zoomAt(factor, event.clientX - rect.left, event.clientY - rect.top)) return;
      viewMoved = false;
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(() => saveView(viewRef.current), 250);
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      clearTimeout(wheelTimer);
      stopGestures();
      canvas.removeEventListener("wheel", onWheel);
    };
  }, [saveView]);

  /** Starts the game: the visitor asked for motion by steering, so it plays. */
  const start = () => {
    if (started) return;
    setStarted(true);
    setPaused(false);
  };

  const centre = () => {
    viewRef.current = { ...START_VIEW };
    saveView(viewRef.current);
    drawRef.current();
  };

  const steerWay = (way: Steer) => {
    setGame((current) => ({ ...current, heading: steer(current.heading, way) }));
    start();
  };
  // A swipe goes the way it points as drawn, where a key turns the snake from its own heading, as the source's do.
  useEffect(() => {
    swipeRef.current = (dx, dy) => {
      setGame((current) => {
        const way = steerToward(current.heading, dx, dy);
        return way ? { ...current, heading: steer(current.heading, way) } : current;
      });
      start();
    };
  });

  useStageKeydown((event) => {
    const pressed = event.key.toLowerCase();
    const steering: Steer | undefined =
      ARROWS[event.key] ?? (["w", "a", "s", "d"].includes(pressed) ? (pressed as Steer) : undefined);
    if (steering) {
      steerWay(steering);
    } else if (event.code === "Space") {
      if (event.repeat) return;
      if (!started) start();
      else setPaused(!paused);
    } else if (event.key === "Home") {
      centre();
    } else {
      return;
    }
    event.preventDefault();
  });

  const startOver = () => {
    setGame(newGame(taken, Math.random));
    setStarted(false);
  };

  return (
    <div ref={rootRef} className="relative h-full w-full touch-none select-none">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full cursor-grab" />
      <SketchControls>
        <Controls
          settings={settings}
          onChange={setSettings}
          started={started}
          length={game.snake.length}
          eaten={game.eaten}
          onStartOver={startOver}
          onCentre={centre}
        />
      </SketchControls>
    </div>
  );
}
