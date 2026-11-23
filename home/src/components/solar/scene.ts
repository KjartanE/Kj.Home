import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { observeSize } from "@/lib/observe-size";
import { ThreeCleanup } from "@/lib/three/cleanup";
import { PLANETS } from "./bodies";
import { auToScene, dateToJD, heliocentricAU } from "./kepler";
import { buildOrbits, buildPlanet, buildStarfield, buildSun } from "./meshes";

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Where the camera sits and the point it orbits. */
export interface CameraView {
  position: Vec3;
  target: Vec3;
}

export interface SolarSceneOptions {
  /** The element the canvas fills; its size drives the renderer's. */
  container: HTMLElement;
  /** The simulated time the clock starts at, in ms since 1970. */
  startMs: number;
  view: CameraView;
  /** Simulated days per second. */
  speed: number;
  orbitsVisible: boolean;
  following: string | null;
  /** Read every frame: while true the clock, the planets' spin and the Sun stand still. */
  isPaused: () => boolean;
  onHover: (body: string | null) => void;
  /** A click on a body (its name) or on empty space (null). */
  onSelect: (body: string | null) => void;
  /** The simulated time, reported a few times a second while it changes. */
  onTime: (ms: number) => void;
  /** The camera, once the visitor has let go of it and it has come to rest. */
  onViewSettle: (view: CameraView) => void;
}

export interface SolarScene {
  setSpeed: (daysPerSecond: number) => void;
  setOrbitsVisible: (visible: boolean) => void;
  /** Keeps the camera turned towards a body, or stops (null). */
  follow: (body: string | null) => void;
  /** Restarts the clock at `ms`. */
  setTime: (ms: number) => void;
  /** The simulated time now, in ms since 1970. */
  time: () => number;
  dispose: () => void;
}

const DAY_MS = 86_400_000;
/** A press that travels less than this many pixels is a click, not a drag. */
const CLICK_SLOP_PX = 4;
const TIME_REPORT_MS = 125;
/** Once let go, the camera has settled when it has been still this long (damping done, wheel idle)… */
const VIEW_STILL_MS = 300;
/** …or this long after letting go, if it never quite stops (following a body can keep it moving). */
const VIEW_SETTLE_MAX_MS = 2000;
/** Squared distance per frame below which the camera counts as still; any glide left is invisible. */
const STILL_EPSILON = 2.5e-5;

/**
 * The Solar System on a WebGL canvas inside `container`. Throws if WebGL is unavailable,
 * before it has created anything that needs undoing.
 */
export function createSolarScene(options: SolarSceneOptions): SolarScene {
  const { container, view } = options;

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const canvas = renderer.domElement;
  // CSS stretches the canvas over the container's exact (possibly fractional) size; the sizes
  // from observeSize are whole pixels and only set the drawing buffer.
  canvas.style.display = "block";
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x04060d);

  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 2000);
  camera.position.set(view.position.x, view.position.y, view.position.z);

  const controls = new OrbitControls(camera, canvas);
  // Attached only now: OrbitControls listens for Ctrl on the canvas's root node, which is the canvas
  // itself while detached and would be the whole document after.
  container.appendChild(canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.minDistance = 6;
  controls.maxDistance = 400;
  controls.target.set(view.target.x, view.target.y, view.target.z);

  const stars = buildStarfield();
  scene.add(stars.points);

  const sun = buildSun();
  scene.add(sun.group);

  // Ambient fill so dark sides aren't pure black
  scene.add(new THREE.AmbientLight(0xffffff, 0.08));
  sun.group.add(new THREE.PointLight(0xffeecc, 2.2, 0, 0));

  const planets = PLANETS.map((def) => {
    const planet = buildPlanet(def);
    scene.add(planet.group);
    return planet;
  });

  // Traced once, at the starting date: orbits drift far too slowly to need retracing.
  const orbits = buildOrbits(PLANETS, dateToJD(new Date(options.startMs)));
  orbits.group.visible = options.orbitsVisible;
  scene.add(orbits.group);

  /* ---------- Clock and motion ---------- */

  let clockStartMs = options.startMs;
  let elapsedDays = 0;
  let daysPerSecond = options.speed;
  let following = options.following;
  const simMs = () => clockStartMs + elapsedDays * DAY_MS;

  const placeBodies = () => {
    const jd = dateToJD(new Date(simMs()));
    for (const planet of planets) {
      const au = heliocentricAU(planet.def.elements, jd);
      const pos = auToScene(au.x, au.y, au.z);
      planet.group.position.set(pos.x, pos.y, pos.z);
      // Moons: circular orbit parameterized by sim time, not real Kepler.
      for (const moon of planet.moons) {
        const theta = (elapsedDays / moon.periodSec) * 2 * Math.PI + moon.phase;
        moon.mesh.position.set(Math.cos(theta) * moon.displayDistance, 0, Math.sin(theta) * moon.displayDistance);
      }
    }
  };

  const spin = (dtSec: number) => {
    sun.group.rotation.y += dtSec * 0.05;
    // Axial spin — visual-only. Tied to wall time (not sim time) so fast orbital speeds don't
    // make planets strobe. Still uses real rotation ratios; negative = retrograde. Earth (24h)
    // turns once per ~8 wall-seconds at 1×, with a light sqrt boost at higher sim speeds.
    const speedBoost = Math.sqrt(Math.max(1, daysPerSecond));
    for (const planet of planets) {
      const rotHours = planet.def.facts.rotationHours;
      if (rotHours !== 0) planet.planetMesh.rotation.y += ((2 * Math.PI) / 8) * (24 / rotHours) * speedBoost * dtSec;
    }
  };

  const bodyPosition = (name: string, out: THREE.Vector3): boolean => {
    if (name === "Sun") {
      out.set(0, 0, 0);
      return true;
    }
    for (const planet of planets) {
      if (planet.def.name === name) {
        out.copy(planet.group.position);
        return true;
      }
      const moon = planet.moons.find((m) => m.name === name);
      if (moon) {
        moon.mesh.getWorldPosition(out);
        return true;
      }
    }
    return false;
  };

  /* ---------- Size ---------- */

  const render = () => renderer.render(scene, camera);

  const resize = (width: number, height: number) => {
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    // Resizing clears the canvas: draw again now rather than leave it blank until the next frame.
    render();
  };

  placeBodies();
  controls.update();
  resize(Math.max(1, container.clientWidth), Math.max(1, container.clientHeight));
  const stopObservingSize = observeSize(container, resize);

  /* ---------- Pointer: hover and click to pick a body ---------- */

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const pickables: THREE.Object3D[] = [sun.core];
  for (const planet of planets) {
    pickables.push(planet.planetMesh);
    for (const moon of planet.moons) pickables.push(moon.mesh);
  }

  const pick = (event: PointerEvent): string | null => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects(pickables, false)[0];
    return (hit?.object.userData.body as string | undefined) ?? null;
  };

  let hovered: string | null = null;
  const setHovered = (name: string | null) => {
    if (name === hovered) return;
    hovered = name;
    canvas.style.cursor = name ? "pointer" : "";
    options.onHover(name);
  };

  // A press on the primary button that ends close to where it started is a click.
  // OrbitControls captures the pointer, so the release always reaches the canvas.
  let press: { id: number; x: number; y: number } | null = null;

  const onPointerDown = (event: PointerEvent) => {
    // A second finger turns the gesture into a pinch.
    press = press === null && event.button === 0 ? { id: event.pointerId, x: event.clientX, y: event.clientY } : null;
  };
  const onPointerUp = (event: PointerEvent) => {
    if (!press || press.id !== event.pointerId) return;
    const dx = event.clientX - press.x;
    const dy = event.clientY - press.y;
    press = null;
    if (dx * dx + dy * dy < CLICK_SLOP_PX * CLICK_SLOP_PX) options.onSelect(pick(event));
  };
  const onPointerCancel = () => {
    press = null;
  };
  const onPointerMove = (event: PointerEvent) => {
    // While dragging the camera, bodies sweeping under the pointer aren't being pointed at.
    if (event.buttons === 0) setHovered(pick(event));
  };
  const onPointerLeave = () => setHovered(null);

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerCancel);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerleave", onPointerLeave);

  /* ---------- Camera: report it once it settles ---------- */

  /** When the visitor last let go of the camera, while its settling is still awaited. */
  let releasedAt: number | null = null;
  let stillSince = 0;
  const lastCameraPosition = camera.position.clone();
  const onControlsStart = () => {
    releasedAt = null;
  };
  const onControlsEnd = () => {
    releasedAt = stillSince = performance.now();
  };
  const round = (v: Vec3): Vec3 => ({
    x: Math.round(v.x * 1000) / 1000,
    y: Math.round(v.y * 1000) / 1000,
    z: Math.round(v.z * 1000) / 1000
  });
  // A click also ends a controls gesture; only a camera that actually moved is worth reporting.
  let reportedView = JSON.stringify({ position: round(view.position), target: round(view.target) });
  const reportView = () => {
    const next = { position: round(camera.position), target: round(controls.target) };
    const key = JSON.stringify(next);
    if (key === reportedView) return;
    reportedView = key;
    options.onViewSettle(next);
  };
  controls.addEventListener("start", onControlsStart);
  controls.addEventListener("end", onControlsEnd);

  /* ---------- Frame loop ---------- */

  let frame = 0;
  let disposed = false;
  let dirty = true;
  let lastFrameMs = performance.now();
  let placedMs = simMs();
  let reportedMs = Number.NaN;
  let reportedAt = -Infinity;
  const followPoint = new THREE.Vector3();

  const tick = (now: number) => {
    const dtSec = Math.min(0.1, Math.max(0, (now - lastFrameMs) / 1000));
    lastFrameMs = now;

    if (!options.isPaused()) {
      elapsedDays += dtSec * daysPerSecond;
      spin(dtSec);
      dirty = true;
    }

    const ms = simMs();
    if (ms !== placedMs) {
      placeBodies();
      placedMs = ms;
      dirty = true;
    }

    // Turn towards the followed body (smooth lerp). Damping and this lerp both go through
    // controls.update(), which reports whether the camera moved.
    if (following && bodyPosition(following, followPoint)) controls.target.lerp(followPoint, 0.08);
    if (controls.update()) dirty = true;

    if (releasedAt !== null) {
      if (camera.position.distanceToSquared(lastCameraPosition) > STILL_EPSILON) stillSince = now;
      if (now - stillSince >= VIEW_STILL_MS || now - releasedAt >= VIEW_SETTLE_MAX_MS) {
        releasedAt = null;
        reportView();
      }
    }
    lastCameraPosition.copy(camera.position);

    // Nothing moved, nothing to draw: a paused, untouched scene costs no GPU time.
    if (dirty) {
      render();
      dirty = false;
    }

    if (ms !== reportedMs && now - reportedAt >= TIME_REPORT_MS) {
      reportedMs = ms;
      reportedAt = now;
      options.onTime(ms);
    }

    if (!disposed) frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);

  return {
    setSpeed: (next) => {
      daysPerSecond = next;
    },
    setOrbitsVisible: (visible) => {
      if (orbits.group.visible === visible) return;
      orbits.group.visible = visible;
      dirty = true;
    },
    follow: (body) => {
      following = body;
    },
    setTime: (ms) => {
      clockStartMs = ms;
      elapsedDays = 0;
    },
    time: simMs,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(frame);
      stopObservingSize();
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerCancel);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      controls.removeEventListener("start", onControlsStart);
      controls.removeEventListener("end", onControlsEnd);
      // Before the canvas leaves the document: OrbitControls finds its key listener through it.
      controls.dispose();
      planets.forEach((planet) => planet.dispose());
      sun.dispose();
      stars.dispose();
      orbits.dispose();
      ThreeCleanup.disposeRenderer(renderer);
    }
  };
}
