/**
 * Curvilinear perspective onto the view sphere, as the pen plotter sketch drew it
 * (`esper-tiles/Pen_Plotter/MC_Escher/lib/Projection.js`).
 *
 * Every camera-space direction is described by theta (its angle from the forward axis) and phi (its azimuth round
 * it), and lands on the canvas at radius r(theta) from the centre, along phi. The radial mapping is the one-parameter
 * azimuthal family
 *
 *   r(theta) = focal * tan(k * theta) / k
 *
 *   k = 1    rectilinear: classical perspective, straight lines stay straight
 *   k = 0.5  stereographic: every straight 3D line projects to a circular arc, the compass-drawn grids Escher
 *            built for House of Stairs
 *   k -> 0   equidistant fisheye: r = focal * theta
 *
 * A flat picture plane can only show one vanishing point of a family of parallel lines (the other lies behind the
 * viewer). On the sphere both survive, so verticals converge to a zenith and a nadir and bow outward in between: the
 * "telegraph wire" curves in Escher's studies.
 */

/** A point in camera space: x right, y up, z forward. */
export interface CameraPoint {
  x: number;
  y: number;
  z: number;
}

/** A projected point in canvas pixels, and (where the caller adds it) its distance from the camera. */
export interface Projected {
  x: number;
  y: number;
  d?: number;
}

export class Projection {
  width: number;
  height: number;
  /** 0 classical, 0.5 stereographic, 1 fisheye. */
  curvature = 0.5;
  /** Horizontal field of view in degrees, held across curvatures. */
  fovDeg = 100;
  k = 0.5;
  thetaMax = 0;
  focal = 1;
  cx = 0;
  cy = 0;
  rMax = 0;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.update();
  }

  setSize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.update();
  }

  setCurvature(curvature: number): void {
    this.curvature = curvature;
    this.update();
  }

  setFov(degrees: number): void {
    this.fovDeg = degrees;
    this.update();
  }

  private update(): void {
    this.k = Math.max(0.02, 1 - this.curvature);
    // Keep k * theta clear of the tan() pole, and never look past ~180 degrees.
    this.thetaMax = Math.min(Math.PI * 0.999, (Math.PI / 2 - 0.02) / this.k);
    const halfFov = Math.min((this.fovDeg * Math.PI) / 360, this.thetaMax * 0.98);
    this.focal = this.width / 2 / this.radial(halfFov);
    this.cx = this.width / 2;
    this.cy = this.height / 2;
    this.rMax = 1.5 * Math.hypot(this.width, this.height);
  }

  /** Unit-focal canvas radius for a ray `theta` away from the view axis. */
  private radial(theta: number): number {
    return Math.tan(this.k * theta) / this.k;
  }

  /** A camera-space point in canvas pixels, or null outside the projectable cap. */
  project(v: CameraPoint): Projected | null {
    const rho = Math.hypot(v.x, v.y);
    const theta = Math.atan2(rho, v.z);
    if (theta > this.thetaMax) return null;
    const r = this.focal * this.radial(theta);
    if (r > this.rMax) return null;
    if (rho < 1e-9) return { x: this.cx, y: this.cy };
    const s = r / rho;
    return { x: this.cx + v.x * s, y: this.cy - v.y * s };
  }

  /** What the curvature is called: classical, stereographic, curvilinear or fisheye. */
  modeLabel(): string {
    if (this.curvature < 0.1) return "classical";
    if (Math.abs(this.curvature - 0.5) < 0.08) return "stereographic";
    if (this.curvature > 0.85) return "fisheye";
    return "curvilinear";
  }
}
