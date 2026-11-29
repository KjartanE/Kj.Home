import * as THREE from "three";
import { observeSize } from "@/lib/observe-size";
import type { Paper } from "@/lib/paper";
import { Scene } from "@/lib/three/scene";
import { PolarGrid } from "./PolarGrid";
import { SceneSteps } from "./SceneSteps";
import { GeometrySteps } from "./steps";

/** World units that always fit on the Stage: the polar grid and its figures, with room around them. */
const VIEW_SIZE = 37.5;
/** Longest frame fed to the drawing, so a stall or a hidden browser tab doesn't skip it to the end. */
const MAX_FRAME_SECONDS = 0.1;
/** A swipe covers at least this many CSS pixels sideways, at this many pixels per millisecond or faster. */
const SWIPE_DISTANCE = 50;
const SWIPE_SPEED = 0.3;

interface ConstructionOptions {
  /** On, the construction is drawn over the Paper's ruling; off, on the plain Paper. */
  grid: boolean;
  /** The Paper it is drawn on: the polar grid in its ink, and its plain paper with the grid off. */
  paper: Paper;
  /** Read every frame: while it returns true, nothing draws itself in. */
  isPaused: () => boolean;
  /** A sideways swipe on the canvas: 1 for the next step (swiped left), -1 for the previous one. */
  onSwipe: (direction: 1 | -1) => void;
}

/**
 * The Geometry Sketch's drawing: a polar grid in faint ink seen from above, with the figures of one step at a
 * time drawn in over it, on the Paper. Lives in `container` until `dispose`.
 */
export class Construction {
  private readonly scene: Scene;
  private readonly grid: PolarGrid;
  private readonly steps: SceneSteps;
  private readonly isPaused: () => boolean;
  private readonly cleanups: (() => void)[] = [];
  private gridVisible: boolean;
  private paper: Paper;
  private frame = 0;
  private lastTime: number | null = null;
  private sized = false;
  private needsRender = false;
  private disposed = false;

  /** Throws when the browser can't create a WebGL context. */
  constructor(container: HTMLElement, { grid, paper, isPaused, onSwipe }: ConstructionOptions) {
    this.isPaused = isPaused;
    this.gridVisible = grid;
    this.paper = paper;
    // A clear canvas, so the Paper's ruling shows through wherever nothing is drawn.
    this.scene = new Scene(container, { viewSize: VIEW_SIZE, background: null });
    this.paint();

    // Look straight down at the X-Z plane, with -z up the screen
    const camera = this.scene.camera;
    camera.position.set(0, 20, 0);
    camera.up.set(0, 0, -1);
    camera.lookAt(0, 0, 0);

    this.grid = new PolarGrid(this.scene.scene, paper.ink, 10, 4, 6, 1);
    this.steps = new SceneSteps(this.scene.scene, GeometrySteps);

    this.cleanups.push(
      observeSize(container, (width, height) => {
        this.scene.resize(width, height);
        this.sized = true;
        // Resizing clears the canvas: draw again before it is painted
        this.scene.render();
      }),
      listenForSwipes(this.scene.renderer.domElement, onSwipe)
    );

    this.frame = requestAnimationFrame(this.tick);
  }

  /**
   * Shows step `index`. The first step shown is already drawn, so the Sketch opens still; after that, a step's
   * figures draw themselves in, or appear whole while paused.
   */
  show(index: number): void {
    const current = this.steps.getCurrentStepIndex();
    if (index === current) return;
    const geometry = this.steps.goToStep(index);
    if (geometry && (current === -1 || this.isPaused())) geometry.finish();
    this.needsRender = true;
  }

  /** Shows the Paper's ruling behind the construction, or the plain Paper. */
  setGrid(visible: boolean): void {
    this.gridVisible = visible;
    this.paint();
  }

  /** Redraws everything on `paper`: the polar grid in its ink. The red pencil reads on either Paper. */
  setPaper(paper: Paper): void {
    this.paper = paper;
    this.grid.setInk(paper.ink);
    this.paint();
  }

  /** Off the grid, the plain Paper covers the ruling. */
  private paint(): void {
    this.scene.scene.background = this.gridVisible ? null : new THREE.Color(this.paper.paper);
    this.needsRender = true;
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.cleanups.forEach((cleanup) => cleanup());
    this.steps.clear();
    this.grid.dispose();
    this.scene.dispose();
  }

  private tick = (time: number) => {
    if (this.disposed) return;
    this.frame = requestAnimationFrame(this.tick);

    const seconds = this.lastTime === null ? 0 : Math.min((time - this.lastTime) / 1000, MAX_FRAME_SECONDS);
    this.lastTime = time;
    if (!this.isPaused() && this.steps.update(seconds)) this.needsRender = true;

    if (this.needsRender && this.sized) {
      this.needsRender = false;
      this.scene.render();
    }
  };
}

/** Calls `onSwipe` for a quick one-finger swipe sideways across `element`. Returns the unsubscribe function. */
function listenForSwipes(element: HTMLElement, onSwipe: (direction: 1 | -1) => void): () => void {
  let start: { x: number; y: number; time: number } | null = null;

  const onTouchStart = (event: TouchEvent) => {
    const touch = event.touches.length === 1 ? event.touches[0] : null;
    start = touch ? { x: touch.clientX, y: touch.clientY, time: event.timeStamp } : null;
  };
  const onTouchEnd = (event: TouchEvent) => {
    const touch = event.changedTouches[0];
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    const speed = Math.hypot(dx, dy) / Math.max(event.timeStamp - start.time, 1);
    start = null;
    if (Math.abs(dx) > SWIPE_DISTANCE && Math.abs(dx) > Math.abs(dy) && speed > SWIPE_SPEED) {
      onSwipe(dx < 0 ? 1 : -1);
    }
  };
  const onTouchCancel = () => {
    start = null;
  };

  element.addEventListener("touchstart", onTouchStart, { passive: true });
  element.addEventListener("touchend", onTouchEnd);
  element.addEventListener("touchcancel", onTouchCancel);
  return () => {
    element.removeEventListener("touchstart", onTouchStart);
    element.removeEventListener("touchend", onTouchEnd);
    element.removeEventListener("touchcancel", onTouchCancel);
  };
}
