/**
 * Turns 3D segments into 2D polylines under a curvilinear
 * projection by adaptive subdivision: each segment is split until its
 * projection is flat to within `tolerance` pixels, so the curved images
 * of straight lines come out smooth without a fixed sample count.
 *
 * With an occluder (solid mode) each polyline is then visibility-sampled
 * every few pixels, transition points are refined by bisection along the
 * original 3D line, and only the visible spans are kept - hidden-line
 * removal that works for the SVG export as well as the screen.
 */
import type { Occludes, Segment } from "./types";

/** A point of a drawn line, in canvas pixels, with its distance from the camera when known. */
export interface PathPoint {
  x: number;
  y: number;
  d?: number;
}

/** A drawn line; `alpha` is its stroke opacity when it is a condensing lattice station. */
export type Polyline = PathPoint[] & { alpha?: number };

/** A world point projected onto the canvas, or null where it can't be. */
export type ProjectWorld = (x: number, y: number, z: number) => PathPoint | null;

/** A projected point that remembers where it is in the world, for visibility tests. */
interface Vertex {
  x: number;
  y: number;
  d: number;
  wx: number;
  wy: number;
  wz: number;
}

export class Renderer {
  tolerance = 0.35; // max deviation between curve and chord, px
  maxSegPx = 60; // never accept a chord longer than this
  minDepth = 2; // always split this far before trusting flatness
  behindDepth = 4; // give up on fully-hidden pieces after this depth
  maxDepth = 11;
  occlusionStepPx = 3; // visibility sample spacing cap along each curve
  occlusionMinPx = 1.5; // floor for the depth-adaptive spacing
  focalPx = 0; // projection focal length; 0 disables depth adaptation
  minRunPx = 0.75; // discard visible slivers shorter than this
  farDist = 0; // beyond this distance the sliver floor rises (0 = off)
  farMinRunPx = 10; // a pen cannot say anything in a shorter far dash

  /**
   * @param segments array of [x0,y0,z0,x1,y1,z1] world-space segments;
   *   an optional 7th element is the segment's stroke opacity (a
   *   condensing lattice station), carried onto its polylines as .alpha
   * @param projectWorld (x, y, z) => {x, y} | null
   * @param occluder optional Occluder for hidden-line removal
   * @returns array of polylines, each an array of {x, y}
   */
  build(segments: readonly Segment[], projectWorld: ProjectWorld, occluder: Occludes | null = null): Polyline[] {
    const polylines: Polyline[] = [];
    let run: Vertex[] | null = null;
    let segAlpha = 1;

    const flush = () => {
      if (!run) return;
      if (occluder) {
        for (const piece of this._clipHidden(run, occluder, projectWorld)) {
          if (segAlpha < 1) piece.alpha = segAlpha;
          polylines.push(piece);
        }
      } else {
        const piece: Polyline = run.map((v) => ({ x: v.x, y: v.y, d: v.d }));
        if (segAlpha < 1) piece.alpha = segAlpha;
        polylines.push(piece);
      }
      run = null;
    };

    const emit = (a: Vertex, b: Vertex) => {
      const last = run && run[run.length - 1];
      if (run && last && Math.abs(last.x - a.x) < 1e-6 && Math.abs(last.y - a.y) < 1e-6) {
        run.push(b);
      } else {
        flush();
        run = [a, b];
      }
    };

    // project and carry the world point for later visibility tests
    const pv = (x: number, y: number, z: number): Vertex | null => {
      const s = projectWorld(x, y, z);
      return s ? { x: s.x, y: s.y, d: s.d ?? 0, wx: x, wy: y, wz: z } : null;
    };

    const tol2 = this.tolerance * this.tolerance;
    const maxSeg2 = this.maxSegPx * this.maxSegPx;

    const rec = (
      ax: number,
      ay: number,
      az: number,
      a: Vertex | null,
      bx: number,
      by: number,
      bz: number,
      b: Vertex | null,
      depth: number
    ): void => {
      if (depth >= this.maxDepth) {
        if (a && b) emit(a, b);
        return;
      }
      const mx = (ax + bx) / 2;
      const my = (ay + by) / 2;
      const mz = (az + bz) / 2;
      const m = pv(mx, my, mz);
      if (!a && !b && !m && depth >= this.behindDepth) return;
      if (a && b && m) {
        const sx = a.x - b.x;
        const sy = a.y - b.y;
        const chord2 = sx * sx + sy * sy;
        // tiny chords (far-away lattice) may accept early; larger ones
        // must reach minDepth so curvature cannot hide in one midpoint
        if (depth >= this.minDepth || chord2 < 36) {
          const dx = m.x - (a.x + b.x) / 2;
          const dy = m.y - (a.y + b.y) / 2;
          if (dx * dx + dy * dy <= tol2 && chord2 <= maxSeg2) {
            emit(a, m);
            emit(m, b);
            return;
          }
        }
      }
      rec(ax, ay, az, a, mx, my, mz, m, depth + 1);
      rec(mx, my, mz, m, bx, by, bz, b, depth + 1);
    };

    for (const s of segments) {
      segAlpha = s[6] ?? 1;
      const a = pv(s[0], s[1], s[2]);
      const b = pv(s[3], s[4], s[5]);
      rec(s[0], s[1], s[2], a, s[3], s[4], s[5], b, 0);
      flush();
    }
    return polylines;
  }

  /**
   * Split one projected run into its visible spans.
   *
   * Visibility is sampled along accumulated arc length (not per chord -
   * subdivision often makes chords far smaller than the step). Vertices
   * passed between two same-state samples are carried over untested;
   * only when the state flips is the skipped span re-walked vertex by
   * vertex and the exact boundary bisected. All vertices of a run lie
   * on one 3D line, so interpolating between any two of them stays on
   * the line.
   *
   * The spacing is depth-adaptive: it stays below ~3/4 of the projected
   * width of the scene's thinnest member at the sample's distance, so no
   * member's shadow can fall entirely between two samples - near
   * geometry keeps the cheap coarse step, far thin beams get sampled
   * finely enough to never be skipped.
   */
  _clipHidden(run: Vertex[], occluder: Occludes, projectWorld: ProjectWorld): Polyline[] {
    const out: Polyline[] = [];
    let cur: Polyline | null = null;
    let curLen = 0;
    let curMinD = Infinity;
    const close = () => {
      if (cur && cur.length > 1) {
        const need = this.farDist && curMinD > this.farDist ? this.farMinRunPx : this.minRunPx;
        if (curLen >= need) out.push(cur);
      }
      cur = null;
      curLen = 0;
      curMinD = Infinity;
    };
    const add = (pt: PathPoint) => {
      if (cur) {
        const last = cur[cur.length - 1];
        if (Math.abs(last.x - pt.x) < 1e-9 && Math.abs(last.y - pt.y) < 1e-9) return;
        curLen += Math.hypot(pt.x - last.x, pt.y - last.y);
      } else {
        cur = [];
      }
      if ((pt.d ?? 0) < curMinD) curMinD = pt.d ?? 0;
      cur.push(pt);
    };

    const stepAt = (v: Vertex) => {
      if (!this.focalPx || !occluder.minFeature) return this.occlusionStepPx;
      const dx = v.wx - occluder.cx;
      const dy = v.wy - occluder.cy;
      const dz = v.wz - occluder.cz;
      const featurePx = (0.75 * occluder.minFeature * this.focalPx) / Math.sqrt(dx * dx + dy * dy + dz * dz);
      return Math.min(this.occlusionStepPx, Math.max(this.occlusionMinPx, featurePx));
    };

    let visible = !occluder.isHidden(run[0].wx, run[0].wy, run[0].wz);
    if (visible) add({ x: run[0].x, y: run[0].y, d: run[0].d });
    let anchor = run[0]; // last tested point (vertex or interpolated)
    let step = stepAt(run[0]);
    let pending: Vertex[] = []; // untested vertices since the anchor
    let acc = 0; // arc length since the last tested point

    // precise pass over a span whose end state differs from `visible`:
    // walk anchor -> skipped vertices -> tested point, bisecting each flip
    const rewalk = (list: Vertex[], endVis: boolean) => {
      let pw = anchor;
      let pv = visible;
      for (let j = 0; j < list.length; j++) {
        const v = list[j];
        const vv = j === list.length - 1 ? endVis : !occluder.isHidden(v.wx, v.wy, v.wz);
        if (vv !== pv) {
          const bp = this._bisect(pw.wx, pw.wy, pw.wz, v.wx, v.wy, v.wz, pv, occluder);
          const sp = projectWorld(bp[0], bp[1], bp[2]);
          if (pv) {
            if (sp) add(sp);
            close();
          } else if (sp) {
            add(sp);
          }
          pv = vv;
        }
        if (pv) add({ x: v.x, y: v.y, d: v.d });
        pw = v;
      }
      visible = endVis;
    };

    const testedPoint = (T: Vertex) => {
      const vis = !occluder.isHidden(T.wx, T.wy, T.wz);
      if (vis === visible) {
        if (visible) for (const v of pending) add({ x: v.x, y: v.y, d: v.d });
      } else {
        pending.push(T);
        rewalk(pending, vis);
      }
      pending = [];
      anchor = T;
      step = stepAt(T);
      acc = 0;
    };

    for (let i = 1; i < run.length; i++) {
      const A = run[i - 1];
      const B = run[i];
      const d = Math.hypot(B.x - A.x, B.y - A.y);
      // interpolate test points inside long chords so the sampling
      // guarantee holds even where subdivision left few vertices
      let pos = 0;
      while (d > 0 && acc + (d - pos) >= step) {
        pos += step - acc;
        const t = pos / d;
        testedPoint({
          x: A.x + (B.x - A.x) * t,
          y: A.y + (B.y - A.y) * t,
          d: A.d + (B.d - A.d) * t,
          wx: A.wx + (B.wx - A.wx) * t,
          wy: A.wy + (B.wy - A.wy) * t,
          wz: A.wz + (B.wz - A.wz) * t
        });
      }
      acc += d - pos;
      if (i === run.length - 1) {
        testedPoint(B);
        if (visible) add({ x: B.x, y: B.y, d: B.d });
      } else {
        pending.push(B);
      }
    }
    close();
    return out;
  }

  /** Locate the visibility boundary between two world points */
  _bisect(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    aVisible: boolean,
    occluder: Occludes
  ): [number, number, number] {
    for (let i = 0; i < 7; i++) {
      const mx = (ax + bx) / 2;
      const my = (ay + by) / 2;
      const mz = (az + bz) / 2;
      if (!occluder.isHidden(mx, my, mz) === aVisible) {
        ax = mx;
        ay = my;
        az = mz;
      } else {
        bx = mx;
        by = my;
        bz = mz;
      }
    }
    return [(ax + bx) / 2, (ay + by) / 2, (az + bz) / 2];
  }
}
