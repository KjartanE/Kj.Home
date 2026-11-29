/**
 * Hidden-line visibility tests against a set of solid faces, as the plotter sketch made them
 * (`MC_Escher/lib/Occluder.js`).
 *
 * A world point is hidden when the ray from the camera to it passes
 * through any face strictly between the two.
 *
 * Acceleration: solids (groups of six quads, one per boxQuads call) are
 * indexed in a uniform world-space grid. Each query walks the ray
 * through the grid cells front to back (3D-DDA), testing only the
 * members stored in the cells it crosses and stopping at the first hit,
 * so a sample deep inside a dense lattice touches a handful of members
 * instead of all of them. A mailbox stamp keeps long members that span
 * many cells (girders) from being retested along the same ray.
 *
 * The grid is camera-independent: build it once per scene, then call
 * setCamera() whenever the camera moves. Construction accepts either
 * quad objects ({o, u, v}) or a flat Float64Array of 9 floats per quad.
 *
 * Two properties keep the geometry honest without per-edge bookkeeping:
 * - Backfacing quads never occlude: for closed solids the front faces do
 *   all the occluding (and a camera inside a member sees through it
 *   rather than going blind).
 * - A coplanarity margin: anything within `margin` world units of a face
 *   plane counts as lying on the surface, so a beam's own edges - and
 *   creases where members join flush - stay visible.
 */

import type { Vec3 } from "./camera";
import type { Occludes, Quad } from "./types";

const QD = 14; // per-quad floats: o(3) u(3) v(3) n(3) uu vv

export class Occluder implements Occludes {
  margin: number;
  quadCount: number;
  qd: Float64Array;
  solidCount: number;
  aabb: Float64Array;
  minFeature: number;
  mailbox: Uint32Array;
  stamp: number;
  lastHit: number;
  cx: number;
  cy: number;
  cz: number;
  gMin: number[] = [0, 0, 0];
  cell: number[] = [1, 1, 1];
  dims: number[] = [0, 0, 0];
  cellStart: Uint32Array = new Uint32Array(1);
  items: Uint32Array = new Uint32Array(0);

  /** `quads` as objects, or flat: nine floats a quad (o, u, v). */
  constructor(quads: readonly Quad[] | Float64Array, camPos: Vec3 | null = null) {
    this.margin = 0.05;

    let flat: Float64Array;
    if (quads instanceof Float64Array) {
      flat = quads;
    } else {
      flat = new Float64Array(quads.length * 9);
      quads.forEach((q, i) => {
        flat.set(q.o, i * 9);
        flat.set(q.u, i * 9 + 3);
        flat.set(q.v, i * 9 + 6);
      });
    }
    const quadCount = flat.length / 9;
    this.quadCount = quadCount;

    // precompute camera-independent quad data
    const qd = new Float64Array(quadCount * QD);
    for (let i = 0; i < quadCount; i++) {
      const b = i * 9;
      const o = i * QD;
      const ux = flat[b + 3];
      const uy = flat[b + 4];
      const uz = flat[b + 5];
      const vx = flat[b + 6];
      const vy = flat[b + 7];
      const vz = flat[b + 8];
      qd[o] = flat[b];
      qd[o + 1] = flat[b + 1];
      qd[o + 2] = flat[b + 2];
      qd[o + 3] = ux;
      qd[o + 4] = uy;
      qd[o + 5] = uz;
      qd[o + 6] = vx;
      qd[o + 7] = vy;
      qd[o + 8] = vz;
      qd[o + 9] = uy * vz - uz * vy;
      qd[o + 10] = uz * vx - ux * vz;
      qd[o + 11] = ux * vy - uy * vx;
      qd[o + 12] = ux * ux + uy * uy + uz * uz;
      qd[o + 13] = vx * vx + vy * vy + vz * vz;
    }
    this.qd = qd;

    // solid AABBs (six consecutive quads form one solid)
    const solidCount = Math.ceil(quadCount / 6);
    this.solidCount = solidCount;
    const aabb = new Float64Array(solidCount * 6);
    for (let s = 0; s < solidCount; s++) {
      let minX = Infinity;
      let minY = Infinity;
      let minZ = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      let maxZ = -Infinity;
      const qEnd = Math.min((s + 1) * 6, quadCount);
      for (let q = s * 6; q < qEnd; q++) {
        const b = q * 9;
        for (const [px, py, pz] of [
          [flat[b], flat[b + 1], flat[b + 2]],
          [flat[b] + flat[b + 3], flat[b + 1] + flat[b + 4], flat[b + 2] + flat[b + 5]],
          [flat[b] + flat[b + 6], flat[b + 1] + flat[b + 7], flat[b + 2] + flat[b + 8]],
          [
            flat[b] + flat[b + 3] + flat[b + 6],
            flat[b + 1] + flat[b + 4] + flat[b + 7],
            flat[b + 2] + flat[b + 5] + flat[b + 8]
          ]
        ]) {
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (py < minY) minY = py;
          if (py > maxY) maxY = py;
          if (pz < minZ) minZ = pz;
          if (pz > maxZ) maxZ = pz;
        }
      }
      const a = s * 6;
      aabb[a] = minX;
      aabb[a + 1] = minY;
      aabb[a + 2] = minZ;
      aabb[a + 3] = maxX;
      aabb[a + 4] = maxY;
      aabb[a + 5] = maxZ;
    }
    this.aabb = aabb;

    // thinnest member dimension in the scene: no solid can cast a
    // narrower shadow than (roughly) this, which lets the renderer pick
    // a visibility sampling step that cannot skip over anyone
    let minFeature = Infinity;
    for (let s = 0; s < solidCount; s++) {
      const a = s * 6;
      const e = Math.min(aabb[a + 3] - aabb[a], aabb[a + 4] - aabb[a + 1], aabb[a + 5] - aabb[a + 2]);
      if (e < minFeature) minFeature = e;
    }
    this.minFeature = Number.isFinite(minFeature) ? minFeature : 0;

    this._buildGrid();
    this.mailbox = new Uint32Array(solidCount);
    this.stamp = 0;
    this.lastHit = -1; // ray coherence: consecutive samples usually hit the same member
    this.cx = 0;
    this.cy = 0;
    this.cz = 0;
    if (camPos) this.setCamera(camPos);
  }

  _buildGrid(): void {
    const n = this.solidCount;
    if (!n) {
      this.dims = [0, 0, 0];
      return;
    }
    const aabb = this.aabb;
    const gMin = [Infinity, Infinity, Infinity];
    const gMax = [-Infinity, -Infinity, -Infinity];
    for (let s = 0; s < n; s++) {
      for (let a = 0; a < 3; a++) {
        if (aabb[s * 6 + a] < gMin[a]) gMin[a] = aabb[s * 6 + a];
        if (aabb[s * 6 + 3 + a] > gMax[a]) gMax[a] = aabb[s * 6 + 3 + a];
      }
    }
    const ext = [gMax[0] - gMin[0], gMax[1] - gMin[1], gMax[2] - gMin[2]];
    // aim for roughly one solid's volume share per cell, capped per axis
    const volume = Math.max(ext[0], 1e-6) * Math.max(ext[1], 1e-6) * Math.max(ext[2], 1e-6);
    const target = Math.max(Math.cbrt(volume / n), 1e-6);
    const dims = ext.map((e) => Math.min(64, Math.max(1, Math.round((e / target) * 1.2) || 1)));
    const cell = ext.map((e, a) => (e > 0 ? e / dims[a] : 1));

    const cellCount = dims[0] * dims[1] * dims[2];
    const cellOf = (s: number): [number, number][] => {
      const r: [number, number][] = [];
      for (let a = 0; a < 3; a++) {
        const lo = Math.min(dims[a] - 1, Math.max(0, Math.floor((aabb[s * 6 + a] - gMin[a]) / cell[a])));
        const hi = Math.min(dims[a] - 1, Math.max(0, Math.floor((aabb[s * 6 + 3 + a] - gMin[a]) / cell[a])));
        r.push([lo, hi]);
      }
      return r;
    };
    // two-pass CSR fill
    const counts = new Uint32Array(cellCount + 1);
    for (let s = 0; s < n; s++) {
      const [[x0, x1], [y0, y1], [z0, z1]] = cellOf(s);
      for (let i = x0; i <= x1; i++)
        for (let j = y0; j <= y1; j++) for (let k = z0; k <= z1; k++) counts[(i * dims[1] + j) * dims[2] + k + 1]++;
    }
    for (let c = 0; c < cellCount; c++) counts[c + 1] += counts[c];
    const items = new Uint32Array(counts[cellCount]);
    const cursor = counts.slice(0, cellCount);
    for (let s = 0; s < n; s++) {
      const [[x0, x1], [y0, y1], [z0, z1]] = cellOf(s);
      for (let i = x0; i <= x1; i++)
        for (let j = y0; j <= y1; j++)
          for (let k = z0; k <= z1; k++) items[cursor[(i * dims[1] + j) * dims[2] + k]++] = s;
    }
    this.gMin = gMin;
    this.cell = cell;
    this.dims = dims;
    this.cellStart = counts;
    this.items = items;
  }

  setCamera(pos: Vec3): void {
    this.cx = pos.x;
    this.cy = pos.y;
    this.cz = pos.z;
    this.lastHit = -1;
  }

  /** Does the ray to this sample intersect the solid's AABB within t in (0,1)? */
  _rayHitsAabb(s: number, dx: number, dy: number, dz: number): boolean {
    const aabb = this.aabb;
    const a = s * 6;
    let lo = 0;
    let hi = 1;
    let d = dx;
    let c = this.cx;
    if (d > -1e-12 && d < 1e-12) {
      if (c < aabb[a] || c > aabb[a + 3]) return false;
    } else {
      let t1 = (aabb[a] - c) / d;
      let t2 = (aabb[a + 3] - c) / d;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      if (t1 > lo) lo = t1;
      if (t2 < hi) hi = t2;
      if (lo > hi) return false;
    }
    d = dy;
    c = this.cy;
    if (d > -1e-12 && d < 1e-12) {
      if (c < aabb[a + 1] || c > aabb[a + 4]) return false;
    } else {
      let t1 = (aabb[a + 1] - c) / d;
      let t2 = (aabb[a + 4] - c) / d;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      if (t1 > lo) lo = t1;
      if (t2 < hi) hi = t2;
      if (lo > hi) return false;
    }
    d = dz;
    c = this.cz;
    if (d > -1e-12 && d < 1e-12) {
      if (c < aabb[a + 2] || c > aabb[a + 5]) return false;
    } else {
      let t1 = (aabb[a + 2] - c) / d;
      let t2 = (aabb[a + 5] - c) / d;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      if (t1 > lo) lo = t1;
      if (t2 < hi) hi = t2;
      if (lo > hi) return false;
    }
    return true;
  }

  /** Exact occlusion test against one solid's quads */
  _hitsSolidQuads(s: number, dx: number, dy: number, dz: number, len: number): boolean {
    const m = this.margin;
    const qd = this.qd;
    const qEnd = Math.min((s + 1) * 6, this.quadCount);
    for (let q = s * 6; q < qEnd; q++) {
      const o = q * QD;
      const nx = qd[o + 9];
      const ny = qd[o + 10];
      const nz = qd[o + 11];
      const nd = nx * dx + ny * dy + nz * dz;
      if (nd >= -1e-12) continue; // ray parallel to or leaving the face plane
      const nc = nx * (this.cx - qd[o]) + ny * (this.cy - qd[o + 1]) + nz * (this.cz - qd[o + 2]);
      if (nc <= 0) continue; // backfacing for this camera
      const t = nc / -nd;
      const tl = t * len;
      if (tl <= m || tl >= len - m) continue; // behind camera-side margin or coplanar with the sample
      const hx = this.cx + t * dx - qd[o];
      const hy = this.cy + t * dy - qd[o + 1];
      const hz = this.cz + t * dz - qd[o + 2];
      const su = hx * qd[o + 3] + hy * qd[o + 4] + hz * qd[o + 5];
      if (su < 0 || su > qd[o + 12]) continue;
      const sv = hx * qd[o + 6] + hy * qd[o + 7] + hz * qd[o + 8];
      if (sv < 0 || sv > qd[o + 13]) continue;
      return true;
    }
    return false;
  }

  isHidden(wx: number, wy: number, wz: number): boolean {
    if (!this.solidCount) return false;
    const dx = wx - this.cx;
    const dy = wy - this.cy;
    const dz = wz - this.cz;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len < 1e-9) return false;

    // ray coherence: the member that blocked the previous sample almost
    // always blocks this one too - test it before touching the grid
    if (this.lastHit >= 0 && this._rayHitsAabb(this.lastHit, dx, dy, dz)) {
      if (this._hitsSolidQuads(this.lastHit, dx, dy, dz, len)) return true;
    }

    // clip the ray (t in 0..1) to the grid bounds
    const gx0 = this.gMin[0];
    const gy0 = this.gMin[1];
    const gz0 = this.gMin[2];
    const csx = this.cell[0];
    const csy = this.cell[1];
    const csz = this.cell[2];
    const dimX = this.dims[0];
    const dimY = this.dims[1];
    const dimZ = this.dims[2];
    let tEnter = 0;
    let tExit = 1;
    let lo = gx0;
    let hi = gx0 + csx * dimX;
    if (dx > -1e-12 && dx < 1e-12) {
      if (this.cx < lo || this.cx > hi) return false;
    } else {
      let t1 = (lo - this.cx) / dx;
      let t2 = (hi - this.cx) / dx;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      if (t1 > tEnter) tEnter = t1;
      if (t2 < tExit) tExit = t2;
      if (tEnter > tExit) return false;
    }
    lo = gy0;
    hi = gy0 + csy * dimY;
    if (dy > -1e-12 && dy < 1e-12) {
      if (this.cy < lo || this.cy > hi) return false;
    } else {
      let t1 = (lo - this.cy) / dy;
      let t2 = (hi - this.cy) / dy;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      if (t1 > tEnter) tEnter = t1;
      if (t2 < tExit) tExit = t2;
      if (tEnter > tExit) return false;
    }
    lo = gz0;
    hi = gz0 + csz * dimZ;
    if (dz > -1e-12 && dz < 1e-12) {
      if (this.cz < lo || this.cz > hi) return false;
    } else {
      let t1 = (lo - this.cz) / dz;
      let t2 = (hi - this.cz) / dz;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      if (t1 > tEnter) tEnter = t1;
      if (t2 < tExit) tExit = t2;
      if (tEnter > tExit) return false;
    }

    // 3D-DDA march through the cells, front to back
    const t0 = tEnter + 1e-9;
    if (t0 >= tExit) return false;
    let cix = Math.min(dimX - 1, Math.max(0, Math.floor((this.cx + dx * t0 - gx0) / csx)));
    let ciy = Math.min(dimY - 1, Math.max(0, Math.floor((this.cy + dy * t0 - gy0) / csy)));
    let ciz = Math.min(dimZ - 1, Math.max(0, Math.floor((this.cz + dz * t0 - gz0) / csz)));
    let stepX = 0;
    let stepY = 0;
    let stepZ = 0;
    let tMaxX = Infinity;
    let tMaxY = Infinity;
    let tMaxZ = Infinity;
    let tDeltaX = Infinity;
    let tDeltaY = Infinity;
    let tDeltaZ = Infinity;
    if (dx > 1e-12) {
      stepX = 1;
      tMaxX = (gx0 + (cix + 1) * csx - this.cx) / dx;
      tDeltaX = csx / dx;
    } else if (dx < -1e-12) {
      stepX = -1;
      tMaxX = (gx0 + cix * csx - this.cx) / dx;
      tDeltaX = -csx / dx;
    }
    if (dy > 1e-12) {
      stepY = 1;
      tMaxY = (gy0 + (ciy + 1) * csy - this.cy) / dy;
      tDeltaY = csy / dy;
    } else if (dy < -1e-12) {
      stepY = -1;
      tMaxY = (gy0 + ciy * csy - this.cy) / dy;
      tDeltaY = -csy / dy;
    }
    if (dz > 1e-12) {
      stepZ = 1;
      tMaxZ = (gz0 + (ciz + 1) * csz - this.cz) / dz;
      tDeltaZ = csz / dz;
    } else if (dz < -1e-12) {
      stepZ = -1;
      tMaxZ = (gz0 + ciz * csz - this.cz) / dz;
      tDeltaZ = -csz / dz;
    }

    const stamp = ++this.stamp;
    const mailbox = this.mailbox;
    const cellStart = this.cellStart;
    const items = this.items;
    for (;;) {
      const c = (cix * dimY + ciy) * dimZ + ciz;
      for (let p = cellStart[c]; p < cellStart[c + 1]; p++) {
        const s = items[p];
        if (mailbox[s] === stamp) continue;
        mailbox[s] = stamp;
        if (!this._rayHitsAabb(s, dx, dy, dz)) continue;
        if (this._hitsSolidQuads(s, dx, dy, dz, len)) {
          this.lastHit = s;
          return true;
        }
      }
      if (tMaxX <= tMaxY && tMaxX <= tMaxZ) {
        if (tMaxX >= tExit) break;
        cix += stepX;
        if (cix < 0 || cix >= dimX) break;
        tMaxX += tDeltaX;
      } else if (tMaxY <= tMaxZ) {
        if (tMaxY >= tExit) break;
        ciy += stepY;
        if (ciy < 0 || ciy >= dimY) break;
        tMaxY += tDeltaY;
      } else {
        if (tMaxZ >= tExit) break;
        ciz += stepZ;
        if (ciz < 0 || ciz >= dimZ) break;
        tMaxZ += tDeltaZ;
      }
    }
    return false;
  }
}
