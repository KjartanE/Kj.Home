import * as THREE from "three";
import { observeSize } from "@/lib/observe-size";
import { LIGHT_PAPER, onPaper, type Paper } from "@/lib/paper";
import { Scene } from "@/lib/three/scene";
import { coverageAt, SHOWN_GLSL, sheetOf, statesAt, type Coverage } from "./lib/appearance";
import { Brush, otherWay, type BrushMode, type Stroke } from "./lib/brush";
import { penroseSvg } from "./lib/svg";
import { distanceAfter, endOf, FRAME, grow, penAt, type Growth, type Pen } from "./lib/tiling";
import { ITERATIONS, LINE, SPEEDS, speedStep, type PenroseSettings } from "./settings";

/** The frame's shorter side, in world units: the whole patch with room around it. */
const VIEW_SIZE = FRAME;
/** The pen's travel at 1×, three quarters of a frame a second: the first generation takes about 5 s. */
const PEN_SPEED = 0.75 * VIEW_SIZE;
/** After each generation the pen rests a second at 1×, so the generation can be seen whole before the next. */
const REST = 1 * PEN_SPEED;
/** Once the next generation begins, the one before fades to construction lines over this much travel: 0.8 s at 1×. */
const FADE = 0.8 * PEN_SPEED;
/** Longest frame fed to the pen, so a stall or a hidden browser tab doesn't make it jump. */
const MAX_FRAME_SECONDS = 0.1;
/** The finest generation the drawing holds, and the hand can reach. */
const MAX = ITERATIONS.max;
/** The brush's outline: a circle of this many segments. */
const CIRCLE_SEGMENTS = 64;
/**
 * Section lines in the thick rhombs in ink, at the drafting angle: degrees anticlockwise from +x, the gap between them
 * in CSS pixels, and how much of the line's colour they take. Close together and light, they read as a tone.
 */
const HATCH = { angle: 45, spacing: 4, strength: 0.35 };

const PEN_ATTRIBUTES = /* glsl */ `
  attribute float index;
  attribute float c0;
  attribute float c1;
  attribute float cp;
  varying float vCoverage;
`;

const lineVertexShader = /* glsl */ `
  ${PEN_ATTRIBUTES}
  ${SHOWN_GLSL}

  void main() {
    vCoverage = shown(c0, c1, cp, index);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Colours arrive as sRGB and are written as they are, premultiplied: the canvas keeps the strongest line at each pixel.
const lineFragmentShader = /* glsl */ `
  uniform vec3 line;
  varying float vCoverage;

  void main() {
    if (vCoverage <= 0.0) discard;
    gl_FragColor = vec4(line * vCoverage, vCoverage);
  }
`;

// Section lines across a rhomb, a device pixel wide, measured from the canvas's centre (a crossing of the Paper's ruling).
const hatchFragmentShader = /* glsl */ `
  uniform vec3 line;
  uniform float strength;
  uniform float spacing;
  uniform vec2 direction;
  uniform vec2 centre;
  varying float vCoverage;

  void main() {
    if (vCoverage <= 0.0) discard;
    float across = dot(gl_FragCoord.xy - centre, vec2(-direction.y, direction.x));
    float off = abs(mod(across + 0.5 * spacing, spacing) - 0.5 * spacing);
    float c = vCoverage * strength * clamp(1.0 - off, 0.0, 1.0);
    if (c <= 0.0) discard;
    gl_FragColor = vec4(line * c, c);
  }
`;

/** How far the pen has got, for the Rail. */
export interface Progress {
  /** The generation it is drawing, from 1; the last once it has finished. */
  generation: number;
  /** How much of the whole growth is drawn, in whole percent. */
  percent: number;
}

/** `#rrggbb` as the 0–1 sRGB channels the shader writes straight to the canvas. */
function srgb(hex: string, into: THREE.Vector3): THREE.Vector3 {
  const value = Number.parseInt(hex.slice(1), 16);
  return into.set(((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255);
}

/** A saved whole number, kept inside the range the Sketch can draw. */
export function clampWhole(value: number, { min, max }: { min: number; max: number }): number {
  return Math.min(max, Math.max(min, Math.round(value)));
}

/** A float attribute of `size` per vertex, rewritten as the drawing changes. */
function dynamic(count: number, size = 1): THREE.BufferAttribute {
  return new THREE.BufferAttribute(new Float32Array(count * size), size).setUsage(THREE.DynamicDrawUsage);
}

/** The materials keep the strongest line at each pixel, so the order things are drawn in never matters. */
function strongest(parameters: THREE.ShaderMaterialParameters): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    ...parameters,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.MaxEquation
  });
}

/**
 * A Penrose tiling that an L-system's pen grows in `container`, one generation after another: each is finer than the
 * last and drawn over it, while the earlier ones stay as light construction lines. The visitor's hand makes places
 * finer or coarser. Opens on the finished drawing. Lives there until `dispose`.
 */
export class PenroseDrawing {
  private readonly container: HTMLElement;
  private readonly scene: Scene;
  private readonly sheet = sheetOf(MAX);
  private readonly brush = new Brush(this.sheet);
  /** The hand's offsets, a whole number of generations per rhomb (see `appearance.ts`). Never saved. */
  private readonly offsets = new Int8Array(this.sheet.tileStarts[MAX]);
  private coverage: Coverage;

  private readonly penUniforms = { drawn: { value: 0 }, fade: { value: 1 } };
  private readonly lineUniform = { value: new THREE.Vector3() };
  private readonly lineMaterial = strongest({
    uniforms: { ...this.penUniforms, line: this.lineUniform },
    vertexShader: lineVertexShader,
    fragmentShader: lineFragmentShader
  });
  private readonly hatchMaterial = strongest({
    uniforms: {
      ...this.penUniforms,
      line: this.lineUniform,
      strength: { value: HATCH.strength },
      spacing: { value: HATCH.spacing },
      direction: {
        value: new THREE.Vector2(Math.cos((HATCH.angle * Math.PI) / 180), Math.sin((HATCH.angle * Math.PI) / 180))
      },
      centre: { value: new THREE.Vector2() }
    },
    vertexShader: lineVertexShader,
    fragmentShader: hatchFragmentShader
  });
  /** Every edge of every generation, in the pen's order. */
  private readonly lines: THREE.LineSegments;
  /** Every thick rhomb, as two triangles, for its hatching. */
  private readonly hatch: THREE.Mesh;
  /** The edge the pen is partway along, from its start to the pen. */
  private readonly stroke: THREE.LineSegments;
  /** The brush's outline at the pointer. */
  private readonly circle: THREE.LineLoop;

  private readonly isPaused: () => boolean;
  private readonly onProgress: (progress: Progress) => void;
  private readonly stopObserving: () => void;
  private growth: Growth | null = null;
  private iterations = 0;
  private speed = 1;
  private line = LINE.light;
  private hatchOn = true;
  /** How far the pen has travelled, in world units. */
  private distance = 0;
  /** The pen's generation the coverage was worked out for, or 0 when it needs working out again. */
  private coveredFor = 0;
  /** What each rhomb shows at the pen's generation, for the brush to measure its reach from. */
  private states: Uint8Array;
  private shown: (Pen & { fade: number }) | null = null;
  private reported: Progress | null = null;

  private brushMode: BrushMode = "finer";
  private strokeOf: { stroke: Stroke; pointer: number } | null = null;
  private pointer: { x: number; y: number; shift: boolean; touch: boolean } | null = null;

  private frame = 0;
  private lastTime: number | null = null;
  private sized = false;
  private needsRender = false;
  private disposed = false;

  /**
   * `isPaused` is read every frame: while it returns true, the pen holds still. `onProgress` hears where the pen is
   * whenever that changes. Draws nothing until `configure`. Throws without WebGL.
   */
  constructor(container: HTMLElement, isPaused: () => boolean, onProgress: (progress: Progress) => void) {
    this.container = container;
    this.isPaused = isPaused;
    this.onProgress = onProgress;
    // A clear canvas, so the Paper's ruling shows through wherever the pen hasn't drawn.
    this.scene = new Scene(container, { viewSize: VIEW_SIZE, background: null });
    this.coverage = coverageAt(this.sheet, this.offsets, 1);
    this.states = statesAt(this.sheet, this.offsets, 1);

    this.lines = new THREE.LineSegments(this.linesGeometry(), this.lineMaterial);
    this.hatch = new THREE.Mesh(this.hatchGeometry(), this.hatchMaterial);
    this.stroke = new THREE.LineSegments(this.strokeGeometry(), this.lineMaterial);
    this.stroke.visible = false;
    this.circle = new THREE.LineLoop(this.circleGeometry(), new THREE.LineBasicMaterial({ transparent: true }));
    this.circle.visible = false;
    this.circle.renderOrder = 1;
    for (const object of [this.lines, this.hatch, this.stroke, this.circle]) object.frustumCulled = false;
    this.scene.scene.add(this.hatch, this.lines, this.stroke, this.circle);

    this.stopObserving = observeSize(container, (width, height) => {
      this.scene.resize(width, height);
      const size = this.scene.renderer.getDrawingBufferSize(new THREE.Vector2());
      this.hatchMaterial.uniforms.centre.value.set(size.x / 2, size.y / 2);
      this.hatchMaterial.uniforms.spacing.value = HATCH.spacing * this.scene.renderer.getPixelRatio();
      this.sized = true;
      // Resizing clears the canvas: draw again before it is painted.
      this.render();
    });

    const canvas = this.scene.renderer.domElement;
    canvas.style.cursor = "crosshair";
    canvas.addEventListener("pointerdown", this.onPointerDown);
    canvas.addEventListener("pointermove", this.onPointerMove);
    canvas.addEventListener("pointerup", this.onPointerUp);
    canvas.addEventListener("pointercancel", this.onPointerUp);
    canvas.addEventListener("lostpointercapture", this.onPointerUp);
    canvas.addEventListener("pointerleave", this.onPointerLeave);
    canvas.addEventListener("contextmenu", this.onContextMenu);

    this.frame = requestAnimationFrame(this.tick);
  }

  /**
   * Generations 1 to n are the same whatever n is, so a new count keeps the pen where it was: fewer finishes the
   * drawing early, and more on a finished drawing grows it on at once. The first count opens the drawing finished.
   * A new Paper only recolours what is drawn.
   */
  configure(settings: PenroseSettings, paper: Paper): void {
    const iterations = clampWhole(settings.iterations, ITERATIONS);
    if (iterations !== this.iterations) {
      const next = grow(iterations, REST);
      this.distance = distanceAfter(this.growth, this.distance, next);
      this.growth = next;
      this.iterations = iterations;
      // A stroke works against the iterations it began with.
      this.endStroke();
    }

    this.speed = SPEEDS[speedStep(settings.speed)];
    this.line = settings.line;
    this.hatchOn = settings.hatch;
    this.hatch.visible = settings.hatch;
    // The ink is kept by brightness, so an opaque Paper behind it is the container's, not the canvas's.
    this.container.style.backgroundColor = settings.grid ? "" : paper.paper;
    srgb(onPaper(settings.line, LINE, paper), this.lineUniform.value);
    (this.circle.material as THREE.LineBasicMaterial).color.set(paper.inkSoft);
    this.needsRender = true;
  }

  /** Which way the visitor's strokes take the drawing: shift or the right button takes it the other way. */
  setBrush(mode: BrushMode): void {
    this.brushMode = mode;
    this.updateCircle();
  }

  /** Clears the drawing, the hand's work with it, and starts the pen again on generation 1. */
  redraw(): void {
    this.distance = 0;
    this.offsets.fill(0);
    this.endStroke();
    this.coveredFor = 0;
  }

  /** Puts down everything the pen has left to draw, at once. */
  finish(): void {
    if (this.growth) this.distance = endOf(this.growth);
  }

  /** The drawing as it stands, as an SVG file. */
  svg(): string {
    this.cover();
    const pen = this.shown;
    return penroseSvg({
      sheet: this.sheet,
      coverage: this.coverage,
      drawn: pen?.edges ?? 0,
      fade: pen?.fade ?? 1,
      line: onPaper(this.line, LINE, LIGHT_PAPER),
      hatch: this.hatchOn ? { angle: HATCH.angle, strength: HATCH.strength } : null
    });
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.stopObserving();
    const canvas = this.scene.renderer.domElement;
    if (this.strokeOf && canvas.hasPointerCapture(this.strokeOf.pointer)) {
      canvas.releasePointerCapture(this.strokeOf.pointer);
    }
    canvas.removeEventListener("pointerdown", this.onPointerDown);
    canvas.removeEventListener("pointermove", this.onPointerMove);
    canvas.removeEventListener("pointerup", this.onPointerUp);
    canvas.removeEventListener("pointercancel", this.onPointerUp);
    canvas.removeEventListener("lostpointercapture", this.onPointerUp);
    canvas.removeEventListener("pointerleave", this.onPointerLeave);
    canvas.removeEventListener("contextmenu", this.onContextMenu);
    for (const object of [this.lines, this.hatch, this.stroke, this.circle]) object.geometry.dispose();
    this.lineMaterial.dispose();
    this.hatchMaterial.dispose();
    (this.circle.material as THREE.Material).dispose();
    this.scene.dispose();
  }

  private tick = (time: number) => {
    if (this.disposed) return;
    this.frame = requestAnimationFrame(this.tick);

    const seconds = this.lastTime === null ? 0 : Math.min((time - this.lastTime) / 1000, MAX_FRAME_SECONDS);
    this.lastTime = time;
    const growth = this.growth;
    if (!growth) return;

    const end = endOf(growth);
    if (!this.isPaused()) this.distance = Math.min(end, this.distance + seconds * PEN_SPEED * this.speed);

    const pen = penAt(growth, this.distance);
    const fade = Math.min(pen.into / FADE, 1);
    if (pen.generation !== this.coveredFor) this.cover(pen.generation);

    const shown = this.shown;
    if (
      !shown ||
      pen.edges !== shown.edges ||
      pen.generation !== shown.generation ||
      pen.partial !== shown.partial ||
      fade !== shown.fade
    ) {
      this.shown = { ...pen, fade };
      this.penUniforms.drawn.value = pen.edges;
      this.penUniforms.fade.value = fade;
      this.showStroke(pen);
      this.needsRender = true;
    }
    this.report({ generation: pen.generation, percent: Math.floor((this.distance / end) * 100) });

    if (this.needsRender) this.render();
  };

  private render(): void {
    if (!this.sized) return;
    this.needsRender = false;
    this.scene.render();
  }

  /** Works out what everything shows while the pen draws `generation` (its current one when left out), and uploads it. */
  private cover(generation = this.shown?.generation ?? this.coveredFor): void {
    if (generation < 1) return;
    if (generation === this.coveredFor) return;
    this.coveredFor = generation;
    coverageAt(this.sheet, this.offsets, generation, this.coverage);
    statesAt(this.sheet, this.offsets, generation, this.states);

    const { edges, hatch } = this.coverage;
    const lines = this.lines.geometry;
    for (const name of ["c0", "c1", "cp"] as const) {
      const attribute = lines.getAttribute(name) as THREE.BufferAttribute;
      const array = attribute.array as Float32Array;
      const values = edges[name];
      for (let edge = 0; edge < values.length; edge++) array[edge * 2] = array[edge * 2 + 1] = values[edge];
      attribute.needsUpdate = true;

      const hatchAttribute = this.hatch.geometry.getAttribute(name) as THREE.BufferAttribute;
      const hatchArray = hatchAttribute.array as Float32Array;
      const hatchValues = hatch[name];
      for (let tile = 0; tile < hatchValues.length; tile++) hatchArray.fill(hatchValues[tile], tile * 6, tile * 6 + 6);
      hatchAttribute.needsUpdate = true;
    }
    if (this.shown) this.showStroke(this.shown);
    this.updateCircle();
    this.needsRender = true;
  }

  /** Draws the pen's stroke partway along the edge it is on, showing as that edge would. */
  private showStroke(pen: Pen): void {
    this.stroke.visible = pen.partial > 0;
    if (!this.stroke.visible) return;

    const edge = pen.edges;
    const positions = this.lines.geometry.getAttribute("position").array;
    const geometry = this.stroke.geometry;
    const ends = geometry.getAttribute("position") as THREE.BufferAttribute;
    for (let axis = 0; axis < 3; axis++) {
      const from = positions[edge * 6 + axis];
      ends.array[axis] = from;
      ends.array[3 + axis] = from + (positions[edge * 6 + 3 + axis] - from) * pen.partial;
    }
    ends.needsUpdate = true;
    for (const name of ["c0", "c1", "cp"] as const) {
      const attribute = geometry.getAttribute(name) as THREE.BufferAttribute;
      attribute.array.fill(this.coverage.edges[name][edge]);
      attribute.needsUpdate = true;
    }
  }

  private linesGeometry(): THREE.BufferGeometry {
    const { generations, edgeStarts } = this.sheet;
    const total = edgeStarts[MAX];
    const positions = new Float32Array(total * 6);
    const index = new Float32Array(total * 2);
    generations.forEach((generation, n) => positions.set(generation.positions, edgeStarts[n] * 6));
    for (let edge = 0; edge < total; edge++) index[edge * 2] = index[edge * 2 + 1] = edge;

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("index", new THREE.BufferAttribute(index, 1));
    for (const name of ["c0", "c1", "cp"]) geometry.setAttribute(name, dynamic(total * 2));
    return geometry;
  }

  private hatchGeometry(): THREE.BufferGeometry {
    const { thick, tiles, tileGeneration, tileStarts, edgeStarts } = this.sheet;
    const positions = new Float32Array(thick.length * 18);
    const index = new Float32Array(thick.length * 6);
    thick.forEach((tile, at) => {
      const n = tileGeneration[tile];
      const local = tile - tileStarts[n - 1];
      const { corners, closedAt } = tiles[n - 1];
      // Two triangles: corners 0, 1, 2 and 0, 2, 3.
      [0, 1, 2, 0, 2, 3].forEach((corner, vertex) => {
        positions[at * 18 + vertex * 3] = corners[local * 8 + corner * 2];
        positions[at * 18 + vertex * 3 + 1] = corners[local * 8 + corner * 2 + 1];
      });
      index.fill(edgeStarts[n - 1] + closedAt[local], at * 6, at * 6 + 6);
    });

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("index", new THREE.BufferAttribute(index, 1));
    for (const name of ["c0", "c1", "cp"]) geometry.setAttribute(name, dynamic(thick.length * 6));
    return geometry;
  }

  private strokeGeometry(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", dynamic(2, 3));
    // Always drawn: the stroke is where the pen is, so it is never waiting for the pen.
    geometry.setAttribute("index", new THREE.BufferAttribute(new Float32Array([-1, -1]), 1));
    for (const name of ["c0", "c1", "cp"]) geometry.setAttribute(name, dynamic(2));
    return geometry;
  }

  private circleGeometry(): THREE.BufferGeometry {
    const points = new Float32Array(CIRCLE_SEGMENTS * 3);
    for (let segment = 0; segment < CIRCLE_SEGMENTS; segment++) {
      const angle = (segment / CIRCLE_SEGMENTS) * Math.PI * 2;
      points[segment * 3] = Math.cos(angle);
      points[segment * 3 + 1] = Math.sin(angle);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(points, 3));
    return geometry;
  }

  /* ---------- The hand ---------- */

  /** Where a pointer event is on the drawing, in world units. */
  private worldAt(event: PointerEvent): { x: number; y: number } {
    const rect = this.scene.renderer.domElement.getBoundingClientRect();
    const { left, right, top, bottom } = this.scene.camera;
    return {
      x: left + ((event.clientX - rect.left) / rect.width) * (right - left),
      y: top - ((event.clientY - rect.top) / rect.height) * (top - bottom)
    };
  }

  /** The way a stroke goes: the Rail's choice, or the other way with shift or the right button. */
  private modeFor(inverted: boolean): BrushMode {
    return inverted ? otherWay(this.brushMode) : this.brushMode;
  }

  private onPointerDown = (event: PointerEvent) => {
    if (!event.isPrimary || (event.button !== 0 && event.button !== 2) || !this.growth) return;
    const { x, y } = this.worldAt(event);
    this.cover(this.shown?.generation ?? this.iterations);
    const mode = this.modeFor(event.shiftKey || event.button === 2);
    const stroke = this.brush.begin(this.offsets, this.iterations, mode, this.states);
    this.strokeOf = { stroke, pointer: event.pointerId };
    // No preventDefault: the press must still focus the Stage, so its keys work.
    this.scene.renderer.domElement.setPointerCapture(event.pointerId);
    this.pointer = { x, y, shift: event.shiftKey || event.button === 2, touch: event.pointerType === "touch" };
    this.strokeTo(x, y);
  };

  private onPointerMove = (event: PointerEvent) => {
    if (!event.isPrimary) return;
    const { x, y } = this.worldAt(event);
    this.pointer = { x, y, shift: event.shiftKey, touch: event.pointerType === "touch" };
    if (this.strokeOf?.pointer === event.pointerId) this.strokeTo(x, y);
    else this.updateCircle();
  };

  private onPointerUp = (event: PointerEvent) => {
    if (this.strokeOf?.pointer !== event.pointerId) return;
    this.endStroke();
    if (event.pointerType === "touch") this.pointer = null;
    this.updateCircle();
  };

  private onPointerLeave = () => {
    if (this.strokeOf) return;
    this.pointer = null;
    this.updateCircle();
  };

  private onContextMenu = (event: MouseEvent) => event.preventDefault();

  private strokeTo(x: number, y: number): void {
    const stroke = this.strokeOf?.stroke;
    if (stroke && this.brush.drawTo(stroke, this.offsets, x, y)) {
      // Worked out again on the next frame, once however many moves arrive before it.
      this.coveredFor = 0;
    }
    this.updateCircle();
  }

  private endStroke(): void {
    const ending = this.strokeOf;
    this.strokeOf = null;
    const canvas = this.scene.renderer.domElement;
    if (ending && canvas.hasPointerCapture(ending.pointer)) canvas.releasePointerCapture(ending.pointer);
  }

  /** Puts the brush's outline round the pointer, as far as a stroke there would reach; hides it with nothing to reach. */
  private updateCircle(): void {
    const pointer = this.pointer;
    const stroking = this.strokeOf !== null;
    if (!pointer || (pointer.touch && !stroking)) {
      if (this.circle.visible) this.needsRender = true;
      this.circle.visible = false;
      return;
    }
    const mode = this.strokeOf?.stroke.mode ?? this.modeFor(pointer.shift);
    const states = this.strokeOf?.stroke.states ?? this.states;
    const reach = this.brush.reachAt(states, pointer.x, pointer.y, mode);
    this.circle.visible = reach !== null;
    if (reach !== null) {
      this.circle.position.set(pointer.x, pointer.y, 0);
      this.circle.scale.setScalar(reach);
    }
    this.needsRender = true;
  }

  private report(progress: Progress): void {
    const last = this.reported;
    if (last && last.generation === progress.generation && last.percent === progress.percent) return;
    this.reported = progress;
    this.onProgress(progress);
  }
}
