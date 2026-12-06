import { NO_WEBGL2 } from "@/components/shell/contract";
import { watchGestures, type Drag, type Pinch } from "@/lib/gestures";
import { bufferSize, observeBox } from "@/lib/observe-size";
import { Camera3D } from "./lib/camera";
import { GpuLattice } from "./lib/gpu/gpu-lattice";
import { LatticeOccluder } from "./lib/lattice-occluder";
import { effectiveBeam, orderedFades, uniformsFor, type LatticeStyle } from "./lib/lattice-params";
import { deviceLook, screenAngle, turnBetween, type Look } from "./lib/motion";
import { Occluder } from "./lib/occluder";
import { Projection } from "./lib/projection";
import { RenderPool, type Chunk, type Quality, type RenderJob } from "./lib/render-pool";
import { Renderer, type PathPoint, type Polyline } from "./lib/renderer";
import { SCENES, type Scene, type SceneName, type SceneParams } from "./lib/scenes";
import { toSvg, type Band } from "./lib/svg";
import type { Occludes, Segment } from "./lib/types";
import { enumerate, type Lod } from "./lib/vector-lattice";

/** Everything the drawing depends on: the scene and its settings, the lens, and the pen. */
export interface EscherLook {
  scene: SceneName;
  params: SceneParams;
  solid: boolean;
  curvature: number;
  fov: number;
  /** The pen's width on screen, CSS px. */
  lineWidth: number;
  /** The vanishing fade: the projected bay pitch, in px, where the endless lattice's ink fades out and is full. */
  fadeLo: number;
  fadeHi: number;
  /** `#rrggbb`. */
  ink: string;
  paper: string;
}

/** The camera's pose: where it stands, and its yaw and pitch in radians. */
export interface Pose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
}

/** What the Rail reads out about the drawing. */
export interface EscherStats {
  mode: string;
  k: number;
  gpu: boolean;
  paths: number;
  ms: number;
  preview: boolean;
}

export interface EscherCallbacks {
  onStats: (stats: EscherStats) => void;
  /** The visitor moved the camera: once a look, a gesture or a flight ends, or the phone stops steering. */
  onPose: (pose: Pose) => void;
  /** The wheel changed the field of view. */
  onFov: (fov: number) => void;
  /** Something can't be drawn here, or null once it can again. */
  onFailure: (message: string | null) => void;
}

/** Keys that fly the camera: right, up and forward for each. */
const FLY: Record<string, [number, number, number]> = {
  KeyW: [0, 0, 1],
  KeyS: [0, 0, -1],
  KeyD: [1, 0, 0],
  KeyA: [-1, 0, 0],
  KeyE: [0, 1, 0],
  KeyQ: [0, -1, 0]
};

/** World units a second: the source's four a frame at 60, four times as fast with shift. */
const FLY_SPEED = 240;
/** Radians of look per pixel of drag. */
const LOOK = 0.0035;
/** World units flown per e-fold of a pinch's spread: spreading two fingers twice as far flies about two bays. */
const PINCH_FLY = 300;
/** How deep a two-finger slide's grip is: the scene this far ahead keeps under the fingers. */
const SLIDE_DEPTH = 120;
/** Turns of the phone smaller than this, in radians (about a tenth of a degree), leave the view where it is. */
const MOTION_STILL = 0.002;
/** Degrees of field of view per unit of wheel. */
const WHEEL_FOV = 0.05;
export const FOV = { min: 40, max: 170 };
/** Quiet this long after a change, a preview is drawn again at full quality. */
const REFINE_MS = 160;

/** The vector export's pen rules: below these, box edges merge into hairlines and corridor frames thin out. */
const BOX_PX = 0.6;
const RING_PX = 0.6;
const FRAME_PX = 1.2;
const STROKE_MIN_PX = 1.2;

function rgb(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

/** The scene the GPU draws: the endless cubic lattice. */
export function drawsEndless(scene: SceneName): boolean {
  return scene === "Cubic Lattice";
}

/**
 * MC Escher's lab, drawn on the Stage as the pen plotter sketch drew it (`MC_Escher/main.js`): the endless lattice in
 * a WebGL2 shader, the finite scenes as polylines built by a pool of workers (a quick preview while things move, then
 * full quality once they rest), hidden lines removed where asked. Drag to look, keys to fly, the wheel for the field
 * of view; on a phone, pinch to fly and slide with two fingers, and in fullscreen the phone's motion can steer the view
 * (`setMotion`). Lives in `container` until `dispose`.
 */
export class EscherView {
  private readonly container: HTMLElement;
  private readonly callbacks: EscherCallbacks;
  private readonly cpuCanvas: HTMLCanvasElement;
  private readonly gpuCanvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private readonly gpu: GpuLattice | null;
  private readonly pool: RenderPool;
  private readonly renderer = new Renderer();
  private readonly projection = new Projection(1, 1);
  private readonly camera = new Camera3D();
  private readonly stopObserving: () => void;

  private look: EscherLook | null = null;
  private scene: Scene = { segments: [], quads: [] };
  private occluder: Occluder | null = null;
  private sceneVersion = 0;
  private frame = { width: 1, height: 1, deviceWidth: 1, deviceHeight: 1, ratio: 1 };
  private chunks: Chunk[] = [];
  private seq = 0;
  private adoptedSeq = 0;
  private dirty = false;
  private needsRefine = false;
  private lastInput = 0;
  private request = 0;
  private lastTick: number | null = null;
  private readonly held = new Set<string>();
  private fast = false;
  private flew = false;
  private readonly stopGestures: () => void;
  /**
   * The phone steering the view, while it does: the yaw added to the phone's (the camera's own where it began, plus
   * drags since), and the phone's look last applied.
   */
  private motion: { yawOffset: number | null; last: Look | null } | null = null;
  private disposed = false;

  constructor(container: HTMLElement, callbacks: EscherCallbacks, makeWorker: () => Worker) {
    this.container = container;
    this.callbacks = callbacks;
    this.cpuCanvas = this.canvas();
    this.gpuCanvas = this.canvas();
    const context = this.cpuCanvas.getContext("2d");
    if (!context) throw new Error("no 2d context");
    this.context = context;
    let gpu: GpuLattice | null = null;
    try {
      gpu = new GpuLattice(this.gpuCanvas);
      gpu.onRestored = () => this.invalidate();
    } catch {
      gpu = null;
    }
    this.gpu = gpu;
    this.pool = new RenderPool(makeWorker, (job, chunks, ms) => {
      if (this.disposed) return;
      // A worker died: finish this one here, and from now on.
      if (!chunks) this.renderSync(job);
      else this.adopt(job, chunks, ms);
    });

    this.stopObserving = observeBox(container, (box) => {
      const device = bufferSize(box);
      this.frame = {
        width: box.width,
        height: box.height,
        deviceWidth: device.width,
        deviceHeight: device.height,
        ratio: device.width / box.width
      };
      this.cpuCanvas.width = device.width;
      this.cpuCanvas.height = device.height;
      this.gpu?.setSize(device.width, device.height);
      this.projection.setSize(box.width, box.height);
      this.drawChunks();
      this.invalidate();
    });

    this.stopGestures = watchGestures(container, {
      drag: this.onDrag,
      pinch: this.onPinch,
      start: () => {
        container.style.cursor = "grabbing";
      },
      end: () => {
        container.style.cursor = "";
        this.callbacks.onPose(this.pose());
      }
    });
    container.addEventListener("wheel", this.onWheel, { passive: false });
  }

  private canvas(): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    canvas.style.position = "absolute";
    canvas.style.inset = "0";
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    this.container.appendChild(canvas);
    return canvas;
  }

  /** Whether the GPU draws what is showing: the endless lattice, where WebGL2 is here. */
  private get gpuActive(): boolean {
    return this.gpu !== null && this.look !== null && drawsEndless(this.look.scene);
  }

  /**
   * Takes new settings: a new scene, its settings or solidity rebuild it; the lens and pen only redraw. A new scene
   * puts the camera at `pose`.
   */
  configure(look: EscherLook, pose: Pose): void {
    const previous = this.look;
    this.look = look;
    const rebuild =
      !previous ||
      previous.scene !== look.scene ||
      previous.solid !== look.solid ||
      JSON.stringify(previous.params) !== JSON.stringify(look.params);
    if (!previous || previous.scene !== look.scene) this.setPose(pose);
    if (this.projection.curvature !== look.curvature) this.projection.setCurvature(look.curvature);
    if (this.projection.fovDeg !== look.fov) this.projection.setFov(look.fov);
    this.gpuCanvas.style.display = this.gpuActive ? "block" : "none";
    this.cpuCanvas.style.display = this.gpuActive ? "none" : "block";
    this.callbacks.onFailure(drawsEndless(look.scene) && !this.gpu ? NO_WEBGL2 : null);
    if (rebuild) this.rebuild();
    else this.drawChunks();
    this.invalidate();
  }

  setPose(pose: Pose): void {
    this.camera.pos = { x: pose.x, y: pose.y, z: pose.z };
    this.camera.yaw = pose.yaw;
    const limit = Math.PI / 2 - 0.01;
    this.camera.pitch = Math.max(-limit, Math.min(limit, pose.pitch));
    this.camera.roll = 0;
    // While the phone steers, it keeps steering from this heading.
    if (this.motion) this.motion = { yawOffset: null, last: null };
    this.invalidate();
  }

  /**
   * Lets the phone's motion steer the view, or stops it: turning, tilting and rolling the phone turn the camera as
   * if the phone were a window onto the scene, from the heading the camera had. Stopping levels the view again.
   */
  setMotion(on: boolean): void {
    if (on === (this.motion !== null) || this.disposed) return;
    if (on) {
      this.motion = { yawOffset: null, last: null };
      window.addEventListener("deviceorientation", this.onOrientation);
      return;
    }
    window.removeEventListener("deviceorientation", this.onOrientation);
    this.motion = null;
    // Roll is only ever the phone's: by hand the view stays level.
    this.camera.roll = 0;
    this.invalidate();
    this.callbacks.onPose(this.pose());
  }

  /** Whether the phone's motion has come through since it was let steer (where the browser asks first, once allowed). */
  sensingMotion(): boolean {
    return !!this.motion?.last;
  }

  private onOrientation = (event: DeviceOrientationEvent) => {
    const motion = this.motion;
    if (!motion || event.alpha === null || event.beta === null || event.gamma === null) return;
    const look = deviceLook(event.alpha, event.beta, event.gamma, screenAngle());
    motion.yawOffset ??= this.camera.yaw - look.yaw;
    const { last } = motion;
    // A phone held still still trembles: below a tenth of a degree the view stays put, so a finite scene can refine.
    if (
      last &&
      Math.abs(turnBetween(last.yaw, look.yaw)) < MOTION_STILL &&
      Math.abs(look.pitch - last.pitch) < MOTION_STILL &&
      Math.abs(turnBetween(last.roll, look.roll)) < MOTION_STILL
    ) {
      return;
    }
    motion.last = look;
    this.camera.yaw = look.yaw + motion.yawOffset;
    const limit = Math.PI / 2 - 0.01;
    this.camera.pitch = Math.max(-limit, Math.min(limit, look.pitch));
    this.camera.roll = look.roll;
    this.invalidate();
  };

  /** The camera's pose now. */
  pose(): Pose {
    const { pos, yaw, pitch } = this.camera;
    return { x: pos.x, y: pos.y, z: pos.z, yaw, pitch };
  }

  /** A flying key pressed or let go; shift flies four times as fast. */
  hold(code: string, down: boolean, shift: boolean): boolean {
    if (!(code in FLY)) return false;
    this.fast = shift;
    if (down) this.held.add(code);
    else this.held.delete(code);
    if (down) this.wake();
    return true;
  }

  /** Lets go of every flying key: the Stage lost focus. */
  release(): void {
    this.held.clear();
  }

  private rebuild(): void {
    const look = this.look;
    if (!look) return;
    this.sceneVersion++;
    if (drawsEndless(look.scene)) {
      // The shader is the whole live view; nothing is kept.
      this.scene = { segments: [], quads: [] };
      this.occluder = null;
      this.chunks = [];
      return;
    }
    this.scene = SCENES[look.scene].build(look.params, look.solid);
    this.occluder = this.scene.quads.length ? new Occluder(this.scene.quads) : null;
    if (this.pool.available) {
      const segments = new Float64Array(this.scene.segments.length * 6);
      this.scene.segments.forEach((segment, i) => segments.set(segment.slice(0, 6), i * 6));
      const quads = new Float64Array(this.scene.quads.length * 9);
      this.scene.quads.forEach((quad, i) => {
        quads.set(quad.o, i * 9);
        quads.set(quad.u, i * 9 + 3);
        quads.set(quad.v, i * 9 + 6);
      });
      this.pool.setScene(this.sceneVersion, segments, quads);
    }
  }

  /** Something changed: draw again soon. */
  private invalidate(): void {
    this.lastInput = performance.now();
    this.dirty = true;
    this.wake();
  }

  private wake(): void {
    if (!this.request && !this.disposed) this.request = requestAnimationFrame(this.tick);
  }

  private tick = (time: number) => {
    this.request = 0;
    const seconds = this.lastTick === null ? 0 : Math.min((time - this.lastTick) / 1000, 0.1);
    this.lastTick = time;

    if (this.held.size > 0) {
      let right = 0;
      let up = 0;
      let forward = 0;
      for (const code of this.held) {
        const [r, u, f] = FLY[code];
        right += r;
        up += u;
        forward += f;
      }
      const step = FLY_SPEED * (this.fast ? 4 : 1) * seconds;
      if (right || up || forward) {
        this.camera.move(right * step, up * step, forward * step);
        this.lastInput = performance.now();
        this.dirty = true;
        this.flew = true;
      }
    } else if (this.flew) {
      this.flew = false;
      this.callbacks.onPose(this.pose());
    }

    if (this.gpuActive) {
      if (this.dirty) {
        this.dirty = false;
        this.drawGpu();
      }
    } else if (this.dirty) {
      this.dirty = false;
      this.requestRender(true);
    } else if (this.needsRefine && performance.now() - this.lastInput > REFINE_MS && !this.pool.busy) {
      this.needsRefine = false;
      this.requestRender(false);
    }

    if (this.held.size > 0 || this.dirty || this.needsRefine) this.wake();
    else this.lastTick = null;
  };

  /* ---------- The endless lattice, on the GPU ---------- */

  private spacing(): [number, number, number] {
    const params = this.look?.params ?? {};
    return [params.spacingX ?? 90, params.spacingY ?? 90, params.spacingZ ?? 90];
  }

  /** The lattice and its pen as the shader takes them: paper 0 and ink 1, so it writes the ink's coverage. */
  private gpuStyle(): LatticeStyle {
    const look = this.look!;
    const spacing = this.spacing();
    const fades = orderedFades(look.fadeLo, look.fadeHi);
    return {
      spacing,
      beam: effectiveBeam(spacing, look.params.beam ?? 7),
      lineWidthPx: look.lineWidth,
      fadeLoPx: fades.lo,
      fadeHiPx: fades.hi,
      paper: [0, 0, 0],
      ink: [1, 1, 1]
    };
  }

  private drawGpu(): boolean {
    const gpu = this.gpu;
    const look = this.look;
    if (!gpu || !look) return false;
    const t0 = performance.now();
    gpu.setSize(this.frame.deviceWidth, this.frame.deviceHeight);
    const uniforms = {
      ...uniformsFor(this.projection, this.camera, this.gpuStyle(), {
        projScale: this.frame.ratio,
        dpr: this.frame.ratio,
        samples: 2
      }),
      uClear: 1,
      uInkOut: rgb(look.ink)
    };
    if (!gpu.render(uniforms)) return false;
    this.stats(true, 0, performance.now() - t0, false);
    return true;
  }

  /* ---------- The finite scenes, as polylines ---------- */

  private quality(preview: boolean, farDist = 0): Quality {
    const scale = Math.max(1, this.frame.width / 800);
    return {
      tolerance: (preview ? 1.0 : 0.35) * Math.max(1, this.frame.width / 1600),
      step: (preview ? 9 : 3) * scale,
      stepMin: preview ? 3 : 1.5,
      maxSeg: preview ? 90 : 60,
      farDist
    };
  }

  private requestRender(preview: boolean): void {
    const look = this.look;
    if (!look) return;
    const job: RenderJob = {
      seq: ++this.seq,
      version: this.sceneVersion,
      preview,
      solid: look.solid,
      camera: { ...this.camera.pos, yaw: this.camera.yaw, pitch: this.camera.pitch, roll: this.camera.roll },
      proj: { width: this.frame.width, height: this.frame.height, curvature: look.curvature, fov: look.fov },
      quality: this.quality(preview)
    };
    if (this.pool.available) this.pool.render(job);
    else this.renderSync(job);
  }

  /** The same work on the main thread, where workers can't run. */
  private renderSync(job: RenderJob): void {
    const t0 = performance.now();
    const occluder = job.solid ? this.occluder : null;
    const polylines = this.build(this.scene.segments, occluder, job.quality);
    this.adopt(job, [chunkOf(polylines)], performance.now() - t0);
  }

  private build(segments: readonly Segment[], occluder: Occludes | null, quality: Quality): Polyline[] {
    const renderer = this.renderer;
    renderer.tolerance = quality.tolerance;
    renderer.occlusionStepPx = quality.step;
    renderer.occlusionMinPx = quality.stepMin;
    renderer.maxSegPx = quality.maxSeg;
    renderer.focalPx = this.projection.focal;
    renderer.farDist = quality.farDist;
    occluder?.setCamera(this.camera.pos);
    const basis = this.camera.basis();
    const projectWorld = (x: number, y: number, z: number): PathPoint | null => {
      const v = this.camera.toCam(x, y, z, basis);
      const s = this.projection.project(v);
      if (!s) return null;
      s.d = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
      return s;
    };
    return renderer.build(segments, projectWorld, occluder);
  }

  private adopt(job: RenderJob, chunks: Chunk[], ms: number): void {
    // An older job finishing after a newer one has nothing to show.
    if (job.seq < this.adoptedSeq || job.version !== this.sceneVersion) return;
    this.adoptedSeq = job.seq;
    this.chunks = chunks;
    if (job.preview) {
      this.needsRefine = true;
      this.wake();
    }
    this.drawChunks();
    this.stats(
      false,
      chunks.reduce((sum, chunk) => sum + chunk.offsets.length - 1, 0),
      ms,
      job.preview
    );
  }

  private drawChunks(): void {
    const look = this.look;
    const context = this.context;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, this.cpuCanvas.width, this.cpuCanvas.height);
    if (!look || this.gpuActive) return;
    context.setTransform(this.frame.ratio, 0, 0, this.frame.ratio, 0, 0);
    strokeChunks(context, this.chunks, look.ink, look.lineWidth);
  }

  private stats(gpu: boolean, paths: number, ms: number, preview: boolean): void {
    this.callbacks.onStats({ mode: this.projection.modeLabel(), k: this.projection.k, gpu, paths, ms, preview });
  }

  /* ---------- Exports ---------- */

  /** The export's view of the endless lattice: the box shell, the ladder, and the projector bays are measured with. */
  private endlessLod(): Lod {
    const look = this.look!;
    const focal = this.projection.focal;
    const spacing = this.spacing();
    const beam = effectiveBeam(spacing, look.params.beam ?? 7);
    const basis = this.camera.basis();
    return {
      boxLimit: Math.min(120 * Math.max(...spacing), (Math.max(beam, 1) * focal) / BOX_PX),
      thin: { focal, ringPx: RING_PX, framePx: FRAME_PX, strokeMinPx: STROKE_MIN_PX },
      project: (x, y, z) => this.projection.project(this.camera.toCam(x, y, z, basis))
    };
  }

  /** The view as it stands at full quality, as polylines, and the depth bands an endless one is plotted in. */
  private exportLines(): { polylines: Polyline[]; bands?: Band[] } {
    const look = this.look;
    if (!look) return { polylines: [] };
    if (this.gpuActive && this.gpu) {
      const lod = this.endlessLod();
      const spacing = this.spacing();
      const traced = enumerate({
        gpu: this.gpu,
        projection: this.projection,
        camera: this.camera,
        spacing,
        beam: effectiveBeam(spacing, look.params.beam ?? 7),
        lod
      });
      // The ID pass drew into its own target: the view is drawn again.
      this.invalidate();
      const occluder = traced.lattice ? new LatticeOccluder(traced.lattice) : null;
      const polylines = this.build(traced.segments, occluder, this.quality(false, lod.boxLimit * 1.5));
      return {
        polylines,
        bands: [
          { max: lod.boxLimit, width: 0.45 },
          { max: lod.boxLimit * 3, width: 0.3 },
          { max: Infinity, width: 0.2 }
        ]
      };
    }
    const occluder = look.solid ? this.occluder : null;
    return { polylines: this.build(this.scene.segments, occluder, this.quality(false)) };
  }

  /** The view as an A3 SVG for a pen plotter: an endless one in three depth bands, near pens thicker. */
  svg(): string {
    const { polylines, bands } = this.exportLines();
    return toSvg(polylines, this.frame.width, this.frame.height, bands);
  }

  /** The view as a PNG at the screen's pixels, on the Paper. */
  png(): Promise<Blob | null> {
    const look = this.look;
    const canvas = document.createElement("canvas");
    canvas.width = this.frame.deviceWidth;
    canvas.height = this.frame.deviceHeight;
    const context = canvas.getContext("2d");
    if (!look || !context) return Promise.resolve(null);
    context.fillStyle = look.paper;
    context.fillRect(0, 0, canvas.width, canvas.height);
    if (this.gpuActive) {
      // Drawn and copied in one task, before the browser clears the GPU canvas.
      if (this.drawGpu()) context.drawImage(this.gpuCanvas, 0, 0);
    } else {
      context.setTransform(this.frame.ratio, 0, 0, this.frame.ratio, 0, 0);
      strokeChunks(context, [chunkOf(this.exportLines().polylines)], look.ink, look.lineWidth);
    }
    return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  }

  /* ---------- Looking and flying by hand ---------- */

  /** A drag looks around; while the phone steers, it only turns the heading the phone steers from. */
  private onDrag = ({ dx, dy }: Drag) => {
    const motion = this.motion;
    if (motion) {
      if (motion.yawOffset !== null) motion.yawOffset += dx * LOOK;
      this.camera.yaw += dx * LOOK;
    } else {
      this.camera.look(dx * LOOK, -dy * LOOK);
    }
    this.invalidate();
  };

  /** Two fingers fly: spreading them flies ahead along the view, closing them back; moving them together slides. */
  private onPinch = ({ dx, dy, scale }: Pinch) => {
    // The scene SLIDE_DEPTH ahead keeps under the fingers: a pixel there is this many world units.
    const grip = SLIDE_DEPTH / Math.max(1, this.projection.focal);
    this.camera.slide(-dx * grip, dy * grip, Math.log(scale) * PINCH_FLY);
    this.invalidate();
  };

  private onWheel = (event: WheelEvent) => {
    event.preventDefault();
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1);
    const fov = Math.max(FOV.min, Math.min(FOV.max, this.projection.fovDeg + delta * WHEEL_FOV));
    if (fov === this.projection.fovDeg) return;
    this.projection.setFov(fov);
    this.callbacks.onFov(fov);
    this.invalidate();
  };

  dispose(): void {
    this.disposed = true;
    window.removeEventListener("deviceorientation", this.onOrientation);
    this.motion = null;
    cancelAnimationFrame(this.request);
    this.stopObserving();
    this.pool.dispose();
    this.gpu?.dispose();
    this.stopGestures();
    this.container.removeEventListener("wheel", this.onWheel);
    this.cpuCanvas.remove();
    this.gpuCanvas.remove();
  }
}

/** Polylines as one chunk, as a worker sends them. */
function chunkOf(polylines: readonly Polyline[]): Chunk {
  let total = 0;
  for (const line of polylines) total += line.length;
  const points = new Float32Array(total * 2);
  const offsets = new Uint32Array(polylines.length + 1);
  let at = 0;
  let line = 0;
  for (const polyline of polylines) {
    for (const point of polyline) {
      points[at++] = point.x;
      points[at++] = point.y;
    }
    offsets[++line] = at / 2;
  }
  return { points, offsets };
}

function strokeChunks(context: CanvasRenderingContext2D, chunks: readonly Chunk[], ink: string, width: number): void {
  context.lineWidth = width;
  context.lineCap = "round";
  context.lineJoin = "round";
  context.strokeStyle = ink;
  context.beginPath();
  for (const { points, offsets } of chunks) {
    for (let i = 0; i < offsets.length - 1; i++) {
      const start = offsets[i] * 2;
      const end = offsets[i + 1] * 2;
      if (end - start < 4) continue;
      context.moveTo(points[start], points[start + 1]);
      for (let j = start + 2; j < end; j += 2) context.lineTo(points[j], points[j + 1]);
    }
  }
  context.stroke();
}
