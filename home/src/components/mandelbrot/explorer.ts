import * as THREE from "three";
import { observeSize } from "@/lib/observe-size";
import { ThreeCleanup } from "@/lib/three/cleanup";
import {
  type DD,
  ddToQS,
  computeReferenceOrbitQS,
  buildBLA,
  BLA_TEX_W,
  BLA_TEX_H,
  BLA_MAX_LEVELS,
  BLA_ROW_OFFSETS,
  ORBIT_TEX_W,
  ORBIT_TEX_H
} from "./computeOrbit";
import {
  MandelbrotNavigation,
  MAX_ITER,
  ITER_SCALE,
  ITER_FLOOR,
  type Direction,
  type View
} from "./MandelbrotNavigation";
import { fragmentShader, vertexShader } from "./shader";

export interface OrbitStats {
  /** Entries the reference orbit filled; fewer than `targetIter` means it escaped early. */
  length: number;
  targetIter: number;
}

export interface ExplorerEvents {
  /** The zoom on screen, every time it changes (each frame of a glide). */
  onZoom: (zoom: number) => void;
  /** The view once the visitor has let go of it: the one to save. */
  onSettle: (view: View) => void;
  /** True while a slow reference-orbit compute is about to block the page. */
  onComputing: (computing: boolean) => void;
  /** After each reference-orbit compute. */
  onOrbit: (stats: OrbitStats) => void;
}

/** A running Mandelbrot explorer, drawn into a container it fills. */
export interface Explorer {
  zoomIn: () => void;
  zoomOut: () => void;
  move: (direction: Direction) => void;
  /** Glides back to the whole set. */
  resetView: () => void;
  /** Swaps the palette for the per-branch diagnostic colours. */
  setDebug: (on: boolean) => void;
  /** Cancels every frame and timer, removes listeners and releases the WebGL context. */
  dispose: () => void;
}

// Pull-based rendering: the canvas only redraws when something asks for a frame, and once the
// view has been still for this long it redraws once more at twice the resolution.
const IDLE_SUPERSAMPLE_MS = 300;
// Below this iteration count the orbit compute is fast enough (~tens of ms) that a loading line
// would just flicker; it runs straight away instead.
const LOADING_ITER_GATE = 12000;

function floatTexture(data: Float32Array, width: number, height: number): THREE.DataTexture {
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType);
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Starts the explorer in `container` (which should be positioned) at `view`. Throws if WebGL is unavailable.
 * The canvas fills the container and follows its size; nothing is drawn until the first reference orbit is ready.
 */
export function createExplorer(container: HTMLElement, view: View, events: ExplorerEvents): Explorer {
  // No antialias: the image is one full-view quad, so multisampling would only cost memory.
  const renderer = new THREE.WebGLRenderer();
  const canvas = renderer.domElement;
  canvas.style.cssText = "position:absolute;inset:0;display:block;width:100%;height:100%;visibility:hidden";
  container.appendChild(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
  camera.position.z = 1;

  // Orbit textures: 2D RGBA float32, ORBIT_TEX_W × ORBIT_TEX_H = MAX_ITER entries. The layout
  // is chosen so iterationBudget() always fits, the texture stays well under typical
  // MAX_TEXTURE_SIZE limits, and row count is a small power of two for cache friendliness.
  const orbitReData = new Float32Array(MAX_ITER * 4);
  const orbitImData = new Float32Array(MAX_ITER * 4);
  const orbitReTex = floatTexture(orbitReData, ORBIT_TEX_W, ORBIT_TEX_H);
  const orbitImTex = floatTexture(orbitImData, ORBIT_TEX_W, ORBIT_TEX_H);

  // BLA textures: (A.re, A.im, B.re, B.im) as a DS pair in blaAB (high limbs) and blaABLo
  // (low limbs) for ~14 digits of coefficient precision, then rSq in blaR's .r channel.
  const blaAB = new Float32Array(BLA_TEX_W * BLA_TEX_H * 4);
  const blaABLo = new Float32Array(BLA_TEX_W * BLA_TEX_H * 4);
  const blaR = new Float32Array(BLA_TEX_W * BLA_TEX_H * 4);
  const blaNumEntries = new Array<number>(BLA_MAX_LEVELS).fill(0);
  const blaABTex = floatTexture(blaAB, BLA_TEX_W, BLA_TEX_H);
  const blaABLoTex = floatTexture(blaABLo, BLA_TEX_W, BLA_TEX_H);
  const blaRTex = floatTexture(blaR, BLA_TEX_W, BLA_TEX_H);
  const textures = [orbitReTex, orbitImTex, blaABTex, blaABLoTex, blaRTex];

  // The quad fills the camera's view whatever the canvas's shape; only the `aspect` uniform follows the size.
  const geometry = new THREE.PlaneGeometry(2, 2);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      center0: { value: new THREE.Vector2(0, 0) },
      center1: { value: new THREE.Vector2(0, 0) },
      center2: { value: new THREE.Vector2(0, 0) },
      center3: { value: new THREE.Vector2(0, 0) },
      scaleHi: { value: Math.fround(2.0) },
      scaleLo: { value: 0.0 },
      aspect: { value: 1 },
      zoom: { value: 1.0 },
      maxIterations: { value: MAX_ITER },
      iterationScale: { value: ITER_SCALE },
      iterationFloor: { value: ITER_FLOOR },
      debugMode: { value: 0.0 },
      blaRelaxFactor: { value: 100.0 },
      orbitRe: { value: orbitReTex },
      orbitIm: { value: orbitImTex },
      orbitCenter0: { value: new THREE.Vector2(0, 0) },
      orbitCenter1: { value: new THREE.Vector2(0, 0) },
      orbitCenter2: { value: new THREE.Vector2(0, 0) },
      orbitCenter3: { value: new THREE.Vector2(0, 0) },
      orbitLength: { value: MAX_ITER },
      blaAB: { value: blaABTex },
      blaABLo: { value: blaABLoTex },
      blaR: { value: blaRTex },
      blaRowOffsets: { value: new Float32Array(BLA_ROW_OFFSETS) },
      blaNumEntries: { value: new Float32Array(BLA_MAX_LEVELS) }
    },
    vertexShader,
    fragmentShader
  });
  scene.add(new THREE.Mesh(geometry, material));

  const navigation = new MandelbrotNavigation(material, canvas);

  let disposed = false;
  // The container's size in CSS pixels; 0 until it has been measured.
  let width = 0;
  let height = 0;
  let supersampled = false;
  let hasOrbit = false;
  let renderFrame = 0;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  let orbitFrame = 0;
  let pendingOrbit: { cx: DD; cy: DD; targetIter: number } | null = null;

  const applySize = () => {
    const ratio = Math.min(window.devicePixelRatio, 2);
    renderer.setPixelRatio(supersampled ? ratio * 2 : ratio);
    renderer.setSize(width, height, false);
  };

  // Coalesces any number of requests into one render on the next frame.
  const requestRender = () => {
    if (disposed || renderFrame) return;
    renderFrame = requestAnimationFrame(() => {
      renderFrame = 0;
      if (!width || !hasOrbit) return;
      renderer.render(scene, camera);
      canvas.style.visibility = "visible";
    });
  };

  // Any real activity drops the supersample, restarts the idle wait and queues a render.
  // Glide steps arrive here through the navigation's onRenderRequest.
  const markActive = () => {
    if (disposed) return;
    if (supersampled) {
      supersampled = false;
      applySize();
    }
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      idleTimer = undefined;
      // Only supersample once the glide has fully settled.
      if (navigation.animating || !width) return;
      supersampled = true;
      applySize();
      requestRender();
    }, IDLE_SUPERSAMPLE_MS);
    requestRender();
  };

  // Computes the reference orbit, then the BLA table derived from it, into the preallocated
  // buffers, so it can run on every pan or zoom transition without garbage.
  const updateOrbit = (cx: DD, cy: DD, targetIter: number) => {
    const length = computeReferenceOrbitQS(cx, cy, targetIter, orbitReData, orbitImData);
    orbitReTex.needsUpdate = true;
    orbitImTex.needsUpdate = true;

    buildBLA(length, orbitReData, orbitImData, { ab: blaAB, abLo: blaABLo, r: blaR, numEntries: blaNumEntries });
    blaABTex.needsUpdate = true;
    blaABLoTex.needsUpdate = true;
    blaRTex.needsUpdate = true;

    const numEntriesUniform = material.uniforms.blaNumEntries.value as Float32Array;
    for (let i = 0; i < BLA_MAX_LEVELS; i++) numEntriesUniform[i] = blaNumEntries[i];

    const cxQS = ddToQS(cx);
    const cyQS = ddToQS(cy);
    material.uniforms.orbitCenter0.value.set(cxQS[0], cyQS[0]);
    material.uniforms.orbitCenter1.value.set(cxQS[1], cyQS[1]);
    material.uniforms.orbitCenter2.value.set(cxQS[2], cyQS[2]);
    material.uniforms.orbitCenter3.value.set(cxQS[3], cyQS[3]);
    material.uniforms.orbitLength.value = length;
    hasOrbit = true;

    // length < targetIter means the reference orbit escaped early and BLA higher levels are likely all empty.
    events.onOrbit({ length, targetIter });
  };

  const runPendingOrbit = () => {
    const params = pendingOrbit;
    pendingOrbit = null;
    if (!params) return;
    updateOrbit(params.cx, params.cy, params.targetIter);
    markActive();
  };

  // A slow compute waits two frames so the loading line can paint before the main thread blocks:
  // the first lets React commit it, the second runs after the browser has painted it. Requests
  // made meanwhile coalesce; only the latest (cx, cy, targetIter) runs.
  const scheduleOrbit = (cx: DD, cy: DD, targetIter: number) => {
    pendingOrbit = { cx, cy, targetIter };
    if (orbitFrame) return;
    if (targetIter < LOADING_ITER_GATE) {
      runPendingOrbit();
      return;
    }
    events.onComputing(true);
    orbitFrame = requestAnimationFrame(() => {
      orbitFrame = requestAnimationFrame(() => {
        orbitFrame = 0;
        runPendingOrbit();
        events.onComputing(false);
      });
    });
  };

  navigation.onRenderRequest = markActive;
  navigation.onZoomChange = events.onZoom;
  navigation.onSettle = events.onSettle;
  navigation.onOrbitUpdate = scheduleOrbit;
  navigation.init();
  navigation.setView(view);
  navigation.triggerOrbitUpdate();

  const stopObserving = observeSize(container, (nextWidth, nextHeight) => {
    if (nextWidth === width && nextHeight === height) return;
    width = nextWidth;
    height = nextHeight;
    const aspect = width / height;
    material.uniforms.aspect.value = aspect;
    navigation.setAspect(aspect);
    // Back to the baseline resolution; the supersample pass returns once the view is idle again.
    supersampled = false;
    applySize();
    markActive();
  });

  return {
    zoomIn: () => {
      if (!disposed) navigation.zoomIn();
    },
    zoomOut: () => {
      if (!disposed) navigation.zoomOut();
    },
    move: (direction) => {
      if (!disposed) navigation.move(direction);
    },
    resetView: () => {
      if (!disposed) navigation.reset();
    },
    setDebug: (on) => {
      material.uniforms.debugMode.value = on ? 1.0 : 0.0;
      markActive();
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(renderFrame);
      cancelAnimationFrame(orbitFrame);
      clearTimeout(idleTimer);
      stopObserving();
      navigation.cleanup();
      geometry.dispose();
      material.dispose();
      for (const texture of textures) texture.dispose();
      ThreeCleanup.disposeRenderer(renderer);
    }
  };
}
