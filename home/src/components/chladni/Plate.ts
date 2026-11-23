import * as THREE from "three";
import { observeSize } from "@/lib/observe-size";
import { Scene } from "@/lib/three/scene";

/** The Sketch's settings: two vibration modes (n, m) mixed with amplitudes a and b, and the ink for each sign. */
export interface PlateSettings {
  n: number;
  m: number;
  a: number;
  b: number;
  colourOne: string;
  opacityOne: number;
  colourTwo: string;
  opacityTwo: number;
}

/** `#rgb` or `#rrggbb` (the `#` optional) as lowercase `#rrggbb`, or null when it isn't a colour. */
export function normaliseHex(text: string): string | null {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text.trim());
  if (!match) return null;
  const digits = match[1].length === 3 ? [...match[1]].map((digit) => digit + digit).join("") : match[1];
  return `#${digits.toLowerCase()}`;
}

const PLATE_SIZE = 4;
const INK = "#000000";
/** How fast the two modes trade places, in radians a second (0.01 a frame at 60 frames a second). */
const PHASE_SPEED = 0.6;
/** The cycle starts with both modes at equal strength: the classic Chladni figure, and every slider shows. */
const START_PHASE = Math.PI / 4;
/** Longest frame fed to the animation, so a stall or a hidden browser tab doesn't make it jump. */
const MAX_FRAME_SECONDS = 0.1;

const vertexShader = `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = `
  varying vec2 vUv;
  uniform float u_time;
  uniform float u_pi;
  uniform float u_n;
  uniform float u_m;
  uniform float u_a;
  uniform float u_b;
  uniform vec3 colorOne;
  uniform vec3 colorTwo;
  uniform float opacityOne;
  uniform float opacityTwo;

  void main() {
    vec2 st = vUv;

    float a = u_a*sin(u_time);
    float b = u_b*cos(u_time);

    float n = u_n;
    float m = u_m;

    float x = st.x;
    float y = st.y;

    float r = a*sin(u_pi*x*n)*sin(u_pi*y*m) + b*sin(u_pi*x*m)*sin(u_pi*y*n);

    r = 1.0 - r;
    float color = r;

    if (color > 0.0) {
      gl_FragColor = (color-1.0)*vec4(colorOne,opacityOne);
    } else {
      gl_FragColor = (-color-1.0)*vec4(colorTwo,opacityTwo);
    }
  }
`;

/**
 * A square Chladni plate, as large as fits in `container` and centred in it (the container lays out
 * its child centred), dark ink on white. Lives there until `dispose`.
 */
export class Plate {
  private readonly scene: Scene;
  private readonly geometry = new THREE.PlaneGeometry(PLATE_SIZE, PLATE_SIZE);
  private readonly material = new THREE.ShaderMaterial({
    uniforms: {
      u_time: { value: START_PHASE },
      u_pi: { value: Math.PI },
      u_n: { value: 0 },
      u_m: { value: 0 },
      u_a: { value: 0 },
      u_b: { value: 0 },
      colorOne: { value: new THREE.Color(INK) },
      colorTwo: { value: new THREE.Color(INK) },
      opacityOne: { value: 1 },
      opacityTwo: { value: 1 }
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
    this.scene = new Scene(container, { viewSize: PLATE_SIZE, background: "#ffffff", fill: false });
    this.scene.scene.add(new THREE.Mesh(this.geometry, this.material));

    this.stopObserving = observeSize(container, (width, height) => {
      const side = Math.min(width, height);
      this.scene.resize(side, side);
      this.sized = true;
      // Resizing clears the canvas: draw again before it is painted
      this.scene.render();
    });

    this.frame = requestAnimationFrame(this.tick);
  }

  configure(settings: PlateSettings): void {
    const uniforms = this.material.uniforms;
    uniforms.u_n.value = settings.n;
    uniforms.u_m.value = settings.m;
    uniforms.u_a.value = settings.a;
    uniforms.u_b.value = settings.b;
    uniforms.colorOne.value.set(normaliseHex(settings.colourOne) ?? INK);
    uniforms.colorTwo.value.set(normaliseHex(settings.colourTwo) ?? INK);
    uniforms.opacityOne.value = settings.opacityOne;
    uniforms.opacityTwo.value = settings.opacityTwo;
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
