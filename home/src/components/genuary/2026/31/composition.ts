import * as THREE from "three";
import type { PortProps, PortSettings, PortSketch } from "@/components/genuary/port/PortCanvas";

/*
 * Genuary 2026, day 31, "GLSL day": Cosmic Ripples, a fragment shader by Patricio Gonzalez Vivo (The Book of
 * Shaders), with Kjartan's quick-access parameters. Two layers of simplex noise in polar coordinates, read along the
 * log of the radius, ripple out from a dark centre inside a soft circle, their edge pulsing. Ported from the January
 * sketch as written, its shader verbatim, on three.js rather than canvas-sketch-util's shader.
 */

export const SETTINGS: PortSettings = { dimensions: [2048, 2048], animate: true };

/** Kjartan's quick-access parameters, with the ranges his notes give them. */
export interface Params {
  timeScale: number;
  zoom: number;
  angularScale: number;
  layer2Phase: number;
  threshold: number;
  thresholdWobble: number;
  circleRadius: number;
  centerFalloff: number;
}

export const JANUARY: Params = {
  timeScale: 0.1,
  zoom: 1.088,
  angularScale: 0.4,
  layer2Phase: 2.0,
  threshold: 0.25,
  thresholdWobble: 0.5,
  circleRadius: 0.8,
  centerFalloff: 0.1
};

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  precision highp float;

  #define PI 3.1415926535897932384626433832795

  uniform vec2 u_resolution;
  uniform float u_time;
  uniform float u_timeScale;
  uniform float u_zoom;
  uniform float u_angularScale;
  uniform float u_layer2Phase;
  uniform float u_threshold;
  uniform float u_thresholdWobble;
  uniform float u_circleRadius;
  uniform float u_centerFalloff;
  varying vec2 vUv;

  vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec2 mod289(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec3 permute(vec3 x) { return mod289(((x*34.0)+1.0)*x); }

  float snoise(vec2 v) {
    const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
    vec2 i  = floor(v + dot(v, C.yy));
    vec2 x0 = v - i + dot(i, C.xx);
    vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
    vec4 x12 = x0.xyxy + C.xxzz;
    x12.xy -= i1;
    i = mod289(i);
    vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
    vec3 m = max(0.5 - vec3(dot(x0,x0), dot(x12.xy,x12.xy), dot(x12.zw,x12.zw)), 0.0);
    m = m*m;
    m = m*m;
    vec3 x = 2.0 * fract(p * C.www) - 1.0;
    vec3 h = abs(x) - 0.5;
    vec3 ox = floor(x + 0.5);
    vec3 a0 = x - ox;
    m *= 1.79284291400159 - 0.85373472095314 * (a0*a0 + h*h);
    vec3 g;
    g.x  = a0.x  * x0.x  + h.x  * x0.y;
    g.yz = a0.yz * x12.xz + h.yz * x12.yw;
    return 130.0 * dot(m, g);
  }

  float circle(vec2 st, float radius) {
    vec2 pos = vec2(0.5) - st;
    return smoothstep(1.0 - radius, 1.0 - radius + radius * 0.2, 1.0 - dot(pos, pos) * PI);
  }

  void main() {
    vec2 st = vUv;
    st = (st - 0.5) * u_zoom + 0.5;
    if (u_resolution.y > u_resolution.x) {
      st.y *= u_resolution.y / u_resolution.x;
      st.y -= (u_resolution.y * 0.5 - u_resolution.x * 0.5) / u_resolution.x;
    } else {
      st.x *= u_resolution.x / u_resolution.y;
      st.x -= (u_resolution.x * 0.5 - u_resolution.y * 0.5) / u_resolution.y;
    }
    vec3 color = vec3(0.0);

    float t = u_time * u_timeScale;
    vec2 pol = vec2(0.0);
    pol.x = atan(st.x - 0.5, st.y - 0.5) / PI;
    pol.y = dot(st - 0.5, st - 0.5) * 2.0;

    float pct = 0.0;
    pct += snoise(vec2(log(pol.y), abs(pol.x) + t));
    pol.x *= u_angularScale;
    pct += snoise(vec2(log(pol.y) * (u_layer2Phase + cos(t * 0.5)), abs(pol.x) - t));

    color += smoothstep(0.0, u_threshold + abs(cos(t * u_thresholdWobble)), pct) * circle(st, u_circleRadius) * smoothstep(0.0, u_centerFalloff, pol.y);
    gl_FragColor = vec4(color, 1.0);
  }
`;

/** January's shader on a quad over the whole canvas, its uniforms the time and the parameters as they stand. */
export function sketch(): PortSketch<PortProps<Params | undefined>> {
  return ({ canvas, width, height }) => {
    const renderer = new THREE.WebGLRenderer({ canvas });
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    const camera = new THREE.Camera();
    const scene = new THREE.Scene();
    const uniforms: Record<string, { value: unknown }> = {
      u_time: { value: 0 },
      // canvas-sketch handed the shader January's dimensions.
      u_resolution: { value: new THREE.Vector2(width, height) },
      ...Object.fromEntries(Object.entries(JANUARY).map(([key, value]) => [`u_${key}`, { value }]))
    };
    const material = new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT });
    const geometry = new THREE.PlaneGeometry(2, 2);
    scene.add(new THREE.Mesh(geometry, material));
    return {
      resize({ pixelRatio, viewportWidth, viewportHeight }) {
        renderer.setPixelRatio(pixelRatio);
        renderer.setSize(viewportWidth, viewportHeight, false);
      },
      render({ time, params }) {
        uniforms.u_time.value = time;
        for (const [key, value] of Object.entries(params ?? JANUARY)) uniforms[`u_${key}`].value = value;
        renderer.render(scene, camera);
      },
      unload() {
        geometry.dispose();
        material.dispose();
        renderer.dispose();
      }
    };
  };
}
