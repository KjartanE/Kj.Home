import * as THREE from "three";
import { observeSize } from "@/lib/observe-size";
import { DARK_PAPER, onPaper, type Paper, type PaperDefault } from "@/lib/paper";
import { Scene } from "@/lib/three/scene";

/** The Sketch's settings: two vibration modes (n, m) mixed with amplitudes a and b, and how the nodal lines are drawn. */
export interface PlateSettings {
  n: number;
  m: number;
  a: number;
  b: number;
  /** The nodal lines' colour, as `#rrggbb`: ink unless the visitor picks one (see `LINE`). */
  line: string;
  /** On, the plate is drawn over the Paper's ruling; off, on the plain Paper. */
  grid: boolean;
}

/** The mode numbers' range. They start at 1: a mode of 0 is still everywhere, which leaves the plate blank. */
export const MODE = { min: 1, max: 100 };

/** The nodal lines' default on each Paper: black on white, and the dark Paper's white ink on dark grey. */
export const LINE: PaperDefault = { light: "#000000", dark: DARK_PAPER.ink };
/** How fast the two modes trade places, in radians a second (0.01 a frame at 60 frames a second). */
const PHASE_SPEED = 0.6;
/** The cycle starts with both modes at equal strength: the classic Chladni figure, and every slider shows. */
const START_PHASE = Math.PI / 4;
/** Longest frame fed to the animation, so a stall or a hidden browser tab doesn't make it jump. */
const MAX_FRAME_SECONDS = 0.1;

// One quad over the whole canvas, placed in clip space: the plate is the canvas, whatever the camera would show.
const vertexShader = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

// The ink arrives as sRGB and is written as it is.
const fragmentShader = /* glsl */ `
  varying vec2 vUv;
  uniform float u_time;
  uniform float u_n;
  uniform float u_m;
  uniform float u_a;
  uniform float u_b;
  uniform vec3 ink;

  const float PI = 3.141592653589793;

  // How much of this pixel is covered by the line where value is zero: about 1.5 pixels wide, antialiased.
  float zeroLine(float value) {
    float slope = length(vec2(dFdx(value), dFdy(value)));
    return slope > 0.0 ? clamp(1.25 - abs(value) / slope, 0.0, 1.0) : 0.0;
  }

  // A mode's shape along one side, sin(k·π·t), over sin(π·t): for whole k, zero at the same places inside the plate,
  // but ±k at its edges, where the mode itself is zero too.
  float wave(float k, float t) {
    return sin(PI * k * t) / sin(PI * t);
  }

  void main() {
    float a = u_a * sin(u_time);
    float b = u_b * cos(u_time);
    // The plate is the whole canvas, so it takes the Stage's shape. r is how far each point moves, over
    // sin(π·x)·sin(π·y): zero along the nodal lines, where sand would gather, but not along the plate's edges, which
    // never move either. The Stage's frame draws those; inked here as well, they would thicken it.
    float r = a * wave(u_n, vUv.x) * wave(u_m, vUv.y) + b * wave(u_m, vUv.x) * wave(u_n, vUv.y);

    gl_FragColor = vec4(ink, zeroLine(r));
  }
`;

/** `#rrggbb` as the 0–1 sRGB channels the shader writes straight to the canvas. */
function srgb(hex: string, into: THREE.Vector3): THREE.Vector3 {
  const value = Number.parseInt(hex.slice(1), 16);
  return into.set(((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255);
}

/**
 * A Chladni plate filling `container` edge to edge, its nodal lines inked over the Paper's ruling (or on the plain
 * Paper). On the Stage, the frame is the plate's outline. Lives there until `dispose`.
 */
export class Plate {
  private readonly scene: Scene;
  private readonly geometry = new THREE.PlaneGeometry(2, 2);
  private readonly material = new THREE.ShaderMaterial({
    uniforms: {
      u_time: { value: START_PHASE },
      u_n: { value: 0 },
      u_m: { value: 0 },
      u_a: { value: 0 },
      u_b: { value: 0 },
      ink: { value: new THREE.Vector3() }
    },
    vertexShader,
    fragmentShader,
    transparent: true,
    side: THREE.DoubleSide
  });
  private readonly isPaused: () => boolean;
  private readonly stopObserving: () => void;
  private frame = 0;
  private lastTime: number | null = null;
  private sized = false;
  private needsRender = false;
  private disposed = false;

  /** `isPaused` is read every frame: while it returns true, the pattern holds still. Throws without WebGL. */
  constructor(container: HTMLElement, isPaused: () => boolean) {
    this.isPaused = isPaused;
    // A clear canvas, so the Paper's ruling shows through wherever no line is drawn. It is sized in whole pixels, so
    // it is never stretched, and the Stage clips any overhang. The view size is moot: the plate is drawn in clip space.
    this.scene = new Scene(container, { viewSize: 2, background: null, fill: false });
    const plate = new THREE.Mesh(this.geometry, this.material);
    plate.frustumCulled = false;
    this.scene.scene.add(plate);

    this.stopObserving = observeSize(container, (width, height) => {
      this.scene.resize(width, height);
      this.sized = true;
      // Resizing clears the canvas: draw again before it is painted
      this.scene.render();
    });

    this.frame = requestAnimationFrame(this.tick);
  }

  configure(settings: PlateSettings, paper: Paper): void {
    const uniforms = this.material.uniforms;
    uniforms.u_n.value = settings.n;
    uniforms.u_m.value = settings.m;
    uniforms.u_a.value = settings.a;
    uniforms.u_b.value = settings.b;
    srgb(onPaper(settings.line, LINE, paper), uniforms.ink.value);
    this.scene.scene.background = settings.grid ? null : new THREE.Color(paper.paper);
    this.needsRender = true;
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.stopObserving();
    this.geometry.dispose();
    this.material.dispose();
    this.scene.dispose();
  }

  private tick = (time: number) => {
    if (this.disposed) return;
    this.frame = requestAnimationFrame(this.tick);

    const seconds = this.lastTime === null ? 0 : Math.min((time - this.lastTime) / 1000, MAX_FRAME_SECONDS);
    this.lastTime = time;
    if (!this.isPaused()) {
      this.material.uniforms.u_time.value += seconds * PHASE_SPEED;
      this.needsRender = true;
    }

    if (this.needsRender && this.sized) {
      this.needsRender = false;
      this.scene.render();
    }
  };
}
