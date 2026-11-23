"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { SketchControls, SketchStatus } from "@/components/shell/session";
import { Hint } from "@/components/ui/controls";
import { useSavedState } from "@/hooks/useSavedState";
import { observeSize } from "@/lib/observe-size";
import { ThreeCleanup } from "@/lib/three/cleanup";

/** The dots sit 16 apart along each edge of a 1024 cube: 64 × 64 × 64 of them. */
const CUBE_SIZE = 1024;
const SPACING = 16;

interface Point {
  x: number;
  y: number;
  z: number;
}

/** Saved state: where the camera is and the point it orbits. It opens just in front of the centre. */
const DEFAULTS: { camera: Point; target: Point } = {
  camera: { x: 512, y: 512, z: 512.1 },
  target: { x: 512, y: 512, z: 512 }
};

/** Every dot's position, x-major then y then z, in one flat buffer. */
function dotPositions(): Float32Array {
  const perEdge = Math.floor(CUBE_SIZE / SPACING);
  const positions = new Float32Array(perEdge ** 3 * 3);
  let i = 0;
  for (let x = 0; x < perEdge; x++) {
    for (let y = 0; y < perEdge; y++) {
      for (let z = 0; z < perEdge; z++) {
        positions[i++] = x * SPACING;
        positions[i++] = y * SPACING;
        positions[i++] = z * SPACING;
      }
    }
  }
  return positions;
}

const isFinitePoint = ({ x, y, z }: Point) => Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z);

/** A saved camera that OrbitControls can use: finite, and not sitting on its own target. */
function usable(view: typeof DEFAULTS): typeof DEFAULTS {
  const { camera, target } = view;
  const distance = Math.hypot(camera.x - target.x, camera.y - target.y, camera.z - target.z);
  return isFinitePoint(camera) && isFinitePoint(target) && distance > 1e-6 ? view : DEFAULTS;
}

const toPoint = (vector: THREE.Vector3): Point => ({ x: vector.x, y: vector.y, z: vector.z });

/** A green dot-matrix cube in the dark. Nothing moves on its own; it redraws only when the camera does. */
export default function CubeSketch() {
  const [saved, setSaved] = useSavedState("cube", DEFAULTS, 1);
  // The camera the Sketch opens with. From then on OrbitControls owns it and the Sketch saves where it settles.
  const [opening] = useState(saved);
  const containerRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      // No WebGL here: say so in the Rail rather than break the page.
      let cancelled = false;
      queueMicrotask(() => {
        if (!cancelled) setFailed(true);
      });
      return () => {
        cancelled = true;
      };
    }
    const canvas = renderer.domElement;
    canvas.style.cssText = "position:absolute;inset:0;display:block;width:100%;height:100%";

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(75, 1, 0.1, 10000);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(dotPositions(), 3));
    const material = new THREE.PointsMaterial({ size: 0.1, color: 0x00ff00 });
    scene.add(new THREE.Points(geometry, material));

    const view = usable(opening);
    camera.position.set(view.camera.x, view.camera.y, view.camera.z);
    // Made while the canvas is still detached: OrbitControls watches the Control key on the canvas's
    // root node, which is then the canvas itself rather than the document.
    const controls = new OrbitControls(camera, canvas);
    controls.target.set(view.target.x, view.target.y, view.target.z);
    controls.update();
    container.appendChild(canvas);

    // The container's size in CSS pixels; 0 until it has been measured.
    let width = 0;
    let height = 0;
    let frame = 0;
    const requestRender = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (width) renderer.render(scene, camera);
      });
    };
    const save = () => setSaved({ camera: toPoint(camera.position), target: toPoint(controls.target) });

    const stopObserving = observeSize(container, (nextWidth, nextHeight) => {
      if (nextWidth === width && nextHeight === height) return;
      width = nextWidth;
      height = nextHeight;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setSize(width, height, false);
      requestRender();
    });
    controls.addEventListener("change", requestRender);
    controls.addEventListener("end", save);

    return () => {
      cancelAnimationFrame(frame);
      stopObserving();
      controls.removeEventListener("change", requestRender);
      controls.removeEventListener("end", save);
      controls.dispose();
      geometry.dispose();
      material.dispose();
      ThreeCleanup.disposeRenderer(renderer);
    };
  }, [opening, setSaved]);

  return (
    <>
      <div ref={containerRef} className="relative h-full w-full" />
      {failed ? (
        <SketchStatus>webgl is not available here</SketchStatus>
      ) : (
        <SketchControls>
          <Hint className="pt-3">
            drag to orbit · scroll to zoom
            <br />
            right-drag to pan
          </Hint>
        </SketchControls>
      )}
    </>
  );
}
