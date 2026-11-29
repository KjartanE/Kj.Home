"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { NO_WEBGL, SketchControls, SketchStatus, usePaper, useSketchFailure } from "@/components/shell/contract";
import { ControlGroup, Hint } from "@/components/ui/controls";
import { Switch } from "@/components/ui/switch";
import { useSavedState } from "@/hooks/useSavedState";
import { observeSize } from "@/lib/observe-size";
import { ThreeCleanup } from "@/lib/three/cleanup";

/** The dots sit 64 apart along each edge of a 1024 cube: 16 × 16 × 16 of them, few enough to read as ink. */
const CUBE_SIZE = 1024;
const SPACING = 32;
const PER_EDGE = Math.floor(CUBE_SIZE / SPACING);
/** The lattice's centre on each axis, and how far its corners reach from it. */
const CENTRE = ((PER_EDGE - 1) * SPACING) / 2;
const REACH = Math.sqrt(3) * CENTRE;

interface Point {
  x: number;
  y: number;
  z: number;
}

interface CubeSettings {
  camera: Point;
  target: Point;
  /** On, the cube is drawn over the Paper's ruling; off, on the plain Paper. */
  grid: boolean;
}

/** Saved state: where the camera is and the point it orbits. It opens outside the cube, above and to one side. */
const DEFAULTS: CubeSettings = {
  camera: { x: 1900, y: 1500, z: 2300 },
  target: { x: CENTRE, y: CENTRE, z: CENTRE },
  grid: true
};

const vertexShader = /* glsl */ `
  uniform float near;
  uniform float far;
  /** Device pixels per CSS pixel. */
  uniform float ratio;
  varying float vFar;
  /** The dot's radius and the point drawn around it, in device pixels. */
  varying float vRadius;
  varying float vSize;

  void main() {
    vec4 eye = modelViewMatrix * vec4(position, 1.0);
    // 0 for the nearest dots, 1 for the furthest: further dots are smaller and fainter, as pencil is with distance.
    vFar = clamp((-eye.z - near) / max(far - near, 1.0), 0.0, 1.0);
    vRadius = (1.7 - 0.8 * vFar) * ratio;
    // A pixel to spare all round, so the rim's antialiasing doesn't eat into the dot.
    vSize = 2.0 * vRadius + 2.0;
    gl_PointSize = vSize;
    gl_Position = projectionMatrix * eye;
  }
`;

// The ink arrives as sRGB and is written as it is.
const fragmentShader = /* glsl */ `
  uniform vec3 ink;
  varying float vFar;
  varying float vRadius;
  varying float vSize;

  void main() {
    // A round dot, its rim antialiased over a device pixel.
    float fromCentre = length(gl_PointCoord - 0.5) * vSize;
    float alpha = (0.95 - 0.7 * vFar) * clamp(vRadius + 0.5 - fromCentre, 0.0, 1.0);
    if (alpha <= 0.0) discard;
    gl_FragColor = vec4(ink, alpha);
  }
`;

/** Every dot's position, x-major then y then z, in one flat buffer. */
function dotPositions(): Float32Array {
  const positions = new Float32Array(PER_EDGE ** 3 * 3);
  let i = 0;
  for (let x = 0; x < PER_EDGE; x++) {
    for (let y = 0; y < PER_EDGE; y++) {
      for (let z = 0; z < PER_EDGE; z++) {
        positions[i++] = x * SPACING;
        positions[i++] = y * SPACING;
        positions[i++] = z * SPACING;
      }
    }
  }
  return positions;
}

/** `css` (any CSS colour) as the 0–1 sRGB channels the shader writes straight to the canvas. */
function srgb(css: string, into: THREE.Vector3): THREE.Vector3 {
  const channels = { r: 0, g: 0, b: 0 };
  new THREE.Color(css).getRGB(channels, THREE.SRGBColorSpace);
  return into.set(channels.r, channels.g, channels.b);
}

const isFinitePoint = ({ x, y, z }: Point) => Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z);

/** A saved camera that OrbitControls can use: finite, and not sitting on its own target. */
function usable({ camera, target }: CubeSettings): Pick<CubeSettings, "camera" | "target"> {
  const distance = Math.hypot(camera.x - target.x, camera.y - target.y, camera.z - target.z);
  return isFinitePoint(camera) && isFinitePoint(target) && distance > 1e-6 ? { camera, target } : DEFAULTS;
}

const toPoint = (vector: THREE.Vector3): Point => ({ x: vector.x, y: vector.y, z: vector.z });

/** A dot-matrix cube drawn in the Paper's ink. Nothing moves on its own; it redraws only when the camera (or the Paper) does. */
export default function CubeSketch() {
  const [saved, setSaved] = useSavedState("cube", DEFAULTS, 1);
  // The camera the Sketch opens with. From then on OrbitControls owns it and the Sketch saves where it settles.
  const [opening] = useState(saved);
  const containerRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef(saved.grid);
  const paper = usePaper();
  const paperRef = useRef(paper);
  const requestRenderRef = useRef<() => void>(() => {});
  const [failure, fail] = useSketchFailure();

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      // A clear canvas, so the Paper's ruling shows through between the dots.
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      // No WebGL here: say so in the Rail rather than break the page.
      fail(NO_WEBGL);
      return;
    }
    const canvas = renderer.domElement;
    canvas.style.cssText = "position:absolute;inset:0;display:block;width:100%;height:100%";

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 10000);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(dotPositions(), 3));
    const uniforms = {
      // The Paper's ink, set before each render.
      ink: { value: new THREE.Vector3() },
      near: { value: 0 },
      far: { value: 1 },
      ratio: { value: 1 }
    };
    const material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false
    });
    scene.add(new THREE.Points(geometry, material));
    const centre = new THREE.Vector3(CENTRE, CENTRE, CENTRE);
    const background = new THREE.Color();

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
        if (!width) return;
        // The dots fade from the cube's nearest corner to its furthest, wherever the camera is.
        const distance = camera.position.distanceTo(centre);
        uniforms.near.value = Math.max(camera.near, distance - REACH);
        uniforms.far.value = distance + REACH;
        srgb(paperRef.current.ink, uniforms.ink.value);
        scene.background = gridRef.current ? null : background.set(paperRef.current.paper);
        renderer.render(scene, camera);
      });
    };
    requestRenderRef.current = requestRender;
    const save = () =>
      setSaved((current) => ({ ...current, camera: toPoint(camera.position), target: toPoint(controls.target) }));

    const stopObserving = observeSize(container, (nextWidth, nextHeight) => {
      if (nextWidth === width && nextHeight === height) return;
      width = nextWidth;
      height = nextHeight;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      uniforms.ratio.value = renderer.getPixelRatio();
      renderer.setSize(width, height, false);
      requestRender();
    });
    controls.addEventListener("change", requestRender);
    controls.addEventListener("end", save);

    return () => {
      requestRenderRef.current = () => {};
      cancelAnimationFrame(frame);
      stopObserving();
      controls.removeEventListener("change", requestRender);
      controls.removeEventListener("end", save);
      controls.dispose();
      geometry.dispose();
      material.dispose();
      ThreeCleanup.disposeRenderer(renderer);
    };
  }, [opening, setSaved, fail]);

  useEffect(() => {
    gridRef.current = saved.grid;
    requestRenderRef.current();
  }, [saved.grid]);

  useEffect(() => {
    paperRef.current = paper;
    requestRenderRef.current();
  }, [paper]);

  return (
    <>
      <div ref={containerRef} className="relative h-full w-full" />
      {failure ? (
        <SketchStatus>{failure}</SketchStatus>
      ) : (
        <SketchControls>
          <ControlGroup>
            <Switch checked={saved.grid} onCheckedChange={(grid) => setSaved((current) => ({ ...current, grid }))}>
              grid
            </Switch>
          </ControlGroup>
          <ControlGroup>
            <Hint>drag to orbit · right-drag to pan · scroll to zoom</Hint>
          </ControlGroup>
        </SketchControls>
      )}
    </>
  );
}
