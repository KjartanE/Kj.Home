import type { Vec3 } from "./camera";

/** A line segment to draw, [x0, y0, z0, x1, y1, z1] in world units (y up), with an optional 7th: its opacity. */
export type Segment = number[];

/** A rectangle: its corner `o` and two perpendicular edges `u` and `v`, u × v pointing out of the solid. */
export interface Quad {
  o: readonly number[];
  u: readonly number[];
  v: readonly number[];
}

/** What hidden-line removal asks of an occluder. */
export interface Occludes {
  /** Whether the line of sight from the camera to this world point passes through a solid. */
  isHidden(wx: number, wy: number, wz: number): boolean;
  setCamera(pos: Vec3): void;
  /** The thinnest member's size: no solid casts a narrower shadow, so samples this far apart can't miss one. */
  minFeature: number;
  cx: number;
  cy: number;
  cz: number;
}
