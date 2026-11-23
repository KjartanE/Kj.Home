import * as THREE from "three";
import { type DD, ddAdd, ddSub, ddMulFloat, ddFrom, ddToQS, toDS, findNearbyMinibrot, MAX_ITER } from "./computeOrbit";

export { MAX_ITER };
export const ITER_SCALE = 2000;
export const ITER_FLOOR = 512;

const MIN_ZOOM = Number.EPSILON;
const MAX_ZOOM = 1e28;
/** How long wheel turns, keys and buttons must stop before the view counts as settled. */
const SETTLE_MS = 300;

export type Direction = "up" | "down" | "left" | "right";

/** Where the explorer looks: the centre as double-doubles and the zoom (1 shows the whole set). */
export interface View {
  centerX: DD;
  centerY: DD;
  zoom: number;
}

const HOME: View = { centerX: [0, 0], centerY: [0, 0], zoom: 1 };

function isDD(value: unknown): value is DD {
  return Array.isArray(value) && value.length === 2 && value.every((part) => Number.isFinite(part));
}

/** The view if it can be shown; otherwise the whole set (a saved view may be from an old version or hand-edited). */
function usable(view: View): View {
  const { centerX, centerY, zoom } = view;
  const valid = isDD(centerX) && isDD(centerY) && Number.isFinite(zoom) && zoom >= MIN_ZOOM && zoom <= MAX_ZOOM;
  return valid ? view : HOME;
}

/** Iteration budget for a given zoom level. */
export function iterationBudget(zoom: number): number {
  const log2Zoom = Math.log2(Math.max(zoom, 1));
  return Math.min(MAX_ITER, Math.max(ITER_FLOOR, Math.ceil(ITER_SCALE * log2Zoom + ITER_FLOOR)));
}

/**
 * Pan and zoom for the explorer: drag and wheel on the canvas, plus the step commands the Rail
 * and the keyboard use. Every change glides towards its target and writes the shader's view uniforms.
 */
export class MandelbrotNavigation {
  private currentZoom: number;
  private targetZoom: number;
  private centerX: DD;
  private centerY: DD;
  private targetCenterX: DD;
  private targetCenterY: DD;

  private material: THREE.ShaderMaterial;
  private canvas: HTMLCanvasElement;
  private aspect: number;
  private animationFrameId: number | null;
  private isAnimating: boolean;
  private dragPointerId: number | null;
  private dragMoved: boolean;
  private lastPointerPos: { x: number; y: number };
  private settleTimer: ReturnType<typeof setTimeout> | null;
  private disposed: boolean;

  private orbitCenterX: DD;
  private orbitCenterY: DD;
  private orbitZoom: number;
  private orbitIter: number;

  public onZoomChange?: (zoom: number) => void;
  public onOrbitUpdate?: (cx: DD, cy: DD, targetIter: number) => void;
  /**
   * Fires whenever state that the shader depends on has changed (uniform
   * update, smooth-zoom step, pan drag). The owner should treat this as
   * "please redraw" — the render loop is pull-based.
   */
  public onRenderRequest?: () => void;
  /**
   * Fires with the view the visitor has moved to once they let go: on pointer release after a
   * drag, or once wheel turns, keys and buttons pause. Never per frame.
   */
  public onSettle?: (view: View) => void;
  public get animating(): boolean {
    return this.isAnimating;
  }

  constructor(material: THREE.ShaderMaterial, canvas: HTMLCanvasElement) {
    this.currentZoom = 1.0;
    this.targetZoom = 1.0;
    this.centerX = ddFrom(0);
    this.centerY = ddFrom(0);
    this.targetCenterX = ddFrom(0);
    this.targetCenterY = ddFrom(0);
    this.orbitCenterX = ddFrom(0);
    this.orbitCenterY = ddFrom(0);
    this.orbitZoom = 1.0;
    this.orbitIter = ITER_FLOOR;
    this.material = material;
    this.canvas = canvas;
    this.aspect = 1;
    this.animationFrameId = null;
    this.isAnimating = false;
    this.dragPointerId = null;
    this.dragMoved = false;
    this.lastPointerPos = { x: 0, y: 0 };
    this.settleTimer = null;
    this.disposed = false;

    this.handleWheel = this.handleWheel.bind(this);
    this.handlePointerDown = this.handlePointerDown.bind(this);
    this.handlePointerMove = this.handlePointerMove.bind(this);
    this.handlePointerEnd = this.handlePointerEnd.bind(this);
    this.animate = this.animate.bind(this);
  }

  private updateUniforms() {
    const cxQS = ddToQS(this.centerX);
    const cyQS = ddToQS(this.centerY);
    this.material.uniforms.center0.value.set(cxQS[0], cyQS[0]);
    this.material.uniforms.center1.value.set(cxQS[1], cyQS[1]);
    this.material.uniforms.center2.value.set(cxQS[2], cyQS[2]);
    this.material.uniforms.center3.value.set(cxQS[3], cyQS[3]);

    const scale = 2.0 / this.currentZoom;
    const [sHi, sLo] = toDS(scale);
    this.material.uniforms.scaleHi.value = sHi;
    this.material.uniforms.scaleLo.value = sLo;
    this.material.uniforms.zoom.value = this.currentZoom;

    // Every uniform mutation needs a frame — pan drags, smooth-zoom steps,
    // keyboard moves, resets all flow through here.
    this.onRenderRequest?.();
  }

  private isOrbitStale(): boolean {
    const pixelSize = 2.0 / this.currentZoom;
    const dx = Math.abs(this.centerX[0] - this.orbitCenterX[0]) + Math.abs(this.centerX[1] - this.orbitCenterX[1]);
    const dy = Math.abs(this.centerY[0] - this.orbitCenterY[0]) + Math.abs(this.centerY[1] - this.orbitCenterY[1]);
    const zoomRatio = Math.max(this.currentZoom / this.orbitZoom, this.orbitZoom / this.currentZoom);
    // Also recompute when the needed iteration budget outgrew the cached orbit
    // by a noticeable margin — otherwise deep zoom starves on a short orbit.
    const neededIter = iterationBudget(this.currentZoom);
    const iterGrew = neededIter > this.orbitIter * 1.25;
    return dx > pixelSize * 200 || dy > pixelSize * 200 || zoomRatio > 4.0 || iterGrew;
  }

  public triggerOrbitUpdate() {
    const targetIter = iterationBudget(this.currentZoom);

    // Try to snap the orbit centre to a nearby minibrot. This never moves
    // the view, only the perturbation reference — so the user's vantage
    // stays put while the orbit gets a non-escaping anchor and BLA picks
    // up larger validity radii. If no suitable minibrot is found (shallow
    // zoom, orbit escapes, Newton diverges) the seek returns null and we
    // fall back to the view centre. Costs only a few DD iterations more
    // than the orbit itself.
    const seek = findNearbyMinibrot(this.centerX, this.centerY, this.currentZoom, targetIter);
    if (seek !== null) {
      this.orbitCenterX = seek.cx;
      this.orbitCenterY = seek.cy;
    } else {
      this.orbitCenterX = [...this.centerX];
      this.orbitCenterY = [...this.centerY];
    }
    this.orbitZoom = this.currentZoom;
    this.orbitIter = targetIter;
    this.onOrbitUpdate?.(this.orbitCenterX, this.orbitCenterY, this.orbitIter);
  }

  private animate() {
    if (!this.isAnimating) {
      this.animationFrameId = null;
      return;
    }

    const factor = 0.15;
    const logCurrent = Math.log(this.currentZoom);
    const logTarget = Math.log(this.targetZoom);
    const logDiff = logTarget - logCurrent;

    const dCX = ddSub(this.targetCenterX, this.centerX);
    const dCY = ddSub(this.targetCenterY, this.centerY);

    // Converge when within ~0.1 pixel of target
    const pixelThreshold = 2.0 / (this.currentZoom * 1000);
    const converged =
      Math.abs(logDiff) < 1e-8 &&
      Math.abs(dCX[0]) + Math.abs(dCX[1]) < pixelThreshold &&
      Math.abs(dCY[0]) + Math.abs(dCY[1]) < pixelThreshold;

    if (!converged) {
      this.currentZoom = Math.exp(logCurrent + logDiff * factor);
      this.centerX = ddAdd(this.centerX, ddMulFloat(dCX, factor));
      this.centerY = ddAdd(this.centerY, ddMulFloat(dCY, factor));
      this.updateUniforms();
      this.onZoomChange?.(this.currentZoom);
      this.animationFrameId = requestAnimationFrame(this.animate);
    } else {
      this.currentZoom = this.targetZoom;
      this.centerX = [...this.targetCenterX];
      this.centerY = [...this.targetCenterY];
      this.updateUniforms();
      this.onZoomChange?.(this.currentZoom);
      this.isAnimating = false;
      this.animationFrameId = null;
      // Only recompute orbit after animation settles to avoid mid-zoom pops
      if (this.isOrbitStale()) {
        this.triggerOrbitUpdate();
      }
    }
  }

  init() {
    this.canvas.addEventListener("wheel", this.handleWheel, { passive: false });
    this.canvas.addEventListener("pointerdown", this.handlePointerDown);
    // The canvas captures the dragging pointer, so moves and the release reach it even outside the Stage.
    this.canvas.addEventListener("pointermove", this.handlePointerMove);
    this.canvas.addEventListener("pointerup", this.handlePointerEnd);
    this.canvas.addEventListener("pointercancel", this.handlePointerEnd);
    this.canvas.addEventListener("lostpointercapture", this.handlePointerEnd);
    this.canvas.style.cursor = "crosshair";
    // Touch drags pan the view instead of scrolling or zooming the page.
    this.canvas.style.touchAction = "none";
    this.updateUniforms();
  }

  cleanup() {
    this.disposed = true;
    this.canvas.removeEventListener("wheel", this.handleWheel);
    this.canvas.removeEventListener("pointerdown", this.handlePointerDown);
    this.canvas.removeEventListener("pointermove", this.handlePointerMove);
    this.canvas.removeEventListener("pointerup", this.handlePointerEnd);
    this.canvas.removeEventListener("pointercancel", this.handlePointerEnd);
    this.canvas.removeEventListener("lostpointercapture", this.handlePointerEnd);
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
    const { centerX, centerY, zoom } = usable(view);
    this.currentZoom = this.targetZoom = zoom;
    this.centerX = [...centerX];
    this.centerY = [...centerY];
    this.targetCenterX = [...centerX];
    this.targetCenterY = [...centerY];
    this.updateUniforms();
    this.onZoomChange?.(this.currentZoom);
  }

  /** Where the view is heading: the view itself once any glide has finished. */
  public getView(): View {
    return { centerX: [...this.targetCenterX], centerY: [...this.targetCenterY], zoom: this.targetZoom };
  }

  private handleWheel(event: WheelEvent) {
    event.preventDefault();
    if (event.deltaY === 0) return;

    const rect = this.canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    const baseZoom = this.targetZoom;

    // Cursor position in Mandelbrot space using DD center
    const mandelbrotX = ddAdd(this.targetCenterX, ddFrom((x * 2.0) / baseZoom));
    const mandelbrotY = ddAdd(this.targetCenterY, ddFrom((y * 2.0) / this.aspect / baseZoom));

    const zoomFactor = event.deltaY > 0 ? 1.0 / 1.15 : 1.15;
    const newZoom = baseZoom * zoomFactor;

    if (newZoom >= MIN_ZOOM && newZoom <= MAX_ZOOM) {
      this.targetZoom = newZoom;
      this.targetCenterX = ddSub(mandelbrotX, ddFrom((x * 2.0) / newZoom));
      this.targetCenterY = ddSub(mandelbrotY, ddFrom((y * 2.0) / this.aspect / newZoom));
      this.startAnimation();
    }
  }

  private handlePointerDown(event: PointerEvent) {
    if (event.button !== 0 || this.dragPointerId !== null) return;
    this.dragPointerId = event.pointerId;
    this.dragMoved = false;
    this.lastPointerPos = { x: event.clientX, y: event.clientY };
    this.canvas.setPointerCapture(event.pointerId);
    this.canvas.style.cursor = "grabbing";
  }

  private handlePointerMove(event: PointerEvent) {
    if (event.pointerId !== this.dragPointerId) return;

    const dx = event.clientX - this.lastPointerPos.x;
    const dy = event.clientY - this.lastPointerPos.y;
    if (dx === 0 && dy === 0) return;
    this.lastPointerPos = { x: event.clientX, y: event.clientY };
    this.dragMoved = true;

    const scale = 4.0 / (this.currentZoom * this.canvas.clientWidth);
    this.centerX = ddSub(this.centerX, ddFrom(dx * scale));
    this.centerY = ddAdd(this.centerY, ddFrom(dy * scale));
    this.targetCenterX = [...this.centerX];
    this.targetCenterY = [...this.centerY];
    this.updateUniforms();
  }

  /** Release, cancel, or capture lost: whichever comes first ends the drag. */
  private handlePointerEnd(event: PointerEvent) {
    if (event.pointerId !== this.dragPointerId) return;
    this.dragPointerId = null;
    this.canvas.style.cursor = "crosshair";
    if (this.dragMoved) this.settleNow();
    if (this.isOrbitStale()) {
      this.triggerOrbitUpdate();
    }
  }

  public zoomIn() {
    this.targetZoom = Math.min(this.targetZoom * 1.2, MAX_ZOOM);
    this.startAnimation();
  }
  public zoomOut() {
    this.targetZoom = Math.max(this.targetZoom / 1.2, MIN_ZOOM);
    this.startAnimation();
  }

  public move(direction: Direction) {
    const amt = 0.5 / this.currentZoom;
    switch (direction) {
      case "up":
        this.targetCenterY = ddAdd(this.centerY, ddFrom(amt));
        break;
      case "down":
        this.targetCenterY = ddSub(this.centerY, ddFrom(amt));
        break;
      case "left":
        this.targetCenterX = ddSub(this.centerX, ddFrom(amt));
        break;
      case "right":
        this.targetCenterX = ddAdd(this.centerX, ddFrom(amt));
        break;
    }
    this.startAnimation();
  }

  /** Glides back to the whole set. */
  public reset() {
    this.targetZoom = HOME.zoom;
    this.targetCenterX = [...HOME.centerX];
    this.targetCenterY = [...HOME.centerY];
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
