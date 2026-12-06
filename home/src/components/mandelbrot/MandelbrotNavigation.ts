import { watchGestures, type Drag, type Pinch, type Point } from "@/lib/gestures";
import { formatDecimal, parseDecimal, rescale, scaledToFixed } from "./fixed";
import { bitsForZoom } from "./reference";

/** Zoom limits, as log2 of the zoom: from 2^-52 out to about 1e1000 in. The depth limit only bounds compute time. */
export const MIN_ZOOM_LOG2 = -52;
export const MAX_ZOOM_LOG2 = 3322;
/** How long wheel turns, keys and buttons must stop before the view counts as settled. */
const SETTLE_MS = 300;
/** Each glide frame covers this fraction of the remaining distance. */
const GLIDE = 0.15;
const GLIDE_NUMERATOR = 9830n; // GLIDE · 2^16, for fixed-point centres
const STEP_ZOOM_LOG2 = Math.log2(1.2);
const WHEEL_ZOOM_LOG2 = Math.log2(1.15);
/** Shift makes every zoom step this many times bigger. */
const FAST_ZOOM_LOG2 = 3;
/** A double tap (or double-click) zooms in this much about the tap, a two-finger tap out: 2×. Shift makes it 8×. */
const TAP_ZOOM_LOG2 = 1;

export type Direction = "up" | "down" | "left" | "right";

/**
 * Where the explorer looks, as saved: the centre as decimal strings (exact at any depth) and the
 * zoom as log2 (0 shows the whole set).
 */
export interface View {
  centerX: string;
  centerY: string;
  zoomLog2: number;
}

/** The view in the form the renderer uses: the centre in fixed point with `bits` fraction bits. */
export interface FixedView {
  cx: bigint;
  cy: bigint;
  bits: number;
  zoomLog2: number;
}

export const HOME: View = { centerX: "0", centerY: "0", zoomLog2: 0 };

/**
 * The view if it can be shown; otherwise the whole set. A saved view may be hand-edited or from an
 * old version, and its strings have to parse before anything uses them.
 */
export function usable(view: View): View {
  const { centerX, centerY, zoomLog2 } = view;
  const valid =
    typeof centerX === "string" &&
    typeof centerY === "string" &&
    centerX.length < 4000 &&
    centerY.length < 4000 &&
    parseDecimal(centerX, 64) !== null &&
    parseDecimal(centerY, 64) !== null &&
    Number.isFinite(zoomLog2) &&
    zoomLog2 >= MIN_ZOOM_LOG2 &&
    zoomLog2 <= MAX_ZOOM_LOG2;
  return valid ? view : HOME;
}

function abs(n: bigint): bigint {
  return n < 0n ? -n : n;
}

/**
 * Pan and zoom for the explorer: drag and wheel on the canvas, pinch, double tap (or double-click) to zoom in and a
 * two-finger tap to zoom out, plus the step commands the Rail and the keyboard use. Every change but a drag or a pinch,
 * which follow the fingers, glides towards its target; the explorer reads `getCurrentView` each frame it draws.
 *
 * The centre is fixed point whose fraction bits grow with the zoom (never shrinking), so a view
 * at any depth is exact; the zoom is kept as log2, which is also what the glide eases.
 */
export class MandelbrotNavigation {
  private bits = bitsForZoom(0);
  private cx = 0n;
  private cy = 0n;
  private targetX = 0n;
  private targetY = 0n;
  private zoomLog2 = 0;
  private targetZoomLog2 = 0;

  private canvas: HTMLCanvasElement;
  private aspect = 1;
  private animationFrameId: number | null = null;
  private isAnimating = false;
  private stopGestures: (() => void) | null = null;
  private settleTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;

  public onZoomChange?: (zoomLog2: number) => void;
  /**
   * Fires whenever the view on screen has changed (a glide step, a drag, a jump). The owner should
   * treat this as "please redraw": the render loop is pull-based.
   */
  public onRenderRequest?: () => void;
  /** Fires when the view comes to rest: a glide has finished or a drag has ended. */
  public onIdle?: () => void;
  /**
   * Fires with the view the visitor has moved to once they let go: on lifting the last pointer
   * after a drag or pinch, or once wheel turns, taps, keys and buttons pause. Never per frame.
   */
  public onSettle?: (view: View) => void;
  public get animating(): boolean {
    return this.isAnimating;
  }

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.handleWheel = this.handleWheel.bind(this);
    this.animate = this.animate.bind(this);
  }

  /** Keeps enough fraction bits for the deepest zoom in play, rescaling every centre when it grows. */
  private ensureBits() {
    const needed = bitsForZoom(Math.max(this.zoomLog2, this.targetZoomLog2));
    if (needed <= this.bits) return;
    this.cx = rescale(this.cx, this.bits, needed);
    this.cy = rescale(this.cy, this.bits, needed);
    this.targetX = rescale(this.targetX, this.bits, needed);
    this.targetY = rescale(this.targetY, this.bits, needed);
    this.bits = needed;
  }

  private changed() {
    this.onRenderRequest?.();
  }

  private animate() {
    if (!this.isAnimating) {
      this.animationFrameId = null;
      return;
    }
    const zoomGap = this.targetZoomLog2 - this.zoomLog2;
    const dx = this.targetX - this.cx;
    const dy = this.targetY - this.cy;
    // Converged when within about a thousandth of a pixel's worth of the view's width.
    const threshold = scaledToFixed(1, 1 - this.zoomLog2 - 10, this.bits);
    const converged = Math.abs(zoomGap) < 1e-8 && abs(dx) <= threshold && abs(dy) <= threshold;

    if (!converged) {
      this.zoomLog2 += zoomGap * GLIDE;
      this.cx += (dx * GLIDE_NUMERATOR) >> 16n;
      this.cy += (dy * GLIDE_NUMERATOR) >> 16n;
      this.changed();
      this.onZoomChange?.(this.zoomLog2);
      this.animationFrameId = requestAnimationFrame(this.animate);
    } else {
      this.zoomLog2 = this.targetZoomLog2;
      this.cx = this.targetX;
      this.cy = this.targetY;
      this.changed();
      this.onZoomChange?.(this.zoomLog2);
      this.isAnimating = false;
      this.animationFrameId = null;
      this.onIdle?.();
    }
  }

  init() {
    this.canvas.addEventListener("wheel", this.handleWheel, { passive: false });
    // The canvas captures each pressing pointer, so moves and the release reach it even outside the Stage.
    this.stopGestures = watchGestures(this.canvas, {
      drag: (drag) => this.dragBy(drag),
      pinch: (pinch) => this.pinchBy(pinch),
      doubleTap: (tap) => this.zoomAboutPoint(tap.shiftKey ? FAST_ZOOM_LOG2 : TAP_ZOOM_LOG2, tap),
      twoFingerTap: (at) => this.zoomAboutPoint(-TAP_ZOOM_LOG2, at),
      start: () => {
        this.canvas.style.cursor = "grabbing";
      },
      end: () => {
        this.canvas.style.cursor = "crosshair";
        this.settleNow();
        this.onIdle?.();
      }
    });
    this.canvas.style.cursor = "crosshair";
    // Touch drags and pinches move the view instead of scrolling or zooming the page.
    this.canvas.style.touchAction = "none";
    this.changed();
  }

  cleanup() {
    this.disposed = true;
    this.canvas.removeEventListener("wheel", this.handleWheel);
    this.stopGestures?.();
    this.stopGestures = null;
    if (this.animationFrameId !== null) cancelAnimationFrame(this.animationFrameId);
    this.animationFrameId = null;
    this.isAnimating = false;
    if (this.settleTimer !== null) clearTimeout(this.settleTimer);
    this.settleTimer = null;
  }

  /** The canvas's width over its height; the wheel needs it to zoom about the cursor. */
  public setAspect(aspect: number) {
    this.aspect = aspect;
  }

  /** Jumps straight to a view (no glide), e.g. the one saved last visit. */
  public setView(view: View) {
    const { centerX, centerY, zoomLog2 } = usable(view);
    this.zoomLog2 = this.targetZoomLog2 = zoomLog2;
    this.bits = bitsForZoom(zoomLog2);
    this.cx = this.targetX = parseDecimal(centerX, this.bits) ?? 0n;
    this.cy = this.targetY = parseDecimal(centerY, this.bits) ?? 0n;
    this.changed();
    this.onZoomChange?.(this.zoomLog2);
  }

  /** The view on screen right now (mid-glide, this is between where it was and where it's heading). */
  public getCurrentView(): FixedView {
    return { cx: this.cx, cy: this.cy, bits: this.bits, zoomLog2: this.zoomLog2 };
  }

  /** Where the view is heading, in fixed point: the view itself once any glide has finished. */
  public getTargetView(): FixedView {
    return { cx: this.targetX, cy: this.targetY, bits: this.bits, zoomLog2: this.targetZoomLog2 };
  }

  /** Where the view is heading, as saved. */
  public getView(): View {
    return {
      centerX: formatDecimal(this.targetX, this.bits),
      centerY: formatDecimal(this.targetY, this.bits),
      zoomLog2: this.targetZoomLog2
    };
  }

  /** Changes the target zoom by `log2Factor` keeping the complex point at (x, y) in [-1, 1] view units still. */
  private zoomAbout(log2Factor: number, x: number, y: number) {
    const next = Math.min(MAX_ZOOM_LOG2, Math.max(MIN_ZOOM_LOG2, this.targetZoomLog2 + log2Factor));
    if (next === this.targetZoomLog2) return;
    const before = this.targetZoomLog2;
    this.targetZoomLog2 = next;
    this.ensureBits();
    // The point under the cursor is target + (x, y/aspect)·2^(1 − zoom); keep it there.
    const keep = 1 - 2 ** (before - next);
    this.targetX += scaledToFixed(x * keep, 1 - before, this.bits);
    this.targetY += scaledToFixed((y / this.aspect) * keep, 1 - before, this.bits);
    this.startAnimation();
  }

  private handleWheel(event: WheelEvent) {
    event.preventDefault();
    // macOS turns Shift + wheel into sideways scrolling; only then is deltaX a zoom.
    const delta = event.deltaY !== 0 ? event.deltaY : event.shiftKey ? event.deltaX : 0;
    if (delta === 0) return;
    const rect = this.canvas.getBoundingClientRect();
    const step = event.shiftKey ? FAST_ZOOM_LOG2 : WHEEL_ZOOM_LOG2;
    this.zoomAboutPoint(delta > 0 ? -step : step, { x: event.clientX - rect.left, y: event.clientY - rect.top });
  }

  /** A point on the canvas, in CSS pixels from its top left, in [-1, 1] view units with y up. */
  private viewUnits({ x, y }: Point): Point {
    const rect = this.canvas.getBoundingClientRect();
    return { x: (x / (rect.width || 1)) * 2 - 1, y: 1 - (y / (rect.height || 1)) * 2 };
  }

  /** Moves the view under the pointer by (dx, dy) CSS pixels, at once: the view goes where the fingers go. */
  private panNow(dx: number, dy: number) {
    // The view is 2^(2 − zoom) wide across the canvas's CSS width.
    const width = this.canvas.getBoundingClientRect().width || 1;
    this.cx -= scaledToFixed(dx / width, 2 - this.zoomLog2, this.bits);
    this.cy += scaledToFixed(dy / width, 2 - this.zoomLog2, this.bits);
    this.targetX = this.cx;
    this.targetY = this.cy;
  }

  private dragBy({ dx, dy }: Drag) {
    this.panNow(dx, dy);
    this.changed();
  }

  /** Zooms the view on screen (not its target) by `log2Factor` at once, keeping the complex point at view (x, y) still. */
  private zoomNow(log2Factor: number, x: number, y: number) {
    const before = this.zoomLog2;
    const next = Math.min(MAX_ZOOM_LOG2, Math.max(MIN_ZOOM_LOG2, before + log2Factor));
    this.targetZoomLog2 = next;
    this.ensureBits();
    const keep = 1 - 2 ** (before - next);
    this.cx += scaledToFixed(x * keep, 1 - before, this.bits);
    this.cy += scaledToFixed((y / this.aspect) * keep, 1 - before, this.bits);
    this.zoomLog2 = next;
    this.targetX = this.cx;
    this.targetY = this.cy;
  }

  /** Two fingers: the view follows their middle, and zooms with their spread about it. */
  private pinchBy({ dx, dy, scale, x, y }: Pinch) {
    this.panNow(dx, dy);
    const at = this.viewUnits({ x, y });
    if (scale > 0 && scale !== 1) this.zoomNow(Math.log2(scale), at.x, at.y);
    this.changed();
    this.onZoomChange?.(this.zoomLog2);
  }

  /** Glides a zoom of `log2Factor` about the point at (x, y) CSS pixels on the canvas: a double tap, a two-finger tap. */
  private zoomAboutPoint(log2Factor: number, point: Point) {
    const at = this.viewUnits(point);
    this.zoomAbout(log2Factor, at.x, at.y);
  }

  /** Zooms in a step (8× with `fast`, otherwise 1.2×) about the centre. */
  public zoomIn(fast = false) {
    this.zoomAbout(fast ? FAST_ZOOM_LOG2 : STEP_ZOOM_LOG2, 0, 0);
  }

  public zoomOut(fast = false) {
    this.zoomAbout(-(fast ? FAST_ZOOM_LOG2 : STEP_ZOOM_LOG2), 0, 0);
  }

  public move(direction: Direction) {
    // Half the view's half-width: 2^(−1 − zoom).
    const amount = scaledToFixed(1, -1 - this.zoomLog2, this.bits);
    switch (direction) {
      case "up":
        this.targetY = this.cy + amount;
        break;
      case "down":
        this.targetY = this.cy - amount;
        break;
      case "left":
        this.targetX = this.cx - amount;
        break;
      case "right":
        this.targetX = this.cx + amount;
        break;
    }
    this.startAnimation();
  }

  /** Glides back to the whole set. */
  public reset() {
    this.targetZoomLog2 = HOME.zoomLog2;
    this.targetX = 0n;
    this.targetY = 0n;
    this.startAnimation();
  }

  /** Every glide starts from the visitor's input, so each one also (re)starts the settle wait. */
  private startAnimation() {
    if (this.disposed) return;
    this.scheduleSettle();
    if (!this.isAnimating) {
      this.isAnimating = true;
      this.animationFrameId = requestAnimationFrame(this.animate);
    }
  }

  private scheduleSettle() {
    if (this.settleTimer !== null) clearTimeout(this.settleTimer);
    this.settleTimer = setTimeout(() => this.settleNow(), SETTLE_MS);
  }

  private settleNow() {
    if (this.settleTimer !== null) clearTimeout(this.settleTimer);
    this.settleTimer = null;
    this.onSettle?.(this.getView());
  }
}
