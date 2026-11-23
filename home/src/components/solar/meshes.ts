import * as THREE from "three";
import { auToScene, heliocentricAU } from "./kepler";
import type { PlanetDef } from "./types";

/**
 * The scene's objects. Each builder returns what it made plus a `dispose` that frees every
 * geometry, material and texture it created, so the scene can tear down without leaks.
 */

// Visual scale: sun radius in scene units.
const SUN_RADIUS = 3;

const coronaVertexShader = `
  varying vec3 vNormal;
  varying vec3 vViewDir;
  void main() {
    vNormal = normalize(normalMatrix * normal);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vViewDir = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

const coronaFragmentShader = `
  uniform vec3 color;
  uniform float intensity;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  void main() {
    float rim = 1.0 - abs(dot(vNormal, vViewDir));
    float f = pow(rim, 2.3) * intensity;
    gl_FragColor = vec4(color * f, f);
  }
`;

const atmosphereFragmentShader = `
  uniform vec3 color;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  void main() {
    float rim = 1.0 - abs(dot(vNormal, vViewDir));
    float f = pow(rim, 4.0) * 1.1;
    gl_FragColor = vec4(color * f, f);
  }
`;

function makeStarTexture(): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.3, "rgba(255,255,255,0.6)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export function buildStarfield(): { points: THREE.Points; dispose: () => void } {
  const count = 3500;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    // uniform sphere sampling
    const u = Math.random();
    const v = Math.random();
    const theta = 2 * Math.PI * u;
    const phi = Math.acos(2 * v - 1);
    const r = 700 + Math.random() * 100;
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
    positions[i * 3 + 2] = r * Math.cos(phi);
    const tint = 0.7 + Math.random() * 0.3;
    colors[i * 3] = tint;
    colors[i * 3 + 1] = tint;
    colors[i * 3 + 2] = tint * (0.9 + Math.random() * 0.1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  const texture = makeStarTexture();
  const mat = new THREE.PointsMaterial({
    size: 1.8,
    map: texture,
    transparent: true,
    vertexColors: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: false
  });
  return {
    points: new THREE.Points(geo, mat),
    dispose: () => {
      geo.dispose();
      mat.dispose();
      texture.dispose();
    }
  };
}

export interface Sun {
  group: THREE.Group;
  /** The photosphere: the part a click can hit. */
  core: THREE.Mesh;
  dispose: () => void;
}

export function buildSun(): Sun {
  const group = new THREE.Group();
  group.name = "Sun";
  group.userData.body = "Sun";

  // Photosphere: emissive sphere, texture via canvas noise for surface variation.
  const texCanvas = document.createElement("canvas");
  texCanvas.width = 512;
  texCanvas.height = 256;
  const ctx = texCanvas.getContext("2d")!;
  const grad = ctx.createLinearGradient(0, 0, 512, 0);
  grad.addColorStop(0, "#ffb347");
  grad.addColorStop(0.5, "#ffe27a");
  grad.addColorStop(1, "#ffb347");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 2500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 256;
    const r = 2 + Math.random() * 6;
    const a = 0.05 + Math.random() * 0.15;
    ctx.fillStyle = `rgba(255, ${140 + Math.random() * 80}, ${40 + Math.random() * 40}, ${a})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const sunTex = new THREE.CanvasTexture(texCanvas);
  sunTex.colorSpace = THREE.SRGBColorSpace;

  const coreMat = new THREE.MeshBasicMaterial({ map: sunTex });
  const core = new THREE.Mesh(new THREE.SphereGeometry(SUN_RADIUS, 64, 32), coreMat);
  core.name = "Sun";
  core.userData.body = "Sun";
  group.add(core);

  // Inner corona
  const innerCoronaMat = new THREE.ShaderMaterial({
    uniforms: {
      color: { value: new THREE.Color("#ffcf5a") },
      intensity: { value: 1.4 }
    },
    vertexShader: coronaVertexShader,
    fragmentShader: coronaFragmentShader,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.BackSide
  });
  const innerCorona = new THREE.Mesh(new THREE.SphereGeometry(SUN_RADIUS * 1.15, 64, 32), innerCoronaMat);
  group.add(innerCorona);

  // Outer corona — much larger, fades further
  const outerCoronaMat = innerCoronaMat.clone();
  outerCoronaMat.uniforms = {
    color: { value: new THREE.Color("#ff8a2a") },
    intensity: { value: 0.8 }
  };
  const outerCorona = new THREE.Mesh(new THREE.SphereGeometry(SUN_RADIUS * 1.7, 64, 32), outerCoronaMat);
  group.add(outerCorona);

  // Flare sprite for lens-like glow
  const flareCanvas = document.createElement("canvas");
  flareCanvas.width = 256;
  flareCanvas.height = 256;
  const fctx = flareCanvas.getContext("2d")!;
  const fg = fctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  fg.addColorStop(0, "rgba(255, 220, 140, 1)");
  fg.addColorStop(0.2, "rgba(255, 170, 60, 0.5)");
  fg.addColorStop(0.6, "rgba(255, 100, 30, 0.1)");
  fg.addColorStop(1, "rgba(255, 80, 20, 0)");
  fctx.fillStyle = fg;
  fctx.fillRect(0, 0, 256, 256);
  const flareTex = new THREE.CanvasTexture(flareCanvas);
  const flareMat = new THREE.SpriteMaterial({
    map: flareTex,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const flare = new THREE.Sprite(flareMat);
  flare.scale.set(SUN_RADIUS * 5, SUN_RADIUS * 5, 1);
  group.add(flare);

  return {
    group,
    core,
    dispose: () => {
      core.geometry.dispose();
      coreMat.dispose();
      sunTex.dispose();
      innerCorona.geometry.dispose();
      innerCoronaMat.dispose();
      outerCorona.geometry.dispose();
      outerCoronaMat.dispose();
      flareTex.dispose();
      flareMat.dispose();
    }
  };
}

function makePlanetTexture(baseColor: string, seed: number): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, 256, 128);
  // Simple banded/mottled shading using seed for variety
  const rand = (() => {
    let s = seed;
    return () => {
      s = (s * 9301 + 49297) % 233280;
      return s / 233280;
    };
  })();
  for (let i = 0; i < 400; i++) {
    const x = rand() * 256;
    const y = rand() * 128;
    const r = 4 + rand() * 18;
    const alpha = 0.05 + rand() * 0.2;
    const light = rand() > 0.5;
    ctx.fillStyle = light ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

function makeRingTexture(): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 1;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createLinearGradient(0, 0, 512, 0);
  grad.addColorStop(0, "rgba(0,0,0,0)");
  grad.addColorStop(0.15, "rgba(210,190,150,0.9)");
  grad.addColorStop(0.35, "rgba(200,170,120,0.6)");
  grad.addColorStop(0.45, "rgba(0,0,0,0)"); // Cassini division
  grad.addColorStop(0.55, "rgba(220,200,170,0.85)");
  grad.addColorStop(0.8, "rgba(180,150,110,0.5)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 1);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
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

export function buildPlanet(def: PlanetDef): PlanetInstance {
  const group = new THREE.Group();
  group.name = def.name;

  const tiltGroup = new THREE.Group();
  tiltGroup.rotation.z = (def.facts.tiltDeg * Math.PI) / 180;
  group.add(tiltGroup);

  const tex = makePlanetTexture(def.color, def.name.charCodeAt(0) * 137 + def.name.length);
  const material = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.85,
    metalness: 0.0
  });
  const planetMesh = new THREE.Mesh(new THREE.SphereGeometry(def.displayRadius, 48, 24), material);
  planetMesh.name = def.name;
  planetMesh.userData.body = def.name;
  tiltGroup.add(planetMesh);

  const disposers: Array<() => void> = [
    () => planetMesh.geometry.dispose(),
    () => material.dispose(),
    () => tex.dispose()
  ];

  // Rings
  if (def.hasRings) {
    const inner = def.displayRadius * 1.3;
    const outer = def.displayRadius * 2.2;
    const ringGeo = new THREE.RingGeometry(inner, outer, 96);
    // Remap UVs so a 1D radial gradient stretches across the ring
    const pos = ringGeo.attributes.position as THREE.BufferAttribute;
    const uv = ringGeo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const r = Math.sqrt(x * x + y * y);
      const t = (r - inner) / (outer - inner);
      uv.setXY(i, t, 0.5);
    }
    uv.needsUpdate = true;

    const ringTex = makeRingTexture();
    const ringMat = new THREE.MeshBasicMaterial({
      map: ringTex,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI / 2;
    tiltGroup.add(ring);
    disposers.push(() => {
      ringGeo.dispose();
      ringMat.dispose();
      ringTex.dispose();
    });
  }

  // Earth atmosphere halo
  if (def.name === "Earth") {
    const atmoMat = new THREE.ShaderMaterial({
      uniforms: { color: { value: new THREE.Color("#6aa6ff") } },
      vertexShader: coronaVertexShader,
      fragmentShader: atmosphereFragmentShader,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.BackSide
    });
    const atmo = new THREE.Mesh(new THREE.SphereGeometry(def.displayRadius * 1.08, 48, 24), atmoMat);
    tiltGroup.add(atmo);
    disposers.push(() => {
      atmo.geometry.dispose();
      atmoMat.dispose();
    });
  }

  // Moons
  const moons = def.moons.map((m): MoonInstance => {
    const moonGroup = new THREE.Group();
    moonGroup.name = `${def.name}/${m.name}-pivot`;
    group.add(moonGroup);

    const mtex = makePlanetTexture(m.color, m.name.charCodeAt(0) * 91);
    const mmat = new THREE.MeshStandardMaterial({ map: mtex, roughness: 0.95, metalness: 0 });
    const mmesh = new THREE.Mesh(new THREE.SphereGeometry(m.displayRadius, 24, 12), mmat);
    mmesh.name = m.name;
    mmesh.userData.body = m.name;
    mmesh.position.x = m.displayDistance;
    moonGroup.add(mmesh);
    disposers.push(() => {
      mmesh.geometry.dispose();
      mmat.dispose();
      mtex.dispose();
    });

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

function buildOrbitLine(def: PlanetDef, jd: number): THREE.Line {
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
  const mat = new THREE.LineBasicMaterial({ color: 0x4a5070, transparent: true, opacity: 0.35 });
  return new THREE.Line(geo, mat);
}

/** Every planet's orbit, traced at Julian date `jd`. */
export function buildOrbits(planets: PlanetDef[], jd: number): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  const lines = planets.map((def) => buildOrbitLine(def, jd));
  lines.forEach((line) => group.add(line));
  return {
    group,
    dispose: () =>
      lines.forEach((line) => {
        line.geometry.dispose();
        (line.material as THREE.Material).dispose();
      })
  };
}
