import * as THREE from "three";
import { observeSize } from "@/lib/observe-size";
import { ThreeCleanup } from "@/lib/three/cleanup";
import { type BlaTable, MAX_BLA_LEVELS, NO_RADIUS } from "./bla";
import { coordinateDecimals, formatCoordinate, pointAt } from "./coordinates";
import { rescale, toComplexExp } from "./fixed";
import { cLog2Abs, scaledParts } from "./floatexp";
import {
  type FrameView,
  blaBoundLog2,
  frameExponent,
  frameInputs,
  iterationBudget,
  log2Offset,
  viewReachLog2
} from "./frame";
import { INTERIOR_UNIFORMS, type InteriorPolynomials, interiorUniforms } from "./interior";
import { type Direction, type FixedView, MandelbrotNavigation, type View } from "./MandelbrotNavigation";
import type { ReferenceJob, ReferenceMeta, WorkerRequest, WorkerResponse } from "./orbit.worker";
import { type OrbitKind, bitsForZoom } from "./reference";
import { withPngText } from "./png";
import { FractalRenderer, type PassStats, type Placement, type RenderedImage } from "./renderer";
import { TEX_WIDTH, fragmentShader, vertexShader } from "./shader";
import { PNG_KEYWORD, viewText } from "./views";

export interface OrbitStats {
  kind: OrbitKind;
  /** Fraction bits the reference was computed with. */
  bits: number;
  /** The nucleus's period, 0 unless `kind` is "periodic". */
  period: number;
  /** Orbit entries stored. */
  length: number;
  /** BLA levels built for it. */
  levels: number;
}

export type { PassStats };

/** A point on the complex plane as the Rail shows it (see formatCoordinate). */
export interface Point {
  x: string;
  y: string;
}

export interface Coordinates {
  /** The centre of the view on screen. */
  centre: Point;
  /** The point under the mouse or pen, null while it is off the Stage. */
  cursor: Point | null;
}

/** A png of the finished image, carrying the view it shows (see viewText). */
export interface SavedImage {
  png: Blob;
  width: number;
  height: number;
}

export interface ExplorerEvents {
  /** The zoom on screen as log2, every time it changes (each frame of a glide). */
  onZoom: (zoomLog2: number) => void;
  /** The view once the visitor has let go of it: the one to save. */
  onSettle: (view: View) => void;
  /**
   * While a new reference orbit is being computed and nothing new can be shown yet: the fraction
   * done (null when unknown). Null once it is ready. Only reported after a short delay, so quick
   * computes don't flicker the Status line.
   */
  onComputing: (progress: { fraction: number | null } | null) => void;
  /** After each new reference orbit. */
  onOrbit: (stats: OrbitStats) => void;
  /** Each finished pass (preview, full image, supersample) with its GPU time, only while debug is on. */
  onPass?: (stats: PassStats) => void;
  /**
   * "lost" while the browser has taken the WebGL context away, "gone" once it has stayed away too
   * long to expect it back, null when it is back (or was never lost).
   */
  onContextLost?: (state: "lost" | "gone" | null) => void;
  /** The centre and cursor points, to a tenth of a pixel, whenever they change (at most once a frame). */
  onCoordinates?: (coordinates: Coordinates) => void;
}

/** How the outside of the set is drawn: tints of the ink on the Paper, or in colour (the old site's green). */
export type Look = "ink" | "colour";
export const LOOKS: readonly Look[] = ["ink", "colour"];

/** A running Mandelbrot explorer, drawn into a container it fills. */
export interface Explorer {
  /** A zoom step about the centre: 1.2×, or 8× when `fast`. */
  zoomIn: (fast?: boolean) => void;
  zoomOut: (fast?: boolean) => void;
  move: (direction: Direction) => void;
  /** Glides back to the whole set. */
  resetView: () => void;
  /** Where the view is heading (the view itself once at rest), as saved. */
  getView: () => View;
  /** Jumps to `view`, without a glide. */
  goTo: (view: View) => void;
  /**
   * The finished image of the view as a png. Waits for the image to finish if it hasn't; fails if
   * the visitor moves the view first.
   */
  saveImage: () => Promise<SavedImage>;
  /** Swaps the palette for the per-branch diagnostic colours. */
  setDebug: (on: boolean) => void;
  /** Draws the outside in ink or in colour, redrawing if that changes it. */
  setLook: (look: Look) => void;
  /**
   * Draws on the Paper's colours (any CSS colours): the set's inside in its paper, the ink look in tints of its ink.
   * Redraws if that changes them.
   */
  setPaper: (paper: string, ink: string) => void;
  /** Cancels every frame and timer, removes listeners and releases the WebGL context. */
  dispose: () => void;
}

/** The view counts as moving until it has rested this long (wheel turns arrive in bursts). */
const REST_MS = 250;
/** The most iterations a pixel may run, and the most orbit entries a reference may store. */
const BUDGET_CAP = 1 << 22;
const STORED_CAP = 1 << 20;
/** A compute shows on the Status line only once it has taken this long. */
const STATUS_DELAY_MS = 200;
/**
 * The view-centre reference arrives first while the nucleus search runs; it is only drawn if the
 * nucleus takes longer than this, so a quick search doesn't cost a second full render.
 */
const PROVISIONAL_WAIT_MS = 150;
/** How long to wait for a lost WebGL context before saying it isn't coming back. */
const CONTEXT_WAIT_MS = 4000;

/** The image as a png, with the view it shows written into it. */
async function encodePng(image: RenderedImage, view: View): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("this browser can't make a png");
  context.putImageData(new ImageData(image.pixels, image.width, image.height), 0, 0);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("this browser can't make a png");
  const png = withPngText(new Uint8Array(await blob.arrayBuffer()), PNG_KEYWORD, viewText(view));
  return new Blob([png], { type: "image/png" });
}

function sameView(a: FixedView, b: FixedView): boolean {
  const bits = Math.max(a.bits, b.bits);
  return (
    a.zoomLog2 === b.zoomLog2 &&
    rescale(a.cx, a.bits, bits) === rescale(b.cx, b.bits, bits) &&
    rescale(a.cy, a.bits, bits) === rescale(b.cy, b.bits, bits)
  );
}

function floatTexture(data: Float32Array, rows: number): THREE.DataTexture {
  const texture = new THREE.DataTexture(data, TEX_WIDTH, rows, THREE.RGBAFormat, THREE.FloatType);
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Starts the explorer in `container` (which should be positioned) at `view`. Throws if WebGL2 is unavailable.
 * The canvas fills the container and follows its size; nothing is drawn until the first reference orbit is ready.
 */
export function createExplorer(container: HTMLElement, view: View, events: ExplorerEvents): Explorer {
  // No antialias: the image is drawn by the fractal shader; supersampling happens in tiles when idle.
  const renderer = new THREE.WebGLRenderer();
  const canvas = renderer.domElement;
  canvas.style.cssText = "position:absolute;inset:0;display:block;width:100%;height:100%;visibility:hidden";
  container.appendChild(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
  camera.position.z = 1;

  const uniforms = {
    uOrbit: { value: null as THREE.DataTexture | null },
    uOrbitLen: { value: 0 },
    uBlaA: { value: null as THREE.DataTexture | null },
    uBlaB: { value: null as THREE.DataTexture | null },
    uBlaLevels: { value: 0 },
    uBlaStart: { value: new Int32Array(MAX_BLA_LEVELS + 1) },
    uBlaCount: { value: new Int32Array(MAX_BLA_LEVELS + 1) },
    uBlaMaxLog2R: { value: new Float32Array(MAX_BLA_LEVELS + 1) },
    uBlaMaxLog2RAll: { value: NO_RADIUS },
    uBlaPlainR2: { value: 0 },
    uBlaLog2CMax: { value: NO_RADIUS },
    uUvRect: { value: new THREE.Vector4(0, 0, 1, 1) },
    uD0: { value: new THREE.Vector2() },
    uDScale: { value: 1 },
    uAspect: { value: 1 },
    uE: { value: 0 },
    uMaxIter: { value: 1 },
    uInterior: { value: new Float32Array(INTERIOR_UNIFORMS) },
    uMiniShape: { value: 0 },
    uMiniInv: { value: new THREE.Vector2() },
    uMiniExp: { value: 0 },
    // The light Paper's white and ink until `setPaper` says otherwise.
    uPaper: { value: new THREE.Vector3(1, 1, 1) },
    uInk: { value: new THREE.Vector3(0.078, 0.078, 0.078) },
    // Ink until `setLook` says otherwise.
    uLook: { value: 0 }
  };

  // The quad fills the camera's view whatever the target's shape; only the `uAspect` uniform follows the size.
  const geometry = new THREE.PlaneGeometry(2, 2);
  const material = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms, vertexShader, fragmentShader });
  scene.add(new THREE.Mesh(geometry, material));

  const navigation = new MandelbrotNavigation(canvas);

  let disposed = false;
  let contextLost = false;
  // The container's size in CSS pixels; 0 until it has been measured.
  let width = 0;
  let height = 0;
  let aspect = 1;
  let loopFrame = 0;
  let lastChange = 0;
  let debugOn = false;
  // Development only: `?bench` writes each finished pass's GPU time to the canvas's data-gpu
  // attribute, so a benchmark can read the normal palette's cost (the Readout needs debug on).
  const benchmark = process.env.NODE_ENV !== "production" && new URLSearchParams(window.location.search).has("bench");

  // The reference and everything derived from it.
  let reference: ReferenceMeta | null = null;
  let referenceRequest = 0;
  let builtFor = { zoomLog2: 0, budget: 0 };
  // Placements (for reprojecting images between views) are measured from the reference in units
  // of 2^placementUnit, fixed while the reference stays.
  let placementUnit = 0;
  let bla: BlaTable | null = null;
  let polynomials: InteriorPolynomials | null = null;

  // The worker computing references; the newest request supersedes the rest.
  const worker = new Worker(new URL("./orbit.worker.ts", import.meta.url), { type: "module" });
  let requested: ReferenceJob | null = null;
  let provisional: Extract<WorkerResponse, { type: "reference" }> | null = null;
  let provisionalTimer: ReturnType<typeof setTimeout> | undefined;
  let statusTimer: ReturnType<typeof setTimeout> | undefined;
  let progress: { fraction: number | null } | null = null;
  let statusShown = false;

  // The pointer over the canvas in [-1, 1] view units (y up), and the coordinates last reported.
  let hover: { x: number; y: number } | null = null;
  let coordinatesFrame = 0;
  let lastCoordinates = "";
  // A png asked for while the image wasn't finished, for the view the visitor was heading to then.
  let pendingSave: {
    target: FixedView;
    promise: Promise<SavedImage>;
    resolve: (image: SavedImage) => void;
    reject: (error: Error) => void;
  } | null = null;

  const frameView = (v: FixedView): FrameView => ({ ...v, aspect });

  const replaceTexture = (key: "uOrbit" | "uBlaA" | "uBlaB", data: Float32Array) => {
    uniforms[key].value?.dispose();
    uniforms[key].value = floatTexture(data, data.length / (TEX_WIDTH * 4));
  };

  const uploadBla = (table: BlaTable) => {
    bla = table;
    replaceTexture("uBlaA", table.a);
    replaceTexture("uBlaB", table.b);
    uniforms.uBlaLevels.value = table.levels;
    uniforms.uBlaStart.value.set(table.start);
    uniforms.uBlaCount.value.set(table.count);
    uniforms.uBlaMaxLog2R.value.set(table.maxLog2R);
    uniforms.uBlaMaxLog2RAll.value = table.maxLog2RAll;
    // Plain z is never below 2^-60, so radii that small never apply to it.
    uniforms.uBlaPlainR2.value = table.maxLog2RAll >= -62 ? 2 ** (2 * table.maxLog2RAll) : 0;
    uniforms.uBlaLog2CMax.value = table.log2CMax;
  };

  const reportOrbit = (ref: ReferenceMeta) =>
    events.onOrbit({
      kind: ref.kind,
      bits: ref.bits,
      period: ref.period,
      length: ref.length,
      levels: bla?.levels ?? 0
    });

  // The per-frame uniforms, from the view on screen right now; `iterations` scales the budget for cheap previews.
  const applyFrame = (ref: ReferenceMeta, iterations = 1) => {
    const current = frameView(navigation.getCurrentView());
    const budget = iterationBudget(current.zoomLog2, BUDGET_CAP, ref.kind === "periodic" ? ref.period : 0);
    const frame = frameInputs(current, ref, budget, uniforms.uBlaLog2CMax.value, null);
    uniforms.uD0.value.set(frame.d0x, frame.d0y);
    uniforms.uDScale.value = frame.dScale;
    uniforms.uAspect.value = frame.aspect;
    uniforms.uE.value = frame.E;
    uniforms.uMaxIter.value = Math.max(1, Math.floor(frame.maxIter * iterations));
    if (polynomials) interiorUniforms(polynomials, frame.E, uniforms.uInterior.value);
    uniforms.uMiniShape.value = frame.mini ? (frame.mini.circle ? 2 : 1) : 0;
    if (frame.mini) {
      uniforms.uMiniInv.value.set(frame.mini.invRe, frame.mini.invIm);
      uniforms.uMiniExp.value = frame.mini.exp;
    }
  };

  // Where the view on screen sits, for reprojecting images drawn at other views.
  const placement = (): Placement => {
    const ref = reference!;
    const current = navigation.getCurrentView();
    const bits = Math.max(current.bits, ref.bits);
    const offset = toComplexExp(
      rescale(current.cx, current.bits, bits) - rescale(ref.cx, ref.bits, bits),
      rescale(current.cy, current.bits, bits) - rescale(ref.cy, ref.bits, bits),
      bits
    );
    const [x, y] = scaledParts(offset, placementUnit);
    return { x, y: y * aspect, scaleLog2: 1 - current.zoomLog2 - placementUnit };
  };

  const fractal = new FractalRenderer(renderer, scene, camera, {
    drawFractal: (uvRect, iterations) => {
      applyFrame(reference!, iterations);
      uniforms.uUvRect.value.copy(uvRect);
    },
    placement,
    onPass: (pass) => {
      if (debugOn) events.onPass?.(pass);
      if (benchmark && pass.kind !== "preview") {
        canvas.dataset.gpu = `${pass.kind} ${pass.gpuMs === null ? "?" : pass.gpuMs.toFixed(1)} ms · ${pass.width}×${pass.height}`;
      }
    }
  });

  const reportCoordinates = () => {
    coordinatesFrame = 0;
    if (disposed || !width) return;
    const view = navigation.getCurrentView();
    const decimals = coordinateDecimals(view.zoomLog2, width);
    const point = (x: bigint, y: bigint): Point => ({
      x: formatCoordinate(x, view.bits, decimals),
      y: formatCoordinate(y, view.bits, decimals)
    });
    const centre = point(view.cx, view.cy);
    const cursor = hover ? point(...pointAt(view, aspect, hover.x, hover.y)) : null;
    const key = `${centre.x} ${centre.y} ${cursor?.x} ${cursor?.y}`;
    if (key === lastCoordinates) return;
    lastCoordinates = key;
    events.onCoordinates?.({ centre, cursor });
  };
  const scheduleCoordinates = () => {
    if (!disposed && !coordinatesFrame && events.onCoordinates)
      coordinatesFrame = requestAnimationFrame(reportCoordinates);
  };
  const onPointerMove = (event: PointerEvent) => {
    // A finger has no hover: its point is the one it drags.
    if (event.pointerType === "touch") return;
    hover = {
      x: (event.offsetX / (canvas.clientWidth || 1)) * 2 - 1,
      y: 1 - (event.offsetY / (canvas.clientHeight || 1)) * 2
    };
    scheduleCoordinates();
  };
  const onPointerLeave = () => {
    hover = null;
    scheduleCoordinates();
  };

  const cancelSave = (reason: string) => {
    pendingSave?.reject(new Error(reason));
    pendingSave = null;
  };
  const completeSave = () => {
    const save = pendingSave!;
    pendingSave = null;
    const image = fractal.readImage();
    if (!image) {
      save.reject(new Error("the image isn't finished"));
      return;
    }
    encodePng(image, navigation.getView()).then(
      (png) => save.resolve({ png, width: image.width, height: image.height }),
      (error: unknown) => save.reject(error instanceof Error ? error : new Error(String(error)))
    );
  };

  // The frame loop runs only while there is something to do: the view moving, or a pass unfinished.
  const tick = () => {
    loopFrame = 0;
    if (disposed || contextLost || !width || !reference) return;
    const moving = navigation.animating || performance.now() - lastChange < REST_MS;
    fractal.frame(moving);
    canvas.style.visibility = "visible";
    if (pendingSave && !moving && fractal.finished) completeSave();
    if (moving || fractal.busy) loopFrame = requestAnimationFrame(tick);
  };
  const requestFrame = () => {
    if (!disposed && !loopFrame) loopFrame = requestAnimationFrame(tick);
  };
  // The view changed (a glide step, a drag): show it moving.
  const markActive = () => {
    lastChange = performance.now();
    requestFrame();
    scheduleCoordinates();
    // A glide already under way may finish; the visitor heading somewhere else cancels the png.
    if (pendingSave && !sameView(navigation.getTargetView(), pendingSave.target)) {
      cancelSave("the view moved before the image was finished");
    }
  };
  // Something the image depends on changed: redraw it all.
  const redraw = () => {
    fractal.invalidate();
    requestFrame();
  };

  const showStatus = (next: { fraction: number | null } | null) => {
    progress = next;
    if (statusShown) events.onComputing(progress);
  };
  const finishCompute = () => {
    clearTimeout(statusTimer);
    statusTimer = undefined;
    progress = null;
    if (statusShown) events.onComputing(null);
    statusShown = false;
  };

  const applyReference = (message: Extract<WorkerResponse, { type: "reference" }>) => {
    const request = requested!;
    reference = message.reference;
    referenceRequest = message.id;
    builtFor = { zoomLog2: request.zoomLog2, budget: request.budget };
    placementUnit = frameExponent(request.zoomLog2);
    replaceTexture("uOrbit", message.orbit);
    uniforms.uOrbitLen.value = message.reference.length;
    polynomials = message.interior;
    uploadBla(message.bla);
    reportOrbit(message.reference);
    finishCompute();
    redraw();
  };

  worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
    if (disposed) return;
    const message = event.data;
    if (message.type === "bla") {
      if (message.reference !== referenceRequest || !reference) return;
      uploadBla(message.bla);
      reportOrbit(reference);
      redraw();
      return;
    }
    if (!requested || message.id !== requested.id) return;
    if (message.type === "progress") {
      showStatus({ fraction: message.fraction });
      return;
    }
    clearTimeout(provisionalTimer);
    if (message.final) {
      provisional = null;
      applyReference(message);
    } else if (!reference) {
      // Nothing on screen yet: show the centre reference straight away.
      applyReference(message);
    } else {
      provisional = message;
      provisionalTimer = setTimeout(() => {
        if (provisional && !disposed) applyReference(provisional);
        provisional = null;
      }, PROVISIONAL_WAIT_MS);
    }
  };

  const requestReference = (view: FrameView, budget: number) => {
    // An identical request already in flight (same precision and budget, within a pixel) can stand.
    if (requested && requested.id !== referenceRequest && requested.bits === view.bits && requested.budget === budget) {
      const sameZoom = Math.abs(requested.zoomLog2 - view.zoomLog2) < 0.1;
      const moved = cLog2Abs(
        toComplexExp(
          view.cx - rescale(requested.cx, requested.bits, view.bits),
          view.cy - rescale(requested.cy, requested.bits, view.bits),
          view.bits
        )
      );
      if (sameZoom && moved < 1 - view.zoomLog2 - 10) return;
    }
    const job: ReferenceJob = {
      type: "reference",
      id: (requested?.id ?? 0) + 1,
      cx: view.cx,
      cy: view.cy,
      bits: view.bits,
      zoomLog2: view.zoomLog2,
      aspect: view.aspect,
      budget,
      maxLength: Math.min(budget + 1, STORED_CAP)
    };
    requested = job;
    provisional = null;
    clearTimeout(provisionalTimer);
    worker.postMessage(job satisfies WorkerRequest);
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => {
      statusShown = true;
      events.onComputing(progress ?? { fraction: null });
    }, STATUS_DELAY_MS);
  };

  /** Whether the reference there is (if any) no longer suits `target` at `budget` iterations. */
  const isStale = (target: FrameView, budget: number): boolean =>
    !reference ||
    bitsForZoom(target.zoomLog2) > reference.bits ||
    log2Offset(target, reference) > 1 - target.zoomLog2 + 4 ||
    (reference.kind === "full" && budget > builtFor.budget * 1.25) ||
    (reference.kind !== "periodic" && Math.abs(target.zoomLog2 - builtFor.zoomLog2) > 8);

  // Once the view rests: a new reference if the current one no longer suits the view, otherwise a
  // new BLA table if the view has outgrown (or shrunk well inside) the one there is.
  const reviewReference = () => {
    if (disposed) return;
    const target = frameView(navigation.getTargetView());
    const budget = iterationBudget(target.zoomLog2, BUDGET_CAP);
    if (isStale(target, budget)) {
      requestReference(target, budget);
      return;
    }
    if (reference && bla) {
      const reach = viewReachLog2(target, reference);
      if (reach > bla.log2CMax || reach < bla.log2CMax - 3) {
        worker.postMessage({
          type: "bla",
          reference: referenceRequest,
          log2CMax: blaBoundLog2(target, reference)
        } satisfies WorkerRequest);
      }
    }
  };

  // The browser can take the context away (a GPU reset, too many contexts). three.js rebuilds its
  // own state when it comes back; everything drawn is redrawn. The loss forced by dispose() is ignored.
  let lostTimer: ReturnType<typeof setTimeout> | undefined;
  const onContextLost = (event: Event) => {
    event.preventDefault();
    if (disposed) return;
    contextLost = true;
    events.onContextLost?.("lost");
    // A browser that has given up on the GPU may never give the context back.
    clearTimeout(lostTimer);
    lostTimer = setTimeout(() => {
      if (contextLost && !disposed) events.onContextLost?.("gone");
    }, CONTEXT_WAIT_MS);
  };
  const onContextRestored = () => {
    if (disposed) return;
    contextLost = false;
    clearTimeout(lostTimer);
    fractal.restore();
    events.onContextLost?.(null);
    redraw();
  };
  canvas.addEventListener("webglcontextlost", onContextLost);
  canvas.addEventListener("webglcontextrestored", onContextRestored);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerleave", onPointerLeave);

  navigation.onRenderRequest = markActive;
  navigation.onZoomChange = events.onZoom;
  navigation.onSettle = events.onSettle;
  navigation.onIdle = reviewReference;
  navigation.init();
  navigation.setView(view);
  reviewReference();

  const stopObserving = observeSize(container, (nextWidth, nextHeight) => {
    if (nextWidth === width && nextHeight === height) return;
    width = nextWidth;
    height = nextHeight;
    aspect = width / height;
    navigation.setAspect(aspect);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height, false);
    fractal.resize(canvas.width, canvas.height);
    requestFrame();
    scheduleCoordinates();
  });

  return {
    zoomIn: (fast) => {
      if (!disposed) navigation.zoomIn(fast);
    },
    zoomOut: (fast) => {
      if (!disposed) navigation.zoomOut(fast);
    },
    move: (direction) => {
      if (!disposed) navigation.move(direction);
    },
    resetView: () => {
      if (!disposed) navigation.reset();
    },
    getView: () => navigation.getView(),
    goTo: (next) => {
      if (disposed) return;
      navigation.setView(next);
      // A reference made for somewhere else would only draw nonsense there: show nothing new (the
      // last image stays up) until the new one is ready.
      const target = frameView(navigation.getTargetView());
      if (isStale(target, iterationBudget(target.zoomLog2, BUDGET_CAP))) reference = null;
      events.onSettle(navigation.getView());
      reviewReference();
    },
    saveImage: () => {
      if (disposed) return Promise.reject(new Error("the explorer has closed"));
      if (pendingSave) return pendingSave.promise;
      let resolve!: (image: SavedImage) => void;
      let reject!: (error: Error) => void;
      const promise = new Promise<SavedImage>((onResolve, onReject) => {
        resolve = onResolve;
        reject = onReject;
      });
      pendingSave = { target: navigation.getTargetView(), promise, resolve, reject };
      // The frame loop finishes the save, now if the image is already finished.
      requestFrame();
      return promise;
    },
    setDebug: (on) => {
      if (on === debugOn) return;
      debugOn = on;
      // The diagnostic palette is a separate shader build, so the normal one carries no counters.
      material.defines = on ? { DEBUG: 1 } : {};
      material.needsUpdate = true;
      redraw();
    },
    setLook: (look) => {
      const next = LOOKS.indexOf(look);
      if (next === uniforms.uLook.value) return;
      uniforms.uLook.value = next;
      redraw();
    },
    setPaper: (paper, ink) => {
      // As sRGB channels: the shaders write them straight into the image.
      const srgb = (colour: string) => {
        const channels = { r: 0, g: 0, b: 0 };
        new THREE.Color(colour).getRGB(channels, THREE.SRGBColorSpace);
        return new THREE.Vector3(channels.r, channels.g, channels.b);
      };
      const nextPaper = srgb(paper);
      const nextInk = srgb(ink);
      if (nextPaper.equals(uniforms.uPaper.value) && nextInk.equals(uniforms.uInk.value)) return;
      uniforms.uPaper.value.copy(nextPaper);
      uniforms.uInk.value.copy(nextInk);
      fractal.setPaper(nextPaper);
      redraw();
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(loopFrame);
      cancelAnimationFrame(coordinatesFrame);
      cancelSave("the explorer has closed");
      clearTimeout(provisionalTimer);
      clearTimeout(statusTimer);
      clearTimeout(lostTimer);
      worker.terminate();
      stopObserving();
      navigation.cleanup();
      canvas.removeEventListener("webglcontextlost", onContextLost);
      canvas.removeEventListener("webglcontextrestored", onContextRestored);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      fractal.dispose();
      geometry.dispose();
      material.dispose();
      uniforms.uOrbit.value?.dispose();
      uniforms.uBlaA.value?.dispose();
      uniforms.uBlaB.value?.dispose();
      ThreeCleanup.disposeRenderer(renderer);
    }
  };
}
