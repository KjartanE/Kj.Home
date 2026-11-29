import * as THREE from "three";
import { createGpuTimer } from "./gpuTimer";

/**
 * Keeps every GPU submission short, whatever the view costs. The fractal is drawn into offscreen
 * images and shown through a cheap present pass:
 *
 * - while the view moves, a preview at reduced resolution (the scale adapts to its measured GPU
 *   time), presented reprojected to the view on screen so the image never lags the input;
 * - once the view rests, the full-resolution image fills in strip by strip (full-width bands, from
 *   the middle row outwards), then supersampled strips replace them, each drawn at twice the
 *   resolution and box-filtered down.
 *
 * Strips aim at about 40 ms of GPU time but are never under 64 rows: a GPU only runs efficiently
 * with plenty of work in flight, because each submission waits for its slowest pixels while the
 * rest of the chip idles (measured: 8-row strips cost 8× a single draw on a heavy view, 64-row
 * strips about 1.3×). No submission gets anywhere near the seconds that make a GPU reset.
 *
 * Only one batch is ever in flight: the next waits until the GPU has finished the last.
 */

/**
 * A view as far as reprojection needs it, in units fixed for as long as the images stay valid: the
 * centre's offset from a shared origin (y multiplied by the canvas's aspect, so both axes are in
 * horizontal units) and log2 of half the view's width.
 */
export interface Placement {
  x: number;
  y: number;
  scaleLog2: number;
}

export interface RendererHooks {
  /**
   * Draws the fractal for the view on screen into the current target. `uvRect` is the part of the
   * view the target covers: (x, y, width, height) in 0…1 view units. `iterations` scales the
   * iteration budget (1 for the real image; less for a preview the GPU can't otherwise afford).
   */
  drawFractal: (uvRect: THREE.Vector4, iterations: number) => void;
  /** Where the view on screen is right now. */
  placement: () => Placement;
  /** Measured GPU cost of each finished pass, for the debug Readout. */
  onPass?: (pass: PassStats) => void;
}

/** A finished image read back from the GPU: RGBA rows from the top, fully opaque. */
export interface RenderedImage {
  pixels: Uint8ClampedArray<ArrayBuffer>;
  width: number;
  height: number;
}

export interface PassStats {
  kind: "preview" | "full" | "supersample";
  /** Total GPU milliseconds (null when the browser can't time GPU work). */
  gpuMs: number | null;
  width: number;
  height: number;
}

/**
 * Strip sizing. Aim each refinement strip at STRIP_MS of GPU time. Prefer at least EFFICIENT_ROWS
 * rows, because each submission waits for its slowest pixels while the rest of the chip idles, but
 * only while that stays under STRIP_LIMIT_MS. Never let one submission run long enough for the
 * browser's GPU watchdog to reset the context.
 */
const STRIP_MS = 40;
const STRIP_LIMIT_MS = 120;
const EFFICIENT_ROWS = 64;
/** Rows ahead can cost more than the rows measured so far; plan for twice as much. */
const ROW_COST_MARGIN = 2;
/** The tallest supersampled strip in full-resolution rows (its 2× target is kept). */
const SUPER_ROWS = 128;
/** The ceiling for a preview's GPU time while the view moves. */
const PREVIEW_MS = 12;
/** Preview resolutions, as fractions of the full image's: powers of two, so their targets can be kept. */
const PREVIEW_SCALES = [1 / 16, 1 / 8, 1 / 4, 1 / 2, 1];
/**
 * When even the smallest preview is too slow, previews also run fewer iterations (down to an
 * eighth). Only pixels that would need more turn the Paper's colour, and in such views most of
 * those are inside the set in the full image anyway (they hit its budget too); previews only last
 * while the view moves.
 */
const MIN_PREVIEW_ITERATIONS = 1 / 8;
/** Skip the supersample when the full-resolution pass alone took longer than this. */
const SUPERSAMPLE_LIMIT_MS = 2000;

const presentVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

// Samples the source image where it lands under the view on screen: q = offset + ratio·ndc. The
// source may fill only part of its texture (uSourceScale). Past its edge is the Paper (uPaper, as sRGB).
const presentFragment = /* glsl */ `
  precision highp float;
  uniform sampler2D uSource;
  uniform vec2 uOffset;
  uniform float uRatio;
  uniform vec2 uSourceScale;
  uniform vec3 uPaper;
  varying vec2 vUv;
  out highp vec4 fragColor;
  void main() {
    vec2 uv = (uOffset + uRatio * (vUv * 2.0 - 1.0)) * 0.5 + 0.5;
    if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) {
      fragColor = vec4(uPaper, 1.0);
      return;
    }
    fragColor = texture(uSource, uv * uSourceScale);
  }
`;

/** A band of rows [y, y + h) in device pixels from the bottom. */
interface Strip {
  y: number;
  h: number;
}

function imageTarget(width: number, height: number): THREE.WebGLRenderTarget {
  return new THREE.WebGLRenderTarget(width, height, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
    stencilBuffer: false,
    generateMipmaps: false
  });
}

export class FractalRenderer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly fractalScene: THREE.Scene;
  private readonly camera: THREE.Camera;
  private readonly hooks: RendererHooks;
  private timer;
  private readonly presentScene = new THREE.Scene();
  private readonly present: THREE.ShaderMaterial;
  private readonly quad = new THREE.PlaneGeometry(2, 2);
  private readonly uvRect = new THREE.Vector4(0, 0, 1, 1);

  private width = 0;
  private height = 0;
  private full: THREE.WebGLRenderTarget | null = null;
  /** One target per preview scale, made on first use; `preview` is the one drawn last. */
  private previews = new Map<number, THREE.WebGLRenderTarget>();
  private preview: THREE.WebGLRenderTarget | null = null;
  private strip2x: THREE.WebGLRenderTarget | null = null;
  private previewLevel = 0;
  private previewIterations = 1;

  /** What each image shows: the placement it was drawn for, or null before it is drawn. */
  private previewAt: Placement | null = null;
  private fullAt: Placement | null = null;
  /** Whether the full image is complete (so it, not the preview, is what to show). */
  private fullReady = false;

  private stage: "idle" | "full" | "supersample" = "idle";
  /** Rows still to draw in this pass: [below, above) is done, growing out from the middle. */
  private below = 0;
  private above = 0;
  private downNext = false;
  /** Measured cost of one full-resolution row, in GPU ms (refined after each strip). */
  private rowMs = 0;
  private passMs = 0;
  private passTimed = true;
  /** Raised after the context was lost once: plan for costlier strips, and skip the supersample. */
  private caution = 1;
  private inFlight: { kind: PassStats["kind"]; rows: number; size: [number, number] } | null = null;

  constructor(renderer: THREE.WebGLRenderer, fractalScene: THREE.Scene, camera: THREE.Camera, hooks: RendererHooks) {
    this.renderer = renderer;
    this.fractalScene = fractalScene;
    this.camera = camera;
    this.hooks = hooks;
    this.timer = createGpuTimer(renderer.getContext() as WebGL2RenderingContext);
    this.present = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: {
        uSource: { value: null },
        uOffset: { value: new THREE.Vector2() },
        uRatio: { value: 1 },
        uSourceScale: { value: new THREE.Vector2(1, 1) },
        uPaper: { value: new THREE.Vector3(1, 1, 1) }
      },
      vertexShader: presentVertex,
      fragmentShader: presentFragment,
      depthTest: false,
      depthWrite: false
    });
    this.presentScene.add(new THREE.Mesh(this.quad, this.present));
    renderer.autoClear = false;
  }

  /** The canvas's drawing-buffer size in device pixels. Drops every image. */
  resize(width: number, height: number): void {
    if (width === this.width && height === this.height) return;
    this.width = width;
    this.height = height;
    this.full?.dispose();
    this.full = imageTarget(width, height);
    for (const target of this.previews.values()) target.dispose();
    this.previews.clear();
    this.preview = null;
    this.invalidate();
  }

  /** What shows past the edge of an image (while the view glides beyond what is drawn), as sRGB. */
  setPaper(paper: THREE.Vector3): void {
    this.present.uniforms.uPaper.value.copy(paper);
  }

  /** Something the fractal depends on changed (reference, palette): every image is stale. */
  invalidate(): void {
    this.previewAt = null;
    this.fullAt = null;
    this.fullReady = false;
    this.stage = "idle";
  }

  /** True while there is work left: a pass in progress or a result to collect. */
  get busy(): boolean {
    return this.stage !== "idle" || this.inFlight !== null || this.fullAt === null;
  }

  /** True once the image of the view at rest is complete: full resolution, and supersampled if that runs. */
  get finished(): boolean {
    return this.stage === "idle" && this.inFlight === null && this.fullReady && this.fullAt !== null;
  }

  /** The finished image as it shows on screen, or null while it isn't finished. */
  readImage(): RenderedImage | null {
    if (!this.finished || !this.full) return null;
    const { width, height } = this;
    const raw = new Uint8Array(width * height * 4);
    this.renderer.readRenderTargetPixels(this.full, 0, 0, width, height, raw);
    // GL rows run bottom to top; images run top to bottom.
    const pixels = new Uint8ClampedArray(raw.length);
    const row = width * 4;
    for (let y = 0; y < height; y++) pixels.set(raw.subarray((height - 1 - y) * row, (height - y) * row), y * row);
    for (let i = 3; i < pixels.length; i += 4) pixels[i] = 255;
    return { pixels, width, height };
  }

  /**
   * One animation frame. `moving` says the view is changing: draw a preview of it (when the GPU is
   * free) and show the newest image reprojected; otherwise refine the full image.
   */
  frame(moving: boolean): void {
    if (!this.full || !this.width) return;
    this.collect();
    const here = this.hooks.placement();
    if (moving) {
      this.stage = "idle";
      this.fullReady = false;
      this.fullAt = null;
      if (!this.inFlight) this.drawPreview(here);
    } else if (!this.inFlight) {
      this.refine(here);
    }
    this.show(here);
  }

  private collect(): void {
    if (!this.inFlight) return;
    // poll() is what notices the GPU has finished; until then the batch is still in flight.
    const ms = this.timer.poll();
    if (this.timer.pending) return;
    const { kind, rows, size } = this.inFlight;
    this.inFlight = null;
    if (kind === "preview") {
      if (ms !== null) {
        // What a full-resolution row costs, judged from the preview (refinement corrects it).
        this.rowMs = (ms / (size[0] * size[1])) * this.width;
        // Keep the preview near its budget. Cost scales with area, so each level down quarters it:
        // after a slow one, drop as many levels as it takes rather than one per frame.
        if (ms > PREVIEW_MS) {
          const levels = Math.max(1, Math.ceil(Math.log(ms / PREVIEW_MS) / Math.log(4)));
          const left = levels - this.previewLevel;
          this.previewLevel = Math.max(0, this.previewLevel - levels);
          // Out of resolution to give up: give up iterations instead.
          if (left > 0) this.previewIterations = Math.max(MIN_PREVIEW_ITERATIONS, this.previewIterations / 2 ** left);
        } else if (ms * 2 < PREVIEW_MS * 0.8 && this.previewIterations < 1) {
          this.previewIterations = Math.min(1, this.previewIterations * 2);
        } else if (ms * 4 < PREVIEW_MS * 0.8 && this.previewLevel < PREVIEW_SCALES.length - 1) {
          this.previewLevel++;
        }
      }
      this.hooks.onPass?.({ kind, gpuMs: ms, width: size[0], height: size[1] });
      return;
    }
    if (ms === null) this.passTimed = false;
    else {
      this.passMs += ms;
      // A supersampled row costs four plain ones. A cheaper strip only halves the estimate at most, so
      // one easy strip doesn't make the next one huge.
      this.rowMs = Math.max(ms / (rows * (kind === "supersample" ? 4 : 1)), this.rowMs / 2);
    }
  }

  private drawPreview(here: Placement): void {
    const scale = PREVIEW_SCALES[this.previewLevel];
    let target = this.previews.get(scale);
    if (!target) {
      target = imageTarget(Math.max(1, Math.round(this.width * scale)), Math.max(1, Math.round(this.height * scale)));
      this.previews.set(scale, target);
    }
    this.preview = target;
    const { width, height } = target;
    const timing = this.timer.begin();
    this.drawInto(target, { y: 0, h: height }, null, this.previewIterations);
    if (timing) this.timer.end();
    this.inFlight = { kind: "preview", rows: height, size: [width, height] };
    this.previewAt = here;
  }

  private refine(here: Placement): void {
    const full = this.full!;
    if (this.stage === "idle") {
      if (this.fullReady && this.fullAt) return;
      // Start a pass: seed the full image with the newest preview, reprojected to this view.
      if (!this.previewAt) {
        this.drawPreview(here);
        return;
      }
      this.renderer.setRenderTarget(full);
      this.presentImage(this.preview!.texture, this.previewAt, here, full);
      this.fullAt = here;
      this.startPass("full");
    }
    if (this.below <= 0 && this.above >= this.height) {
      const kind = this.stage === "full" ? "full" : "supersample";
      this.hooks.onPass?.({ kind, gpuMs: this.passTimed ? this.passMs : null, width: this.width, height: this.height });
      this.fullReady = true;
      if (kind === "full" && this.passTimed && this.passMs < SUPERSAMPLE_LIMIT_MS && this.caution === 1)
        this.startPass("supersample");
      else this.stage = "idle";
      return;
    }
    const supersample = this.stage === "supersample";
    const rows = this.stripRows(supersample);
    const strip = this.nextStrip(rows);
    const timing = this.timer.begin();
    if (supersample) this.drawSupersampled(strip);
    else this.drawInto(full, strip, null);
    if (timing) this.timer.end();
    this.inFlight = {
      kind: this.stage === "full" ? "full" : "supersample",
      rows: strip.h,
      size: [this.width, this.height]
    };
  }

  /** How many rows the next strip gets, from the measured cost per row. */
  private stripRows(supersample: boolean): number {
    const rowMs = this.rowMs * (supersample ? 4 : 1) * ROW_COST_MARGIN * this.caution;
    const most = supersample ? SUPER_ROWS : this.height;
    if (!(rowMs > 0)) return Math.min(8, most);
    const budgetRows = Math.floor(STRIP_MS / rowMs);
    const efficientRows = Math.min(EFFICIENT_ROWS, Math.floor(STRIP_LIMIT_MS / rowMs));
    return Math.min(most, Math.max(1, budgetRows, efficientRows));
  }

  private startPass(stage: "full" | "supersample"): void {
    this.stage = stage;
    this.below = this.above = Math.floor(this.height / 2);
    this.downNext = false;
    this.passMs = 0;
    this.passTimed = true;
  }

  /** The next band of up to `rows` rows, alternating above and below the middle. */
  private nextStrip(rows: number): Strip {
    const goDown = this.above >= this.height || (this.downNext && this.below > 0);
    this.downNext = !this.downNext;
    if (goDown) {
      const y = Math.max(0, this.below - rows);
      const strip = { y, h: this.below - y };
      this.below = y;
      return strip;
    }
    const h = Math.min(rows, this.height - this.above);
    const strip = { y: this.above, h };
    this.above += h;
    return strip;
  }

  /** Draws the fractal into `target`, limited to the rows of `strip`. */
  private drawInto(target: THREE.WebGLRenderTarget, strip: Strip, uvRect: THREE.Vector4 | null, iterations = 1): void {
    target.viewport.set(0, 0, target.width, target.height);
    target.scissor.set(0, strip.y, target.width, strip.h);
    target.scissorTest = true;
    this.renderer.setRenderTarget(target);
    this.hooks.drawFractal(uvRect ?? this.uvRect.set(0, 0, 1, 1), iterations);
    this.renderer.render(this.fractalScene, this.camera);
    target.scissorTest = false;
  }

  /** Draws a strip at twice the resolution, then box-filters it into the full image. */
  private drawSupersampled(strip: Strip): void {
    const full = this.full!;
    if (!this.strip2x || this.strip2x.width !== this.width * 2) {
      this.strip2x?.dispose();
      this.strip2x = imageTarget(this.width * 2, SUPER_ROWS * 2);
    }
    const big = this.strip2x;
    // The 2× target's rows 0 … 2h hold the strip; its quad spans all SUPER_ROWS·2 rows of view.
    const rect = new THREE.Vector4(0, strip.y / this.height, 1, SUPER_ROWS / this.height);
    this.drawInto(big, { y: 0, h: strip.h * 2 }, rect);
    // Resolve: each full-image pixel samples the centre of its 2×2 block, so linear filtering averages it.
    full.viewport.set(0, strip.y, this.width, SUPER_ROWS);
    full.scissor.set(0, strip.y, this.width, strip.h);
    full.scissorTest = true;
    this.renderer.setRenderTarget(full);
    this.present.uniforms.uSource.value = big.texture;
    this.present.uniforms.uOffset.value.set(0, 0);
    this.present.uniforms.uRatio.value = 1;
    this.present.uniforms.uSourceScale.value.set(1, 1);
    this.renderer.render(this.presentScene, this.camera);
    full.scissorTest = false;
    full.viewport.set(0, 0, full.width, full.height);
  }

  /** Draws `source` (made for placement `from`) as it lands under `to`, into the current target. */
  private presentImage(
    source: THREE.Texture,
    from: Placement,
    to: Placement,
    target: THREE.WebGLRenderTarget | null = null
  ): void {
    if (target) target.viewport.set(0, 0, target.width, target.height);
    const scale = 2 ** from.scaleLog2;
    // ndc in `from` = (to.centre − from.centre)/scale + (to.scale/from.scale)·ndc in `to`, per axis.
    this.present.uniforms.uSource.value = source;
    this.present.uniforms.uSourceScale.value.set(1, 1);
    this.present.uniforms.uOffset.value.set((to.x - from.x) / scale, (to.y - from.y) / scale);
    this.present.uniforms.uRatio.value = 2 ** (to.scaleLog2 - from.scaleLog2);
    this.renderer.render(this.presentScene, this.camera);
  }

  private show(here: Placement): void {
    this.renderer.setRenderTarget(null);
    const useFull = this.fullAt !== null && (this.fullReady || this.stage !== "idle");
    if (useFull) this.presentImage(this.full!.texture, this.fullAt!, here);
    else if (this.preview && this.previewAt) this.presentImage(this.preview.texture, this.previewAt, here);
  }

  /** After the WebGL context comes back: GL objects of our own are gone, and every image is stale. */
  restore(): void {
    this.timer = createGpuTimer(this.renderer.getContext() as WebGL2RenderingContext);
    this.inFlight = null;
    // Whatever was running may have been what the GPU gave up on: be more careful from now on.
    this.caution = 4;
    this.previewLevel = 0;
    this.previewIterations = MIN_PREVIEW_ITERATIONS;
    this.invalidate();
  }

  dispose(): void {
    this.timer.dispose();
    this.full?.dispose();
    for (const target of this.previews.values()) target.dispose();
    this.strip2x?.dispose();
    this.present.dispose();
    this.quad.dispose();
  }
}
