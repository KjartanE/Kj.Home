"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { usePausedRef } from "@/components/shell/session";
import { observeSize } from "@/lib/observe-size";
import { ThreeCleanup } from "@/lib/three/cleanup";
import { buildKaleidoscopePenrose } from "./lib/buildKaleidoscopePenrose";
import { createKaleidoscopeMaterial } from "./shaders/kaleidoscopeMaterial";
import { DEFLATION, LAYERS, type KaleidoscopeSettings } from "./settings";

const PHI = (1 + Math.sqrt(5)) / 2;
const FOV = 60;
/** Room around the tiling, as a multiple of its radius. */
const MARGIN = 1.25;
/** The most the clock moves in one frame, so a throttled or hidden tab doesn't jump ahead. */
const MAX_STEP_SECONDS = 0.1;
/** A click while paused shows its ripple this many seconds in, held still until play. */
const PAUSED_RIPPLE_AGE = 0.3;

// Golden-ratio harmonic rotation per layer; signs alternate so layers
// counter-rotate against each other. Layer 0 is stationary so the overall
// composition has an anchor.
function rotationFactor(i: number): number {
  if (i === 0) return 0;
  const sign = i % 2 === 0 ? 1 : -1;
  return sign * Math.pow(PHI, (i - 1) / 2);
}

function hueForLayer(i: number, layerCount: number, baseHue: number, hueSpread: number): number {
  if (layerCount <= 1) return baseHue;
  const t = i / (layerCount - 1) - 0.5;
  return (((baseHue + t * hueSpread) % 1) + 1) % 1;
}

/** A saved whole number, kept inside the range the Sketch can draw. */
function clampWhole(value: number, { min, max }: { min: number; max: number }): number {
  return Math.min(max, Math.max(min, Math.round(value)));
}

interface PenroseSceneProps {
  settings: KaleidoscopeSettings;
  /** Called with one plain line when the scene can't run. */
  onError: (message: string) => void;
}

/**
 * Counter-rotating Penrose tilings, added together on a near-black ground. A click sends a ripple
 * out from where it lands. One renderer lives for the whole mount; a new deflation only swaps the geometry.
 */
export function PenroseScene({ settings, onError }: PenroseSceneProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const settingsRef = useRef(settings);
  const pausedRef = usePausedRef();

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    } catch {
      onError("webgl is not available in this browser");
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const canvas = renderer.domElement;
    canvas.style.display = "block";
    container.appendChild(canvas);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x050505);
    const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 20000);

    let deflation = clampWhole(settingsRef.current.deflation, DEFLATION);
    let tiling = buildKaleidoscopePenrose(deflation);

    // One mesh per possible layer, all sharing the tiling; the layer count only changes which are visible.
    const layers = Array.from({ length: LAYERS.max }, (_, i) => {
      // Outer layers are slightly dimmer so the centre one reads as the anchor.
      const material = createKaleidoscopeMaterial(new THREE.Color(), 1, 1 - (i / LAYERS.max) * 0.35);
      const mesh = new THREE.LineSegments(tiling.geometry, material);
      mesh.visible = false;
      scene.add(mesh);
      return { mesh, material };
    });

    let width = 1;
    let height = 1;
    let sized = false;

    const fitCamera = () => {
      camera.aspect = width / height;
      // The whole tiling fits along the frame's shorter side.
      const halfHeight = (tiling.maxRadius * MARGIN) / Math.min(1, camera.aspect);
      camera.position.set(0, 0, halfHeight / Math.tan(THREE.MathUtils.degToRad(FOV / 2)));
      camera.updateProjectionMatrix();
    };

    let applied: KaleidoscopeSettings | null = null;
    const apply = (next: KaleidoscopeSettings) => {
      applied = next;
      const nextDeflation = clampWhole(next.deflation, DEFLATION);
      if (nextDeflation !== deflation) {
        const previous = tiling.geometry;
        deflation = nextDeflation;
        tiling = buildKaleidoscopePenrose(deflation);
        for (const { mesh } of layers) mesh.geometry = tiling.geometry;
        previous.dispose();
        fitCamera();
      }
      const count = clampWhole(next.layerCount, LAYERS);
      layers.forEach(({ mesh, material }, i) => {
        mesh.visible = i < count;
        const hue = hueForLayer(i, count, next.baseHue, next.hueSpread);
        material.uniforms.layerColor.value.setHSL(hue, next.saturation, next.lightness);
      });
    };

    // Both stand still while paused: `clock` drives the ripples, `turn` the layers' rotation.
    let clock = 0;
    let turn = 0;
    const draw = () => {
      if (settingsRef.current !== applied) apply(settingsRef.current);
      layers.forEach(({ mesh, material }, i) => {
        mesh.rotation.z = turn * rotationFactor(i);
        material.uniforms.time.value = clock;
      });
      renderer.render(scene, camera);
    };

    const stopObserving = observeSize(container, (w, h) => {
      width = w;
      height = h;
      sized = true;
      renderer.setSize(w, h);
      fitCamera();
      const distanceScale = 1 / Math.max(w, h);
      for (const { material } of layers) material.uniforms.distanceScale.value = distanceScale;
      // Resizing clears the canvas: draw now, so a paused frame never shows it blank.
      draw();
    });

    // A click lands on the tiling's plane and starts a ripple there on every layer.
    const raycaster = new THREE.Raycaster();
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    const pointer = new THREE.Vector2();
    const hit = new THREE.Vector3();
    let rippled = false;
    const onPointerDown = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointer.set(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(pointer, camera);
      if (!raycaster.ray.intersectPlane(plane, hit)) return;
      const start = pausedRef.current ? clock - PAUSED_RIPPLE_AGE : clock;
      for (const { material } of layers) material.uniforms.pulse.value.set(hit.x, hit.y, start);
      rippled = true;
    };
    canvas.addEventListener("pointerdown", onPointerDown);

    let frame = 0;
    let disposed = false;
    let last: number | null = null;
    const tick = (now: number) => {
      if (disposed) return;
      frame = requestAnimationFrame(tick);
      const seconds = last === null ? 0 : Math.min((now - last) / 1000, MAX_STEP_SECONDS);
      last = now;
      const moving = !pausedRef.current;
      if (moving) {
        clock += seconds;
        turn += seconds * settingsRef.current.rotationSpeed;
      }
      // While paused, draw only when something was changed by hand.
      if (sized && (moving || rippled || settingsRef.current !== applied)) {
        rippled = false;
        draw();
      }
    };
    frame = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      stopObserving();
      canvas.removeEventListener("pointerdown", onPointerDown);
      tiling.geometry.dispose();
      for (const { material } of layers) material.dispose();
      ThreeCleanup.disposeRenderer(renderer);
    };
  }, [onError, pausedRef]);

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} className="absolute inset-0 cursor-crosshair" />
    </div>
  );
}
