import * as THREE from "three";

export interface GeometryOptions {
  color?: THREE.ColorRepresentation;
  lineWidth?: number;
  animationDuration?: number; // in seconds
  strokeColor?: THREE.ColorRepresentation; // for outlined shapes
  opacity?: number;
  segments?: number; // for circles and arcs
  dot?: boolean; // for circles: also mark the centre
}

export interface Point {
  x: number;
  y: number;
  z?: number;
}

const DEFAULT_OPTIONS: GeometryOptions = {
  color: 0x00ff00,
  lineWidth: 4,
  animationDuration: 1.5,
  strokeColor: 0x00ff00,
  opacity: 1,
  segments: 64
};

/** A shape being drawn in: `draw` is called with how far along it is, from 0 to 1. */
interface Animation {
  startTime: number;
  duration: number;
  completed: boolean;
  draw: (progress: number) => void;
}

/**
 * The shapes of one construction step. Each shape draws itself in over its `animationDuration`, timed by
 * `update`, so the drawing only advances while its owner keeps calling it.
 */
export class Geometry {
  private parent: THREE.Object3D;
  private shapes: (THREE.Line | THREE.Mesh)[] = [];
  private animations: Animation[] = [];
  /** Seconds of drawing so far. */
  private elapsed = 0;

  constructor(parent: THREE.Scene | THREE.Group) {
    this.parent = parent;
  }

  /**
   * Creates a point at a given position
   */
  createPoint(point: Point, options: GeometryOptions = {}): THREE.Mesh {
    const opts = { ...DEFAULT_OPTIONS, ...options };

    const geometry = new THREE.SphereGeometry(0.1, 32, 32);
    const material = new THREE.MeshBasicMaterial({ color: opts.strokeColor || opts.color });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(point.x, point.y + 0.1, point.z || 0);
    this.add(mesh);

    return mesh;
  }

  /**
   * Creates an animated line between two points
   */
  createLine(start: Point, end: Point, options: GeometryOptions = {}): THREE.Line {
    const opts = { ...DEFAULT_OPTIONS, ...options };

    const startVector = new THREE.Vector3(start.x, start.y, start.z || 0);
    const endVector = new THREE.Vector3(end.x, end.y, end.z || 0);

    // Starts as a single point; the end is drawn out towards `end`
    const geometry = new THREE.BufferGeometry().setFromPoints([startVector, startVector]);
    const line = new THREE.Line(geometry, this.lineMaterial(opts, opts.strokeColor || opts.color));
    this.add(line);

    const current = new THREE.Vector3();
    this.animate(opts, (progress) => {
      const positions = (geometry.attributes.position as THREE.BufferAttribute).array;
      current.lerpVectors(startVector, endVector, progress);

      // Update the second point (index 3, 4, 5 in the array)
      positions[3] = current.x;
      positions[4] = current.y;
      positions[5] = current.z;

      geometry.attributes.position.needsUpdate = true;
    });

    return line;
  }

  /**
   * Creates an animated circle
   */
  createCircle(center: Point, radius: number, options: GeometryOptions = {}): THREE.Line {
    const opts = { ...DEFAULT_OPTIONS, ...options };

    // A circle in the X-Z plane instead of X-Y
    const segments = opts.segments || 64;
    const points: THREE.Vector3[] = [];

    // Initial points with radius 0 (for animation)
    for (let i = 0; i <= segments; i++) {
      points.push(new THREE.Vector3(center.x, center.y, center.z || 0));
    }

    const geometry = new THREE.BufferGeometry().setFromPoints(points);
    const circle = new THREE.Line(geometry, this.lineMaterial(opts, opts.strokeColor));
    this.add(circle);

    // A dot at the centre of the circle if the flag is set
    if (options.dot) {
      this.createPoint({ x: center.x, y: center.y, z: center.z || 0 }, { strokeColor: opts.strokeColor, dot: true });
    }

    this.animate(opts, (progress) => {
      // Grow the circle by recreating its points at the current radius
      const currentRadius = radius * progress;
      const positions = (geometry.attributes.position as THREE.BufferAttribute).array;

      for (let i = 0; i <= segments; i++) {
        const theta = (i / segments) * Math.PI * 2;

        // Position on the X-Z plane (not X-Y)
        positions[i * 3] = center.x + Math.cos(theta) * currentRadius;
        positions[i * 3 + 1] = center.y; // Keep Y constant
        positions[i * 3 + 2] = (center.z || 0) + Math.sin(theta) * currentRadius;
      }

      geometry.attributes.position.needsUpdate = true;
    });

    return circle;
  }

  /**
   * Creates an animated arc (partial circle)
   */
  createArc(
    center: Point,
    radius: number,
    startAngle: number,
    endAngle: number,
    options: GeometryOptions = {}
  ): THREE.Line {
    const opts = { ...DEFAULT_OPTIONS, ...options };
    const segments = opts.segments || 64;

    // How many segments the arc gets, from its share of a full turn
    const angleRange = Math.abs(endAngle - startAngle);
    const arcSegments = Math.max(3, Math.floor((segments * angleRange) / (Math.PI * 2)));

    // Initial points, all at the centre (for animation)
    const points: THREE.Vector3[] = [];
    for (let i = 0; i <= arcSegments; i++) {
      points.push(new THREE.Vector3(center.x, center.y, center.z || 0));
    }

    const geometry = new THREE.BufferGeometry().setFromPoints(points);
    const arc = new THREE.Line(geometry, this.lineMaterial(opts, opts.strokeColor || opts.color));
    this.add(arc);

    this.animate(opts, (progress) => {
      // Grow the arc by recreating its points at the current radius
      const currentRadius = radius * progress;
      const positions = (geometry.attributes.position as THREE.BufferAttribute).array;

      for (let i = 0; i <= arcSegments; i++) {
        const theta = startAngle + (i / arcSegments) * (endAngle - startAngle);

        // Position on the X-Z plane (not X-Y)
        positions[i * 3] = center.x + Math.cos(theta) * currentRadius;
        positions[i * 3 + 1] = center.y; // Keep Y constant
        positions[i * 3 + 2] = (center.z || 0) + Math.sin(theta) * currentRadius;
      }

      geometry.attributes.position.needsUpdate = true;
    });

    return arc;
  }

  /**
   * Advances the drawing by `seconds`. Returns whether any shape changed.
   */
  update(seconds: number): boolean {
    this.elapsed += seconds;
    let changed = false;

    for (const animation of this.animations) {
      if (animation.completed) continue;

      const progress = Math.min(1, (this.elapsed - animation.startTime) / animation.duration);
      animation.draw(progress);
      animation.completed = progress >= 1;
      changed = true;
    }

    return changed;
  }

  /**
   * Draws every shape out in full at once.
   */
  finish(): void {
    for (const animation of this.animations) {
      if (animation.completed) continue;
      animation.draw(1);
      animation.completed = true;
    }
  }

  /**
   * Removes all shapes from the scene and frees them
   */
  clear(): void {
    for (const shape of this.shapes) {
      this.parent.remove(shape);
      shape.geometry.dispose();
      if (Array.isArray(shape.material)) {
        shape.material.forEach((material) => material.dispose());
      } else {
        shape.material.dispose();
      }
    }

    this.shapes = [];
    this.animations = [];
  }

  private add(shape: THREE.Line | THREE.Mesh): void {
    this.parent.add(shape);
    this.shapes.push(shape);
  }

  private animate(opts: GeometryOptions, draw: (progress: number) => void): void {
    this.animations.push({
      startTime: this.elapsed,
      duration: opts.animationDuration || 1,
      completed: false,
      draw
    });
  }

  private lineMaterial(opts: GeometryOptions, color: THREE.ColorRepresentation | undefined): THREE.LineBasicMaterial {
    return new THREE.LineBasicMaterial({
      color,
      linewidth: opts.lineWidth,
      opacity: opts.opacity,
      transparent: opts.opacity !== undefined && opts.opacity < 1
    });
  }
}
