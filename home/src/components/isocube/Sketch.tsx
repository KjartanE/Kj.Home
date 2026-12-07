"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SketchControls, usePaper, usePlayback, useSheetStill, useStageKeydown } from "@/components/shell/contract";
import { useSavedState } from "@/hooks/useSavedState";
import { watchGestures } from "@/lib/gestures";
import { bufferSize, observeBox } from "@/lib/observe-size";
import type { Paper } from "@/lib/paper";
import { heavyRuleNear } from "@/lib/ruling";
import { Controls } from "./Controls";
import { arena, key, newGame, step, steer, steerToward, type Cell, type Game, type Kind, type Steer } from "./game";
import { DEFAULTS, START_VIEW, ZOOM, type IsoView } from "./settings";
import {
  cutDown,
  cutHeight,
  depth,
  nearestStop,
  plumbUnder,
  QUARTER,
  rightness,
  stopIndex,
  swingAt,
  tallStructures,
  towardCamera,
  turnPan,
  turningBox,
  twistTurner,
  type Swing,
  type Tall
} from "./view";

/** The Stage as the arena is drawn on it: its size in CSS pixels, its buffer, and its centre crossing. */
interface Frame {
  width: number;
  height: number;
  buffer: { width: number; height: number };
  pinX: number;
  pinY: number;
}

/** The pan and zoom as drawn: the pan as it is at the angle the arena is drawn from. */
type Look = Pick<IsoView, "panX" | "panY" | "zoom">;

/** Where the arena goes on the Stage: the cube size that fits it, that at the zoom, and where its middle is drawn. */
interface Place {
  fit: number;
  side: number;
  originX: number;
  originY: number;
}

/** What the arena holds, as `paint` draws it. */
interface Scene {
  structures: readonly { cell: Cell; kind: Kind }[];
  /** The cells that stand in the arena, by key, and the tall structure each tall one belongs to. */
  taken: ReadonlySet<number>;
  tall: ReadonlyMap<number, Tall>;
  /** The floor's height: a plumb line with nothing under it runs down to here. */
  floor: number;
  game: Game;
}

type XY = [number, number];

/** The apples' one colour, on each Paper: the ink's red, lighter on the dark Paper so it keeps 3:1. */
const APPLE = { light: "#c8372d", dark: "#ff7a6e" };

/** A step longer than this (a stall, a hidden tab) is cut short, so the snake never jumps. */
const MAX_FRAME_SECONDS = 0.25;

/** How much a mouse wheel's notch zooms, at most either way. */
const WHEEL = { rate: 0.0015, most: 1.25 };

const ARROWS: Record<string, Steer> = { ArrowUp: "w", ArrowDown: "s", ArrowLeft: "a", ArrowRight: "d" };

/** A finger steers once it has swiped this far, in CSS pixels, and again each time it goes as far again. */
const SWIPE_PX = 28;

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

/** The four side faces of a cube, by their outward normal across the floor. */
const SIDES = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1]
] as const;

/** A tall structure cut down by less than this stands whole. */
const STANDING = 0.001;

function rgba(hex: string, alpha: number): string {
  const value = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
}

function outline(context: CanvasRenderingContext2D, points: readonly XY[]) {
  context.beginPath();
  points.forEach(([x, y], index) => (index ? context.lineTo(x, y) : context.moveTo(x, y)));
  context.closePath();
}

/** Hatches a shape at 45°, as a section is drawn: lines `spacing` apart, fixed to the Stage so neighbours join up. */
function hatch(
  context: CanvasRenderingContext2D,
  points: readonly XY[],
  color: string,
  spacing: number,
  width: number
) {
  context.save();
  outline(context, points);
  context.clip();
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const [minY, maxY] = [Math.min(...ys), Math.max(...ys)];
  const step = spacing * Math.SQRT2;
  context.beginPath();
  // The lines x + y = k across the shape's box.
  for (let k = Math.floor((Math.min(...xs) + minY) / step) * step; k <= Math.max(...xs) + maxY; k += step) {
    context.moveTo(k - minY, minY);
    context.lineTo(k - maxY, maxY);
  }
  context.strokeStyle = color;
  context.lineWidth = width;
  context.stroke();
  context.restore();
}

/**
 * The arena shaded in ink as drawn from `angle`, far first: structures in the Paper with their sides in two light tones
 * of ink, the snake dark (its head darkest), the apples the one colour, the light from the left whichever side it is
 * seen from. A tall structure standing in front is cut down to its first course, the cut hatched as a section and the
 * rest outlined. With `plumb`, a dashed line runs down from each apple and the snake's head to what it hangs over.
 */
function paint(
  context: CanvasRenderingContext2D,
  frame: Frame,
  scene: Scene,
  place: Place,
  angle: number,
  paper: Paper,
  grid: boolean,
  plumb: boolean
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

  const { side, originX, originY } = place;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  /** A point of the arena as drawn: (c, r) turned about the middle, then placed as `iso` places a cell. */
  const at = (c: number, r: number, z: number): XY => {
    const turnedC = c * cos - r * sin;
    const turnedR = c * sin + r * cos;
    return [originX + ((turnedC - turnedR) * Math.sqrt(3) * side) / 2, originY + ((turnedC + turnedR) / 2 - z) * side];
  };

  // The side faces seen from here, at most two, each with how far it's turned to the right, away from the light.
  const [towardC, towardR] = towardCamera(angle);
  const seen = SIDES.filter(([nc, nr]) => nc * towardC + nr * towardR > 1e-9).map(([nc, nr]) => ({
    nc,
    nr,
    right: rightness(nc, nr, angle)
  }));
  /** A box's faces as drawn from here: the sides it shows, each with its `right`, then its top (`right` null). */
  const facesOf = (c0: number, c1: number, r0: number, r1: number, z0: number, z1: number) => {
    const faces: { points: XY[]; right: number | null }[] = seen.map(({ nc, nr, right }) => {
      if (nc !== 0) {
        const c = nc > 0 ? c1 : c0;
        return { points: [at(c, r0, z0), at(c, r1, z0), at(c, r1, z1), at(c, r0, z1)], right };
      }
      const r = nr > 0 ? r1 : r0;
      return { points: [at(c0, r, z0), at(c1, r, z0), at(c1, r, z1), at(c0, r, z1)], right };
    });
    faces.push({ points: [at(c0, r0, z1), at(c1, r0, z1), at(c1, r1, z1), at(c0, r1, z1)], right: null });
    return faces;
  };
  const cubeFaces = ([c, r, z]: Cell, top = z + 0.5) => facesOf(c - 0.5, c + 0.5, r - 0.5, r + 0.5, z - 0.5, top);

  const fill = (points: readonly XY[], style: string) => {
    outline(context, points);
    context.fillStyle = style;
    context.fill();
  };
  const stroke = (points: readonly XY[], style: string, width: number, dash: number[] = []) => {
    outline(context, points);
    context.setLineDash(dash);
    context.strokeStyle = style;
    context.lineWidth = width;
    context.stroke();
    context.setLineDash([]);
  };

  // How far each tall structure is cut down from here, and the height it's drawn to.
  const cuts = new Map<Tall, { cut: number; height: number }>();
  for (const tall of new Set(scene.tall.values())) {
    const cut = cutDown(tall, angle);
    cuts.set(tall, { cut, height: cut > STANDING ? cutHeight(tall, angle) : tall.top });
  }

  /** Everything drawn, far first; on a tie, a cube before what is drawn on its top. */
  const items: { depth: number; rank: number; draw: () => void }[] = [];

  for (const { cell } of scene.structures) {
    const owner = scene.tall.get(key(cell));
    const cutTo = owner ? cuts.get(owner) : undefined;
    const height = cutTo ? cutTo.height : cell[2] + 0.5;
    if (cell[2] - 0.5 >= height - 1e-9) continue;
    const top = Math.min(cell[2] + 0.5, height);
    // What's left of a structure cut down shows its section on top.
    const section = cutTo !== undefined && cutTo.cut > STANDING && top >= height - 1e-9;
    items.push({
      depth: depth(cell, angle),
      rank: 0,
      draw: () => {
        // The Paper first, so the tones sit on it and hide what's behind.
        for (const { points, right } of cubeFaces(cell, top)) {
          fill(points, paper.paper);
          if (right !== null) fill(points, rgba(paper.ink, 0.1 + 0.14 * right));
          else if (section) hatch(context, points, rgba(paper.ink, 0.6), 4.5, 0.75);
          stroke(points, paper.ink, 1);
        }
      }
    });
  }

  scene.game.snake.forEach((cell, index) => {
    items.push({
      depth: depth(cell, angle),
      rank: 0,
      draw: () => {
        // The Paper first here too: the snake is solid, and no rule behind it shows through its lighter faces.
        for (const { points, right } of cubeFaces(cell)) {
          fill(points, paper.paper);
          fill(points, rgba(paper.ink, right === null ? (index === 0 ? 1 : 0.7) : 0.85 + 0.15 * right));
          stroke(points, paper.paper, 0.75);
        }
      }
    });
  });

  for (const { cell } of scene.game.apples) {
    items.push({
      depth: depth(cell, angle),
      rank: 0,
      draw: () => {
        for (const { points, right } of cubeFaces(cell)) {
          if (right === null) {
            fill(points, apple);
          } else {
            fill(points, paper.paper);
            fill(points, rgba(apple, 0.55 + 0.2 * right));
          }
          stroke(points, paper.ink, 1);
        }
      }
    });
  }

  // Plumb lines: a dash for each level an apple or the snake's head hangs above what's under it, so its height can be
  // counted, and a footprint tinted on that. Each dash is drawn in its own cell, so whatever stands in front hides it.
  if (plumb) {
    const occupied = new Set([
      ...scene.taken,
      ...scene.game.snake.map(key),
      ...scene.game.apples.map(({ cell }) => key(cell))
    ]);
    const hanging = [
      ...scene.game.apples.map(({ cell }) => ({ cell, color: apple, tint: 0.3 })),
      { cell: scene.game.snake[0], color: paper.ink, tint: 0.22 }
    ];
    for (const { cell, color, tint } of hanging) {
      const support = plumbUnder(cell, occupied, scene.floor);
      if (support === null) continue;
      const [c, r, z] = cell;
      for (let level = support + 1; level < z; level++) {
        items.push({
          depth: depth([c, r, level], angle),
          rank: 0,
          draw: () => {
            const [x0, y0] = at(c, r, level - 0.4);
            const [x1, y1] = at(c, r, level + 0.1);
            context.beginPath();
            context.moveTo(x0, y0);
            context.lineTo(x1, y1);
            context.strokeStyle = color;
            context.lineWidth = 1.75;
            context.lineCap = "butt";
            context.stroke();
          }
        });
      }
      const foot = support + 0.5;
      items.push({
        depth: depth([c, r, support], angle),
        rank: 1,
        draw: () =>
          fill(
            [
              at(c - 0.35, r - 0.35, foot),
              at(c + 0.35, r - 0.35, foot),
              at(c + 0.35, r + 0.35, foot),
              at(c - 0.35, r + 0.35, foot)
            ],
            rgba(color, tint)
          )
      });
    }
  }

  items.sort((a, b) => a.depth - b.depth || a.rank - b.rank);
  for (const item of items) item.draw();

  // Where each structure cut down still stands (it still stops the snake), outlined thinly over everything.
  for (const [tall, { cut, height }] of cuts) {
    if (cut <= STANDING || height >= tall.top - 1e-9) continue;
    for (const { points } of facesOf(tall.c[0], tall.c[1], tall.r[0], tall.r[1], height, tall.top)) {
      stroke(points, rgba(paper.ink, 0.55), 0.75, [9, 3, 2, 3]);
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
  const box = useMemo(() => turningBox(structures.map(({ cell }) => cell)), [structures]);
  const tall = useMemo(() => tallStructures(structures), [structures]);
  const floor = useMemo(
    () => Math.min(...structures.filter(({ kind }) => kind === "floor").map(({ cell }) => cell[2])),
    [structures]
  );

  const [game, setGame] = useState<Game>(() => newGame(taken, Math.random));
  const [started, setStarted] = useState(false);
  // Waiting to be steered, nothing moves: the sheet reads still until the game starts.
  useSheetStill(started ? null : true);

  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [frame, setFrame] = useState<Frame | null>(null);
  /** The Stage's frame, where the arena last went on it and the latest drawing, for gestures, which outlive renders. */
  const frameRef = useRef<Frame | null>(null);
  const placeRef = useRef<Place | null>(null);
  const drawRef = useRef<() => void>(() => {});
  const lookRef = useRef<Look>({ panX: settings.view.panX, panY: settings.view.panY, zoom: settings.view.zoom });
  /** The angle the arena is drawn from, and the one it's headed for: a stop, or where a twist or a drag holds it. */
  const opening = stopIndex(settings.view.turn * QUARTER) * QUARTER;
  const angleRef = useRef(opening);
  const targetRef = useRef(opening);
  /** Swings the arena on by quarter turns, positive to the left (set with the gestures, which share its swing). */
  const turnRef = useRef<(quarters: number) => void>(() => {});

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

  /** The cube size that fits the arena on the Stage from every side with a margin, and where its middle goes. */
  const layout = useCallback(
    (look: Look): Place | null => {
      if (!frame) return null;
      const margin = Math.min(48, Math.min(frame.width, frame.height) * 0.1);
      const fit = Math.min(
        (frame.width - margin * 2) / (box.halfWidth * 2),
        (frame.height - margin * 2) / (box.maxY - box.minY)
      );
      const side = fit * look.zoom;
      return {
        fit,
        side,
        originX: frame.pinX + look.panX,
        originY: frame.pinY + look.panY - ((box.minY + box.maxY) / 2) * side
      };
    },
    [frame, box]
  );

  // Drawn whenever the game, the view, the Stage or the Paper changes.
  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    const place = layout(lookRef.current);
    if (!canvas || !context || !frame || !place) return;
    placeRef.current = place;
    if (canvas.width !== frame.buffer.width) canvas.width = frame.buffer.width;
    if (canvas.height !== frame.buffer.height) canvas.height = frame.buffer.height;
    const scene: Scene = { structures, taken, tall, floor, game };
    paint(context, frame, scene, place, angleRef.current, paper, settings.grid, settings.plumb);
  }, [frame, layout, structures, taken, tall, floor, game, paper, settings.grid, settings.plumb]);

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

  /** Saves the view as it will be once the arena has swung to the stop it's headed for. */
  const saveView = useCallback(() => {
    const look = lookRef.current;
    const target = targetRef.current;
    const [panX, panY] = turnPan(look.panX, look.panY, target - angleRef.current);
    setSettings((previous) => ({ ...previous, view: { panX, panY, zoom: look.zoom, turn: stopIndex(target) } }));
  }, [setSettings]);

  /** Turns the snake the way a finger swiped on screen, and starts the game if it was waiting. */
  const swipeRef = useRef<(dx: number, dy: number) => void>(() => {});

  // Turning the arena: swinging it between stops, and with a twist or a shift-drag. Steering with a finger, panning by
  // dragging (or with two fingers), and zooming with the wheel or a pinch.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let wheelTimer: ReturnType<typeof setTimeout> | undefined;
    /** In this gesture the view moved, so its end is worth saving; it turned, so it settles on a stop. */
    let viewMoved = false;
    let turned = false;
    let twist = twistTurner();
    /** The swing under way, from when on the animation frames' clock, and its next frame. */
    let swing: (Swing & { start: number }) | null = null;
    let swingFrame = 0;

    const pan = (dx: number, dy: number) => {
      const look = lookRef.current;
      lookRef.current = { ...look, panX: look.panX + dx, panY: look.panY + dy };
      viewMoved = true;
    };
    /** Zooms by `factor`, the point at (x, y) on the canvas staying put: the pan scales about it. */
    const zoomAt = (factor: number, x: number, y: number) => {
      const look = lookRef.current;
      const zoom = Math.min(ZOOM.max, Math.max(ZOOM.min, look.zoom * factor));
      const pin = frameRef.current;
      if (zoom === look.zoom || !pin) return false;
      const fromPinX = x - (pin.pinX + look.panX);
      const fromPinY = y - (pin.pinY + look.panY);
      const k = zoom / look.zoom;
      lookRef.current = { zoom, panX: look.panX + fromPinX * (1 - k), panY: look.panY + fromPinY * (1 - k) };
      viewMoved = true;
      return true;
    };

    /** Turns the drawing by `delta` at once, the pan with it, so the floor under the middle of the Stage stays put. */
    const turnBy = (delta: number) => {
      const look = lookRef.current;
      const [panX, panY] = turnPan(look.panX, look.panY, delta);
      lookRef.current = { ...look, panX, panY };
      angleRef.current += delta;
    };
    const stopSwing = () => {
      cancelAnimationFrame(swingFrame);
      swingFrame = 0;
      swing = null;
    };
    const swingOn = (time: number) => {
      if (!swing) return;
      const at = swingAt(swing, Math.max(0, time - swing.start) / 1000);
      turnBy(at.angle - angleRef.current);
      drawRef.current();
      if (at.done) {
        swing = null;
        swingFrame = 0;
      } else {
        swingFrame = requestAnimationFrame(swingOn);
      }
    };
    /** Swings the arena to `target`, on from however fast it is turning; with reduced motion, cuts to it. */
    const swingTo = (target: number) => {
      targetRef.current = target;
      saveView();
      if (window.matchMedia(REDUCED_MOTION).matches) {
        stopSwing();
        turnBy(target - angleRef.current);
        drawRef.current();
        return;
      }
      const now = performance.now();
      const velocity = swing ? swingAt(swing, Math.max(0, now - swing.start) / 1000).velocity : 0;
      swing = { from: angleRef.current, to: target, velocity, start: now };
      if (!swingFrame) swingFrame = requestAnimationFrame(swingOn);
    };
    /** A twist or a shift-drag turns the arena with it, taking it from any swing under way. */
    const turnLive = (delta: number) => {
      stopSwing();
      turnBy(delta);
      targetRef.current = angleRef.current;
      turned = true;
    };
    // A press heads on a quarter turn from the stop it's headed for, so presses add up.
    turnRef.current = (quarters) => swingTo(nearestStop(targetRef.current) + quarters * QUARTER);

    const stopGestures = watchGestures(
      canvas,
      {
        // A mouse or a pen drags to pan, and with shift turns the arena as if its widest reach followed the pointer; a
        // finger swipes to steer, and pans, zooms and twists with a second finger.
        drag: ({ dx, dy, shiftKey }) => {
          const fit = placeRef.current?.fit;
          if (shiftKey && fit) turnLive(-dx / (box.halfWidth * fit));
          else pan(dx, dy);
          drawRef.current();
        },
        swipe: (dx, dy) => swipeRef.current(dx, dy),
        pinch: ({ dx, dy, scale, x, y, rotation }) => {
          pan(dx, dy);
          zoomAt(scale, x, y);
          const turn = twist(rotation);
          if (turn !== 0) turnLive(turn);
          drawRef.current();
        },
        start: () => {
          canvas.style.cursor = "grabbing";
        },
        end: () => {
          canvas.style.cursor = "";
          // A turn settles on the nearest stop, which saves the view as it will be.
          if (turned) swingTo(nearestStop(angleRef.current));
          else if (viewMoved) saveView();
          viewMoved = false;
          turned = false;
          twist = twistTurner();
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
      drawRef.current();
      viewMoved = false;
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(saveView, 250);
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      stopSwing();
      clearTimeout(wheelTimer);
      stopGestures();
      canvas.removeEventListener("wheel", onWheel);
    };
  }, [saveView, box]);

  /** Starts the game: the visitor asked for motion by steering, so it plays. */
  const start = () => {
    if (started) return;
    setStarted(true);
    setPaused(false);
  };

  /** Back to the start's pan and zoom, from whichever side it's seen. */
  const centre = () => {
    lookRef.current = { panX: START_VIEW.panX, panY: START_VIEW.panY, zoom: START_VIEW.zoom };
    saveView();
    drawRef.current();
  };

  const steerWay = (way: Steer) => {
    setGame((current) => ({ ...current, heading: steer(current.heading, way) }));
    start();
  };
  // A swipe goes the way it points as drawn at that moment, where a key turns the snake from its own heading, as the
  // source's do.
  useEffect(() => {
    swipeRef.current = (dx, dy) => {
      const angle = angleRef.current;
      setGame((current) => {
        const way = steerToward(current.heading, dx, dy, angle);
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
    } else if (pressed === "q" || pressed === "e") {
      // Held down, it turns once: each press is a quarter.
      if (!event.repeat) turnRef.current(pressed === "q" ? 1 : -1);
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
          onTurn={(quarters) => turnRef.current(quarters)}
        />
      </SketchControls>
    </div>
  );
}
