import * as THREE from "three";

const sixthPi = Math.PI / 6;

/** Construction lines in `ink` at `opacity`, as pencil on the Paper. */
const construction = (ink: THREE.ColorRepresentation, opacity: number) =>
  new THREE.LineBasicMaterial({ color: ink, transparent: true, opacity });

/**
 * A 2D polar grid on the X-Z plane, in faint ink: concentric circles, cardinal direction lines, the triangles
 * joining neighbouring directions on each circle, and a nested grid of triangles at every intersection point.
 */
export class PolarGrid {
  private scene: THREE.Scene;
  private grid = new THREE.Group();
  private maxRadius: number;
  private numCircles: number;
  private numDirections: number;
  private nestedGridScale: number;

  private circlesMaterial: THREE.LineBasicMaterial;
  private directionsMaterial: THREE.LineBasicMaterial;
  private mainTriangleMaterial: THREE.LineBasicMaterial;
  private nestedTriangleMaterial: THREE.LineBasicMaterial;

  /**
   * @param scene - The Three.js scene to add the grid to
   * @param ink - The colour its lines are drawn in, faintly
   * @param maxRadius - The maximum radius of the grid
   * @param numCircles - Number of concentric circles
   * @param numDirections - Number of cardinal directions
   * @param nestedGridScale - Radius of each nested grid, as a share of `maxRadius`
   */
  constructor(
    scene: THREE.Scene,
    ink: THREE.ColorRepresentation,
    maxRadius: number = 10,
    numCircles: number = 4,
    numDirections: number = 6,
    nestedGridScale: number = 0.2
  ) {
    this.scene = scene;
    this.maxRadius = maxRadius;
    this.numCircles = numCircles;
    this.numDirections = numDirections;
    this.nestedGridScale = nestedGridScale;
    this.circlesMaterial = construction(ink, 0.3);
    this.directionsMaterial = construction(ink, 0.35);
    this.mainTriangleMaterial = construction(ink, 0.45);
    this.nestedTriangleMaterial = construction(ink, 0.12);

    this.createConcentricCircles();
    this.createDirectionLines();
    this.createTriangularPatterns(this.grid, this.maxRadius, 0.1, this.mainTriangleMaterial);
    this.createNestedGrids();
    scene.add(this.grid);
  }

  /** Redraws the grid in `ink` (any CSS colour), each line as faint as before. */
  setInk(ink: string): void {
    for (const material of [
      this.circlesMaterial,
      this.directionsMaterial,
      this.mainTriangleMaterial,
      this.nestedTriangleMaterial
    ]) {
      material.color.set(ink);
    }
  }

  /**
   * Removes the grid from the scene and frees its geometries and materials
   */
  dispose(): void {
    this.scene.remove(this.grid);
    this.grid.traverse((object) => {
      if (object instanceof THREE.Line) object.geometry.dispose();
    });
    this.circlesMaterial.dispose();
    this.directionsMaterial.dispose();
    this.mainTriangleMaterial.dispose();
    this.nestedTriangleMaterial.dispose();
  }

  /**
   * Create concentric circles for the polar grid
   */
  private createConcentricCircles(): void {
    const segments = 64;

    for (let i = 1; i <= this.numCircles; i++) {
      const radius = (i / this.numCircles) * this.maxRadius;
      const points: THREE.Vector3[] = [];

      for (let j = 0; j <= segments; j++) {
        const theta = (j / segments) * Math.PI * 2;
        points.push(new THREE.Vector3(radius * Math.cos(theta), 0, radius * Math.sin(theta)));
      }

      this.grid.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), this.circlesMaterial));
    }
  }

  /**
   * Create cardinal direction lines
   */
  private createDirectionLines(): void {
    for (let i = 0; i < this.numDirections; i++) {
      const theta = (i / this.numDirections) * Math.PI * 2 + sixthPi;
      const points = [
        new THREE.Vector3(0, 0.1, 0),
        new THREE.Vector3(this.maxRadius * Math.cos(theta), 0.1, this.maxRadius * Math.sin(theta))
      ];

      this.grid.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), this.directionsMaterial));
    }
  }

  /**
   * Create triangular intersection patterns at each concentric circle of a grid of `maxRadius`
   */
  private createTriangularPatterns(
    group: THREE.Group,
    maxRadius: number,
    y: number,
    material: THREE.LineBasicMaterial
  ): void {
    for (let i = 1; i <= this.numCircles; i++) {
      const radius = (i / this.numCircles) * maxRadius;

      // Intersection points on this circle for each cardinal direction
      const circlePoints: THREE.Vector3[] = [];
      for (let j = 0; j < this.numDirections; j++) {
        const theta = (j / this.numDirections) * Math.PI * 2 + sixthPi;
        circlePoints.push(new THREE.Vector3(radius * Math.cos(theta), y, radius * Math.sin(theta)));
      }

      // Join each point to the next
      for (let j = 0; j < this.numDirections; j++) {
        const points = [circlePoints[j], circlePoints[(j + 1) % this.numDirections]];
        group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), material));
      }
    }
  }

  /**
   * Create a nested grid of triangles at each intersection point
   */
  private createNestedGrids(): void {
    for (let i = 1; i <= this.numCircles; i++) {
      const radius = (i / this.numCircles) * this.maxRadius;

      for (let j = 0; j < this.numDirections; j++) {
        const theta = (j / this.numDirections) * Math.PI * 2 + sixthPi;

        const nested = new THREE.Group();
        nested.position.set(radius * Math.cos(theta), 0, radius * Math.sin(theta));
        this.createTriangularPatterns(nested, this.maxRadius * this.nestedGridScale, 0, this.nestedTriangleMaterial);
        this.grid.add(nested);
      }
    }
  }
}
