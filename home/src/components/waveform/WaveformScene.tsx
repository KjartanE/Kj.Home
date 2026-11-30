"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { usePaper, usePausedRef } from "@/components/shell/contract";
import type { Capture } from "@/lib/audio";
import { observeBox, type PageBox } from "@/lib/observe-size";
import type { Paper } from "@/lib/paper";
import { heavyRule } from "@/lib/ruling";
import { ThreeCleanup } from "@/lib/three/cleanup";
import { StereoAnalyser } from "./analyser";
import { waveLayout, type Rule, type Ruling } from "./layout";

/**
 * Blue pens for the two channels' lines, red for the spectrum's points. Neither blue reads on dark grey, so the dark
 * Paper takes lighter shades of them: each about as far above it as the blue is below white, the left channel's a mid
 * blue and the right's a pale one, so the right stays the stronger line. Red reads on both.
 */
const INK = {
  light: { left: 0x0000ff, right: 0x000088, spectrum: 0xff0000 },
  dark: { left: 0x598cfe, right: 0xb6cefe, spectrum: 0xff0000 }
};

const FFT_SIZE = 4096;
const MAX_PIXEL_RATIO = 2;
const FRAME_INTERVAL_MS = 1000 / 60;

/** A run of points parked off the canvas until the first reading moves them. */
function parkedGeometry(points: number): THREE.BufferGeometry {
  const positions = new Float32Array(points * 3);
  for (let i = 0; i < points; i++) positions[i * 3] = 2;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  return geometry;
}

function positionsOf(geometry: THREE.BufferGeometry): Float32Array {
  return geometry.getAttribute("position").array as Float32Array;
}

/**
 * A position in device pixels snapped to a whole one, as browsers snap boxes and rules: halfway rounds up. The
 * thousandth keeps a box's float error (468.49997 for 468.5) from rounding it the other way.
 */
function snap(devicePixels: number): number {
  return Math.round(devicePixels + 1e-3);
}

/**
 * Whether the browser lays a background out in its box snapped to device pixels, as Firefox does, so the Stage's own
 * rules move with its snapped middle. Chrome and Safari lay it out in the exact box.
 */
const SNAPS_BACKGROUNDS = typeof CSS !== "undefined" && CSS.supports("-moz-appearance", "none");

/** How the Stage holding `container` is ruled: fullscreen, in the frame with its bold rules, or on narrow screens without. */
function rulingAround(container: HTMLElement): Ruling {
  const stage = container.closest("[data-stage]");
  if (!stage) return "paper";
  if (stage.matches(":fullscreen")) return "fullscreen";
  return getComputedStyle(stage).backgroundImage === "none" ? "paper" : "frame";
}

interface WaveformSceneProps {
  capture: Capture;
  /** On, the canvas is left clear, so the Paper's ruling shows wherever nothing is drawn; off, it is the plain Paper. */
  grid: boolean;
}

/**
 * Draws one capture: both channels' waveforms and the spectrum, across the frame, resting on the ruling at silence
 * (see `waveLayout`). The canvas is drawn one unit to a device pixel, so each rule the drawing rests on can be put on
 * the row of device pixels the browser draws that rule on, whatever the pixel ratio.
 */
export default function WaveformScene({ capture, grid }: WaveformSceneProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const pausedRef = usePausedRef();
  const gridRef = useRef(grid);
  const paper = usePaper();
  const paperRef = useRef(paper);
  // Draws the picture as it stands, for a change that comes while it's paused.
  const redrawRef = useRef<() => void>(() => {});

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const analyser = new StereoAnalyser(capture, FFT_SIZE);

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
    camera.position.z = 1;

    // Alpha, so a clear canvas shows the Paper's ruling through it. The canvas fills the container exactly, and its
    // drawing buffer is sized to the device pixels the browser draws that box with (the renderer's ratio stays 1).
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    renderer.domElement.style.cssText = "display:block;width:100%;height:100%";
    container.appendChild(renderer.domElement);

    const spectrumGeometry = parkedGeometry(analyser.points);
    // Blended normally: they used to be added onto the white, where red stays white, so the spectrum never showed in
    // the light look. Each point is as tall as the rule under the spectrum's floor (set with the layout below).
    const spectrumMaterial = new THREE.PointsMaterial({ size: 1, sizeAttenuation: false });
    const leftGeometry = parkedGeometry(analyser.points);
    const rightGeometry = parkedGeometry(analyser.points);
    const leftMaterial = new THREE.LineBasicMaterial();
    const rightMaterial = new THREE.LineBasicMaterial();

    const spectrum = new THREE.Points(spectrumGeometry, spectrumMaterial);
    const left = new THREE.Line(leftGeometry, leftMaterial);
    const right = new THREE.Line(rightGeometry, rightMaterial);
    for (const object of [spectrum, left, right]) {
      // Their bounds are never recomputed as the readings move them, so never cull them by those.
      object.frustumCulled = false;
      scene.add(object);
    }

    // The pens and the background for the Paper the picture is drawn on, set again only when the Paper changes.
    const background = new THREE.Color();
    let inked: Paper | null = null;
    const draw = () => {
      const paper = paperRef.current;
      if (paper !== inked) {
        inked = paper;
        const ink = paper.dark ? INK.dark : INK.light;
        leftMaterial.color.setHex(ink.left);
        rightMaterial.color.setHex(ink.right);
        spectrumMaterial.color.setHex(ink.spectrum);
        background.set(paper.paper);
      }
      scene.background = gridRef.current ? null : background;
      renderer.render(scene, camera);
    };
    redrawRef.current = draw;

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
      draw();
    };
    frame = requestAnimationFrame(animate);

    // Where a line's last point is: it runs across -1…1 in steps of 2 / points.
    const lastX = 1 - 2 / analyser.points;

    const place = (box: PageBox) => {
      // The drawing buffer covers the device pixels under the canvas's box one to one (up to MAX_PIXEL_RATIO, past
      // which the browser scales it). Its size is the browser's own where it says and that agrees with the box (not
      // under DevTools' emulated ratios); otherwise from the device pixel under the box's top-left edge to the one
      // under its bottom-right, as Firefox snaps a box whose edges fall between device pixels.
      const ratio = Math.min(box.ratio, MAX_PIXEL_RATIO);
      const y0 = snap(box.top * ratio);
      const theirs = ratio === box.ratio ? box.devicePixels : null;
      const size = (exact: number, reported: number | undefined, snapped: number) =>
        Math.max(1, reported !== undefined && Math.abs(reported - exact) <= 1 ? reported : snapped);
      const width = size(
        box.width * ratio,
        theirs?.width,
        snap((box.left + box.width) * ratio) - snap(box.left * ratio)
      );
      const height = size(box.height * ratio, theirs?.height, snap((box.top + box.height) * ratio) - y0);
      renderer.setSize(width, height, false);
      // One unit to a pixel of the buffer, from its top-left corner, y up.
      camera.left = 0;
      camera.right = width;
      camera.top = 0;
      camera.bottom = -height;
      camera.updateProjectionMatrix();

      // Where a rule's band is centred in the buffer. The Paper's rules are placed from the page's corner, the Stage's
      // own from its middle: in Firefox, after it has snapped the Stage's box to device pixels as the buffer is, so
      // they move by half of whatever the snapping added to its height.
      const slack = SNAPS_BACKGROUNDS ? (height - box.height * ratio) / 2 : 0;
      const centre = (rule: Rule) =>
        rule.stage ? (rule.at + 0.5 - box.top) * ratio + slack : (rule.at + 0.5) * ratio - y0;
      // A band is drawn a pixel or two tall depending on where it falls (Firefox in whole pixels, Chrome shaded), but
      // always over the pixel at its centre: `size` pixels centred there, as near as whole pixels allow. A centre
      // exactly between two pixels goes to the upper one, which Chrome shades the darker.
      const pixelsAt = (rule: Rule, size: number) => Math.ceil(centre(rule) - size / 2 - 0.5 - 1e-3) + size / 2;

      const layout = waveLayout(box, rulingAround(container), heavyRule());
      const amplitude = layout.amplitude * ratio;
      // A line is a pixel thick: each rests in the pixel at the centre of its rule.
      const leftZero = pixelsAt(layout.leftZero, 1);
      const rightZero = pixelsAt(layout.rightZero, 1);
      // The spectrum's points are a pixel, or at 2× the two pixels of its rule, so at rest they cover the floor.
      const pointSize = Math.max(1, Math.floor(ratio));
      const floor = pixelsAt(layout.spectrumFloor, pointSize);
      spectrumMaterial.size = pointSize;

      // Every line runs the buffer's full width, its first point on the left edge and its last on the right.
      const spanX = width / (lastX + 1);
      left.position.set(spanX, -leftZero, 0);
      right.position.set(spanX, -rightZero, 0);
      spectrum.position.set(spanX, -floor, 0);
      left.scale.set(spanX, amplitude, 1);
      right.scale.set(spanX, amplitude, 1);
      // A bin at full level reaches the left channel's zero.
      spectrum.scale.set(spanX, floor - leftZero, 1);

      // Resizing clears the canvas: draw again so a paused picture stays.
      draw();
    };
    const stopObserving = observeBox(container, place);

    return () => {
      disposed = true;
      redrawRef.current = () => {};
      cancelAnimationFrame(frame);
      stopObserving();
      analyser.dispose();
      scene.clear();
      [spectrumGeometry, leftGeometry, rightGeometry].forEach((geometry) => geometry.dispose());
      [spectrumMaterial, leftMaterial, rightMaterial].forEach((material) => material.dispose());
      ThreeCleanup.disposeRenderer(renderer);
    };
  }, [capture, pausedRef]);

  useEffect(() => {
    gridRef.current = grid;
    redrawRef.current();
  }, [grid]);

  useEffect(() => {
    paperRef.current = paper;
    redrawRef.current();
  }, [paper]);

  return <div ref={containerRef} className="absolute inset-0" />;
}
