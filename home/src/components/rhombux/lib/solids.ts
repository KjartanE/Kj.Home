/**
 * Candidate solids for the sandbox. A parallelepiped from three equal-length edge
 * vectors gives rhombus faces (a rhombohedron); orthogonal vectors give a cube.
 * Swap/add freely — the sandbox is a lab for finding a shape whose rolling feels good
 * and whose footprints trace a satisfying rhombus tiling.
 */
import type { Solid } from "./solid";
import { add, cross, dot, scale, sub, type Vec3 } from "./vec3";

/** 6-faced parallelepiped from three edge vectors, centred on the origin. */
function parallelepiped(e1: Vec3, e2: Vec3, e3: Vec3, s = 1): Solid {
  const E1 = scale(e1, s);
  const E2 = scale(e2, s);
  const E3 = scale(e3, s);
  const corner = (i: number, j: number, k: number): Vec3 => add(add(scale(E1, i), scale(E2, j)), scale(E3, k));
  // vertex index = i + 2j + 4k
  const raw: Vec3[] = [
    corner(0, 0, 0),
    corner(1, 0, 0),
    corner(0, 1, 0),
    corner(1, 1, 0),
    corner(0, 0, 1),
    corner(1, 0, 1),
    corner(0, 1, 1),
    corner(1, 1, 1)
  ];
  const center = scale(add(add(E1, E2), E3), 0.5);
  const vertices = raw.map((p) => sub(p, center));
  const faces = [
    [0, 1, 3, 2], // k = 0
    [4, 5, 7, 6], // k = 1
    [0, 1, 5, 4], // j = 0
    [2, 3, 7, 6], // j = 1
    [0, 2, 6, 4], // i = 0
    [1, 3, 7, 5] // i = 1
  ];
  return { vertices, faces };
}

export const CUBE: Solid = parallelepiped([1, 0, 0], [0, 1, 0], [0, 0, 1], 1.1);

// Golden rhombohedron: three edge vectors with pairwise angle ≈ 63.43° (cos = 1/√5),
// symmetric about the vertical, so all six faces are golden rhombi → real rocking.
const C = 1 / Math.sqrt(5);
const T = Math.sqrt((2 * C + 1) / 3);
const S = Math.sqrt(1 - T * T);
export const RHOMBO: Solid = parallelepiped(
  [S, 0, T],
  [-S / 2, (S * Math.sqrt(3)) / 2, T],
  [-S / 2, (-S * Math.sqrt(3)) / 2, T],
  1.3
);

/**
 * A zonohedron: the convex solid whose faces are the rhombi spanned by each pair of
 * generator vectors. Each face is built directly (no convex hull): for a pair (i,j) the
 * supporting plane has normal vᵢ×vⱼ, and the face's base corner is the sum of the other
 * generators lying on the positive side.
 */
function zonohedron(vecs: Vec3[]): Solid {
  const n = vecs.length;
  const half = scale(
    vecs.reduce<Vec3>((a, v) => add(a, v), [0, 0, 0]),
    0.5
  );
  const vertices: Vec3[] = [];
  const map = new Map<string, number>();
  const addVert = (p: Vec3): number => {
    const k = `${Math.round(p[0] * 1e5)},${Math.round(p[1] * 1e5)},${Math.round(p[2] * 1e5)}`;
    let idx = map.get(k);
    if (idx === undefined) {
      idx = vertices.length;
      vertices.push(p);
      map.set(k, idx);
    }
    return idx;
  };
  const faces: number[][] = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const normal = cross(vecs[i], vecs[j]);
      for (const sgn of [1, -1] as const) {
        const nn = scale(normal, sgn);
        let base: Vec3 = [0, 0, 0];
        for (let k = 0; k < n; k++) {
          if (k !== i && k !== j && dot(vecs[k], nn) > 0) base = add(base, vecs[k]);
        }
        const corners = [base, add(base, vecs[i]), add(base, add(vecs[i], vecs[j])), add(base, vecs[j])];
        faces.push(corners.map((p) => addVert(sub(p, half))));
      }
    }
  }
  return { vertices, faces };
}

// Five-fold star (oblate) → two rhombus face shapes: a fat-ish and a thin-ish rhombus,
// 10 of each, with Penrose-flavoured 5-fold symmetry. SIN2 tunes the two shapes:
// →1 approaches the true Penrose 72°/144° rhombi but flattens the solid. Tunable.
const SIN2 = 0.9;
const PSIN = Math.sqrt(SIN2);
const PCOS = Math.sqrt(1 - SIN2);
const PENTA: Solid = zonohedron(
  [0, 1, 2, 3, 4].map((k) => {
    const a = (2 * Math.PI * k) / 5;
    return [0.8 * PSIN * Math.cos(a), 0.8 * PCOS, 0.8 * PSIN * Math.sin(a)] as Vec3;
  })
);

/** Regular octahedron — 8 equilateral-triangle faces (Platonic). */
function octahedron(s: number): Solid {
  const base: Vec3[] = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1]
  ];
  return {
    vertices: base.map((v) => scale(v, s)),
    faces: [
      [0, 2, 4],
      [0, 4, 3],
      [0, 3, 5],
      [0, 5, 2],
      [1, 4, 2],
      [1, 3, 4],
      [1, 5, 3],
      [1, 2, 5]
    ]
  };
}

/**
 * Rhombic dodecahedron — 12 congruent rhombus faces, a space-filling solid. Vertices:
 * 8 cube corners (±1,±1,±1) + 6 octahedron tips (±2,0,0)…; each face is the 4 vertices
 * lying on a plane d·v = 2 for one of the 12 edge-directions d.
 */
function rhombicDodecahedron(s: number): Solid {
  const cubes: Vec3[] = [];
  for (const x of [1, -1]) for (const y of [1, -1]) for (const z of [1, -1]) cubes.push([x, y, z]);
  const tips: Vec3[] = [
    [2, 0, 0],
    [-2, 0, 0],
    [0, 2, 0],
    [0, -2, 0],
    [0, 0, 2],
    [0, 0, -2]
  ];
  const verts = [...cubes, ...tips];
  const dirs: Vec3[] = [];
  for (let a = 0; a < 3; a++)
    for (let b = a + 1; b < 3; b++)
      for (const sa of [1, -1])
        for (const sb of [1, -1]) {
          const d: [number, number, number] = [0, 0, 0];
          d[a] = sa;
          d[b] = sb;
          dirs.push(d);
        }
  const faces: number[][] = [];
  for (const d of dirs) {
    const tipIdx: number[] = [];
    const cubeIdx: number[] = [];
    verts.forEach((v, i) => {
      if (Math.abs(d[0] * v[0] + d[1] * v[1] + d[2] * v[2] - 2) < 1e-9) {
        (i < 8 ? cubeIdx : tipIdx).push(i);
      }
    });
    if (tipIdx.length === 2 && cubeIdx.length === 2) {
      faces.push([tipIdx[0], cubeIdx[0], tipIdx[1], cubeIdx[1]]);
    }
  }
  return { vertices: verts.map((v) => scale(v, s)), faces };
}

/** Triangular bipyramid — two pyramids on a shared triangular base; r·√2 height makes
 *  every face equilateral (two regular tetrahedra glued = Johnson solid J12). Two vertex
 *  types + two dihedral angles → asymmetric rocking. */
function triangularBipyramid(r: number): Solid {
  const h = r * Math.SQRT2;
  const base: Vec3[] = [0, 1, 2].map((k) => {
    const a = (2 * Math.PI * k) / 3 + Math.PI / 2;
    return [r * Math.cos(a), 0, r * Math.sin(a)] as Vec3;
  });
  return {
    vertices: [base[0], base[1], base[2], [0, h, 0], [0, -h, 0]],
    faces: [
      [3, 0, 1],
      [3, 1, 2],
      [3, 2, 0],
      [4, 1, 0],
      [4, 2, 1],
      [4, 0, 2]
    ]
  };
}

const OCTA: Solid = octahedron(1.1);
const RHOMBIC_DODECA: Solid = rhombicDodecahedron(0.62);
const BIPYRAMID: Solid = triangularBipyramid(0.72);

/**
 * Herschel enneahedron — 9 quadrilateral faces (3 rhombi + 6 kites). Famous as the
 * smallest polyhedron whose edge graph has NO Hamiltonian cycle (it does have Hamiltonian
 * paths). Verified exactly-planar realization (Christian Perfect / Aperiodical), centred.
 */
function herschelEnneahedron(s: number): Solid {
  const R6 = Math.sqrt(3) / 6;
  const R4 = Math.sqrt(3) / 4;
  const R2 = Math.sqrt(3) / 2;
  const raw: Vec3[] = [
    [0.5, 0, -1],
    [0, 0, 0],
    [0.5, 0, 1],
    [1, 0, 0],
    [0.5, R6, -4 / 3],
    [0.75, R4, -1],
    [0.75, R4, 1],
    [0.5, R6, 4 / 3],
    [0.25, R4, 1],
    [0.25, R4, -1],
    [0.5, R2, 0]
  ];
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (const p of raw) {
    cx += p[0];
    cy += p[1];
    cz += p[2];
  }
  cx /= raw.length;
  cy /= raw.length;
  cz /= raw.length;
  return {
    vertices: raw.map((p) => scale([p[0] - cx, p[1] - cy, p[2] - cz], s)),
    faces: [
      [1, 0, 3, 2],
      [3, 5, 10, 6],
      [10, 9, 1, 8],
      [1, 2, 7, 8],
      [3, 6, 7, 2],
      [10, 8, 7, 6],
      [1, 9, 4, 0],
      [3, 0, 4, 5],
      [10, 5, 4, 9]
    ]
  };
}
const HERSCHEL: Solid = herschelEnneahedron(0.85);

// Rhombohedron with 60°/120° faces: three equal edge vectors at pairwise 60°. Rolling
// it tiles the plane as RHOMBILLE (the "tumbling blocks" pattern) — the original rhombux
// vision, reached via honest rolling.
const A60 = Math.sqrt(1 / 3); // sin component
const B60 = Math.sqrt(2 / 3); // up component
const RHOMBILLE: Solid = parallelepiped(
  [A60, B60, 0],
  [A60 * Math.cos((2 * Math.PI) / 3), B60, A60 * Math.sin((2 * Math.PI) / 3)],
  [A60 * Math.cos((4 * Math.PI) / 3), B60, A60 * Math.sin((4 * Math.PI) / 3)],
  1.3
);

export type SolidKey = "rhombille" | "herschel" | "bipyramid" | "octa" | "rhombicDodeca" | "rhombo" | "penta" | "cube";
export const SOLIDS: Record<SolidKey, Solid> = {
  rhombille: RHOMBILLE,
  herschel: HERSCHEL,
  bipyramid: BIPYRAMID,
  octa: OCTA,
  rhombicDodeca: RHOMBIC_DODECA,
  rhombo: RHOMBO,
  penta: PENTA,
  cube: CUBE
};
