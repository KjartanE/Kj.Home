"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { usePausedRef } from "@/components/shell/session";
import type { Capture } from "@/lib/three/audio";
import { observeSize } from "@/lib/observe-size";
import { ThreeCleanup } from "@/lib/three/cleanup";
import { StereoAnalyser } from "./analyser";

/** The light look, now the only one: blue lines on white, the spectrum as red points blended additively. */
const LOOK = {
  background: 0xffffff,
  lineLeft: 0x0000ff,
  lineRight: 0x000088,
  spectrum: 0xff0000
};

const FFT_SIZE = 4096;
const MAX_PIXEL_RATIO = 2;
const FRAME_INTERVAL_MS = 1000 / 60;

/** A run of points parked at the right edge until the first reading moves them. */
function parkedGeometry(points: number, y: number): THREE.BufferGeometry {
  const positions = new Float32Array(points * 3);
  for (let i = 0; i < points; i++) {
    positions[i * 3] = 1;
    positions[i * 3 + 1] = y;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  return geometry;
}

function positionsOf(geometry: THREE.BufferGeometry): Float32Array {
  return geometry.getAttribute("position").array as Float32Array;
}

/** Draws one capture: both channels' waveforms and the spectrum, filling the frame. */
export default function WaveformScene({ capture }: { capture: Capture }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const pausedRef = usePausedRef();

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const analyser = new StereoAnalyser(capture, FFT_SIZE);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(LOOK.background);
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
    camera.position.z = 1;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance", alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    container.appendChild(renderer.domElement);

    const spectrumGeometry = parkedGeometry(analyser.points, -0.5);
    const spectrumMaterial = new THREE.PointsMaterial({
      color: LOOK.spectrum,
      size: 0.02,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 1,
      sizeAttenuation: false
    });
    const leftGeometry = parkedGeometry(analyser.points, 0);
    const rightGeometry = parkedGeometry(analyser.points, 0);
    const lineMaterial = (color: number) =>
      new THREE.LineBasicMaterial({
        color,
        linewidth: 2,
        transparent: true,
        opacity: 1,
        blending: THREE.NormalBlending
      });
    const leftMaterial = lineMaterial(LOOK.lineLeft);
    const rightMaterial = lineMaterial(LOOK.lineRight);

    scene.add(new THREE.Points(spectrumGeometry, spectrumMaterial));
    scene.add(new THREE.Line(leftGeometry, leftMaterial));
    scene.add(new THREE.Line(rightGeometry, rightMaterial));

    let disposed = false;
    let frame = 0;
    let last = 0;
    const animate = (time: number) => {
      if (disposed) return;
      frame = requestAnimationFrame(animate);
      const elapsed = time - last;
      if (pausedRef.current || elapsed < FRAME_INTERVAL_MS) return;
      last = time - (elapsed % FRAME_INTERVAL_MS);

      analyser.readLines(positionsOf(leftGeometry), positionsOf(rightGeometry));
      analyser.readSpectrum(positionsOf(spectrumGeometry));
      leftGeometry.getAttribute("position").needsUpdate = true;
      rightGeometry.getAttribute("position").needsUpdate = true;
      spectrumGeometry.getAttribute("position").needsUpdate = true;
      renderer.render(scene, camera);
    };
    frame = requestAnimationFrame(animate);

    const stopObserving = observeSize(container, (width, height) => {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
      renderer.setSize(width, height, false);
      camera.top = height / width;
      camera.bottom = -height / width;
      camera.updateProjectionMatrix();
      // Resizing clears the canvas: draw again so a paused picture stays.
      renderer.render(scene, camera);
    });

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      stopObserving();
      analyser.dispose();
      scene.clear();
      [spectrumGeometry, leftGeometry, rightGeometry].forEach((geometry) => geometry.dispose());
      [spectrumMaterial, leftMaterial, rightMaterial].forEach((material) => material.dispose());
      ThreeCleanup.disposeRenderer(renderer);
    };
  }, [capture, pausedRef]);

  return <div ref={containerRef} className="absolute inset-0" />;
}
