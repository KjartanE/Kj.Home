import { observeSize } from "@/lib/observe-size";
import type { Paper } from "@/lib/paper";
import { heavyRuleNear, remPixels } from "@/lib/ruling";
import { Life, type Pattern, unpackKey } from "./engine";

export { heavyRuleNear };

/**
 * The cell sizes the board zooms between, in the site's pixels (a 16th of a rem, as the CSS is written): the Paper's
 * light squares (8px) and heavy squares (24px), and halves of a light square down to a pixel. Each puts every cell
 * edge on a rule, or every rule on a cell edge. On screen they are drawn a fifth larger, as the Paper is.
 */
export const CELL_SIZES: readonly number[] = [1, 2, 4, 8, 24];
export const DEFAULT_CELL_SIZE = 8;

const DRAG_THRESHOLD = 3; // px before a press becomes a drag
/** How far two fingers' spread must grow (or shrink) for the next cell size up (or down). */
const PINCH_STEP = 1.5;
const MAX_STEPS_PER_FRAME = 5;
const WHEEL_IDLE_MS = 300;
/** Wheel travel, in pixels, for each further zoom step once a turn of the wheel has begun. */
const WHEEL_STEP = 100;
const RANDOM_DENSITY = 0.3;
/**
 * A random fill covers every cell in view, edge to edge, up to this many: enough for 8px cells on a 2560px screen.
 * Zoomed out past it, the fill is a patch in the middle, so the first generations stay quick to step.
 */
const RANDOM_BUDGET = 60_000;
/** How strong a stamp's preview is, in the board's ink. */
const GHOST_ALPHA = 0.3;
/** Half the length of each arm of the cross marking the board's origin. */
const ORIGIN_ARM = 6;

/**
 * The part of the endless board in view: the cell whose top-left corner is pinned to the heavy-rule crossing at the
 * Stage's centre, and the pixels per cell, one of `CELL_SIZES`.
 */
export interface LifeView {
  x: number;
  y: number;
  cellSize: number;
}

/** The size in `CELL_SIZES` nearest to `size`, by ratio; the default for anything that isn't a size. */
export function nearestCellSize(size: number): number {
  if (!Number.isFinite(size) || size <= 0) return DEFAULT_CELL_SIZE;
  const distance = (candidate: number) => Math.abs(Math.log(candidate / size));
  return CELL_SIZES.reduce((best, candidate) => (distance(candidate) < distance(best) ? candidate : best));
}

export interface BoardOptions {
  canvas: HTMLCanvasElement;
  /** The element the canvas fills; its size sets the canvas's. */
  container: HTMLElement;
  view: LifeView;
  /** Generations per second while running. */
  speed: number;
  grid: boolean;
  /** The Paper the board is drawn on: cells in its ink, and its plain paper with the grid off. */
  paper: Paper;
  /** Read every frame: generations advance only while it returns true. */
  isRunning: () => boolean;
  /** The generation count and population, reported at most once a frame, after they change. */
  onStats: (generation: number, population: number) => void;
  onZoom: (cellSize: number) => void;
  /** The view, once the visitor has stopped panning or zooming. */
  onViewSettle: (view: LifeView) => void;
}

export interface Board {
  setSpeed: (generationsPerSecond: number) => void;
  setGrid: (visible: boolean) => void;
  setPaper: (paper: Paper) => void;
  /** The (already turned) pattern a click stamps, or null so a click toggles one cell. */
  setStamp: (pattern: Pattern | null) => void;
  step: () => void;
  clear: () => void;
  /** Fills the view with random cells and starts counting generations again. */
  randomize: () => void;
  /** Back to the origin at the default zoom. */
  recenter: () => void;
  dispose: () => void;
}

type DragMode = "none" | "pan" | "paint" | "erase";
type Cell = { x: number; y: number };

/**
 * Conway's Game of Life on a 2D canvas: pan, zoom, draw and stamp patterns with the pointer. The board is pinned to
 * the Paper's ruling, its cells inked on the squares, and pans and zooms in whole cells and sizes so it stays there.
 * Starts with a random fill of the view. Returns null if the canvas has no 2D context.
 */
export function createBoard(options: BoardOptions): Board | null {
  const { canvas, container } = options;
  const context = canvas.getContext("2d");
  if (!context) return null;
  const ctx: CanvasRenderingContext2D = context;

  const life = new Life();
  /** The cell pinned to the Paper's crossing, and the cell size: whole cells and a size the ruling divides. */
  const cam = {
    x: Math.round(options.view.x),
    y: Math.round(options.view.y),
    size: nearestCellSize(options.view.cellSize)
  };
  /** CSS pixels to each of the site's: the Paper is drawn at the rem's scale, 1.2 at 120%. */
  const scale = remPixels() / 16;
  /** A cell's side, in CSS pixels. */
  const cellPixels = () => cam.size * scale;
  let speed = options.speed;
  let grid = options.grid;
  let paper = options.paper;
  let stamp: Pattern | null = null;
  /** The cell under the pointer, for the stamp's ghost preview. */
  let cursor: Cell | null = null;
  // Logical (CSS) size
  let cssW = 1;
  let cssH = 1;
  let dpr = 1;
  /** The canvas pixel of the heavy-rule crossing that the top-left corner of cell (cam.x, cam.y) is pinned to. */
  let pin = { x: 0, y: 0 };
  /** Something on the board changed since it was last drawn. */
  let dirty = true;
  /** The cells changed since the stats were last reported. */
  let statsDirty = true;

  const cellsChanged = () => {
    dirty = true;
    statsDirty = true;
  };

  /* ---------- Drawing ---------- */

  /** Where the Paper's crossing nearest the canvas's centre is: fullscreen, the Stage is ruled from its centre. */
  const findPin = () => {
    if (document.fullscreenElement?.contains(canvas)) {
      pin = { x: Math.floor(cssW / 2), y: Math.floor(cssH / 2) };
      return;
    }
    const rect = canvas.getBoundingClientRect();
    pin = { x: heavyRuleNear(rect.left, cssW), y: heavyRuleNear(rect.top, cssH) };
  };

  /** The canvas pixel of a cell's left (or top) edge: a rule of the Paper's. */
  const left = (x: number) => pin.x + (x - cam.x) * cellPixels();
  const top = (y: number) => pin.y + (y - cam.y) * cellPixels();

  const draw = () => {
    dirty = false;
    findPin();
    const W = cssW;
    const H = cssH;
    const size = cellPixels();

    // Clear, so the Paper's ruling shows, or the plain Paper. In device pixels, so no stale column survives rounding.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!grid) {
      ctx.fillStyle = paper.paper;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Visible cells (with 1-cell padding)
    const xMin = cam.x + Math.floor(-pin.x / size) - 1;
    const xMax = cam.x + Math.ceil((W - pin.x) / size) + 1;
    const yMin = cam.y + Math.floor(-pin.y / size) - 1;
    const yMax = cam.y + Math.ceil((H - pin.y) / size) + 1;

    // On the grid, a cell of a light square or more is inked inside its rules, which stay showing between cells.
    const inset = grid && cam.size >= 8 ? 1 : 0;
    const side = size - inset;

    // Live cells
    ctx.fillStyle = paper.ink;
    for (const key of life.alive) {
      const [x, y] = unpackKey(key);
      if (x < xMin || x > xMax || y < yMin || y > yMax) continue;
      ctx.fillRect(left(x) + inset, top(y) + inset, side, side);
    }

    // Ghost preview of the stamp
    if (stamp && cursor) {
      ctx.globalAlpha = GHOST_ALPHA;
      const ax = cursor.x - Math.floor(stamp.width / 2);
      const ay = cursor.y - Math.floor(stamp.height / 2);
      for (const [dx, dy] of stamp.cells) {
        ctx.fillRect(left(ax + dx) + inset, top(ay + dy) + inset, side, side);
      }
      ctx.globalAlpha = 1;
    }

    // The board's origin, the top-left corner of cell (0, 0): a small cross on the rules there, when in view.
    const ox = left(0);
    const oy = top(0);
    const arm = ORIGIN_ARM * scale;
    if (ox >= -arm && ox <= W + arm && oy >= -arm && oy <= H + arm) {
      ctx.strokeStyle = paper.ink;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(ox - arm, oy + 0.5);
      ctx.lineTo(ox + arm + 1, oy + 0.5);
      ctx.moveTo(ox + 0.5, oy - arm);
      ctx.lineTo(ox + 0.5, oy + arm + 1);
      ctx.stroke();
    }
  };

  /* ---------- Size ---------- */

  const setSize = (width: number, height: number) => {
    cssW = width;
    cssH = height;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    // Whole pixels, its overhang clipped: stretched to a container's fraction of a pixel, cells would drift off the
    // Paper's squares.
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  /* ---------- Board edits ---------- */

  const randomize = () => {
    // Every cell in view: from the one under the canvas's left (top) edge to the one under its right (bottom).
    findPin();
    const size = cellPixels();
    let left = cam.x + Math.floor(-pin.x / size);
    let right = cam.x + Math.ceil((cssW - pin.x) / size);
    let top = cam.y + Math.floor(-pin.y / size);
    let bottom = cam.y + Math.ceil((cssH - pin.y) / size);
    const cells = (right - left) * (bottom - top);
    if (cells > RANDOM_BUDGET) {
      // Zoomed far out: a patch in the middle, the view's shape, as big as the budget allows.
      const shrink = Math.sqrt(RANDOM_BUDGET / cells);
      const halfW = Math.floor(((right - left) * shrink) / 2);
      const halfH = Math.floor(((bottom - top) * shrink) / 2);
      [left, right, top, bottom] = [cam.x - halfW, cam.x + halfW, cam.y - halfH, cam.y + halfH];
    }
    life.randomize(left, top, right, bottom, RANDOM_DENSITY);
    cellsChanged();
  };

  const stampAt = (cell: Cell, pattern: Pattern) => {
    life.stamp(pattern, cell.x - Math.floor(pattern.width / 2), cell.y - Math.floor(pattern.height / 2));
    cellsChanged();
  };

  // Bresenham between grid cells
  const paintLine = (from: Cell, to: Cell, erase: boolean) => {
    let x0 = from.x;
    let y0 = from.y;
    const dx = Math.abs(to.x - x0);
    const dy = -Math.abs(to.y - y0);
    const sx = x0 < to.x ? 1 : -1;
    const sy = y0 < to.y ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      life.set(x0, y0, !erase);
      if (x0 === to.x && y0 === to.y) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y0 += sy;
      }
    }
    cellsChanged();
  };

  const settleView = () => options.onViewSettle({ x: cam.x, y: cam.y, cellSize: cam.size });

  setSize(Math.max(1, container.clientWidth), Math.max(1, container.clientHeight));
  randomize();
  draw();
  const stopObservingSize = observeSize(container, (width, height) => {
    setSize(width, height);
    // Resizing cleared the canvas: draw again now rather than leave it blank until the next frame.
    draw();
  });

  /* ---------- Pointer ---------- */

  let pressed = false;
  let startX = 0;
  let startY = 0;
  let lastX = 0;
  let lastY = 0;
  let dragMode: DragMode = "none";
  let lastPaintCell: Cell | null = null;
  /** Where a pan began: the camera then, and the pointer. */
  let panFrom: { x: number; y: number; px: number; py: number } | null = null;
  /** Fingers on the board, by pointer: two of them pinch, and the board follows their middle. */
  const fingers = new Map<number, { x: number; y: number }>();
  /**
   * A pinch under way: the spread at the last size step, and where its pan began (the camera then, and the fingers'
   * middle). It lasts until every finger has lifted, so the one left neither pans nor toggles a cell.
   */
  let pinch: { spread: number; from: { x: number; y: number; px: number; py: number }; moved: boolean } | null = null;
  let wheelTimer = 0;
  /** Wheel travel since the last zoom step, and when the wheel last turned. */
  let wheelTravel = 0;
  let lastWheel = Number.NEGATIVE_INFINITY;

  const toCanvas = (event: MouseEvent) => {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const cellAt = (sx: number, sy: number): Cell => ({
    x: cam.x + Math.floor((sx - pin.x) / cellPixels()),
    y: cam.y + Math.floor((sy - pin.y) / cellPixels())
  });

  const startPan = (px: number, py: number) => {
    dragMode = "pan";
    panFrom = { x: cam.x, y: cam.y, px, py };
  };

  /** Both fingers' middle and spread. */
  const fingerSpan = () => {
    const [a, b] = [...fingers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, spread: Math.hypot(a.x - b.x, a.y - b.y) };
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.pointerType === "touch") {
      if (fingers.size >= 2 || pinch) return;
      fingers.set(event.pointerId, toCanvas(event));
      if (fingers.size === 2) {
        // A second finger: the first one's press is a pinch now, not a tap or a pan (a pan so far is kept).
        const panned = dragMode === "pan";
        pressed = false;
        dragMode = "none";
        panFrom = null;
        canvas.setPointerCapture(event.pointerId);
        const span = fingerSpan();
        pinch = { spread: span.spread, from: { x: cam.x, y: cam.y, px: span.x, py: span.y }, moved: panned };
        return;
      }
    }
    if (event.button !== 0 && event.button !== 2) return;
    const point = toCanvas(event);
    pressed = true;
    startX = lastX = point.x;
    startY = lastY = point.y;
    dragMode = "none";
    lastPaintCell = null;
    canvas.setPointerCapture(event.pointerId);

    // Right-click → immediately start panning (or erasing with shift)
    if (event.button === 2) {
      if (event.shiftKey) dragMode = "erase";
      else startPan(point.x, point.y);
      if (dragMode === "erase") {
        const cell = cellAt(point.x, point.y);
        life.set(cell.x, cell.y, false);
        lastPaintCell = cell;
        cellsChanged();
      }
    }
    // No preventDefault: the press must still focus the Stage so its keys work. The canvas's
    // touch-action and user-select already keep scrolling and text selection out of drags.
  };

  const onPinchMove = (event: PointerEvent) => {
    if (!pinch || !fingers.has(event.pointerId)) return;
    fingers.set(event.pointerId, toCanvas(event));
    if (fingers.size < 2) return;
    const span = fingerSpan();
    // A size up or down each time the spread has grown or shrunk enough, about the fingers' middle.
    while (pinch.spread > 0 && span.spread / pinch.spread >= PINCH_STEP && cam.size !== CELL_SIZES.at(-1)) {
      zoomAt(span.x, span.y, 1);
      pinch.spread *= PINCH_STEP;
      pinch.from = { x: cam.x, y: cam.y, px: span.x, py: span.y };
      pinch.moved = true;
    }
    while (pinch.spread > 0 && span.spread / pinch.spread <= 1 / PINCH_STEP && cam.size !== CELL_SIZES[0]) {
      zoomAt(span.x, span.y, -1);
      pinch.spread /= PINCH_STEP;
      pinch.from = { x: cam.x, y: cam.y, px: span.x, py: span.y };
      pinch.moved = true;
    }
    // The board follows the fingers' middle, a whole cell at a time.
    const x = pinch.from.x - Math.round((span.x - pinch.from.px) / cellPixels());
    const y = pinch.from.y - Math.round((span.y - pinch.from.py) / cellPixels());
    if (x !== cam.x || y !== cam.y) {
      cam.x = x;
      cam.y = y;
      pinch.moved = true;
      dirty = true;
    }
  };

  const onPointerMove = (event: PointerEvent) => {
    if (pinch) {
      onPinchMove(event);
      return;
    }
    if (event.pointerType === "touch" && fingers.has(event.pointerId)) fingers.set(event.pointerId, toCanvas(event));
    const point = toCanvas(event);
    const cell = cellAt(point.x, point.y);
    if (stamp && (cursor?.x !== cell.x || cursor?.y !== cell.y)) dirty = true;
    cursor = cell;

    if (!pressed) return;

    if (dragMode === "none" && Math.hypot(point.x - startX, point.y - startY) > DRAG_THRESHOLD) {
      if (event.shiftKey) {
        dragMode = "paint";
        const start = cellAt(startX, startY);
        life.set(start.x, start.y, true);
        lastPaintCell = start;
        cellsChanged();
      } else {
        startPan(startX, startY);
      }
    }

    if (dragMode === "pan" && panFrom) {
      // A whole cell at a time, so the board stays on the Paper's squares.
      const x = panFrom.x - Math.round((point.x - panFrom.px) / cellPixels());
      const y = panFrom.y - Math.round((point.y - panFrom.py) / cellPixels());
      if (x !== cam.x || y !== cam.y) {
        cam.x = x;
        cam.y = y;
        dirty = true;
      }
    } else if (dragMode === "paint" || dragMode === "erase") {
      const erase = dragMode === "erase";
      if (!lastPaintCell) {
        life.set(cell.x, cell.y, !erase);
        cellsChanged();
      } else if (lastPaintCell.x !== cell.x || lastPaintCell.y !== cell.y) {
        paintLine(lastPaintCell, cell, erase);
      }
      lastPaintCell = cell;
    }

    lastX = point.x;
    lastY = point.y;
  };

  const onPointerUp = (event: PointerEvent) => {
    fingers.delete(event.pointerId);
    if (pinch) {
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
      if (fingers.size === 0) {
        if (pinch.moved) settleView();
        pinch = null;
      }
      return;
    }
    if (!pressed) return;
    if (dragMode === "none" && event.button === 0) {
      const point = toCanvas(event);
      const cell = cellAt(point.x, point.y);
      if (stamp) stampAt(cell, stamp);
      else {
        life.toggle(cell.x, cell.y);
        cellsChanged();
      }
    }
    if (dragMode === "pan") settleView();

    pressed = false;
    dragMode = "none";
    panFrom = null;
    lastPaintCell = null;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  };

  const onPointerLeave = () => {
    cursor = null;
    if (stamp) dirty = true;
  };

  const onContextMenu = (event: MouseEvent) => event.preventDefault();

  /** One cell size up (1) or down (-1), keeping the board under (px, py) there, to the nearest whole cell. */
  const zoomAt = (px: number, py: number, direction: 1 | -1) => {
    const index = CELL_SIZES.indexOf(cam.size) + direction;
    const size = CELL_SIZES[Math.min(CELL_SIZES.length - 1, Math.max(0, index))];
    if (size === cam.size) return;
    const boardX = cam.x + (px - pin.x) / cellPixels();
    const boardY = cam.y + (py - pin.y) / cellPixels();
    cam.size = size;
    cam.x = Math.round(boardX - (px - pin.x) / cellPixels());
    cam.y = Math.round(boardY - (py - pin.y) / cellPixels());
    // A pan under way carries on from here.
    if (panFrom) panFrom = { x: cam.x, y: cam.y, px: lastX, py: lastY };
    dirty = true;
    options.onZoom(size);
  };

  const onWheel = (event: WheelEvent) => {
    event.preventDefault();
    const { x: mx, y: my } = toCanvas(event);
    const unit =
      event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 40 : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? cssH : 1;
    const delta = event.deltaY * unit;

    // A turn of the wheel zooms one size on its first notch, then another for each WHEEL_STEP it travels.
    wheelTravel = event.timeStamp - lastWheel > WHEEL_IDLE_MS ? Math.sign(delta) * WHEEL_STEP : wheelTravel + delta;
    lastWheel = event.timeStamp;
    while (Math.abs(wheelTravel) >= WHEEL_STEP) {
      zoomAt(mx, my, wheelTravel < 0 ? 1 : -1);
      wheelTravel -= Math.sign(wheelTravel) * WHEEL_STEP;
    }

    window.clearTimeout(wheelTimer);
    wheelTimer = window.setTimeout(settleView, WHEEL_IDLE_MS);
  };

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  canvas.addEventListener("pointerleave", onPointerLeave);
  canvas.addEventListener("contextmenu", onContextMenu);
  canvas.addEventListener("wheel", onWheel, { passive: false });

  /* ---------- Frame loop ---------- */

  let frame = 0;
  let disposed = false;
  let lastStepTime = performance.now();

  const loop = (now: number) => {
    if (options.isRunning()) {
      const interval = 1000 / speed;
      let steps = 0;
      while (now - lastStepTime >= interval && steps < MAX_STEPS_PER_FRAME) {
        life.step();
        lastStepTime += interval;
        steps++;
      }
      // Still behind after the per-frame cap: drop the backlog instead of chasing it every frame.
      if (now - lastStepTime >= interval) lastStepTime = now;
      if (steps > 0) cellsChanged();
    } else {
      lastStepTime = now;
    }

    // Draw only when something changed: a paused, untouched board costs nothing.
    if (dirty) draw();
    if (statsDirty) {
      statsDirty = false;
      options.onStats(life.generation, life.population);
    }

    if (!disposed) frame = requestAnimationFrame(loop);
  };
  frame = requestAnimationFrame(loop);

  return {
    setSpeed: (generationsPerSecond) => {
      speed = generationsPerSecond;
    },
    setGrid: (visible) => {
      grid = visible;
      dirty = true;
    },
    setPaper: (next) => {
      paper = next;
      dirty = true;
    },
    setStamp: (pattern) => {
      stamp = pattern;
      dirty = true;
    },
    step: () => {
      life.step();
      cellsChanged();
    },
    clear: () => {
      life.clear();
      cellsChanged();
    },
    randomize,
    recenter: () => {
      cam.x = 0;
      cam.y = 0;
      cam.size = DEFAULT_CELL_SIZE;
      dirty = true;
      options.onZoom(cam.size);
      settleView();
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(frame);
      window.clearTimeout(wheelTimer);
      stopObservingSize();
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      canvas.removeEventListener("contextmenu", onContextMenu);
      canvas.removeEventListener("wheel", onWheel);
    }
  };
}
