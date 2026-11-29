import * as THREE from "three";
import type { Paper } from "@/lib/paper";
import { auToScene, heliocentricAU } from "./kepler";
import type { PlanetDef } from "./types";

/**
 * The scene's objects, drawn in ink: paper bodies with ink outlines, the side of each away from the Sun hatched,
 * and ink lines for orbits and rings. Each builder returns what it made plus a `dispose` that frees the geometry it
 * created; the materials are the `Ink`'s, shared, and freed with it.
 */

// Visual scale: sun radius in scene units.
const SUN_RADIUS = 3;
/** Saturn's rings, as multiples of its radius: three ink circles from the inner edge to the outer. */
const RING_RADII = [1.35, 1.75, 2.15];

const bodyVertexShader = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vWorld;

  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

// Colours arrive as sRGB and are written as they are.
const bodyFragmentShader = /* glsl */ `
  uniform vec3 ink;
  uniform vec3 paper;
  /** Device pixels per CSS pixel, so lines keep their width in CSS pixels. */
  uniform float ratio;
  /** 1 hatches the side away from the Sun; 0 leaves it paper (the Sun itself). */
  uniform float hatched;
  varying vec3 vNormal;
  varying vec3 vWorld;

  void main() {
    vec3 normal = normalize(vNormal);

    // The outline: where the surface turns away from the eye, about 1.25 CSS pixels wide whatever the body's size.
    float facing = dot(normal, normalize(cameraPosition - vWorld));
    float width = fwidth(facing) * 1.25 * ratio;
    float outline = 1.0 - smoothstep(width * 0.5, width * 1.5, facing);

    // The night side, away from the Sun at the origin: hatched at 45 degrees, a line every 2.5 CSS pixels.
    float lit = dot(normal, normalize(-vWorld));
    float night = hatched * (1.0 - smoothstep(-0.04, 0.04, lit));
    float along = (gl_FragCoord.x + gl_FragCoord.y) * 0.70710678 / ratio;
    float fromLine = abs(fract(along / 2.5) - 0.5) * 2.5;
    float hatch = 1.0 - smoothstep(0.4 - 0.5 / ratio, 0.4 + 0.5 / ratio, fromLine);

    gl_FragColor = vec4(mix(paper, ink, max(outline, night * hatch)), 1.0);
  }
`;

/** `css` (any CSS colour) as the 0–1 sRGB channels the body shader writes straight to the canvas. */
function srgb(css: string, into = new THREE.Vector3()): THREE.Vector3 {
  const channels = { r: 0, g: 0, b: 0 };
  new THREE.Color(css).getRGB(channels, THREE.SRGBColorSpace);
  return into.set(channels.r, channels.g, channels.b);
}

/** The scene's materials, all in one ink: build once, share, and dispose together. */
export interface Ink {
  /** Paper with an ink outline and its night side hatched: every planet and moon. */
  body: THREE.ShaderMaterial;
  /** Paper with an ink outline: the Sun. */
  sun: THREE.ShaderMaterial;
  orbit: THREE.LineBasicMaterial;
  ring: THREE.LineBasicMaterial;
  /** Solid ink: the Sun's rays and centre. */
  solid: THREE.LineBasicMaterial;
  dot: THREE.MeshBasicMaterial;
  /** Keeps outlines and hatching their width in CSS pixels at `ratio` device pixels to one. */
  setRatio: (ratio: number) => void;
  /** Redraws everything in `paper`'s ink, with the bodies filled in its paper. */
  setPaper: (paper: Paper) => void;
  dispose: () => void;
}

/** The materials for `paper`'s ink on its paper, at `ratio` device pixels to a CSS one. */
export function createInk(paper: Paper, ratio: number): Ink {
  const uniforms = {
    ink: { value: srgb(paper.ink) },
    paper: { value: srgb(paper.paper) },
    ratio: { value: ratio }
  };
  const shaded = (hatched: number) =>
    new THREE.ShaderMaterial({
      uniforms: { ...uniforms, hatched: { value: hatched } },
      vertexShader: bodyVertexShader,
      fragmentShader: bodyFragmentShader
    });
  const color = new THREE.Color(paper.ink);
  const line = (opacity: number) => new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity });

  const ink = {
    body: shaded(1),
    sun: shaded(0),
    orbit: line(0.45),
    ring: line(0.8),
    solid: line(1),
    dot: new THREE.MeshBasicMaterial({ color })
  };
  return {
    ...ink,
    setRatio: (next) => {
      uniforms.ratio.value = next;
    },
    setPaper: (next) => {
      srgb(next.ink, uniforms.ink.value);
      srgb(next.paper, uniforms.paper.value);
      for (const material of [ink.orbit, ink.ring, ink.solid, ink.dot]) material.color.set(next.ink);
    },
    dispose: () => Object.values(ink).forEach((material) => material.dispose())
  };
}

/** A circle of `segments` in the XY plane, for a line loop. */
function circle(radius: number, segments: number): THREE.BufferGeometry {
  const points = Array.from({ length: segments }, (_, i) => {
    const angle = (i / segments) * Math.PI * 2;
    return new THREE.Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius, 0);
  });
  return new THREE.BufferGeometry().setFromPoints(points);
}

export interface Sun {
  group: THREE.Group;
  /** The disc: the part a click can hit. */
  core: THREE.Mesh;
  /** The rays and the centre, which always face the camera: turn it with the camera before drawing. */
  billboard: THREE.Group;
  dispose: () => void;
}

/** ☉: a paper disc with an ink outline, a dot at its centre and short rays around it. */
export function buildSun(ink: Ink): Sun {
  const group = new THREE.Group();
  group.name = "Sun";
  group.userData.body = "Sun";

  const core = new THREE.Mesh(new THREE.SphereGeometry(SUN_RADIUS, 64, 32), ink.sun);
  core.name = "Sun";
  core.userData.body = "Sun";
  group.add(core);

  // Sixteen rays, long and short in turn, just clear of the disc.
  const rays: THREE.Vector3[] = [];
  for (let i = 0; i < 16; i++) {
    const angle = (i / 16) * Math.PI * 2;
    const direction = new THREE.Vector3(Math.cos(angle), Math.sin(angle), 0);
    rays.push(direction.clone().multiplyScalar(SUN_RADIUS * 1.14));
    rays.push(direction.clone().multiplyScalar(SUN_RADIUS * (i % 2 ? 1.26 : 1.39)));
  }
  const rayGeometry = new THREE.BufferGeometry().setFromPoints(rays);
  const centreGeometry = new THREE.CircleGeometry(SUN_RADIUS * 0.08, 24);
  const centre = new THREE.Mesh(centreGeometry, ink.dot);
  // Just in front of the disc's face, towards the camera.
  centre.position.z = SUN_RADIUS * 1.02;

  const billboard = new THREE.Group();
  billboard.add(new THREE.LineSegments(rayGeometry, ink.solid), centre);
  group.add(billboard);

  return {
    group,
    core,
    billboard,
    dispose: () => {
      core.geometry.dispose();
      rayGeometry.dispose();
      centreGeometry.dispose();
    }
  };
}

export interface MoonInstance {
  name: string;
  mesh: THREE.Mesh;
  displayDistance: number;
  periodSec: number;
  /** Starting angle, so moons of one planet don't stack. */
  phase: number;
}

export interface PlanetInstance {
  def: PlanetDef;
  group: THREE.Group;
  planetMesh: THREE.Mesh;
  moons: MoonInstance[];
  dispose: () => void;
}

export function buildPlanet(def: PlanetDef, ink: Ink): PlanetInstance {
  const group = new THREE.Group();
  group.name = def.name;

  const tiltGroup = new THREE.Group();
  tiltGroup.rotation.z = (def.facts.tiltDeg * Math.PI) / 180;
  group.add(tiltGroup);

  const planetMesh = new THREE.Mesh(new THREE.SphereGeometry(def.displayRadius, 48, 24), ink.body);
  planetMesh.name = def.name;
  planetMesh.userData.body = def.name;
  tiltGroup.add(planetMesh);

  const disposers: Array<() => void> = [() => planetMesh.geometry.dispose()];

  // Rings: ink circles in the planet's equatorial plane. The paper disc hides the far side behind it.
  if (def.hasRings) {
    for (const multiple of RING_RADII) {
      const geometry = circle(def.displayRadius * multiple, 128);
      const ring = new THREE.LineLoop(geometry, ink.ring);
      ring.rotation.x = Math.PI / 2;
      tiltGroup.add(ring);
      disposers.push(() => geometry.dispose());
    }
  }

  // Moons
  const moons = def.moons.map((m): MoonInstance => {
    const moonGroup = new THREE.Group();
    moonGroup.name = `${def.name}/${m.name}-pivot`;
    group.add(moonGroup);

    const mmesh = new THREE.Mesh(new THREE.SphereGeometry(m.displayRadius, 24, 12), ink.body);
    mmesh.name = m.name;
    mmesh.userData.body = m.name;
    mmesh.position.x = m.displayDistance;
    moonGroup.add(mmesh);
    disposers.push(() => mmesh.geometry.dispose());

    return {
      name: m.name,
      mesh: mmesh,
      displayDistance: m.displayDistance,
      periodSec: m.displayPeriodSec,
      phase: m.name.charCodeAt(0) * 0.37
    };
  });

  return {
    def,
    group,
    planetMesh,
    moons,
    dispose: () => disposers.forEach((d) => d())
  };
}

function buildOrbitLine(def: PlanetDef, jd: number, ink: Ink): THREE.Line {
  // Sample the planet's orbit at the current epoch by stepping mean longitude
  // around the full ellipse while freezing the secular rates.
  const N = 256;
  const positions = new Float32Array((N + 1) * 3);
  for (let i = 0; i <= N; i++) {
    const frac = i / N;
    const fakeElements = { ...def.elements, L: def.elements.L + frac * 360, LDot: 0 };
    const au = heliocentricAU(fakeElements, jd);
    const scene = auToScene(au.x, au.y, au.z);
    positions[i * 3] = scene.x;
    positions[i * 3 + 1] = scene.y;
    positions[i * 3 + 2] = scene.z;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  return new THREE.Line(geo, ink.orbit);
}

/** Every planet's orbit, traced at Julian date `jd`, in ink. */
export function buildOrbits(planets: PlanetDef[], jd: number, ink: Ink): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  const lines = planets.map((def) => buildOrbitLine(def, jd, ink));
  lines.forEach((line) => group.add(line));
  return {
    group,
    dispose: () => lines.forEach((line) => line.geometry.dispose())
  };
}
