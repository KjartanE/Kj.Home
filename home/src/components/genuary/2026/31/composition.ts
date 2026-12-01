import * as THREE from "three";
import type { PortProps, PortSettings, PortSketch } from "@/components/genuary/port/PortCanvas";
import { SIMPLEX_3D } from "./noise";

/*
 * Genuary 2026, day 31, "GLSL day": contours, after Patricio Gonzalez Vivo's Cosmic Ripples. A field that rises with
 * the log of the distance from the centre slides outward over time, bent round the circle by simplex noise, and its
 * contour lines are drawn white: each line a brightness of its own, finer lines between them, dark at the centre and
 * fading out in a soft circle. Kjartan's own shader, written for the site in place of January's, which ran Cosmic
 * Ripples itself; his eight parameters carry over under the names they are saved by.
 */

export const SETTINGS: PortSettings = { dimensions: [2048, 2048], animate: true };

/**
 * Kjartan's quick-access parameters: speed, zoom, the bends round the circle (angular), where the finer lines sit
 * between the main ones (layer 2: 1 on them, 2 halfway), line width (edge) and how much it breathes (pulse), where the
 * circle fades out and how far the dark centre reaches.
 */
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
  void main() {
    gl_Position = vec4(position, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  precision highp float;

  uniform vec2 u_resolution; // the pixels drawn, so a line's width and its smoothing follow the canvas
  uniform float u_time;
  uniform float u_timeScale;
  uniform float u_zoom;
  uniform float u_angularScale;
  uniform float u_layer2Phase;
  uniform float u_threshold;
  uniform float u_thresholdWobble;
  uniform float u_circleRadius;
  uniform float u_centerFalloff;

  ${SIMPLEX_3D}

  // The field at q, one whole step per contour: it rises with the log of the radius and slides outward over time,
  // bent by noise read on a circle round the centre, so there is no seam behind it.
  float field(vec2 q, float t) {
    float r = max(length(q), 1e-4);
    vec2 around = q / r * (0.4 + 1.2 * u_angularScale);
    float bend = 0.3 * snoise(vec3(around, t * 0.5)) + 0.025 * snoise(vec3(around * 2.3 + 11.0, t * 0.8));
    return 3.2 * log(r) - 2.4 * t + bend;
  }

  void main() {
    float side = min(u_resolution.x, u_resolution.y);
    float unit = 2.0 * u_zoom / side; // one pixel, where the square's half-width is 1
    vec2 p = (gl_FragCoord.xy - 0.5 * u_resolution) * unit;
    float r = length(p);
    float t = u_time * u_timeScale;

    float h = field(p, t);
    // How much the field changes over a pixel, to turn a distance in steps into one in pixels.
    float slope = length(vec2(field(p + vec2(unit, 0.0), t), field(p + vec2(0.0, unit), t)) - h) + 1e-6;

    // The contours: one per whole step, each with a brightness of its own that varies along it.
    float index = floor(h + 0.5);
    float away = abs(h - index) / slope;
    float width = side * (0.0007 + 0.006 * u_threshold) * (1.0 + 0.5 * u_thresholdWobble * sin(t * 2.7));
    float line = 1.0 - smoothstep(width - 0.75, width + 0.75, away);
    float glow = 0.2 * exp(-away / (6.0 * width));
    float shade = 0.55 + 0.45 * snoise(vec3(p / max(r, 1e-4) * 1.4, index * 0.61));

    // Layer 2: finer, fainter lines between them.
    float h2 = h * u_layer2Phase;
    float away2 = abs(h2 - floor(h2 + 0.5)) / (slope * u_layer2Phase);
    float fine = 0.3 * (1.0 - smoothstep(0.45 * width - 0.75, 0.45 * width + 0.75, away2));

    // Dark at the centre, fading out in a soft circle.
    float disc = 1.0 - smoothstep(u_circleRadius - 0.3, u_circleRadius + 0.12, r);
    float hole = smoothstep(0.6 * u_centerFalloff, 3.2 * u_centerFalloff, r);

    float light = ((line + glow) * shade + fine) * disc * hole;
    gl_FragColor = vec4(vec3(clamp(light, 0.0, 1.0)), 1.0);
  }
`;

/** The shader on a quad over the whole canvas, its uniforms the time and the parameters as they stand. */
export function sketch(): PortSketch<PortProps<Params | undefined>> {
  return ({ canvas, width, height }) => {
    const renderer = new THREE.WebGLRenderer({ canvas });
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    const camera = new THREE.Camera();
    const scene = new THREE.Scene();
    const resolution = new THREE.Vector2(width, height);
    const uniforms: Record<string, { value: unknown }> = {
      u_time: { value: 0 },
      u_resolution: { value: resolution },
      ...Object.fromEntries(Object.entries(JANUARY).map(([key, value]) => [`u_${key}`, { value }]))
    };
    const material = new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT });
    const geometry = new THREE.PlaneGeometry(2, 2);
    scene.add(new THREE.Mesh(geometry, material));
    return {
      resize({ pixelRatio, viewportWidth, viewportHeight }) {
        renderer.setPixelRatio(pixelRatio);
        renderer.setSize(viewportWidth, viewportHeight, false);
        renderer.getDrawingBufferSize(resolution);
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
