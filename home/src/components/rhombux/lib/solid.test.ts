import { describe, expect, it } from "bun:test";
import { edgeIndexInFace, footprint, restOnFace, rollOverDownEdge, type RollState, type Solid } from "./solid";
import { CUBE, RHOMBO, SOLIDS } from "./solids";
import { len, sub, type Vec3 } from "./vec3";

const EPS = 1e-6;

function minY(state: RollState): number {
  return Math.min(...state.verts.map((v) => v[1]));
}
function downFaceMaxY(solid: Solid, state: RollState): number {
  return Math.max(...solid.faces[state.down].map((i) => state.verts[i][1]));
}
function vertsClose(a: readonly Vec3[], b: readonly Vec3[]): boolean {
  return a.length === b.length && a.every((v, i) => len(sub(v, b[i])) < 1e-5);
}

describe.each([
  ["cube", CUBE],
  ["rhombohedron", RHOMBO],
  ["fat+thin zonohedron", SOLIDS.penta],
  ["octahedron", SOLIDS.octa],
  ["rhombic dodecahedron", SOLIDS.rhombicDodeca],
  ["triangular bipyramid", SOLIDS.bipyramid],
  ["herschel enneahedron", SOLIDS.herschel]
] as const)("%s rolling", (_name, solid) => {
  it("rests flat: the down-face is on y=0 and nothing is below ground", () => {
    const s = restOnFace(solid, 0);
    expect(Math.abs(minY(s))).toBeLessThan(EPS);
    expect(downFaceMaxY(solid, s)).toBeLessThan(EPS);
  });

  it("stays valid (flat, above ground) after every possible roll", () => {
    const s = restOnFace(solid, 0);
    for (let e = 0; e < solid.faces[s.down].length; e++) {
      const r = rollOverDownEdge(solid, s, e);
      expect(r).not.toBeNull();
      const next = r!.state;
      expect(minY(next)).toBeGreaterThan(-EPS);
      expect(downFaceMaxY(solid, next)).toBeLessThan(EPS);
    }
  });

  it("a footprint is congruent to the resting face's edges", () => {
    const s = restOnFace(solid, 0);
    const fp = footprint(solid, s);
    const face = solid.faces[s.down];
    for (let k = 0; k < face.length; k++) {
      const a = fp[k];
      const b = fp[(k + 1) % face.length];
      const fpEdge = Math.hypot(a[0] - b[0], a[1] - b[1]);
      const va = solid.vertices[face[k]];
      const vb = solid.vertices[face[(k + 1) % face.length]];
      expect(fpEdge).toBeCloseTo(len(sub(va, vb)), 4);
    }
  });

  it("rolling over an edge then back restores the pose", () => {
    const s = restOnFace(solid, 0);
    const face = solid.faces[s.down];
    const vi = face[0];
    const vj = face[1];
    const r1 = rollOverDownEdge(solid, s, 0);
    expect(r1).not.toBeNull();
    const backEdge = edgeIndexInFace(solid.faces[r1!.state.down], vi, vj);
    const r2 = rollOverDownEdge(solid, r1!.state, backEdge);
    expect(r2).not.toBeNull();
    expect(vertsClose(r2!.state.verts, s.verts)).toBe(true);
  });
});

describe("cube specifics", () => {
  it("tips by 90° (a face shift) — rolling forward four times restores orientation", () => {
    let s = restOnFace(CUBE, 0);
    const start = s.verts.map((v) => sub(v, [s.verts[0][0], 0, s.verts[0][2]] as Vec3));
    // roll repeatedly toward +x by always taking the +x-facing edge
    for (let i = 0; i < 4; i++) {
      const r = rollOverDownEdge(CUBE, s, pickEdgeTowardX(s));
      s = r!.state;
    }
    // orientation (vertex offsets from the piece's own first vertex) is restored
    const now = s.verts.map((v) => sub(v, [s.verts[0][0], 0, s.verts[0][2]] as Vec3));
    expect(vertsClose(now, start)).toBe(true);
  });
});

describe("fat/thin zonohedron", () => {
  it("has at least two distinct rhombus face shapes", () => {
    const s = SOLIDS.penta;
    const acute = new Set<number>();
    for (const f of s.faces) {
      const c = s.vertices[f[1]];
      const e0 = sub(s.vertices[f[0]], c);
      const e2 = sub(s.vertices[f[2]], c);
      const cosA = (e0[0] * e2[0] + e0[1] * e2[1] + e0[2] * e2[2]) / (len(e0) * len(e2));
      acute.add(Math.round((Math.acos(Math.max(-1, Math.min(1, cosA))) * 180) / Math.PI));
    }
    expect(acute.size).toBeGreaterThanOrEqual(2);
  });
});

function pickEdgeTowardX(s: RollState): number {
  const face = CUBE.faces[s.down];
  let cx = 0;
  for (const i of face) {
    cx += s.verts[i][0];
  }
  cx /= face.length;
  let best = 0;
  let bestOx = -Infinity;
  for (let k = 0; k < face.length; k++) {
    const a = s.verts[face[k]];
    const b = s.verts[face[(k + 1) % face.length]];
    const ox = (a[0] + b[0]) / 2 - cx;
    if (ox > bestOx) {
      bestOx = ox;
      best = k;
    }
  }
  return best;
}
