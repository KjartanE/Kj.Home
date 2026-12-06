"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SketchControls, SketchStatus, usePaper, useStageKeydown } from "@/components/shell/contract";
import { useSavedState } from "@/hooks/useSavedState";
import { useStatusLine } from "@/hooks/useStatusLine";
import { watchGestures } from "@/lib/gestures";
import { bufferSize, observeBox } from "@/lib/observe-size";
import type { Paper } from "@/lib/paper";
import { heavyRuleNear } from "@/lib/ruling";
import { Controls } from "./Controls";
import { basisOf, boundsOf, hitsTile, paint, screenOf, type Bounds, type Placement } from "./draw";
import { PIECE as FILL_PIECE, perfectFrom, type Verdict } from "./fill";
import {
  clearTrail,
  isDone,
  levelNumber,
  movesOf,
  openPuzzle,
  openRoll,
  pictureOf,
  progressOf,
  restingAt,
  rollWay,
  startOver,
  undoMove,
  type GameName,
  type Picture,
  type Play,
  type Progress,
  type PuzzleName,
  type Turn,
  type Way
} from "./games";
import { rotatePointAboutLine } from "./lib/vec3";
import { DEFAULTS, START_VIEW, ZOOM, usable, type RhombuxSettings, type RhombuxView } from "./settings";

/** The Stage as the board is drawn on it: its size in CSS pixels, its buffer, and its centre crossing. */
interface Frame {
  width: number;
  height: number;
  buffer: { width: number; height: number };
  pinX: number;
  pinY: number;
}

/**
 * A roll waiting to be drawn, or being drawn: the game as it was (drawn under the turning piece, so nothing changes
 * before the piece lands), the turn, what the Status line says when it lands, and when it started.
 */
interface Rolling {
  game: GameName;
  before: Play;
  turn: Turn;
  line: string | null;
  start: number | null;
  seconds: number;
}

/** How long a roll takes, and its easing: rhombux's. */
const ROLL_SECONDS = 0.24;
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** How long a roll takes while more wait behind it, so a run of keys catches up without skipping one. */
const QUICK_SECONDS = 0.15;

/** How many rolls may wait, the one being drawn among them: keys pressed past this are dropped. */
const QUEUE = 3;

/** World units Roll's view shows across the Stage's shorter side at its opening zoom: the star with room around it. */
const ROLL_SPAN = 10;

/** How far from the crossing, as a share of half the Stage, the painter goes before the view drifts after it. */
const ROLL_ROOM = 0.7;

/** How quickly that drift closes, per second. */
const DRIFT_RATE = 5;

/** How much a mouse wheel's notch zooms, at most either way. */
const WHEEL = { rate: 0.0015, most: 1.25 };

/** A tap this near the piece points nowhere: it doesn't roll. */
const TAP_PX = 5;

/** A finger rolls again each time it travels a tile's length on screen, kept between these, in CSS pixels. */
const SWIPE_PX = { least: 32, most: 80 };

const KEY_WAYS: Record<string, Way> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
  w: "up",
  s: "down",
  a: "left",
  d: "right"
};

/** Each game's picture, made once for each state it is in. */
const pictures = new WeakMap<Play, Picture>();
function pictureFor(play: Play): Picture {
  let picture = pictures.get(play);
  if (!picture) {
    picture = pictureOf(play);
    pictures.set(play, picture);
  }
  return picture;
}

/** Each level's board's box, and the star's: a level's framing never moves while its piece does. */
const boards = new WeakMap<object, Bounds>();
const STAR_BOARD = {};
function boundsFor(play: Play): Bounds {
  const key = play.name === "roll" ? STAR_BOARD : play.level;
  let bounds = boards.get(key);
  if (!bounds) {
    const picture = pictureFor(play.name === "roll" ? openRoll() : startOver(play));
    bounds = boundsOf(picture, basisOf(picture.camera));
    boards.set(key, bounds);
  }
  return bounds;
}

/** Whether a perfect clear is still on in Fill's state `play`, worked out once for each state. */
const verdicts = new WeakMap<Play, Verdict>();
function verdictFor(play: Play): Verdict | null {
  if (play.name !== "fill") return null;
  let verdict = verdicts.get(play);
  if (!verdict) {
    verdict = perfectFrom(play.game);
    verdicts.set(play, verdict);
  }
  return verdict;
}

/**
 * Where the game is drawn: its board's box fitted to the Stage with a margin (Roll: a span of the ground around its
 * star), its middle on the Stage's crossing, then the visitor's view and, for Roll, the drift after the painter.
 */
function placementOf(frame: Frame, play: Play, view: RhombuxView, drift: readonly [number, number]): Placement {
  const picture = pictureFor(play);
  const bounds = boundsFor(play);
  const margin = Math.min(48, Math.min(frame.width, frame.height) * 0.1);
  const fit =
    play.name === "roll"
      ? Math.min(frame.width, frame.height) / ROLL_SPAN
      : Math.min(
          (frame.width - margin * 2) / (bounds.maxX - bounds.minX),
          (frame.height - margin * 2) / (bounds.maxY - bounds.minY)
        );
  const side = Math.max(1e-3, fit) * view.zoom;
  const midX = (bounds.minX + bounds.maxX) / 2 + drift[0];
  const midY = (bounds.minY + bounds.maxY) / 2 + drift[1];
  return {
    basis: basisOf(picture.camera),
    side,
    originX: frame.pinX + view.panX - midX * side,
    originY: frame.pinY + view.panY - midY * side
  };
}

/** What the Status line says when a puzzle is done. */
function doneLine(progress: Progress): string | null {
  switch (progress.name) {
    case "goal":
      return `on the goal in ${progress.moves} · fewest ${progress.fewest}`;
    case "block":
      return `stood on the goal in ${progress.moves} · fewest ${progress.fewest}`;
    case "fill":
      if (progress.done === "perfect") return `perfect, in ${progress.moves}`;
      if (progress.done === "full") return "every tile, some more than asked";
      return `on the goal, ${progress.tiles - progress.covered} not done`;
    default:
      return null;
  }
}

/** Rhombux: solids tipped end over end, a painter and three puzzles, in rhombux's own colours or in ink. */
export default function RhombuxSketch() {
  const [saved, setSaved] = useSavedState("rhombux", DEFAULTS, 1);
  const settings = useMemo(() => usable(saved), [saved]);
  const paper = usePaper();
  const [status, say] = useStatusLine();

  // Every game as it stands, kept while the Sketch is open: switching to another game and back finds each as it was.
  const [plays, setPlays] = useState<Record<GameName, Play>>(() => ({
    roll: openRoll(),
    goal: openPuzzle("goal", settings.levels.goal),
    block: openPuzzle("block", settings.levels.block),
    fill: openPuzzle("fill", settings.levels.fill)
  }));
  const play = plays[settings.game];
  /** Fill's hint, shown for the state it was asked in until the piece moves. */
  const [hinted, setHinted] = useState<Play | null>(null);

  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  /** What the drawing and the gestures read, which outlive renders: the latest of each. */
  const playsRef = useRef(plays);
  const frameRef = useRef<Frame | null>(null);
  const viewsRef = useRef<Record<GameName, RhombuxView>>(settings.views);
  const lookRef = useRef<{ settings: RhombuxSettings; paper: Paper; hinted: Play | null }>({
    settings,
    paper,
    hinted
  });
  /** Rolls waiting to be drawn, the one being drawn first. The game itself is already past all of them. */
  const queueRef = useRef<Rolling[]>([]);
  /** Roll's view drifting after the painter: where it is and where it is going, in world units across the screen. */
  const driftRef = useRef<{ at: [number, number]; to: [number, number] }>({ at: [0, 0], to: [0, 0] });
  const sayRef = useRef(say);
  const requestDrawRef = useRef<() => void>(() => {});

  useEffect(() => {
    sayRef.current = say;
  }, [say]);

  /** Brings the painter back to the crossing once it has wandered out of the middle of the Stage. */
  const follow = useCallback((next: Play, always = false) => {
    const frame = frameRef.current;
    if (!frame || next.name !== "roll") return;
    const drift = driftRef.current;
    const place = placementOf(frame, next, viewsRef.current.roll, drift.to);
    const [x, y] = screenOf(place, restingAt(next));
    const inside =
      Math.abs(x - frame.pinX) <= (ROLL_ROOM * frame.width) / 2 &&
      Math.abs(y - frame.pinY) <= (ROLL_ROOM * frame.height) / 2;
    if (inside && !always) return;
    drift.to = [drift.to[0] + (x - frame.pinX) / place.side, drift.to[1] + (y - frame.pinY) / place.side];
  }, []);

  // Drawn on demand: once for a change, and every frame while a roll turns or the view drifts.
  useEffect(() => {
    let request = 0;
    let last: number | null = null;
    const draw = (time: number) => {
      request = 0;
      const canvas = canvasRef.current;
      const context = canvas?.getContext("2d");
      const frame = frameRef.current;
      if (!canvas || !context || !frame) return;
      if (canvas.width !== frame.buffer.width) canvas.width = frame.buffer.width;
      if (canvas.height !== frame.buffer.height) canvas.height = frame.buffer.height;
      const { settings: now, paper: on, hinted: hint } = lookRef.current;
      const seconds = last === null ? 0 : Math.min(0.1, (time - last) / 1000);
      last = time;
      let moving = false;

      // The queue: rolls of another game are dropped; each roll that has landed says its line and makes way.
      const queue = queueRef.current.filter((rolling) => rolling.game === now.game);
      let head = queue[0];
      let t = 0;
      while (head) {
        if (head.start === null) {
          head.start = time;
          head.seconds = queue.length > 1 ? QUICK_SECONDS : ROLL_SECONDS;
          follow(head.turn.play);
        }
        t = head.turn.pivot ? (time - head.start) / (head.seconds * 1000) : 1;
        if (t < 1) break;
        queue.shift();
        if (head.line) sayRef.current(head.line);
        head = queue[0];
      }
      queueRef.current = queue;

      const drift = driftRef.current;
      if (now.game === "roll") {
        const k = 1 - Math.exp(-DRIFT_RATE * seconds);
        drift.at = [drift.at[0] + (drift.to[0] - drift.at[0]) * k, drift.at[1] + (drift.to[1] - drift.at[1]) * k];
        if (Math.hypot(drift.to[0] - drift.at[0], drift.to[1] - drift.at[1]) > 1e-3) moving = true;
        else drift.at = [...drift.to];
      }

      const current = playsRef.current[now.game];
      // While a roll turns, the board is as it was before it; the piece turns from where it was.
      const shown = head ? head.before : current;
      const picture = pictureFor(shown);
      let verts = picture.piece.verts;
      if (head && head.turn.pivot) {
        const k = ease(Math.max(0, t));
        const { point, axis, angle } = head.turn.pivot;
        verts = head.turn.from.map((v) => rotatePointAboutLine(v, point, axis, angle * k));
        moving = true;
      }

      // Fill's hint: the roll a perfect clear would make next, in phantom lines, while the piece is where it was asked.
      const verdict = !head && hint === current ? verdictFor(current) : null;
      const phantom = verdict?.next ? { solid: FILL_PIECE, verts: verdict.next.pose.verts } : null;

      const place = placementOf(frame, current, viewsRef.current[now.game], now.game === "roll" ? drift.at : [0, 0]);
      paint(context, frame, picture, verts, place, now.look, on, now.grid, phantom);
      if (moving) request = requestAnimationFrame(draw);
      else last = null;
    };
    requestDrawRef.current = () => {
      if (!request) request = requestAnimationFrame(draw);
    };
    requestDrawRef.current();
    return () => {
      cancelAnimationFrame(request);
      requestDrawRef.current = () => {};
    };
  }, [follow]);

  useEffect(() => {
    lookRef.current = { settings, paper, hinted };
    requestDrawRef.current();
  }, [settings, paper, hinted]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    return observeBox(root, (next) => {
      // Fullscreen, the Stage is ruled from its own centre; otherwise the Paper is ruled from the page's corner.
      const fullscreen = document.fullscreenElement?.contains(root) ?? false;
      frameRef.current = {
        width: next.width,
        height: next.height,
        buffer: bufferSize(next),
        pinX: fullscreen ? next.width / 2 : heavyRuleNear(next.left, next.width),
        pinY: fullscreen ? next.height / 2 : heavyRuleNear(next.top, next.height)
      };
      requestDrawRef.current();
    });
  }, []);

  /** Makes `next` its game's state, for the drawing at once and for the Controls on the next render. */
  const commit = useCallback((next: Play) => {
    playsRef.current = { ...playsRef.current, [next.name]: next };
    setPlays(playsRef.current);
  }, []);

  /** Drops the rolls still to be drawn, so the game shows as it is: before an undo, a start over, a new level. */
  const settle = useCallback(() => {
    queueRef.current = [];
  }, []);

  /**
   * Takes a roll: the game moves on at once, and the roll waits its turn to be drawn. With the queue full, the roll is
   * dropped, so a held key never runs far ahead of the piece.
   */
  const apply = useCallback(
    (turn: Turn) => {
      const game = turn.play.name;
      const waiting = queueRef.current.filter((rolling) => rolling.game === game);
      if (waiting.length >= QUEUE) return;
      const before = playsRef.current[game];
      commit(turn.play);
      const line = isDone(turn.play) && !isDone(before) ? doneLine(progressOf(turn.play)) : null;
      queueRef.current = [...waiting, { game, before, turn, line, start: null, seconds: ROLL_SECONDS }];
      requestDrawRef.current();
    },
    [commit]
  );

  /** Where the game in play is drawn now, with the drift it is heading for. */
  const placeNow = useCallback((): { place: Placement; current: Play } | null => {
    const frame = frameRef.current;
    if (!frame) return null;
    const game = lookRef.current.settings.game;
    const current = playsRef.current[game];
    const place = placementOf(frame, current, viewsRef.current[game], game === "roll" ? driftRef.current.to : [0, 0]);
    return { place, current };
  }, []);

  /** Rolls the way that points most nearly along (dx, dy) on screen, if one is within about 70° of it. */
  const rollToward = useCallback(
    (dx: number, dy: number) => {
      const placed = placeNow();
      const reach = Math.hypot(dx, dy);
      if (!placed || reach === 0) return;
      const { place, current } = placed;
      const [px, py] = screenOf(place, restingAt(current));
      let best: Turn | null = null;
      let bestAlong = 0.3;
      for (const move of movesOf(current)) {
        const [mx, my] = screenOf(place, move.to);
        const length = Math.hypot(mx - px, my - py) || 1;
        const along = ((mx - px) * dx + (my - py) * dy) / (length * reach);
        if (along > bestAlong) {
          bestAlong = along;
          best = move.turn;
        }
      }
      if (best) apply(best);
    },
    [apply, placeNow]
  );

  /** A tap rolls the piece onto a lit tile tapped (Fill, as rhombux), or else the way that best points at the tap. */
  const tap = useCallback(
    (x: number, y: number) => {
      const placed = placeNow();
      if (!placed) return;
      const { place, current } = placed;
      const tile = pictureFor(current).tiles.find((candidate) => candidate.legal && hitsTile(place, candidate, x, y));
      const onto = tile && movesOf(current).find((move) => move.tile === tile.key);
      if (onto) {
        apply(onto.turn);
        return;
      }
      const [px, py] = screenOf(place, restingAt(current));
      if (Math.hypot(x - px, y - py) < TAP_PX) return;
      rollToward(x - px, y - py);
    },
    [apply, placeNow, rollToward]
  );
  const tapRef = useRef(tap);
  const rollTowardRef = useRef(rollToward);
  useEffect(() => {
    tapRef.current = tap;
    rollTowardRef.current = rollToward;
  }, [tap, rollToward]);

  const saveView = useCallback(() => {
    const game = lookRef.current.settings.game;
    const view = viewsRef.current[game];
    setSaved((previous) => ({ ...previous, views: { ...previous.views, [game]: view } }));
  }, [setSaved]);

  // Tapping and swiping to roll, dragging (or two fingers) to pan, and zooming with the wheel or a pinch.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let wheelTimer: ReturnType<typeof setTimeout> | undefined;
    /** The view moved in this gesture, so its end is worth saving. */
    let viewMoved = false;
    const pan = (dx: number, dy: number) => {
      const game = lookRef.current.settings.game;
      const view = viewsRef.current[game];
      viewsRef.current = { ...viewsRef.current, [game]: { ...view, panX: view.panX + dx, panY: view.panY + dy } };
      viewMoved = true;
      requestDrawRef.current();
    };
    /** Zooms by `factor`, the point at (x, y) on the canvas staying put: the pan scales about it. */
    const zoomAt = (factor: number, x: number, y: number) => {
      const frame = frameRef.current;
      if (!frame) return false;
      const game = lookRef.current.settings.game;
      const view = viewsRef.current[game];
      const zoom = Math.min(ZOOM.max, Math.max(ZOOM.min, view.zoom * factor));
      if (zoom === view.zoom) return false;
      const fromPinX = x - (frame.pinX + view.panX);
      const fromPinY = y - (frame.pinY + view.panY);
      const k = zoom / view.zoom;
      viewsRef.current = {
        ...viewsRef.current,
        [game]: { zoom, panX: view.panX + fromPinX * (1 - k), panY: view.panY + fromPinY * (1 - k) }
      };
      viewMoved = true;
      requestDrawRef.current();
      return true;
    };
    const stopGestures = watchGestures(
      canvas,
      {
        // A mouse or a pen drags to pan; a finger swipes to roll, and pans with a second finger.
        drag: ({ dx, dy }) => pan(dx, dy),
        swipe: (dx, dy) => rollTowardRef.current(dx, dy),
        pinch: ({ dx, dy, scale, x, y }) => {
          pan(dx, dy);
          zoomAt(scale, x, y);
        },
        tap: ({ x, y }) => tapRef.current(x, y),
        start: () => {
          canvas.style.cursor = "grabbing";
        },
        end: () => {
          canvas.style.cursor = "";
          if (viewMoved) saveView();
          viewMoved = false;
        }
      },
      {
        swipeStep: () => {
          const side = placeNow()?.place.side ?? SWIPE_PX.least;
          return Math.min(SWIPE_PX.most, Math.max(SWIPE_PX.least, side));
        }
      }
    );
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1);
      const factor = Math.min(WHEEL.most, Math.max(1 / WHEEL.most, Math.exp(-delta * WHEEL.rate)));
      const rect = canvas.getBoundingClientRect();
      if (!zoomAt(factor, event.clientX - rect.left, event.clientY - rect.top)) return;
      viewMoved = false;
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(saveView, 250);
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      clearTimeout(wheelTimer);
      stopGestures();
      canvas.removeEventListener("wheel", onWheel);
    };
  }, [saveView, placeNow]);

  /* ---------- what the Controls and keys do ---------- */

  const roll = (way: Way) => {
    const turn = rollWay(playsRef.current[settings.game], way);
    if (turn) apply(turn);
  };

  const undo = () => {
    const back = undoMove(playsRef.current[settings.game]);
    if (!back) return;
    settle();
    commit(back);
    requestDrawRef.current();
  };

  const again = () => {
    settle();
    if (settings.game === "roll") driftRef.current = { at: [0, 0], to: [0, 0] };
    commit(startOver(playsRef.current[settings.game]));
    requestDrawRef.current();
  };

  const clear = () => {
    const current = playsRef.current.roll;
    if (settings.game !== "roll" || current.name !== "roll") return;
    settle();
    commit(clearTrail(current));
    requestDrawRef.current();
  };

  const setLevel = (value: number) => {
    if (settings.game === "roll") return;
    const name: PuzzleName = settings.game;
    const level = levelNumber(value);
    settle();
    commit(openPuzzle(name, level));
    setSaved((previous) => ({ ...previous, levels: { ...previous.levels, [name]: level } }));
    requestDrawRef.current();
  };

  /** Fill: shows the next roll of a perfect clear, or says there is none from here. */
  const hint = () => {
    const current = playsRef.current[settings.game];
    const verdict = verdictFor(current);
    if (!verdict || current.name !== "fill" || current.game.status !== "playing") return;
    if (verdict.possible === true) setHinted(current);
    else if (verdict.possible === false) say("no perfect clear from here: undo");
    else say("too many ways to tell from here");
  };

  /** Back to the opening view; Roll's also brings the painter to the crossing. */
  const centre = () => {
    const game = settings.game;
    viewsRef.current = { ...viewsRef.current, [game]: { ...START_VIEW } };
    if (game === "roll") {
      driftRef.current = { at: [0, 0], to: [0, 0] };
      follow(playsRef.current.roll, true);
      driftRef.current.at = [...driftRef.current.to];
    }
    saveView();
    requestDrawRef.current();
  };

  useStageKeydown((event) => {
    const way = KEY_WAYS[event.key] ?? KEY_WAYS[event.key.toLowerCase()];
    const key = event.key.toLowerCase();
    if (way) {
      roll(way);
    } else if (key === "u" || key === "z") {
      undo();
    } else if (key === "r") {
      if (!event.repeat) again();
    } else if (key === "n") {
      if (!event.repeat && play.name !== "roll") setLevel(play.seed + 1);
    } else if (key === "c") {
      if (!event.repeat) clear();
    } else if (key === "h") {
      if (!event.repeat) hint();
    } else if (event.key === "Home") {
      centre();
    } else {
      return;
    }
    event.preventDefault();
  });

  const progress = progressOf(play);
  const verdict = verdictFor(play);
  const canUndo = undoMove(play) !== null;

  return (
    <div ref={rootRef} className="relative h-full w-full touch-none select-none">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full cursor-grab" />
      {status && <SketchStatus>{status}</SketchStatus>}
      <SketchControls>
        <Controls
          settings={settings}
          onChange={setSaved}
          progress={progress}
          perfect={verdict ? verdict.possible : undefined}
          canUndo={canUndo}
          onUndo={undo}
          onStartOver={again}
          onLevel={setLevel}
          onClear={clear}
          onHint={hint}
          onCentre={centre}
        />
      </SketchControls>
    </div>
  );
}
