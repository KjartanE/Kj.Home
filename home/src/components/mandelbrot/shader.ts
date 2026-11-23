import { BLA_TEX_H, BLA_TEX_W, MAX_ITER, ORBIT_TEX_H, ORBIT_TEX_W } from "./computeOrbit";

/** A full-view quad: vUv runs 0..1 across the canvas, whatever its shape (the `aspect` uniform handles that). */
export const vertexShader = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * Perturbation Mandelbrot Shader with QS arithmetic.
 *
 * Reference orbit Z_n is precomputed on CPU (DD precision) and uploaded as
 * two ORBIT_TEX_W × ORBIT_TEX_H RGBA float32 textures (real and imaginary QS
 * components), giving up to MAX_ITER orbit entries. The GPU computes the perturbation
 * ε_{n+1} = (2·Z_n + ε_n)·ε_n + δc, where δc = pixel_c − orbit_center (QS).
 *
 * Glitch handling: Pauldelbrot's criterion (|Z_n+ε_n|² < γ²·|ε_n|²) marks
 * pixels where the perturbation linearization has broken down; those drop
 * out of perturbation into the direct-QS fallback with their last valid
 * (Z_i, ε_i) pair — no multi-reference needed at the precisions we can
 * reach with QS alone.
 */
export const fragmentShader = `
  #ifdef GL_FRAGMENT_PRECISION_HIGH
  precision highp float;
  #else
  precision mediump float;
  #endif

  varying vec2 vUv;

  // View center as QS
  uniform vec2  center0;
  uniform vec2  center1;
  uniform vec2  center2;
  uniform vec2  center3;
  uniform float scaleHi;
  uniform float scaleLo;
  uniform float aspect;
  uniform float zoom;
  uniform float maxIterations;
  uniform float iterationScale;
  uniform float iterationFloor;
  // Debug: when > 0.5, output per-branch diagnostic colours instead of the
  // normal Mandelbrot palette. Toggled from the Rail or with the D key.
  uniform float debugMode;
  // BLA validity loosening. Strict BLA checks |ε|² < rSq. Multiplying rSq
  // by this factor lets BLA fire more aggressively; post-skip escape and
  // Pauldelbrot glitch detection catch the wrong ones. 1 = original, ~100
  // = commonly acceptable, ~1000 = very loose.
  uniform float blaRelaxFactor;

  // Orbit data
  uniform sampler2D orbitRe;
  uniform sampler2D orbitIm;
  uniform vec2  orbitCenter0;
  uniform vec2  orbitCenter1;
  uniform vec2  orbitCenter2;
  uniform vec2  orbitCenter3;
  uniform float orbitLength;

  // BLA tables: DS coefficients — blaAB carries the hi float32 limb of
  // (A.re, A.im, B.re, B.im), blaABLo carries the lo limb. rSq lives in
  // blaR.r. Per-level row offsets / entry counts come from uniforms.
  uniform sampler2D blaAB;
  uniform sampler2D blaABLo;
  uniform sampler2D blaR;
  uniform float     blaRowOffsets[8];
  uniform float     blaNumEntries[8];

  // Pauldelbrot glitch tolerance, squared. γ² = 1e-6 → γ = 1e-3.
  const float GLITCH_TOL_SQ = 1e-6;
  // Points inside the set (and the cardioid / bulb early exits) are white.
  const vec3  BACKGROUND_COLOR = vec3(1.0);
  // Orbit / BLA texture geometry — constants inlined from JS via template
  // literal so they stay in sync with the DataTexture dimensions.
  const float ORBIT_TEX_W = ${ORBIT_TEX_W}.0;
  const float ORBIT_TEX_H = ${ORBIT_TEX_H}.0;
  const float BLA_TEX_W = ${BLA_TEX_W}.0;
  const float BLA_TEX_H = ${BLA_TEX_H}.0;
  const int   BLA_MAX_LEVELS = 8;
  // Shader-level ceiling for dynamic loops. Matches MAX_ITER.
  const float MAX_ITER_CONST = ${MAX_ITER}.0;
  // Outer loop cap for the BLA-driven iteration: in the worst case (all
  // BLAs reject) it degenerates to one step per pass, so we still need
  // the full MAX_ITER ceiling. In practice average step size is large.
  const int   BLA_OUTER_MAX = ${MAX_ITER};

  // ── Float32 error-free transforms ───────────────────────────────────
  vec2 two_sum(float a, float b) {
    float s = a + b; float v = s - a;
    return vec2(s, (a - (s - v)) + (b - v));
  }

  vec2 vkd_split(float a) {
    float t = 4097.0 * a; float hi = t - (t - a);
    return vec2(hi, a - hi);
  }

  vec2 two_product(float a, float b) {
    float p = a * b; vec2 sa = vkd_split(a); vec2 sb = vkd_split(b);
    return vec2(p, ((sa.x*sb.x - p) + sa.x*sb.y + sa.y*sb.x) + sa.y*sb.y);
  }

  // ── DS multiply (for ndc x scale) ──────────────────────────────────
  vec2 ds_mul(vec2 a, vec2 b) {
    vec2 p = two_product(a.x, b.x);
    return two_sum(p.x, p.y + a.x*b.y + a.y*b.x);
  }

  // ── QS arithmetic ──────────────────────────────────────────────────
  vec4 qs_renorm(float c0, float c1, float c2, float c3) {
    vec2 t;
    t = two_sum(c2, c3); c2 = t.x; c3 = t.y;
    t = two_sum(c1, c2); c1 = t.x; c2 = t.y;
    t = two_sum(c0, c1); c0 = t.x; c1 = t.y;
    t = two_sum(c0, c1); c0 = t.x; c1 = t.y;
    t = two_sum(c1, c2); c1 = t.x; c2 = t.y;
    t = two_sum(c2, c3); c2 = t.x; c3 = t.y;
    return vec4(c0, c1, c2, c3);
  }

  vec4 qs_add(vec4 a, vec4 b) {
    vec2 t0 = two_sum(a.x, b.x);
    vec2 t1 = two_sum(a.y, b.y);
    vec2 t2 = two_sum(a.z, b.z);
    float s3 = a.w + b.w;
    vec2 u1 = two_sum(t1.x, t0.y);
    vec2 u2 = two_sum(t2.x, u1.y + t1.y);
    s3 += u2.y + t2.y;
    return qs_renorm(t0.x, u1.x, u2.x, s3);
  }

  vec4 qs_sub(vec4 a, vec4 b) {
    return qs_add(a, -b);
  }

  vec4 qs_mul(vec4 a, vec4 b) {
    vec2 p0 = two_product(a.x, b.x);
    vec2 p1 = two_product(a.x, b.y);
    vec2 p2 = two_product(a.y, b.x);
    vec2 s1 = two_sum(p1.x, p2.x);
    vec2 s2 = two_sum(s1.x, p0.y);
    float e1 = s2.y + s1.y + p1.y + p2.y;
    vec2 p3 = two_product(a.x, b.z);
    vec2 p4 = two_product(a.y, b.y);
    vec2 p5 = two_product(a.z, b.x);
    vec2 s3 = two_sum(p3.x, p4.x);
    vec2 s4 = two_sum(s3.x, p5.x);
    vec2 s5 = two_sum(s4.x, e1);
    float e2 = s5.y + s4.y + s3.y + p3.y + p4.y + p5.y;
    float c3 = a.x*b.w + a.y*b.z + a.z*b.y + a.w*b.x + e2;
    return qs_renorm(p0.x, s2.x, s5.x, c3);
  }

  vec4 qs_sqr(vec4 a) {
    vec2 p0 = two_product(a.x, a.x);
    vec2 p1 = two_product(a.x, a.y);
    float d1_hi = p1.x + p1.x;
    float d1_lo = p1.y + p1.y;
    vec2 u1 = two_sum(d1_hi, p0.y);
    float e1 = u1.y + d1_lo;
    vec2 p3 = two_product(a.x, a.z);
    vec2 p4 = two_product(a.y, a.y);
    float c2 = p3.x + p3.x + p4.x + e1;
    float e2 = p3.y + p3.y + p4.y;
    float c3 = 2.0*(a.x*a.w + a.y*a.z) + e2;
    return qs_renorm(p0.x, u1.x, c2, c3);
  }

  // Map 1D iteration index → 2D texel center. i is exact up to 2^24, so
  // the 65 536-cap is safely inside highp float's integer range.
  vec2 orbitTexCoord(float i) {
    float col = mod(i, ORBIT_TEX_W);
    float row = floor(i / ORBIT_TEX_W);
    return vec2((col + 0.5) / ORBIT_TEX_W, (row + 0.5) / ORBIT_TEX_H);
  }

  // BLA entry lookup. rowOffset is the starting row for this level (from
  // uniform blaRowOffsets), e is the entry index within the level.
  vec2 blaTexCoord(float rowOffset, float e) {
    float col = mod(e, BLA_TEX_W);
    float row = rowOffset + floor(e / BLA_TEX_W);
    return vec2((col + 0.5) / BLA_TEX_W, (row + 0.5) / BLA_TEX_H);
  }

  // ── Color ──────────────────────────────────────────────────────────
  vec3 hsv2rgb(vec3 c) {
    vec4 K = vec4(1.0, 2.0/3.0, 1.0/3.0, 3.0);
    vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
    return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
  }

  void main() {
    vec2 ndc = vUv * 2.0 - 1.0;

    // Pixel c = view center + DS offset
    vec2 scale = vec2(scaleHi, scaleLo);
    vec2 off_re = ds_mul(vec2(ndc.x, 0.0), scale);
    vec2 off_im = ds_mul(vec2(ndc.y / aspect, 0.0), scale);

    vec4 cr = qs_add(
      vec4(center0.x, center1.x, center2.x, center3.x),
      vec4(off_re.x, off_re.y, 0.0, 0.0)
    );
    vec4 ci = qs_add(
      vec4(center0.y, center1.y, center2.y, center3.y),
      vec4(off_im.x, off_im.y, 0.0, 0.0)
    );

    // dynamicIterations ≈ iterationScale·log2(zoom) + floor, capped at maxIterations
    float log2Zoom = log2(max(zoom, 1.0));
    float dynamicIterations = clamp(
      iterationScale * log2Zoom + iterationFloor,
      iterationFloor,
      maxIterations
    );
    // Reserve the last orbit slot so Z_{perturbIterations} is always in the
    // texture for the direct-QS fallback handoff.
    float perturbIterations = min(dynamicIterations, max(orbitLength - 1.0, 0.0));

    // Cardioid / period-2 bulb early exit (float32 sufficient)
    float cx = cr.x + cr.y;
    float cy = ci.x + ci.y;
    float q  = (cx - 0.25) * (cx - 0.25) + cy * cy;
    if (q * (q + (cx - 0.25)) < 0.25 * cy * cy) {
      gl_FragColor = vec4(BACKGROUND_COLOR, 1.0); return;
    }
    if ((cx + 1.0) * (cx + 1.0) + cy * cy < 0.0625) {
      gl_FragColor = vec4(BACKGROUND_COLOR, 1.0); return;
    }

    // dc = c - orbitCenter (perturbation offset)
    vec4 ocr = vec4(orbitCenter0.x, orbitCenter1.x, orbitCenter2.x, orbitCenter3.x);
    vec4 oci = vec4(orbitCenter0.y, orbitCenter1.y, orbitCenter2.y, orbitCenter3.y);
    vec4 dcr = qs_sub(cr, ocr);
    vec4 dci = qs_sub(ci, oci);

    // ── Phase 1: BLA-accelerated perturbation ────────────────────────
    // Outer loop runs over "actions" (either a BLA skip of 2^level steps
    // or a single perturbation step), not raw iterations. At each action
    // we first test escape / glitch at (Z_iter, ε_iter), then look for
    // the highest-level BLA whose validity radius admits the current ε.
    // If BLA's post-skip state would be past escape, we revert and fall
    // back to a single step so the escape iteration count stays accurate.
    vec4 eps_re = vec4(0.0);
    vec4 eps_im = vec4(0.0);
    float iter = 0.0;
    float lastIter = perturbIterations;
    float esc_re = 0.0;
    float esc_im = 0.0;
    bool escaped = false;
    bool glitched = false;
    // Debug counters: shader-side view of which paths the pixel took.
    bool tookDirectQS = false;
    float blaIters = 0.0;

    for (int k = 0; k < BLA_OUTER_MAX; k++) {
      if (iter >= perturbIterations) { lastIter = iter; break; }

      vec2 tc = orbitTexCoord(iter);
      vec4 Zn_re = texture2D(orbitRe, tc);
      vec4 Zn_im = texture2D(orbitIm, tc);

      float eps_re_f = eps_re.x + eps_re.y;
      float eps_im_f = eps_im.x + eps_im.y;
      float eps_r2 = eps_re_f * eps_re_f + eps_im_f * eps_im_f;

      float full_re = Zn_re.x + Zn_re.y + eps_re.x + eps_re.y;
      float full_im = Zn_im.x + Zn_im.y + eps_im.x + eps_im.y;
      float r2 = full_re * full_re + full_im * full_im;

      if (r2 > 4.0) {
        lastIter = iter;
        esc_re = full_re;
        esc_im = full_im;
        escaped = true;
        break;
      }

      if (iter > 4.0 && r2 < GLITCH_TOL_SQ * eps_r2) {
        lastIter = iter;
        glitched = true;
        break;
      }

      // BLA search: highest level whose alignment, range, entry existence,
      // and validity radius admit the current |ε|². We intentionally DON'T
      // include a B·δc term here — the debug palette showed it was too
      // conservative at moderate zoom, blocking BLA from firing essentially
      // everywhere. The post-skip escape check + Pauldelbrot glitch
      // detection catch any bad skip; a wrongly-accepted BLA just costs
      // one extra round-trip, not incorrect output.
      float chosenStep = 0.0;
      vec4  chosenABHi = vec4(0.0);
      vec4  chosenABLo = vec4(0.0);
      for (int l = BLA_MAX_LEVELS - 1; l >= 1; l--) {
        float stepL = exp2(float(l));
        if (mod(iter, stepL) > 0.5) continue;
        if (iter + stepL > perturbIterations + 0.5) continue;
        float e = iter / stepL;
        if (e >= blaNumEntries[l]) continue;

        vec2 tcl = blaTexCoord(blaRowOffsets[l], e);
        float rSq = texture2D(blaR, tcl).r;
        if (rSq <= 0.0) continue;

        if (eps_r2 < rSq * blaRelaxFactor) {
          chosenStep = stepL;
          chosenABHi = texture2D(blaAB, tcl);
          chosenABLo = texture2D(blaABLo, tcl);
          break;
        }
      }

      if (chosenStep > 0.5) {
        // Speculative BLA skip: ε ← A·ε + B·δc. Coefficients are stored as
        // DS pairs (hi, lo); promote to QS with zeros in the upper limbs
        // so the existing qs_mul gives full DS-precision arithmetic.
        vec4 eps_re_save = eps_re;
        vec4 eps_im_save = eps_im;

        vec4 A_re = vec4(chosenABHi.x, chosenABLo.x, 0.0, 0.0);
        vec4 A_im = vec4(chosenABHi.y, chosenABLo.y, 0.0, 0.0);
        vec4 B_re = vec4(chosenABHi.z, chosenABLo.z, 0.0, 0.0);
        vec4 B_im = vec4(chosenABHi.w, chosenABLo.w, 0.0, 0.0);

        vec4 Ae_re = qs_sub(qs_mul(A_re, eps_re), qs_mul(A_im, eps_im));
        vec4 Ae_im = qs_add(qs_mul(A_re, eps_im), qs_mul(A_im, eps_re));
        vec4 Bdc_re = qs_sub(qs_mul(B_re, dcr), qs_mul(B_im, dci));
        vec4 Bdc_im = qs_add(qs_mul(B_re, dci), qs_mul(B_im, dcr));
        eps_re = qs_add(Ae_re, Bdc_re);
        eps_im = qs_add(Ae_im, Bdc_im);

        float post_iter = iter + chosenStep;
        vec2 post_tc = orbitTexCoord(post_iter);
        vec4 pZ_re = texture2D(orbitRe, post_tc);
        vec4 pZ_im = texture2D(orbitIm, post_tc);
        float pf_re = pZ_re.x + pZ_re.y + eps_re.x + eps_re.y;
        float pf_im = pZ_im.x + pZ_im.y + eps_im.x + eps_im.y;
        float pr2 = pf_re * pf_re + pf_im * pf_im;

        if (pr2 > 4.0) {
          // Escape happened somewhere inside the skip — revert and let
          // the single-step path below advance one iteration at a time
          // until the escape lands on a specific iter for smooth coloring.
          eps_re = eps_re_save;
          eps_im = eps_im_save;
        } else {
          blaIters += chosenStep;
          iter = post_iter;
          continue;
        }
      }

      // Single-step perturbation: ε_{n+1} = (2·Z_n + ε_n)·ε_n + δc.
      vec4 a_re = qs_add(Zn_re + Zn_re, eps_re);
      vec4 a_im = qs_add(Zn_im + Zn_im, eps_im);
      vec4 new_re = qs_add(qs_sub(qs_mul(a_re, eps_re), qs_mul(a_im, eps_im)), dcr);
      vec4 new_im = qs_add(qs_add(qs_mul(a_re, eps_im), qs_mul(a_im, eps_re)), dci);
      eps_re = new_re;
      eps_im = new_im;
      iter += 1.0;
    }

    // ── Phase 2: Direct QS fallback for glitched or orbit-exhausted pixels ──
    // On entry, (Z_{lastIter}, ε_{lastIter}) are a consistent pair, so we
    // reconstruct z = Z + ε and continue the plain z←z²+c iteration at
    // full QS precision. Slower per-step but correct where perturbation
    // broke down.
    if (!escaped && lastIter < dynamicIterations) {
      tookDirectQS = true;
      vec2 tc = orbitTexCoord(lastIter);
      vec4 Zlast_re = texture2D(orbitRe, tc);
      vec4 Zlast_im = texture2D(orbitIm, tc);
      vec4 zr = qs_add(Zlast_re, eps_re);
      vec4 zi = qs_add(Zlast_im, eps_im);

      for (float i = 0.0; i < MAX_ITER_CONST; i++) {
        float iter = lastIter + i;
        if (iter >= dynamicIterations) break;

        vec4 zr2 = qs_sqr(zr);
        vec4 zi2 = qs_sqr(zi);
        vec4 zri = qs_mul(zr, zi);
        zr = qs_add(qs_sub(zr2, zi2), cr);
        zi = qs_add(zri + zri, ci);

        float zr_f = zr.x + zr.y;
        float zi_f = zi.x + zi.y;
        float r2 = zr_f * zr_f + zi_f * zi_f;
        if (r2 > 4.0) {
          lastIter = iter;
          esc_re = zr_f;
          esc_im = zi_f;
          escaped = true;
          break;
        }
      }
    }

    if (debugMode > 0.5) {
      // Per-branch diagnostic palette:
      //   RED      = hit iteration ceiling (treated as interior)
      //   GREEN    = escaped via pure perturbation + BLA (clean path)
      //   BLUE     = escaped via direct-QS fallback (glitch recovery)
      //   MAGENTA  = glitched and never escaped even in fallback
      //   CYAN     = BLA-dominated clean escape (most iters came from skips)
      // Value is modulated by iter fraction so depth is visible.
      float depth = clamp(lastIter / max(dynamicIterations, 1.0), 0.0, 1.0);
      float v = 0.25 + 0.75 * depth;
      vec3 dbg;
      if (!escaped && glitched) {
        dbg = vec3(1.0, 0.0, 1.0) * v; // magenta: glitched, no resolution
      } else if (!escaped) {
        dbg = vec3(1.0, 0.0, 0.0) * v; // red: iter ceiling
      } else if (tookDirectQS) {
        dbg = vec3(0.0, 0.0, 1.0) * v; // blue: direct-QS fallback resolved
      } else {
        // Clean escape. If BLA did most of the work, shift toward cyan.
        float blaFraction = clamp(blaIters / max(lastIter, 1.0), 0.0, 1.0);
        dbg = mix(vec3(0.0, 1.0, 0.0), vec3(0.0, 1.0, 1.0), blaFraction) * v;
      }
      gl_FragColor = vec4(dbg, 1.0);
      return;
    }

    if (!escaped) {
      gl_FragColor = vec4(BACKGROUND_COLOR, 1.0);
    } else {
      float r2 = esc_re * esc_re + esc_im * esc_im;
      float smoothed = lastIter + 1.0 - log(log(r2) * 0.5) / log(2.0);

      // The green palette, banded every 6 smoothed iterations.
      float baseHue    = 0.38;
      float saturation = 0.85;
      float value      = 0.5 + sin(smoothed * 0.05) * 0.2;
      if (mod(smoothed, 12.0) < 6.0) {
        value *= 0.75; saturation *= 0.99;
      }
      vec3 color = hsv2rgb(vec3(baseHue + smoothed * 0.0005, saturation, value));
      gl_FragColor = vec4(color, 1.0);
    }
  }
`;
