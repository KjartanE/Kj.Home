/**
 * A convex polyhedron that rolls on the ground plane (y = 0) by tipping over the edges
 * of its resting face. Each tip is a true rigid rotation about the contact edge, by the
 * angle between the two faces' normals — so the *shape* dictates the motion (a cube tips
 * 90°, a rhombohedron rocks at its rhombus angles). This is the sandbox's core (ADR-0016).
 */
import type { Vec3 } from "./vec3";
import { clamp, cross, dot, norm, rotateAboutAxis, rotatePointAboutLine, scale, sub } from "./vec3";

export interface Solid {
  /** Body-frame vertices. */
  readonly vertices: Vec3[];
  /** Faces as cyclic vertex-index loops (winding is normalised to outward at runtime). */
  readonly faces: number[][];
}

export interface RollState {
  /** World-frame vertices (the resting face lies on y = 0). */
  readonly verts: Vec3[];
  /** Index of the face currently resting on the ground. */
  readonly down: number;
}

export interface RollResult {
  readonly state: RollState;
  /** The rigid pivot that produced it (for animation): rotate about `point`+`axis` by `angle`. */
  readonly pivot: { point: Vec3; axis: Vec3; angle: number };
}

function centroid(verts: readonly Vec3[]): Vec3 {
  let x = 0;
  let y = 0;
  let z = 0;
  for (const v of verts) {
    x += v[0];
    y += v[1];
    z += v[2];
  }
  const n = verts.length;
  return [x / n, y / n, z / n];
}

function faceCentroid(verts: readonly Vec3[], face: number[]): Vec3 {
  let x = 0;
  let y = 0;
  let z = 0;
  for (const i of face) {
    x += verts[i][0];
    y += verts[i][1];
    z += verts[i][2];
  }
  const n = face.length;
  return [x / n, y / n, z / n];
}

/** Outward unit normal of a face (oriented away from the solid centre). */
export function faceNormal(verts: readonly Vec3[], face: number[], solidCenter: Vec3): Vec3 {
  const a = verts[face[0]];
  const b = verts[face[1]];
  const c = verts[face[2]];
  let n = norm(cross(sub(b, a), sub(c, a)));
  if (dot(n, sub(faceCentroid(verts, face), solidCenter)) < 0) n = scale(n, -1);
  return n;
}

const edgeKey = (i: number, j: number): string => (i < j ? `${i},${j}` : `${j},${i}`);

/** The face sharing edge (vi,vj) with face `fi`, or -1. */
function neighborFace(solid: Solid, fi: number, vi: number, vj: number): number {
  const key = edgeKey(vi, vj);
  for (let f = 0; f < solid.faces.length; f++) {
    if (f === fi) continue;
    const face = solid.faces[f];
    for (let k = 0; k < face.length; k++) {
      if (edgeKey(face[k], face[(k + 1) % face.length]) === key) return f;
    }
  }
  return -1;
}

/** Index of edge (vi,vj) within a face's edge list, or -1. */
export function edgeIndexInFace(face: number[], vi: number, vj: number): number {
  for (let k = 0; k < face.length; k++) {
    const a = face[k];
    const b = face[(k + 1) % face.length];
    if ((a === vi && b === vj) || (a === vj && b === vi)) return k;
  }
  return -1;
}

/** Place the solid resting on `faceIdx`, centred over the origin in XZ. */
export function restOnFace(solid: Solid, faceIdx: number): RollState {
  const c = centroid(solid.vertices);
  const n = faceNormal(solid.vertices, solid.faces[faceIdx], c);
  const target: Vec3 = [0, -1, 0];

  let verts = solid.vertices.map((v) => v);
  const axis = cross(n, target);
  if (Math.hypot(axis[0], axis[1], axis[2]) > 1e-9) {
    const ang = Math.acos(clamp(dot(n, target), -1, 1));
    verts = verts.map((v) => rotateAboutAxis(v, axis, ang));
  } else if (dot(n, target) < 0) {
    verts = verts.map((v) => rotateAboutAxis(v, [1, 0, 0], Math.PI));
  }

  const fc = faceCentroid(verts, solid.faces[faceIdx]);
  const minY = Math.min(...verts.map((v) => v[1]));
  return {
    verts: verts.map((v) => [v[0] - fc[0], v[1] - minY, v[2] - fc[2]] as Vec3),
    down: faceIdx
  };
}

/** Roll over edge `edgeIndex` of the current resting face. Returns null if no neighbour. */
export function rollOverDownEdge(solid: Solid, state: RollState, edgeIndex: number): RollResult | null {
  const face = solid.faces[state.down];
  const m = face.length;
  const vi = face[edgeIndex % m];
  const vj = face[(edgeIndex + 1) % m];
  const g = neighborFace(solid, state.down, vi, vj);
  if (g < 0) return null;

  const A = state.verts[vi];
  const B = state.verts[vj];
  const axis = norm(sub(B, A));
  const ng = faceNormal(state.verts, solid.faces[g], centroid(state.verts));
  const theta = Math.acos(clamp(dot(ng, [0, -1, 0]), -1, 1));

  for (const sign of [1, -1] as const) {
    const angle = sign * theta;
    const rotated = state.verts.map((v) => rotatePointAboutLine(v, A, axis, angle));
    const minY = Math.min(...rotated.map((v) => v[1]));
    if (minY > -1e-6) {
      const snapped = rotated.map((v) => [v[0], v[1] - minY, v[2]] as Vec3);
      return { state: { verts: snapped, down: g }, pivot: { point: A, axis, angle } };
    }
  }
  return null;
}

/** Roll toward a horizontal world direction (picks the resting-face edge facing that way). */
export function rollByDirection(solid: Solid, state: RollState, dir: Vec3): RollResult | null {
  const face = solid.faces[state.down];
  const m = face.length;
  const fc = faceCentroid(state.verts, face);
  let best = -1;
  let bestDot = -Infinity;
  for (let k = 0; k < m; k++) {
    const A = state.verts[face[k]];
    const B = state.verts[face[(k + 1) % m]];
    const ox = (A[0] + B[0]) / 2 - fc[0];
    const oz = (A[2] + B[2]) / 2 - fc[2];
    const ol = Math.hypot(ox, oz) || 1;
    const d = (ox / ol) * dir[0] + (oz / ol) * dir[2];
    if (d > bestDot) {
      bestDot = d;
      best = k;
    }
  }
  return best < 0 ? null : rollOverDownEdge(solid, state, best);
}

/** The resting face's footprint on the ground, as XZ points. */
export function footprint(solid: Solid, state: RollState): Array<readonly [number, number]> {
  return solid.faces[state.down].map((i) => [state.verts[i][0], state.verts[i][2]] as const);
}

/** Centre of the solid in world space (for camera follow). */
export function solidCenter(state: RollState): Vec3 {
  return centroid(state.verts);
}
