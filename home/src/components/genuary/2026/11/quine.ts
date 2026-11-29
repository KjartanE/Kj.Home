import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { PortProps, PortSketch } from "@/components/genuary/port/PortCanvas";

/*
 * Genuary 2026, day 11, "Quine": a torus wearing its own source code, turning slowly under one light; drag to orbit
 * it. Ported from the January sketch, which wore its own source; this port wears this file. Q holds the file with Q
 * itself left out, and getSource puts Q back in its place, so the text on the torus is exactly the file you could open.
 */

const Q = `import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { PortProps, PortSketch } from "@/components/genuary/port/PortCanvas";

/*
 * Genuary 2026, day 11, "Quine": a torus wearing its own source code, turning slowly under one light; drag to orbit
 * it. Ported from the January sketch, which wore its own source; this port wears this file. Q holds the file with Q
 * itself left out, and getSource puts Q back in its place, so the text on the torus is exactly the file you could open.
 */

const Q = ~;

/** This file's own text: Q, with Q put back in its place between ticks. */
export function getSource(): string {
  const tick = String.fromCharCode(96);
  return Q.replace("~", tick + Q + tick);
}

/** The text in white monospace on black, wrapped by characters and as large as fills the canvas, as January did it. */
function createTextTexture(text: string, width: number, height: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, width, height);
  const fontSize = Math.sqrt((width * height) / (text.length * 0.6 * 1.3));
  const charsPerLine = Math.floor(width / (fontSize * 0.6));
  ctx.font = fontSize + "px Courier New, monospace";
  ctx.fillStyle = "#ffffff";
  ctx.textBaseline = "top";
  for (let i = 0, y = 0; i < text.length && y < height; i += charsPerLine, y += fontSize * 1.3)
    ctx.fillText(text.slice(i, i + charsPerLine), 2, y);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

/**
 * January's sketch: the torus in its own source under an ambient glow and one light, drawn as three.js 0.147 drew it
 * then (colours used as written, lights at their old strength), seen from the eye given until the visitor orbits it.
 */
export function sketch(eye: [number, number, number] = [0, 3, 6]): PortSketch<PortProps> {
  return ({ canvas }) => {
    THREE.ColorManagement.enabled = false;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    renderer.setClearColor("#0a0a0a", 1);
    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
    camera.position.set(eye[0], eye[1], eye[2]);
    camera.lookAt(0, 0, 0);
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.minDistance = 3;
    controls.maxDistance = 15;
    const scene = new THREE.Scene();
    const textTexture = createTextTexture(getSource(), 2048, 1024);
    const torusGeometry = new THREE.TorusGeometry(2, 0.8, 64, 128);
    const torusMaterial = new THREE.MeshStandardMaterial({
      map: textTexture,
      roughness: 0.3,
      metalness: 0.01,
      emissive: "#111111",
      emissiveMap: textTexture,
      emissiveIntensity: 0.3
    });
    const torus = new THREE.Mesh(torusGeometry, torusMaterial);
    torus.rotation.x = Math.PI * 0.15;
    scene.add(torus);
    scene.add(new THREE.AmbientLight("#ffffff", 0.15 * Math.PI));
    const mainLight = new THREE.DirectionalLight("#ffffff", 2.5 * Math.PI);
    mainLight.position.set(5, 8, 4);
    scene.add(mainLight);
    THREE.ColorManagement.enabled = true;
    // Orbiting while paused draws at once.
    const draw = () => renderer.render(scene, camera);
    controls.addEventListener("change", draw);
    return {
      resize({ pixelRatio, viewportWidth, viewportHeight }) {
        renderer.setPixelRatio(pixelRatio);
        renderer.setSize(viewportWidth, viewportHeight, false);
        camera.aspect = viewportWidth / viewportHeight;
        camera.updateProjectionMatrix();
      },
      render({ time }) {
        torus.rotation.y = time * 0.15;
        torus.rotation.z = Math.sin(time * 0.1) * 0.05;
        controls.update();
        draw();
      },
      unload() {
        controls.removeEventListener("change", draw);
        controls.dispose();
        renderer.dispose();
        textTexture.dispose();
        torusGeometry.dispose();
        torusMaterial.dispose();
      }
    };
  };
}
`;

/** This file's own text: Q, with Q put back in its place between ticks. */
export function getSource(): string {
  const tick = String.fromCharCode(96);
  return Q.replace("~", tick + Q + tick);
}

/** The text in white monospace on black, wrapped by characters and as large as fills the canvas, as January did it. */
function createTextTexture(text: string, width: number, height: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, width, height);
  const fontSize = Math.sqrt((width * height) / (text.length * 0.6 * 1.3));
  const charsPerLine = Math.floor(width / (fontSize * 0.6));
  ctx.font = fontSize + "px Courier New, monospace";
  ctx.fillStyle = "#ffffff";
  ctx.textBaseline = "top";
  for (let i = 0, y = 0; i < text.length && y < height; i += charsPerLine, y += fontSize * 1.3)
    ctx.fillText(text.slice(i, i + charsPerLine), 2, y);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

/**
 * January's sketch: the torus in its own source under an ambient glow and one light, drawn as three.js 0.147 drew it
 * then (colours used as written, lights at their old strength), seen from the eye given until the visitor orbits it.
 */
export function sketch(eye: [number, number, number] = [0, 3, 6]): PortSketch<PortProps> {
  return ({ canvas }) => {
    THREE.ColorManagement.enabled = false;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    renderer.setClearColor("#0a0a0a", 1);
    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
    camera.position.set(eye[0], eye[1], eye[2]);
    camera.lookAt(0, 0, 0);
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.minDistance = 3;
    controls.maxDistance = 15;
    const scene = new THREE.Scene();
    const textTexture = createTextTexture(getSource(), 2048, 1024);
    const torusGeometry = new THREE.TorusGeometry(2, 0.8, 64, 128);
    const torusMaterial = new THREE.MeshStandardMaterial({
      map: textTexture,
      roughness: 0.3,
      metalness: 0.01,
      emissive: "#111111",
      emissiveMap: textTexture,
      emissiveIntensity: 0.3
    });
    const torus = new THREE.Mesh(torusGeometry, torusMaterial);
    torus.rotation.x = Math.PI * 0.15;
    scene.add(torus);
    scene.add(new THREE.AmbientLight("#ffffff", 0.15 * Math.PI));
    const mainLight = new THREE.DirectionalLight("#ffffff", 2.5 * Math.PI);
    mainLight.position.set(5, 8, 4);
    scene.add(mainLight);
    THREE.ColorManagement.enabled = true;
    // Orbiting while paused draws at once.
    const draw = () => renderer.render(scene, camera);
    controls.addEventListener("change", draw);
    return {
      resize({ pixelRatio, viewportWidth, viewportHeight }) {
        renderer.setPixelRatio(pixelRatio);
        renderer.setSize(viewportWidth, viewportHeight, false);
        camera.aspect = viewportWidth / viewportHeight;
        camera.updateProjectionMatrix();
      },
      render({ time }) {
        torus.rotation.y = time * 0.15;
        torus.rotation.z = Math.sin(time * 0.1) * 0.05;
        controls.update();
        draw();
      },
      unload() {
        controls.removeEventListener("change", draw);
        controls.dispose();
        renderer.dispose();
        textTexture.dispose();
        torusGeometry.dispose();
        torusMaterial.dispose();
      }
    };
  };
}
