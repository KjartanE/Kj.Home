import { observeSize } from "@/lib/observe-size";
import { Life, type Pattern, unpackKey } from "./engine";

export const MIN_CELL_SIZE = 1; // px per cell
export const MAX_CELL_SIZE = 60;
export const DEFAULT_CELL_SIZE = 14;

const DRAG_THRESHOLD = 3; // px before a press becomes a drag
const GRID_LINE_THRESHOLD = 7; // grid lines show from this cell size up
const MAX_STEPS_PER_FRAME = 5;
const WHEEL_IDLE_MS = 300;
const RANDOM_DENSITY = 0.3;
/** A random fill covers the view, but reaches at most this many cells from its centre so stepping stays quick. */
const RANDOM_REACH = 80;

// The board's own look: a dark field with green cells.
const COLOR_BG = "#0b0f0b";
const COLOR_GRID = "#1f241f";
const COLOR_GRID_MAJOR = "#2a332a";
const COLOR_CELL = "#22c55e";
const COLOR_GHOST = "rgba(34, 197, 94, 0.35)";
const COLOR_ORIGIN = "#3a4a3a";

/** The part of the endless board in view: the cell coordinates at its centre, and the pixels per cell. */
export interface LifeView {
  x: number;
  y: number;
  cellSize: number;
}

export interface BoardOptions {
  canvas: HTMLCanvasElement;
  /** The element the canvas fills; its size sets the canvas's. */
  container: HTMLElement;
  view: LifeView;
  /** Generations per second while running. */
  speed: number;
  grid: boolean;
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

const round3 = (value: number) => Math.round(value * 1000) / 1000;

/**
 * Conway's Game of Life on a 2D canvas: pan, zoom, draw and stamp patterns with the pointer.
 * Starts with a random fill of the view. Returns null if the canvas has no 2D context.
 */
export function createBoard(options: BoardOptions): Board | null {
  const { canvas, container } = options;
  const context = canvas.getContext("2d");
  if (!context) return null;
  const ctx: CanvasRenderingContext2D = context;

  const life = new Life();
  const cam = { x: options.view.x, y: options.view.y, ppc: options.view.cellSize };
  let speed = options.speed;
  let grid = options.grid;
  let stamp: Pattern | null = null;
  /** The cell under the pointer, for the stamp's ghost preview. */
  let cursor: Cell | null = null;
  // Logical (CSS) size
  let cssW = 1;
  let cssH = 1;
  /** Something on the board changed since it was last drawn. */
  let dirty = true;
  /** The cells changed since the stats were last reported. */
  let statsDirty = true;

  const cellsChanged = () => {
    dirty = true;
    statsDirty = true;
  };

  /* ---------- Drawing ---------- */

  const draw = () => {
    dirty = false;
    const W = cssW;
    const H = cssH;
    const ppc = cam.ppc;
    const gridLines = grid && ppc >= GRID_LINE_THRESHOLD;

    // Background
    ctx.fillStyle = COLOR_BG;
    ctx.fillRect(0, 0, W, H);

    // Visible grid range (with 1-cell padding)
    const xMin = Math.floor(-W / 2 / ppc + cam.x) - 1;
    const xMax = Math.ceil(W / 2 / ppc + cam.x) + 1;
    const yMin = Math.floor(-H / 2 / ppc + cam.y) - 1;
    const yMax = Math.ceil(H / 2 / ppc + cam.y) + 1;

    // Grid lines
    if (gridLines) {
      ctx.lineWidth = 1;
      ctx.strokeStyle = COLOR_GRID;
      ctx.beginPath();
      for (let x = xMin; x <= xMax; x++) {
        if (x % 10 === 0) continue;
        const sx = Math.round((x - cam.x) * ppc + W / 2) + 0.5;
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, H);
      }
      for (let y = yMin; y <= yMax; y++) {
        if (y % 10 === 0) continue;
        const sy = Math.round((y - cam.y) * ppc + H / 2) + 0.5;
        ctx.moveTo(0, sy);
        ctx.lineTo(W, sy);
      }
      ctx.stroke();

      // Major lines every 10 cells
      ctx.strokeStyle = COLOR_GRID_MAJOR;
      ctx.beginPath();
      for (let x = xMin; x <= xMax; x++) {
        if (x % 10 !== 0) continue;
        const sx = Math.round((x - cam.x) * ppc + W / 2) + 0.5;
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, H);
      }
      for (let y = yMin; y <= yMax; y++) {
        if (y % 10 !== 0) continue;
        const sy = Math.round((y - cam.y) * ppc + H / 2) + 0.5;
        ctx.moveTo(0, sy);
        ctx.lineTo(W, sy);
      }
      ctx.stroke();
    }

    // Origin marker (tiny cross) when visible
    const originSx = (0 - cam.x) * ppc + W / 2;
    const originSy = (0 - cam.y) * ppc + H / 2;
    if (originSx >= 0 && originSx <= W && originSy >= 0 && originSy <= H) {
      ctx.strokeStyle = COLOR_ORIGIN;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(originSx - 6, originSy + 0.5);
      ctx.lineTo(originSx + 6, originSy + 0.5);
      ctx.moveTo(originSx + 0.5, originSy - 6);
      ctx.lineTo(originSx + 0.5, originSy + 6);
      ctx.stroke();
    }

    // Live cells
    ctx.fillStyle = COLOR_CELL;
    const size = Math.ceil(Math.max(1, ppc - (gridLines ? 1 : 0)));
    for (const key of life.alive) {
      const [x, y] = unpackKey(key);
      if (x < xMin || x > xMax || y < yMin || y > yMax) continue;
      const sx = (x - cam.x) * ppc + W / 2;
      const sy = (y - cam.y) * ppc + H / 2;
      ctx.fillRect(Math.floor(sx), Math.floor(sy), size, size);
    }

    // Ghost preview of the stamp
    if (stamp && cursor) {
      ctx.fillStyle = COLOR_GHOST;
      const ax = cursor.x - Math.floor(stamp.width / 2);
      const ay = cursor.y - Math.floor(stamp.height / 2);
      for (const [dx, dy] of stamp.cells) {
        const sx = (ax + dx - cam.x) * ppc + W / 2;
        const sy = (ay + dy - cam.y) * ppc + H / 2;
        ctx.fillRect(Math.floor(sx), Math.floor(sy), size, size);
      }
    }
  };

  /* ---------- Size ---------- */

  const setSize = (width: number, height: number) => {
    cssW = width;
    cssH = height;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  /* ---------- Board edits ---------- */

  const randomize = () => {
    const halfW = Math.min(RANDOM_REACH, Math.ceil(cssW / 2 / cam.ppc));
    const halfH = Math.min(RANDOM_REACH, Math.ceil(cssH / 2 / cam.ppc));
    const cx = Math.floor(cam.x);
    const cy = Math.floor(cam.y);
    life.randomize(cx - halfW, cy - halfH, cx + halfW, cy + halfH, RANDOM_DENSITY);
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

  const settleView = () => options.onViewSettle({ x: round3(cam.x), y: round3(cam.y), cellSize: round3(cam.ppc) });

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
  let wheelTimer = 0;

  const toCanvas = (event: MouseEvent) => {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const cellAt = (sx: number, sy: number): Cell => ({
    x: Math.floor((sx - cssW / 2) / cam.ppc + cam.x),
    y: Math.floor((sy - cssH / 2) / cam.ppc + cam.y)
  });

  const onPointerDown = (event: PointerEvent) => {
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
      dragMode = event.shiftKey ? "erase" : "pan";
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

  const onPointerMove = (event: PointerEvent) => {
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
        dragMode = "pan";
      }
    }

    if (dragMode === "pan") {
      cam.x -= (point.x - lastX) / cam.ppc;
      cam.y -= (point.y - lastY) / cam.ppc;
      dirty = true;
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
    lastPaintCell = null;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  };

  const onPointerLeave = () => {
    cursor = null;
    if (stamp) dirty = true;
  };

  const onContextMenu = (event: MouseEvent) => event.preventDefault();

  const onWheel = (event: WheelEvent) => {
    event.preventDefault();
    const { x: mx, y: my } = toCanvas(event);

    // Grid point under cursor before zoom
    const gxBefore = (mx - cssW / 2) / cam.ppc + cam.x;
    const gyBefore = (my - cssH / 2) / cam.ppc + cam.y;

    const factor = Math.exp(-event.deltaY * 0.0015);
    const ppc = Math.min(MAX_CELL_SIZE, Math.max(MIN_CELL_SIZE, cam.ppc * factor));

    // Keep cursor's grid point fixed after zoom
    cam.x = gxBefore - (mx - cssW / 2) / ppc;
    cam.y = gyBefore - (my - cssH / 2) / ppc;
    cam.ppc = ppc;
    dirty = true;
    options.onZoom(ppc);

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
      cam.ppc = DEFAULT_CELL_SIZE;
      dirty = true;
      options.onZoom(cam.ppc);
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
