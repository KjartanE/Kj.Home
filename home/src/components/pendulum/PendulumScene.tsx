"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { NO_WEBGL, usePaper, usePausedRef } from "@/components/shell/contract";
import { observeSize } from "@/lib/observe-size";
import type { Paper } from "@/lib/paper";
import { ThreeCleanup } from "@/lib/three/cleanup";
import { DoublePendulum } from "./DoublePendulum";
import type { PendulumSettings } from "./settings";

/** The longest step one frame takes, so a throttled or hidden tab doesn't fling the pendulum. */
const MAX_STEP_SECONDS = 0.05;

interface PendulumSceneProps {
  settings: PendulumSettings;
  /** Called with one plain line when the scene can't run. */
  onError: (message: string) => void;
}

/**
 * A double pendulum hinged in the middle of the frame, one unit to a CSS pixel, over the Paper's ruling or on the
 * plain Paper, its arms in the Paper's ink.
 */
export function PendulumScene({ settings, onError }: PendulumSceneProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const settingsRef = useRef(settings);
  const paper = usePaper();
  const paperRef = useRef(paper);
  const pausedRef = usePausedRef();

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    paperRef.current = paper;
  }, [paper]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      onError(NO_WEBGL);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const canvas = renderer.domElement;
    canvas.style.display = "block";
    container.appendChild(canvas);

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 1000);
    camera.position.z = 100;
    const pendulum = new DoublePendulum(scene);

    let applied: PendulumSettings | null = null;
    let appliedPaper: Paper | null = null;
    const applySettings = (): boolean => {
      if (settingsRef.current === applied && paperRef.current === appliedPaper) return false;
      applied = settingsRef.current;
      appliedPaper = paperRef.current;
      pendulum.apply(applied);
      pendulum.setInk(appliedPaper.ink);
      // The canvas has alpha: left clear, the Paper's ruling shows through wherever the pendulum isn't drawn.
      scene.background = applied.grid ? null : new THREE.Color(appliedPaper.paper);
      return true;
    };

    let sized = false;
    const stopObserving = observeSize(container, (width, height) => {
      camera.left = -width / 2;
      camera.right = width / 2;
      camera.top = height / 2;
      camera.bottom = -height / 2;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
      applySettings();
      pendulum.setArmLength(Math.min(width, height) / 5);
      sized = true;
      // Resizing clears the canvas: draw now, so a paused frame never shows it blank.
      renderer.render(scene, camera);
    });

    // The pointer relative to the hinge in the middle of the canvas, y up.
    const aim = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pendulum.aim(event.clientX - (rect.left + rect.width / 2), -(event.clientY - (rect.top + rect.height / 2)));
    };
    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      aim(event);
      pendulum.hold();
    };
    const onPointerUp = () => pendulum.release();
    canvas.addEventListener("pointermove", aim);
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointerleave", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerUp);

    let frame = 0;
    let disposed = false;
    let last: number | null = null;
    const tick = (now: number) => {
      if (disposed) return;
      frame = requestAnimationFrame(tick);
      const seconds = last === null ? 0 : Math.min((now - last) / 1000, MAX_STEP_SECONDS);
      last = now;
      if (!sized) return;
      const settingsChanged = applySettings();
      const moved = pendulum.update(seconds, pausedRef.current);
      if (moved || settingsChanged) renderer.render(scene, camera);
    };
    frame = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      stopObserving();
      canvas.removeEventListener("pointermove", aim);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointerleave", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      pendulum.dispose();
      ThreeCleanup.disposeRenderer(renderer);
    };
  }, [onError, pausedRef]);

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} className="absolute inset-0 touch-none" />
    </div>
  );
}
