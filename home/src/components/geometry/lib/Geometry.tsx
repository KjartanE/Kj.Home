import * as THREE from "three";

/** The one red pencil every figure is drawn in: it reads on both Papers. */
const PENCIL = 0xff4400;
/** How strongly construction shows behind the figure it builds. */
const FAINT_OPACITY = 0.3;
/** Seconds a shape takes to draw itself in. */
const DRAW_SECONDS = 3;
/** Heights above the polar grid (which lies at 0 to 0.1): the figure over its construction, both over the grid. */
const FIGURE_Y = 0.2;
const CONSTRUCTION_Y = 0.15;
/** A dashed edge's dashes and gaps, in world units. */
const DASH = 0.5;
const GAP = 0.3;

export interface GeometryOptions {
  /** Construction, drawn faint behind the figure it builds. Without it, a shape is the figure, drawn full. */
  faint?: boolean;
  /** For lines: an edge on the far side of a solid, drawn dashed. */
  dashed?: boolean;
  /** For circles and arcs: how many straight segments make a full turn. */
  segments?: number;
  /** For circles: also mark the centre, where the compass point went. */
  dot?: boolean;
}

/** A point on the drawing: the X-Z plane, seen from above with -z up the Stage. */
export interface Point {
  x: number;
  z: number;
}

const SEGMENTS = 64;

/** A shape being drawn in: `draw` is called with how far along it is, from 0 to 1. */
interface Animation {
  startTime: number;
  completed: boolean;
  draw: (progress: number) => void;
}

/**
 * The shapes of one construction step, in red pencil. Each shape draws itself in over a few seconds, timed by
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

  /** A dot at `point`, such as where a compass point went or two circles cross. */
  createPoint(point: Point): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.1, 32, 32), new THREE.MeshBasicMaterial({ color: PENCIL }));
    mesh.position.set(point.x, FIGURE_Y + 0.1, point.z);
    this.add(mesh);
    return mesh;
  }

  /** A line from `start` to `end`, drawn out from `start`. */
  createLine(start: Point, end: Point, options: GeometryOptions = {}): THREE.Line {
    const y = heightOf(options);
    const startVector = new THREE.Vector3(start.x, y, start.z);
    const endVector = new THREE.Vector3(end.x, y, end.z);

    // Starts as a single point; the end is drawn out towards `end`
    const geometry = new THREE.BufferGeometry().setFromPoints([startVector, startVector]);
    const line = new THREE.Line(geometry, lineMaterial(options));
    if (options.dashed) line.computeLineDistances();
    this.add(line);

    const current = new THREE.Vector3();
    this.animate((progress) => {
      const positions = (geometry.attributes.position as THREE.BufferAttribute).array;
      current.lerpVectors(startVector, endVector, progress);
      positions[3] = current.x;
      positions[4] = current.y;
      positions[5] = current.z;
      geometry.attributes.position.needsUpdate = true;
      // Dashes are laid out along the line's length, so they follow its end as it is drawn out.
      if (options.dashed) line.computeLineDistances();
    });

    return line;
  }

  /** A circle around `center`, grown out from it. */
  createCircle(center: Point, radius: number, options: GeometryOptions = {}): THREE.Line {
    const circle = this.createArc(center, radius, 0, Math.PI * 2, options);
    if (options.dot) this.createPoint(center);
    return circle;
  }

  /**
   * An arc of the circle around `center`, from `startAngle` to `endAngle` in radians, turning clockwise on the Stage
   * from 3 o'clock. It grows out from the centre, as the compass opens.
   */
  createArc(
    center: Point,
    radius: number,
    startAngle: number,
    endAngle: number,
    options: GeometryOptions = {}
  ): THREE.Line {
    const y = heightOf(options);
    // How many segments the arc gets, from its share of a full turn
    const turn = Math.abs(endAngle - startAngle) / (Math.PI * 2);
    const segments = Math.max(3, Math.round((options.segments ?? SEGMENTS) * turn));

    // Every point starts at the centre
    const points = Array.from({ length: segments + 1 }, () => new THREE.Vector3(center.x, y, center.z));
    const geometry = new THREE.BufferGeometry().setFromPoints(points);
    const arc = new THREE.Line(geometry, lineMaterial(options));
    this.add(arc);

    this.animate((progress) => {
      const currentRadius = radius * progress;
      const positions = (geometry.attributes.position as THREE.BufferAttribute).array;
      for (let i = 0; i <= segments; i++) {
        const theta = startAngle + (i / segments) * (endAngle - startAngle);
        positions[i * 3] = center.x + Math.cos(theta) * currentRadius;
        positions[i * 3 + 2] = center.z + Math.sin(theta) * currentRadius;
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

      const progress = Math.min(1, (this.elapsed - animation.startTime) / DRAW_SECONDS);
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

  private animate(draw: (progress: number) => void): void {
    this.animations.push({ startTime: this.elapsed, completed: false, draw });
  }
}

/** How high a shape lies: the figure over its construction. */
function heightOf({ faint }: GeometryOptions): number {
  return faint ? CONSTRUCTION_Y : FIGURE_Y;
}

/** Red pencil, faint for construction, dashed for a hidden edge. */
function lineMaterial({ faint, dashed }: GeometryOptions): THREE.LineBasicMaterial {
  const look = { color: PENCIL, transparent: faint === true, opacity: faint ? FAINT_OPACITY : 1 };
  return dashed
    ? new THREE.LineDashedMaterial({ ...look, dashSize: DASH, gapSize: GAP })
    : new THREE.LineBasicMaterial(look);
}
