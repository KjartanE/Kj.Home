/**
 * GLSL sources for the endless-lattice renderer, as the plotter sketch wrote them (`MC_Escher/lib/gpu/latticeShader.js`),
 * but for its colour output, which can also be the ink alone over a clear canvas (see `finish`).
 *
 * The image is a pure function of (wrapped camera pose, lens, style):
 * per pixel the lens is inverted to a ray, the ray is walked through
 * the infinite rod lattice analytically, and the hit is shaded as
 * line-art. No retained scene, no LOD state - flicker cannot exist by
 * construction.
 *
 * Two fragment programs share the same lens + traversal (COMMON):
 *   FRAG    - the color renderer (live view, video/PNG export)
 *   FRAG_ID - the ID pass: writes (family, i, j, bay) per pixel into an
 *             RGBA16UI target; VectorLattice reads it back as the exact
 *             visible rod-bay set that seeds the SVG/plotter export
 *
 * Every formula that has a JS twin cites it. The shader NEVER
 * re-derives what LatticeParams.uniformsFor already computes.
 */

export const VERT = `#version 300 es
void main() {
  // fullscreen triangle from gl_VertexID, no buffers
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

const COMMON = `#version 300 es
precision highp float;
precision highp int;

uniform vec2  uCenterGl;   // image center, gl_FragCoord frame (y up)
uniform float uFocal;      // px - Projection.js:53
uniform float uK;          // 0.02..1 - Projection.js:49
uniform float uREdge;      // px radius of the projectable cap, r(thetaMax)
uniform vec3  uRight;      // camera basis - Camera3D.js:31-44
uniform vec3  uUp;
uniform vec3  uFwd;
uniform vec3  uCamPos;     // wrapped mod cell - LatticeParams.wrapPos
uniform vec3  uSpacing;    // bay spacing per axis
uniform float uHalf;       // beam / 2, world units
uniform float uLineWPx;    // stroke width, px
uniform float uFadeLoPx;   // bay pitch (px) where ink is fully gone (= traversal horizon)
uniform float uFadeHiPx;   // bay pitch (px) where ink is full
uniform vec3  uPaper;
uniform vec3  uInk;
uniform vec3  uExclI;      // camera rod per family (3e9 = none) - LatticeOccluder.js:192-202
uniform vec3  uExclJ;
uniform int   uSamples;    // 1 or 2 (2x2 in-shader supersampling, color pass only)
uniform int   uDebug;      // 0 render, 1 iterations, 2 rod id, 3 theta isolines,
                           // 4 dda-vs-sphere-trace, 5 depth, 6/7 theta/phi pack (lens gate)

// lateral axes per rod family - LatticeOccluder.js:28, LatticeParams.LATA/B
const int LATA[3] = int[3](1, 0, 0);
const int LATB[3] = int[3](2, 2, 1);
const float BIG = 1e30;
const int   MAXCOL = 256;   // per-family column cap (safety; horizon breaks first)
const float PI = 3.14159265358979;

struct Hit {
  float t;    // ray distance
  int f;      // rod family (axis the rod runs along), -1 = miss
  int m;      // struck face's normal axis (one of f's laterals)
  float i;    // rod lattice indices, slow-axis first
  float j;
  float hC;   // half-width the traversal used (>= uHalf when screen-fattened)
  int iter;   // columns visited (debug)
};

/**
 * Analytic slab walk of one rod family. Rods along axis f sit at every
 * integer lateral pair: cross-section |lat - i*s| <= h. The OUTER loop
 * iterates the SLOWER lateral's columns in ray order; the first hit
 * across the fast lateral inside a column is closed-form, so corridor
 * rays (tiny slow component) cost O(1) columns. Within one family
 * successive column hit intervals are disjoint and ordered (slab width
 * 2h < spacing), so the first column hit IS the family's nearest hit.
 *
 * kMinW fattens the half-width to a screen floor, h(t) >= kMinW*t
 * (about half a stroke width at distance t), so far rods never fall
 * below pixel coverage and beam = 0 still draws as hairlines. The
 * fattened width is capped safely inside a bay.
 */
Hit walkFamily(int f, vec3 ro, vec3 rd, float tMax, float kMinW) {
  Hit h;
  h.t = BIG; h.f = -1; h.m = 0; h.i = 0.0; h.j = 0.0; h.hC = uHalf; h.iter = 0;
  int A = LATA[f];
  int B = LATB[f];
  float sa = uSpacing[A];
  float sb = uSpacing[B];
  float cu = ro[A];
  float cv = ro[B];
  float du = rd[A];
  float dv = rd[B];
  int mA = A;
  int mB = B;
  if (abs(du) > abs(dv)) { // make u the slow (outer) lateral
    float w;
    w = sa; sa = sb; sb = w;
    w = cu; cu = cv; cv = w;
    w = du; du = dv; dv = w;
    mA = B;
    mB = A;
  }
  // both laterals parallel: the ray runs inside the camera's own
  // (excluded) corridor or misses the family entirely
  if (abs(dv) < 1e-7) return h;

  float h0 = uHalf;
  float hMax = 0.49 * min(sa, sb);
  float exI = uExclI[f];
  float exJ = uExclJ[f];
  if (mA != A) { float w = exI; exI = exJ; exJ = w; }
  float sgV = dv > 0.0 ? 1.0 : -1.0;

  bool par = abs(du) < 1e-7; // slow lateral ~parallel: at most two reachable columns
  float stepI = du > 0.0 ? 1.0 : -1.0;
  float iCol;
  if (par) {
    iCol = floor(cu / sa + 0.5);
  } else {
    iCol = du > 0.0 ? ceil((cu - h0) / sa) : floor((cu + h0) / sa);
  }

  for (int n = 0; n < MAXCOL; n++) {
    h.iter++;
    float U = iCol * sa;
    float t0;
    float t1;
    float hC;
    if (par) {
      float off = abs(cu - U);
      if (off <= h0) {
        hC = min(hMax, h0);
        t0 = 0.0;
      } else if (kMinW > 1e-9 && off < hMax) {
        t0 = off / kMinW;          // membership begins once the screen floor grows past off
        hC = off;
      } else {
        t0 = BIG;
        hC = h0;
      }
      t1 = tMax;
    } else {
      float tC = (U - cu) / du;    // column center crossing
      hC = min(hMax, max(h0, kMinW * max(tC, 0.0)));
      t0 = (U - hC * stepI - cu) / du;
      t1 = (U + hC * stepI - cu) / du;
      // the screen floor must be consistent with the ENTRY time, not
      // the center crossing: for column-parallel rays tC lies far
      // beyond the interaction, and the over-fattened slab would wrap
      // the camera in a phantom pane at t~0 that shades as blank paper
      // and occludes everything - the "white seam" along axis planes.
      // hEff(t) is monotone, so one fixed-point pass settles it.
      float hC2 = min(hMax, max(h0, kMinW * max(t0, 0.0)));
      if (hC2 < hC - 1e-4) {
        hC = hC2;
        t0 = (U - hC * stepI - cu) / du;
        t1 = (U + hC * stepI - cu) / du;
      }
      if (t0 > tMax) break;        // later columns only get farther
    }
    float lo = max(t0, 0.0);
    float hi = min(t1, tMax);
    if (hi > lo) {
      // first fast-lateral slab reached inside [lo, hi] - closed form
      float v0 = cv + dv * lo;
      float j = dv > 0.0 ? ceil((v0 - hC) / sb) : floor((v0 + hC) / sb);
      float tEnterV = (j * sb - hC * sgV - cv) / dv;
      float tHit = max(lo, tEnterV);
      if (iCol == exI && j == exJ && tHit <= hi) { // skip the camera's own rod
        j += sgV;
        tEnterV = (j * sb - hC * sgV - cv) / dv;
        tHit = max(lo, tEnterV);
      }
      if (tHit <= hi) {
        h.t = tHit;
        h.f = f;
        h.i = iCol;
        h.j = j;
        h.hC = hC;
        h.m = (lo >= tEnterV) ? mA : mB; // which slab boundary was struck
        return h;
      }
    }
    if (par) {
      if (n >= 1) break;
      // second-nearest column (fattening can reach it near a boundary)
      iCol += (cu - U) > 0.0 ? 1.0 : -1.0;
    } else {
      iCol += stepI;
    }
  }
  return h;
}

/**
 * The lens inverse - exact inverse of r = focal*tan(k*theta)/k
 * (Projection.js:60-77); k >= 0.02 keeps atan well-conditioned.
 * Returns the world ray and the local px-per-radian scale.
 */
void makeRay(vec2 fragPx, out vec2 q, out float r, out float th, out float pxPerRad, out vec3 rd) {
  q = fragPx - uCenterGl;
  r = length(q);
  float x = r * uK / uFocal;
  th = atan(x) / uK;
  pxPerRad = uFocal * (1.0 + x * x); // dr/dtheta = focal*sec^2(k*theta)
  vec2 u2 = r > 1e-6 ? q / r : vec2(0.0);
  vec3 dCam = vec3(sin(th) * u2, cos(th)); // theta > pi/2 => behind camera, no special case
  rd = normalize(dCam.x * uRight + dCam.y * uUp + dCam.z * uFwd);
}
`;

export const FRAG =
  COMMON +
  `
out vec4 outColor;

// kj.home: drawn over the Paper's ruling. With uClear the scene is shaded with paper 0 and ink 1, so a pixel's value is
// its ink's coverage, written as uInkOut over a clear canvas (premultiplied); without it, opaque as the source drew.
uniform int  uClear;
uniform vec3 uInkOut;

vec4 finish(vec3 col) {
  if (uClear == 1) return vec4(uInkOut * col.r, col.r);
  return vec4(col, 1.0);
}

/** Exact 2D square SDF under domain repetition (debug sphere tracer) */
float sdFam(vec2 p, vec2 s, float h) {
  vec2 d = abs(p - s * floor(p / s + 0.5)) - vec2(h);
  return length(max(d, vec2(0.0))) + min(max(d.x, d.y), 0.0);
}

float sdLattice(vec3 p) {
  float d = sdFam(p.yz, uSpacing.yz, uHalf);
  d = min(d, sdFam(p.xz, uSpacing.xz, uHalf));
  d = min(d, sdFam(p.xy, uSpacing.xy, uHalf));
  return d;
}

float sphereTrace(vec3 ro, vec3 rd, float tMax) {
  float t = 1e-3;
  for (int s = 0; s < 600; s++) {
    float d = sdLattice(ro + rd * t);
    if (d < 1e-3) return t;
    t += d;
    if (t > tMax) break;
  }
  return BIG;
}

/**
 * Line-art shading of a hit face. Ink lines are analytic distances on
 * the face - no derivatives (fwidth is undefined across the wildly
 * divergent traversal); screen scales come from projecting the axis
 * directions instead. The three fields cover every crease type, and
 * every interior crease is inked from both adjacent faces, so creases
 * are solid without any neighbor knowledge:
 *   - the rod's own long edges (drawn full-width inward when the
 *     adjacent face is back-facing, i.e. the edge is a silhouette
 *     against background - otherwise each side draws half)
 *   - junction seams where crossing rods lie flush behind the face
 *   - imprint outlines where the face-normal family pierces the face
 * Faces narrower than a stroke collapse to one solid line (the CPU
 * BOX_PX collapse, via AA instead of bookkeeping - main.js:83).
 */
vec3 shadeInk(vec3 ro, vec3 rd, Hit h, float pxPerRad, float sMin) {
  vec3 p = ro + rd * h.t;
  int f = h.f;
  int A = LATA[f];
  int B = LATB[f];
  int m = h.m;               // face-normal axis
  int n = (m == A) ? B : A;  // the face's in-plane lateral axis
  float sn = uSpacing[n];
  float sf = uSpacing[f];
  float invT = pxPerRad / h.t; // px per world unit at the hit, unforeshortened
  // screen scale of a world step along an axis ~ sin(angle to the ray)
  float sN = invT * sqrt(max(1.0 - rd[n] * rd[n], 1e-6));
  float sF = invT * sqrt(max(1.0 - rd[f] * rd[f], 1e-6));
  float hw = 0.5 * uLineWPx;

  // own long edges: silhouette edges (adjacent face invisible from the
  // camera) draw the whole stroke inward so they stay solid against
  // the background; interior creases draw half from each side
  float cN = sn * floor(p[n] / sn + 0.5);
  float wn = p[n] - cN;
  float sgN = wn >= 0.0 ? 1.0 : -1.0;
  bool adjVisible = (ro[n] - cN) * sgN > h.hC;
  float wEdge = adjVisible ? hw : uLineWPx;
  float ink = 1.0 - smoothstep(wEdge - 0.7, wEdge + 0.7, (h.hC - abs(wn)) * sN);

  // junction seams: crossing rods flush behind this face, one pair per
  // bay of the rod axis f (completed by the coplanar neighbor face)
  float wf = p[f] - sf * floor(p[f] / sf + 0.5);
  ink = max(ink, 1.0 - smoothstep(hw - 0.7, hw + 0.7, abs(abs(wf) - uHalf) * sF));

  // imprint outline of the piercing family (rods along m), a square
  // per junction in the face plane (n, f); the inner half of the line
  // is completed by the piercing rod's own side faces
  vec2 qi = vec2(wn, wf);
  vec2 dq = abs(qi) - vec2(uHalf);
  float sdI = length(max(dq, vec2(0.0))) + min(max(dq.x, dq.y), 0.0);
  vec2 g = max(dq, vec2(0.0));
  float gl = length(g);
  float sPierce = gl > 1e-6 ? length(vec2(g.x * sN, g.y * sF)) / gl : min(sN, sF);
  ink = max(ink, 1.0 - smoothstep(hw - 0.7, hw + 0.7, abs(sdI) * sPierce));

  // sub-stroke faces read as a single stroke
  float wFacePx = 2.0 * uHalf * sN;
  float collapse = 1.0 - smoothstep(uLineWPx, 2.2 * uLineWPx, wFacePx);
  ink = max(ink, collapse);

  // cone-footprint fade: continuous in camera and t, so nothing pops;
  // this same horizon caps the traversal
  float fade = smoothstep(uFadeLoPx, uFadeHiPx, sMin * pxPerRad / h.t);
  return mix(uPaper, uInk, ink * fade);
}

vec3 heat(float x) {
  x = clamp(x, 0.0, 1.0);
  return clamp(vec3(3.0 * x - 1.5, 3.0 * abs(x - 0.5) - 0.5, 1.5 - 3.0 * x), 0.0, 1.0);
}

vec3 hashColor(float f, float i, float j) {
  float k = fract(sin(f * 12.9898 + i * 78.233 + j * 37.719) * 43758.5453);
  float k2 = fract(sin(f * 93.989 + i * 47.233 + j * 11.719) * 24634.6345);
  return vec3(0.25) + 0.7 * vec3(k, k2, 1.0 - k);
}

vec2 pack16(float v01) {
  float v = clamp(v01, 0.0, 1.0) * 65535.0;
  float hi = floor(v / 256.0);
  float lo = floor(v - hi * 256.0);
  return vec2(hi, lo) / 255.0;
}

/** Full pixel evaluation at an arbitrary framebuffer position (px). */
vec4 renderPixel(vec2 fragPx) {
  vec2 q;
  float r;
  float th;
  float pxPerRad;
  vec3 rd;
  makeRay(fragPx, q, r, th, pxPerRad, rd);
  vec3 ro = uCamPos;

  if (uDebug == 6) return vec4(pack16(th / PI), 0.0, 1.0); // lens gate: theta
  if (uDebug == 7) {
    float phi = atan(q.y, q.x);
    return vec4(pack16(phi / (2.0 * PI) + 0.5), 0.0, 1.0); // lens gate: phi
  }

  // outside the projectable cap: paper (mirrors project() null, Projection.js:71)
  if (r >= uREdge) return vec4(uPaper, 1.0);

  float sMin = min(uSpacing.x, min(uSpacing.y, uSpacing.z));
  float tHorizon = sMin * pxPerRad / max(uFadeLoPx, 0.5);
  float kMinW = 0.5 * uLineWPx / pxPerRad; // screen half-width floor, world units per t

  Hit best;
  best.t = BIG; best.f = -1; best.m = 0; best.i = 0.0; best.j = 0.0; best.hC = uHalf; best.iter = 0;
  int iters = 0;
  float tCap = tHorizon;
  for (int f = 0; f < 3; f++) {
    Hit hh = walkFamily(f, ro, rd, tCap, kMinW);
    iters += hh.iter;
    if (hh.f >= 0 && hh.t < best.t) {
      best = hh;
      tCap = hh.t;
    }
  }

  vec3 col = best.f < 0 ? uPaper : shadeInk(ro, rd, best, pxPerRad, sMin);

  // rim AA of the image circle
  col = mix(col, uPaper, smoothstep(uREdge - 1.5, uREdge, r));

  if (uDebug == 1) {
    col = heat(float(iters) / 96.0);
  } else if (uDebug == 2) {
    col = best.f < 0 ? vec3(1.0) : hashColor(float(best.f), best.i, best.j);
  } else if (uDebug == 3) {
    float g = abs(fract(th / (PI / 12.0) + 0.5) - 0.5) * (PI / 12.0) * pxPerRad;
    col = mix(vec3(0.85, 0.2, 0.1), col, smoothstep(0.8, 1.6, g));
    col = mix(col, vec3(0.1, 0.3, 0.9), 1.0 - smoothstep(1.0, 2.2, abs(r - uREdge)));
  } else if (uDebug == 4) {
    // exact-geometry traversals only (no fattening) for the comparison
    float tD = BIG;
    float cap = tHorizon;
    for (int f = 0; f < 3; f++) {
      Hit d0 = walkFamily(f, ro, rd, cap, 0.0);
      if (d0.f >= 0 && d0.t < tD) { tD = d0.t; cap = tD; }
    }
    float tS = sphereTrace(ro, rd, tHorizon);
    bool hitD = tD < BIG;
    bool hitS = tS < BIG;
    if (!hitD && !hitS) col = vec3(1.0);
    else if (hitD != hitS) col = vec3(1.0, 0.0, 1.0); // disagreement on hit at all
    else col = heat(clamp(abs(tD - tS) / max(tD, 1.0) * 200.0, 0.0, 1.0));
  } else if (uDebug == 5) {
    col = vec3(best.f < 0 ? 1.0 : fract(log2(best.t / sMin)));
  }

  return vec4(col, 1.0);
}

void main() {
  if (uDebug != 0 || uSamples <= 1) {
    outColor = finish(renderPixel(gl_FragCoord.xy).rgb);
    return;
  }
  // 2x2 in-shader supersampling: averages away sub-pixel lattice
  // structure (far-field shimmer) and silhouette stair-steps
  vec3 acc = vec3(0.0);
  acc += renderPixel(gl_FragCoord.xy + vec2(-0.25, -0.25)).rgb;
  acc += renderPixel(gl_FragCoord.xy + vec2(0.25, -0.25)).rgb;
  acc += renderPixel(gl_FragCoord.xy + vec2(-0.25, 0.25)).rgb;
  acc += renderPixel(gl_FragCoord.xy + vec2(0.25, 0.25)).rgb;
  outColor = finish(acc * 0.25);
}
`;

export const FRAG_ID =
  COMMON +
  `
out uvec4 outId;

/**
 * ID pass: which rod-bay does this pixel see. Written as
 * (family, i+32768, j+32768, bay+32768) with i/j in canonical LAT
 * order and family 65535 for a miss - all in the WRAPPED frame
 * (VectorLattice adds the camera cell index back).
 */
void main() {
  vec2 q;
  float r;
  float th;
  float pxPerRad;
  vec3 rd;
  makeRay(gl_FragCoord.xy, q, r, th, pxPerRad, rd);
  vec3 ro = uCamPos;

  if (r >= uREdge) {
    outId = uvec4(65535u, 0u, 0u, 0u);
    return;
  }
  float sMin = min(uSpacing.x, min(uSpacing.y, uSpacing.z));
  float tHorizon = sMin * pxPerRad / max(uFadeLoPx, 0.5);
  float kMinW = 0.5 * uLineWPx / pxPerRad;

  Hit best;
  best.t = BIG; best.f = -1; best.m = 0; best.i = 0.0; best.j = 0.0; best.hC = uHalf; best.iter = 0;
  float tCap = tHorizon;
  for (int f = 0; f < 3; f++) {
    Hit hh = walkFamily(f, ro, rd, tCap, kMinW);
    if (hh.f >= 0 && hh.t < best.t) {
      best = hh;
      tCap = hh.t;
    }
  }
  if (best.f < 0) {
    outId = uvec4(65535u, 0u, 0u, 0u);
    return;
  }
  int f = best.f;
  int A = LATA[f];
  int B = LATB[f];
  // walkFamily reports (i, j) slow-axis-first; canonicalize to (A, B)
  float iA = best.i;
  float iB = best.j;
  if (abs(rd[A]) > abs(rd[B])) { // A was the fast axis, so it landed in j
    iA = best.j;
    iB = best.i;
  }
  float bay = floor((ro[f] + rd[f] * best.t) / uSpacing[f]);
  outId = uvec4(uint(f), uint(int(iA) + 32768), uint(int(iB) + 32768), uint(int(bay) + 32768));
}
`;
