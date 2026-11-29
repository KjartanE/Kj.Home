import * as THREE from "three";
import type { PortProps, PortSettings, PortSketch } from "@/components/genuary/port/PortCanvas";

/*
 * Genuary 2026, day 27, "Lifeform": Gray-Scott reaction-diffusion on the GPU. Two chemicals spread at their own rates
 * over a field at half the canvas's resolution; one feeds the other, and is fed and killed at the preset's rates, so
 * spots, worms, mazes and waves grow from a few seeds, coloured by a theme's five stops. A visitor paints more seed
 * with the pointer. Ported from the January sketch as written, its shaders verbatim but for three lines moved into
 * main (WebGL2 won't set globals from uniforms, as January's WebGL1 did); its colours are handed to them as written,
 * as January did, so nothing passes through three's colour management.
 */

export const SETTINGS: PortSettings = { dimensions: [2048, 2048], animate: true };

/** January ran eight iterations a frame at sixty frames a second, each a step of 0.8. */
export const ITERATIONS_PER_FRAME = 8;
export const ITERATIONS_PER_SECOND = ITERATIONS_PER_FRAME * 60;
const DELTA = 0.8;

export interface Preset {
  name: string;
  feed: number;
  kill: number;
}

export interface Stop {
  color: string;
  threshold: number;
}

export interface Theme {
  name: string;
  colors: Stop[];
}

export const PRESETS: Preset[] = [
  { name: "Default", feed: 0.037, kill: 0.06 },
  { name: "Solitons", feed: 0.03, kill: 0.062 },
  { name: "Pulsating Solitons", feed: 0.025, kill: 0.06 },
  { name: "Worms", feed: 0.078, kill: 0.061 },
  { name: "Mazes", feed: 0.029, kill: 0.057 },
  { name: "Holes", feed: 0.039, kill: 0.058 },
  { name: "Chaos", feed: 0.026, kill: 0.051 },
  { name: "Chaos and Holes", feed: 0.034, kill: 0.056 },
  { name: "Moving Spots", feed: 0.014, kill: 0.054 },
  { name: "Spots and Loops", feed: 0.018, kill: 0.051 },
  { name: "Waves", feed: 0.014, kill: 0.045 },
  { name: "The U-Skate World", feed: 0.062, kill: 0.06093 }
];

export const THEMES: Theme[] = [
  {
    name: "Default",
    colors: [
      { color: "#000000", threshold: 0 },
      { color: "#00ff00", threshold: 0.2 },
      { color: "#ffff00", threshold: 0.21 },
      { color: "#ff0000", threshold: 0.4 },
      { color: "#ffffff", threshold: 0.6 }
    ]
  },
  {
    name: "Fire",
    colors: [
      { color: "#000000", threshold: 0 },
      { color: "#330000", threshold: 0.15 },
      { color: "#ff4400", threshold: 0.3 },
      { color: "#ffaa00", threshold: 0.45 },
      { color: "#ffffcc", threshold: 0.6 }
    ]
  },
  {
    name: "Ocean",
    colors: [
      { color: "#000428", threshold: 0 },
      { color: "#004e92", threshold: 0.2 },
      { color: "#009ffd", threshold: 0.35 },
      { color: "#2a2a72", threshold: 0.5 },
      { color: "#a8e6cf", threshold: 0.65 }
    ]
  },
  {
    name: "Forest",
    colors: [
      { color: "#0a0e27", threshold: 0 },
      { color: "#1a3a1a", threshold: 0.2 },
      { color: "#2d5016", threshold: 0.35 },
      { color: "#4a7c3f", threshold: 0.5 },
      { color: "#8fbc8f", threshold: 0.65 }
    ]
  },
  {
    name: "Sunset",
    colors: [
      { color: "#1a1a2e", threshold: 0 },
      { color: "#16213e", threshold: 0.2 },
      { color: "#0f3460", threshold: 0.21 },
      { color: "#e94560", threshold: 0.4 },
      { color: "#ffd700", threshold: 0.6 }
    ]
  },
  {
    name: "Purple Dream",
    colors: [
      { color: "#0f0c29", threshold: 0 },
      { color: "#302b63", threshold: 0.2 },
      { color: "#24243e", threshold: 0.35 },
      { color: "#8b5cf6", threshold: 0.5 },
      { color: "#c4b5fd", threshold: 0.65 }
    ]
  },
  {
    name: "Neon",
    colors: [
      { color: "#000000", threshold: 0 },
      { color: "#ff00ff", threshold: 0.2 },
      { color: "#00ffff", threshold: 0.35 },
      { color: "#ffff00", threshold: 0.5 },
      { color: "#ffffff", threshold: 0.65 }
    ]
  },
  {
    name: "Monochrome",
    colors: [
      { color: "#000000", threshold: 0 },
      { color: "#1a1a1a", threshold: 0.2 },
      { color: "#4a4a4a", threshold: 0.4 },
      { color: "#808080", threshold: 0.6 },
      { color: "#ffffff", threshold: 0.8 }
    ]
  },
  {
    name: "Aurora",
    colors: [
      { color: "#000000", threshold: 0 },
      { color: "#001122", threshold: 0.15 },
      { color: "#003366", threshold: 0.3 },
      { color: "#00ff88", threshold: 0.45 },
      { color: "#88ffaa", threshold: 0.6 }
    ]
  },
  {
    name: "Coral",
    colors: [
      { color: "#1a0a0a", threshold: 0 },
      { color: "#4a1a1a", threshold: 0.2 },
      { color: "#ff6b6b", threshold: 0.35 },
      { color: "#ff8e8e", threshold: 0.5 },
      { color: "#ffb3b3", threshold: 0.65 }
    ]
  }
];

/** January's parameters: the rates, the brush, and the five colour stops. */
export interface Params {
  feed: number;
  kill: number;
  /** The brush's reach, as a square of texels. */
  brushSize: number;
  stops: Stop[];
}

export const JANUARY: Params = {
  feed: PRESETS[0].feed,
  kill: PRESETS[0].kill,
  brushSize: 5.0,
  stops: THEMES[0].colors
};

const VERTEX = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const GRAY_SCOTT = /* glsl */ `
  varying vec2 vUv;
  uniform float screenWidth;
  uniform float screenHeight;
  uniform sampler2D tSource;
  uniform float delta;
  uniform float feed;
  uniform float kill;
  uniform vec2 brush;
  uniform float brushSize;
  uniform float clearFlag;

  void main() {
    // Inside main: WebGL2's GLSL doesn't allow globals set from uniforms, as January's WebGL1 did.
    vec2 texel = vec2(1.0/screenWidth, 1.0/screenHeight);
    float step_x = 1.0/screenWidth;
    float step_y = 1.0/screenHeight;
    // Only clear when explicitly requested (clearFlag > 0.5)
    if(clearFlag > 0.5) {
      gl_FragColor = vec4(1.0, 0.0, 0.0, 1.0);
      return;
    }

    vec2 uv = texture2D(tSource, vUv).rg;
    vec2 uv0 = texture2D(tSource, vUv+vec2(-step_x, 0.0)).rg;
    vec2 uv1 = texture2D(tSource, vUv+vec2(step_x, 0.0)).rg;
    vec2 uv2 = texture2D(tSource, vUv+vec2(0.0, -step_y)).rg;
    vec2 uv3 = texture2D(tSource, vUv+vec2(0.0, step_y)).rg;

    vec2 lapl = (uv0 + uv1 + uv2 + uv3 - 4.0*uv);
    float du = 0.2097*lapl.r - uv.r*uv.g*uv.g + feed*(1.0 - uv.r);
    float dv = 0.105*lapl.g + uv.r*uv.g*uv.g - (feed+kill)*uv.g;
    vec2 dst = uv + delta*vec2(du, dv);

    // Add seed point when brush is active (brush.x >= 0.0)
    if(brush.x >= 0.0) {
      vec2 diff = (vUv - brush)/texel;
      float dist = dot(diff, diff);
      if(dist < brushSize)
        dst.g = 0.9;
    }

    gl_FragColor = vec4(dst.r, dst.g, 0.0, 1.0);
  }
`;

const SCREEN = /* glsl */ `
  varying vec2 vUv;
  uniform float screenWidth;
  uniform float screenHeight;
  uniform sampler2D tSource;
  uniform vec4 color1;
  uniform vec4 color2;
  uniform vec4 color3;
  uniform vec4 color4;
  uniform vec4 color5;

  void main() {
    float value = texture2D(tSource, vUv).g;
    float a;
    vec3 col;

    if(value <= color1.a)
      col = color1.rgb;
    if(value > color1.a && value <= color2.a) {
      a = (value - color1.a)/(color2.a - color1.a);
      col = mix(color1.rgb, color2.rgb, a);
    }
    if(value > color2.a && value <= color3.a) {
      a = (value - color2.a)/(color3.a - color2.a);
      col = mix(color2.rgb, color3.rgb, a);
    }
    if(value > color3.a && value <= color4.a) {
      a = (value - color3.a)/(color4.a - color3.a);
      col = mix(color3.rgb, color4.rgb, a);
    }
    if(value > color4.a && value <= color5.a) {
      a = (value - color4.a)/(color5.a - color4.a);
      col = mix(color4.rgb, color5.rgb, a);
    }
    if(value > color5.a)
      col = color5.rgb;

    gl_FragColor = vec4(col.r, col.g, col.b, 1.0);
  }
`;

/** What the field starts from: January's five seed points, its cube template, or nothing (to paint on). */
export type Template = "seeds" | "cube" | "clear";

/** January's empty field: the first chemical everywhere, none of the second. */
function emptyField(texWidth: number, texHeight: number): Float32Array {
  const data = new Float32Array(texWidth * texHeight * 4);
  for (let i = 0; i < texWidth * texHeight; i++) {
    data[i * 4] = 1.0;
    data[i * 4 + 3] = 1.0;
  }
  return data;
}

/** January's start: a dot of the second chemical at the middle and at four points around it. */
export function seedField(texWidth: number, texHeight: number): Float32Array {
  const data = emptyField(texWidth, texHeight);
  for (const point of [
    { x: 0.5, y: 0.5 },
    { x: 0.3, y: 0.3 },
    { x: 0.7, y: 0.3 },
    { x: 0.3, y: 0.7 },
    { x: 0.7, y: 0.7 }
  ])
    data[(Math.floor(point.y * texHeight) * texWidth + Math.floor(point.x * texWidth)) * 4 + 1] = 0.9;
  return data;
}

function pointInTriangle(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x3: number,
  y3: number
) {
  const d1 = (px - x2) * (y1 - y2) - (x1 - x2) * (py - y2);
  const d2 = (px - x3) * (y2 - y3) - (x2 - x3) * (py - y3);
  const d3 = (px - x1) * (y3 - y1) - (x3 - x1) * (py - y1);
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNeg && hasPos);
}

/** January's cube template: three rhombi of the second chemical, turned a third apart, drawn as an isometric cube. */
export function cubeField(texWidth: number, texHeight: number, centerX = 0.5, centerY = 0.5, size = 0.15) {
  const data = emptyField(texWidth, texHeight);
  const halfShort = size * 0.5;
  const halfLong = (size * Math.sqrt(3)) / 2;
  for (let i = 0; i < 3; i++) {
    const angle = (i * 2 * Math.PI) / 3 + Math.PI / 6;
    const cx = centerX + halfShort * Math.cos(angle);
    const cy = centerY + halfShort * Math.sin(angle);
    const [cosR, sinR] = [Math.cos(angle), Math.sin(angle)];
    const v = [
      [0, -halfLong],
      [halfShort, 0],
      [0, halfLong],
      [-halfShort, 0]
    ].map(([x, y]) => ({ u: cx + x * cosR - y * sinR, v: cy + x * sinR + y * cosR }));
    for (let y = 0; y < texHeight; y++)
      for (let x = 0; x < texWidth; x++) {
        const [u, w] = [x / texWidth, y / texHeight];
        if (
          pointInTriangle(u, w, v[0].u, v[0].v, v[1].u, v[1].v, v[2].u, v[2].v) ||
          pointInTriangle(u, w, v[0].u, v[0].v, v[2].u, v[2].v, v[3].u, v[3].v)
        )
          data[(y * texWidth + x) * 4 + 1] = 0.9;
      }
  }
  return data;
}

/** What the port hands each frame: the parameters, and the last start a visitor asked for (counted, to act once). */
export interface FrameParams extends Params {
  start: { template: Template; count: number };
}

interface Options {
  /** A visitor began painting: the run should be playing. */
  onPaint: () => void;
}

/** The most iterations a frame catches up, so a slow GPU slows the run rather than the page. */
const MOST_A_FRAME = 32;
/**
 * Seconds a new feed or kill rate takes to come in (a time constant: nearly all of it in three). January switched them
 * at once, and some presets then starved the pattern and the field went blank; eased in, it carries on.
 */
const RATE_EASING = 0.6;

/** A colour stop as January handed it to the shader: its channels as written, out of 255, and its threshold. */
const hexToVec4 = (hex: string, threshold: number) => {
  const channel = (at: number) => parseInt(hex.slice(at, at + 2), 16) / 255;
  return new THREE.Vector4(channel(1), channel(3), channel(5), threshold);
};

/**
 * January's sketch: two float fields written in turn, eight iterations a frame (here, at January's rate a second of
 * play), and the latest coloured to the screen. It starts from January's five seeds.
 */
export function sketch({ onPaint }: Options): PortSketch<PortProps<FrameParams>> {
  return ({ canvas, width, height, params }) => {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    renderer.setClearColor("#000000", 1);
    if (!renderer.extensions.has("EXT_color_buffer_float")) {
      renderer.dispose();
      throw new Error("no float render targets");
    }
    const camera = new THREE.OrthographicCamera(-0.5, 0.5, 0.5, -0.5, -10000, 10000);
    camera.position.z = 100;
    const scene = new THREE.Scene();
    scene.add(camera);
    const texWidth = Math.floor(width / 2);
    const texHeight = Math.floor(height / 2);
    const target = () =>
      new THREE.WebGLRenderTarget(texWidth, texHeight, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
        type: THREE.FloatType
      });
    const texture1 = target();
    const texture2 = target();
    const uniforms = {
      screenWidth: { value: texWidth },
      screenHeight: { value: texHeight },
      tSource: { value: texture1.texture },
      delta: { value: DELTA },
      feed: { value: params.feed },
      kill: { value: params.kill },
      brush: { value: new THREE.Vector2(-1, -1) },
      brushSize: { value: params.brushSize },
      clearFlag: { value: 0.0 },
      ...Object.fromEntries(
        params.stops.map((stop, i) => [`color${i + 1}`, { value: hexToVec4(stop.color, stop.threshold) }])
      )
    };
    const gsMaterial = new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: GRAY_SCOTT });
    const screenMaterial = new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: SCREEN });
    const plane = new THREE.PlaneGeometry(1.0, 1.0);
    const screenQuad = new THREE.Mesh(plane, screenMaterial);
    scene.add(screenQuad);
    let toggled = false;

    /** Writes a field into the first target, as January drew its start: a quad textured with it. */
    const load = (data: Float32Array) => {
      const texture = new THREE.DataTexture(data, texWidth, texHeight, THREE.RGBAFormat, THREE.FloatType);
      texture.needsUpdate = true;
      const material = new THREE.MeshBasicMaterial({ map: texture });
      const mesh = new THREE.Mesh(plane, material);
      scene.remove(screenQuad);
      scene.add(mesh);
      renderer.setRenderTarget(texture1);
      renderer.render(scene, camera);
      scene.remove(mesh);
      scene.add(screenQuad);
      material.dispose();
      texture.dispose();
      uniforms.tSource.value = texture1.texture;
      toggled = false;
    };
    const start = (template: Template) =>
      load(
        template === "cube"
          ? cubeField(texWidth, texHeight)
          : template === "seeds"
            ? seedField(texWidth, texHeight)
            : emptyField(texWidth, texHeight)
      );

    let painting = false;
    const iterate = (n: number) => {
      screenQuad.material = gsMaterial;
      for (let i = 0; i < n; i++) {
        const [from, to] = toggled ? [texture2, texture1] : [texture1, texture2];
        uniforms.tSource.value = from.texture;
        renderer.setRenderTarget(to);
        renderer.render(scene, camera);
        uniforms.tSource.value = to.texture;
        toggled = !toggled;
        if (!painting) uniforms.brush.value.set(-1, -1);
      }
    };
    const show = () => {
      screenQuad.material = screenMaterial;
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
    };

    // January painted the second chemical where the mouse was held; a pointer does, touch included.
    const brushAt = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      uniforms.brush.value.set((event.clientX - rect.left) / rect.width, 1 - (event.clientY - rect.top) / rect.height);
    };
    const down = (event: PointerEvent) => {
      painting = true;
      canvas.setPointerCapture(event.pointerId);
      brushAt(event);
      onPaint();
    };
    const move = (event: PointerEvent) => {
      if (painting) brushAt(event);
    };
    const up = () => {
      painting = false;
      uniforms.brush.value.set(-1, -1);
    };
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);

    start("seeds");
    let pending = 0;
    let startsApplied = params.start.count;
    let feed = params.feed;
    let kill = params.kill;
    return {
      resize({ pixelRatio, viewportWidth, viewportHeight }) {
        renderer.setPixelRatio(pixelRatio);
        renderer.setSize(viewportWidth, viewportHeight, false);
      },
      render({ deltaTime, params: live }) {
        if (live.start.count !== startsApplied) {
          startsApplied = live.start.count;
          start(live.start.template);
        }
        const ease = 1 - Math.exp(-deltaTime / RATE_EASING);
        feed += (live.feed - feed) * ease;
        kill += (live.kill - kill) * ease;
        uniforms.feed.value = feed;
        uniforms.kill.value = kill;
        uniforms.brushSize.value = live.brushSize;
        live.stops.forEach((stop, i) =>
          (uniforms as unknown as Record<string, { value: THREE.Vector4 }>)[`color${i + 1}`].value.copy(
            hexToVec4(stop.color, stop.threshold)
          )
        );
        pending = Math.min(MOST_A_FRAME, pending + deltaTime * ITERATIONS_PER_SECOND);
        const n = Math.floor(pending);
        pending -= n;
        iterate(n);
        show();
      },
      unload() {
        canvas.removeEventListener("pointerdown", down);
        canvas.removeEventListener("pointermove", move);
        canvas.removeEventListener("pointerup", up);
        canvas.removeEventListener("pointercancel", up);
        plane.dispose();
        gsMaterial.dispose();
        screenMaterial.dispose();
        texture1.dispose();
        texture2.dispose();
        renderer.dispose();
      }
    };
  };
}
