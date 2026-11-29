import * as THREE from "three";
import type { PortProps, PortSettings, PortSketch } from "@/components/genuary/port/PortCanvas";

/*
 * Genuary 2026, day 23, "Transparency": a glass cube turning in front of black and white stripes, drawn by its own
 * shader: the stripes rendered first to a texture, then seen through the cube bent by refraction, split a little by
 * colour, tinted pale blue and brightened at its edges. Ported from the January sketch as written, as three.js 0.147
 * drew it (colours used as written). January's lights lit nothing, both materials being its own shaders, and aren't
 * kept.
 */

export const SETTINGS: PortSettings = { dimensions: [2048, 2048], animate: true };

const GLASS_VERTEX = /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vViewPosition;
      varying vec4 vScreenPos;

      void main() {
        vNormal = normalize(normalMatrix * normal);
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vViewPosition = -mvPosition.xyz;
        
        vec4 clipPos = projectionMatrix * mvPosition;
        vScreenPos = clipPos;
        
        gl_Position = clipPos;
      }
    `;

const GLASS_FRAGMENT = /* glsl */ `
      uniform sampler2D tBackground;
      uniform vec2 resolution;
      uniform float refractionStrength;
      uniform vec3 glassColor;
      uniform float glassOpacity;
      uniform float ior;
      uniform float fresnelPower;
      
      varying vec3 vNormal;
      varying vec3 vViewPosition;
      varying vec4 vScreenPos;

      void main() {
        // Convert clip space to screen UV coordinates
        vec2 screenUV = (vScreenPos.xy / vScreenPos.w) * 0.5 + 0.5;
        
        // Normalize the view direction
        vec3 viewDir = normalize(vViewPosition);
        
        // Calculate refraction offset based on normal
        // This simulates how light bends when passing through glass
        vec3 normal = normalize(vNormal);
        
        // Refract the view direction through the surface
        vec3 refracted = refract(-viewDir, normal, 1.0 / ior);
        
        // Use the refracted direction to offset the UV
        vec2 offset = refracted.xy * refractionStrength;
        
        // Add some chromatic aberration for a more realistic glass effect
        vec2 uvR = screenUV + offset * 1.0;
        vec2 uvG = screenUV + offset * 1.1;
        vec2 uvB = screenUV + offset * 1.2;
        
        // Sample background with distorted coordinates
        float r = texture2D(tBackground, uvR).r;
        float g = texture2D(tBackground, uvG).g;
        float b = texture2D(tBackground, uvB).b;
        vec3 refractedColor = vec3(r, g, b);
        
        // Fresnel effect - edges are more reflective
        float fresnel = pow(1.0 - abs(dot(viewDir, normal)), fresnelPower);
        
        // Mix refracted background with glass tint
        vec3 finalColor = mix(refractedColor, glassColor, glassOpacity + fresnel * 0.3);
        
        // Add subtle edge highlight
        finalColor += vec3(fresnel * 0.15);
        
        gl_FragColor = vec4(finalColor, 1.0);
      }
    `;

const STRIPE_VERTEX = /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `;

const STRIPE_FRAGMENT = /* glsl */ `
      uniform float stripeWidth;
      uniform vec3 colorA;
      uniform vec3 colorB;
      varying vec2 vUv;

      void main() {
        float stripe = floor(vUv.y / stripeWidth);
        vec3 color = mod(stripe, 2.0) < 1.0 ? colorA : colorB;
        gl_FragColor = vec4(color, 1.0);
      }
    `;

/** January's sketch: the stripes to a texture and to the screen, then the glass cube over them. */
export function sketch(): PortSketch<PortProps> {
  return ({ canvas }) => {
    THREE.ColorManagement.enabled = false;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    renderer.setClearColor("#ffffff", 1);
    renderer.sortObjects = true;
    const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 100);
    camera.position.set(0, 0, 4);
    camera.lookAt(new THREE.Vector3());
    const scene = new THREE.Scene();
    const backgroundScene = new THREE.Scene();
    const renderTarget = new THREE.WebGLRenderTarget(2048, 2048, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat
    });
    const glass = new THREE.ShaderMaterial({
      uniforms: {
        tBackground: { value: renderTarget.texture },
        resolution: { value: new THREE.Vector2(2048, 2048) },
        refractionStrength: { value: 0.15 },
        glassColor: { value: new THREE.Color("#88ccff") },
        glassOpacity: { value: 0.15 },
        ior: { value: 1.5 },
        fresnelPower: { value: 2.0 }
      },
      vertexShader: GLASS_VERTEX,
      fragmentShader: GLASS_FRAGMENT,
      side: THREE.DoubleSide
    });
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const mesh = new THREE.Mesh(geometry, glass);
    scene.add(mesh);
    const planeGeometry = new THREE.PlaneGeometry(50, 50);
    const stripes = new THREE.ShaderMaterial({
      uniforms: {
        stripeWidth: { value: 0.01 },
        colorA: { value: new THREE.Color("#151515") },
        colorB: { value: new THREE.Color("#e8e8e8") }
      },
      vertexShader: STRIPE_VERTEX,
      fragmentShader: STRIPE_FRAGMENT,
      side: THREE.DoubleSide
    });
    const stripePlane = new THREE.Mesh(planeGeometry, stripes);
    stripePlane.position.set(0, 0, -10);
    backgroundScene.add(stripePlane);
    THREE.ColorManagement.enabled = true;
    return {
      resize({ pixelRatio, viewportWidth, viewportHeight }) {
        renderer.setPixelRatio(pixelRatio);
        renderer.setSize(viewportWidth, viewportHeight, false);
        camera.aspect = viewportWidth / viewportHeight;
        camera.updateProjectionMatrix();
        renderTarget.setSize(viewportWidth * pixelRatio, viewportHeight * pixelRatio);
        glass.uniforms.resolution.value.set(viewportWidth * pixelRatio, viewportHeight * pixelRatio);
      },
      render({ time }) {
        mesh.rotation.x = time * 0.5;
        mesh.rotation.z = time * 0.3;
        renderer.setRenderTarget(renderTarget);
        renderer.render(backgroundScene, camera);
        renderer.setRenderTarget(null);
        renderer.render(backgroundScene, camera);
        renderer.autoClear = false;
        renderer.clearDepth();
        renderer.render(scene, camera);
        renderer.autoClear = true;
      },
      unload() {
        geometry.dispose();
        planeGeometry.dispose();
        glass.dispose();
        stripes.dispose();
        renderTarget.dispose();
        renderer.dispose();
      }
    };
  };
}
