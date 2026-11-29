import * as THREE from "three";
import { ThreeCleanup } from "./cleanup";

export interface SceneOptions {
  /** World units that always fit on the canvas: its shorter side shows exactly this much, its longer side more. */
  viewSize: number;
  /**
   * What shows wherever nothing is drawn. Null leaves the canvas clear, so whatever is behind it shows through
   * (the owner can still set `scene.background` later to cover it).
   */
  background?: THREE.ColorRepresentation | null;
  /**
   * True (the default) stretches the canvas over the whole container, so a container measuring a fraction of a
   * pixel more than `resize` was given leaves no seam. False leaves the canvas at the size `resize` gives it.
   */
  fill?: boolean;
}

/**
 * A Three.js scene seen through an orthographic camera centred on the origin (looking down -z until its
 * owner moves it), drawn on a canvas inside `container`. The owner sizes it with `resize`, usually from
 * `observeSize(container, …)`, and calls `dispose` when it unmounts.
 */
export class Scene {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.OrthographicCamera;
  readonly renderer: THREE.WebGLRenderer;
  private readonly viewSize: number;
  private readonly fill: boolean;

  /** Throws when the browser can't create a WebGL context. */
  constructor(container: HTMLElement, { viewSize, background = "#000000", fill = true }: SceneOptions) {
    this.viewSize = viewSize;
    this.fill = fill;
    const half = viewSize / 2;
    this.camera = new THREE.OrthographicCamera(-half, half, half, -half, 0.1, 1000);
    this.camera.position.set(0, 0, 10);
    const clear = background === null;
    this.scene.background = clear ? null : new THREE.Color(background);

    // A clear canvas keeps its alpha premultiplied, so antialiased edges blend cleanly into what's behind it.
    this.renderer = new THREE.WebGLRenderer({ alpha: clear, premultipliedAlpha: clear, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const canvas = this.renderer.domElement;
    canvas.style.display = "block";
    if (fill) {
      canvas.style.width = "100%";
      canvas.style.height = "100%";
    }
    container.appendChild(canvas);
  }

  /**
   * Sizes the drawing to `width` × `height` CSS pixels (and the canvas too, unless it fills its container),
   * and fits the camera's view to it. Clears the canvas.
   */
  resize(width: number, height: number): void {
    const aspect = width / height;
    const halfWidth = (this.viewSize / 2) * Math.max(aspect, 1);
    const halfHeight = (this.viewSize / 2) * Math.max(1 / aspect, 1);
    this.camera.left = -halfWidth;
    this.camera.right = halfWidth;
    this.camera.top = halfHeight;
    this.camera.bottom = -halfHeight;
    this.camera.updateProjectionMatrix();

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height, !this.fill);
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  /** Releases the WebGL context and removes the canvas. Geometries and materials are the owner's to dispose. */
  dispose(): void {
    ThreeCleanup.disposeRenderer(this.renderer);
  }
}
