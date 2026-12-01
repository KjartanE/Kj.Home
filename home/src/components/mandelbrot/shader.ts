import { BLA_TEX_WIDTH, MAX_BLA_LEVELS } from "./bla";
import { BULB_TERMS, CARDIOID_TERMS, INTERIOR_MARGIN, INTERIOR_UNIFORMS, MINIBROT_MARGIN } from "./interior";
import { NEAR_ZERO_LOG2, PLAIN_MIN_LOG2 } from "./perturb";

/** Orbit and BLA textures are 4096 texels wide: index i sits at (i & 4095, i >> 12). */
export const TEX_WIDTH = BLA_TEX_WIDTH;
const TEX_SHIFT = Math.log2(TEX_WIDTH);

/** A full-view quad: vUv runs 0..1 across the canvas, whatever its shape (the `uAspect` uniform handles that). */
export const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

function monomials(offset: number, terms: readonly (readonly [number, number])[]): string {
  return terms
    .map(([i, j], k) => {
      const x = i === 0 ? "1.0" : Array(i).fill("d.x").join(" * ");
      const y = j === 0 ? "1.0" : Array(j).fill("d.y").join(" * ");
      return `term = uInterior[${offset + k}] * (${x}) * (${y}); value += term; magnitude += abs(term);`;
    })
    .join("\n      ");
}

/**
 * Perturbation with rescaling, rebasing and bivariate linear approximation, in float32.
 * `perturb.ts` is this shader step for step (tests check it against exact iteration); keep them in sync.
 *
 * The reference orbit Z (computed exactly on the CPU) arrives as (mantissa, exponent) per iteration.
 * A pixel tracks its difference from it as z = 2^s·w and its offset from the reference as δc = 2^E·d,
 * so nothing ever leaves float32's range however deep the view is.
 */
export const fragmentShader = /* glsl */ `
  precision highp float;
  precision highp int;
  precision highp sampler2D;

  varying vec2 vUv;
  out highp vec4 fragColor;

  uniform sampler2D uOrbit;   // RGBA32F per iteration: (mantissa.re, mantissa.im, exponent, 0)
  uniform int uOrbitLen;
  uniform sampler2D uBlaA;    // RGBA32F per entry: (Â.re, Â.im, a, log2 r)
  uniform sampler2D uBlaB;    // RGBA32F per entry: (B̂.re, B̂.im, b, 0)
  uniform int uBlaLevels;
  uniform int uBlaStart[${MAX_BLA_LEVELS + 1}];
  uniform int uBlaCount[${MAX_BLA_LEVELS + 1}];
  uniform float uBlaMaxLog2R[${MAX_BLA_LEVELS + 1}];
  uniform float uBlaMaxLog2RAll;
  uniform float uBlaPlainR2;  // (2^uBlaMaxLog2RAll)², or 0 when no radius reaches plain-float range
  uniform float uBlaLog2CMax;
  uniform vec4 uUvRect;       // the part of the view this draw covers: (x, y, width, height) in 0…1
  uniform vec2 uD0;           // (view centre − reference)·2^−E
  uniform float uDScale;      // (2 / zoom)·2^−E
  uniform float uAspect;
  uniform int uE;
  uniform int uMaxIter;
  uniform float uInterior[${INTERIOR_UNIFORMS}];
  uniform int uMiniShape;     // 0: no reference minibrot, 1: cardioid, 2: disk (satellite bulb)
  uniform vec2 uMiniInv;      // 1/size: c′ = (d · uMiniInv)·2^(E + uMiniExp)
  uniform int uMiniExp;
  uniform vec3 uPaper;        // the Paper, as sRGB: points inside the set are drawn in it
  uniform vec3 uInk;          // the Paper's ink, as sRGB: the ink look's tints run from the Paper toward it
  uniform int uLook;          // how the outside is drawn: 0 ink, 1 colour

  // Exactly 2^k, built from bits: 0 below 2^-126, clamped at 2^127.
  float pow2i(int k) {
    if (k < -126) return 0.0;
    return intBitsToFloat((min(k, 127) + 127) << 23);
  }

  // floor(log2 x) for normal x > 0.
  int expOf(float x) {
    return ((floatBitsToInt(x) >> 23) & 0xff) - 127;
  }

  void renormalise(inout vec2 w, inout int s) {
    float big = max(abs(w.x), abs(w.y));
    if (big == 0.0) return;
    int k = expOf(big);
    w *= pow2i(-k);
    s += k;
  }

  vec2 cmul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
  vec2 csqr(vec2 a) { return vec2(a.x * a.x - a.y * a.y, 2.0 * a.x * a.y); }
  ivec2 texel(int i) { return ivec2(i & ${TEX_WIDTH - 1}, i >> ${TEX_SHIFT}); }

  // Main cardioid or period-2 bulb, from their exact expansions about the reference.
  bool insideMainComponents(vec2 d) {
    float term;
    float value = 0.0;
    float magnitude = 0.0;
    ${monomials(0, CARDIOID_TERMS)}
    if (value < -${INTERIOR_MARGIN} * magnitude) return true;
    value = 0.0;
    magnitude = 0.0;
    ${monomials(CARDIOID_TERMS.length, BULB_TERMS)}
    return value < -${INTERIOR_MARGIN} * magnitude;
  }

  // Inside the reference minibrot, tested in its own coordinates c′ = δc/size, shrunk by a margin.
  bool insideMinibrot(vec2 d) {
    if (uMiniShape == 0) return false;
    int k = uE + uMiniExp;
    if (k > 60) return false;
    vec2 c = cmul(d, uMiniInv) * (pow2i(k) * ${MINIBROT_MARGIN});
    if (uMiniShape == 2) return dot(c, c) < 0.25;
    float u = c.x - 0.25;
    float q = u * u + c.y * c.y;
    if (q * (q + u) < 0.25 * c.y * c.y) return true;
    vec2 v = vec2(c.x / ${MINIBROT_MARGIN} + 1.0, c.y / ${MINIBROT_MARGIN});
    return dot(v, v) < ${0.0625 / (MINIBROT_MARGIN * MINIBROT_MARGIN)};
  }

  // Escape test, then rebase test (Zhuoran: rebase when |Z + z| < |z|), at the current m. True once
  // escaped. A rebase sets m = 0 and Z = Z_0 = 0, and switches z between plain and rescaled as needed.
  bool checkPixel(inout vec4 Z, inout bool plain, inout vec2 zp, inout vec2 w, inout int s, inout int m, out float zf2) {
    if (plain) {
      vec2 zf = Z.xy * pow2i(int(Z.z)) + zp;
      zf2 = dot(zf, zf);
      if (zf2 > 4.0) return true;
      if (zf2 < dot(zp, zp) || m >= uOrbitLen - 1) {
        zp = zf;
        m = 0;
        Z = vec4(0.0);
        if (zf2 < ${2 ** (2 * PLAIN_MIN_LOG2)}) {
          w = zp;
          s = 0;
          renormalise(w, s);
          plain = false;
        }
      }
      return false;
    }
    int ze = int(Z.z);
    vec2 zf = Z.xy * pow2i(ze) + w * pow2i(s);
    zf2 = dot(zf, zf);
    if (zf2 > 4.0) return true;
    // Compared in a frame both fit, 2^e with e = max(ze, s), so it works at any exponent.
    bool hasZ = Z.x != 0.0 || Z.y != 0.0;
    int e = hasZ ? max(ze, s) : s;
    vec2 wz = w * pow2i(s - e);
    vec2 u = (hasZ ? Z.xy * pow2i(ze - e) : vec2(0.0)) + wz;
    if (dot(u, u) < dot(wz, wz) || m >= uOrbitLen - 1) {
      w = u;
      s = e;
      renormalise(w, s);
      m = 0;
      Z = vec4(0.0);
      if (s >= ${PLAIN_MIN_LOG2}) {
        zp = w * pow2i(s);
        plain = true;
      }
    }
    return false;
  }

  vec3 hsv2rgb(vec3 c) {
    vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
    vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
    return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
  }

  void main() {
    vec2 ndc = (uUvRect.xy + vUv * uUvRect.zw) * 2.0 - 1.0;
    vec2 d = uD0 + vec2(ndc.x, ndc.y / uAspect) * uDScale;

    if (insideMainComponents(d) || insideMinibrot(d)) {
      #ifdef DEBUG
      fragColor = vec4(vec3(0.55), 1.0);
      #else
      fragColor = vec4(uPaper, 1.0);
      #endif
      return;
    }

    vec2 w = d;
    int s = uE;
    renormalise(w, s);
    // While |z| ≥ 2^${PLAIN_MIN_LOG2} it lives in plain float32 (zp), where a step costs a handful of
    // operations; below that it is rescaled (z = 2^s·w). δc in plain float32 is 0 when below
    // float32's range, and then negligible next to any plain z.
    bool plain = s >= ${PLAIN_MIN_LOG2};
    vec2 zp = plain ? w * pow2i(s) : vec2(0.0);
    vec2 c = d * pow2i(uE);
    int m = 1;
    int n = 1;
    float zf2 = 0.0;
    #ifdef DEBUG
    int blaIters = 0;
    int rebases = 0;
    int actions = 0;
    #endif
    bool blaAllowed = uBlaLevels > 0 && float(uE) + 0.5 * log2(dot(d, d)) <= uBlaLog2CMax;
    // The reference value at the current m, fetched once per step.
    vec4 Z = texelFetch(uOrbit, texel(m), 0);

    bool escaped = checkPixel(Z, plain, zp, w, s, m, zf2);
    while (!escaped && n < uMaxIter) {
      bool stepped = false;
      // BLA only while z is tiny; the cheap magnitude tests keep log2 out of ordinary steps.
      if (blaAllowed && m >= 1 && (plain ? dot(zp, zp) < uBlaPlainR2 : float(s) < uBlaMaxLog2RAll)) {
        float lz = plain ? 0.5 * log2(dot(zp, zp)) : float(s) + 0.5 * log2(dot(w, w));
        if (lz < uBlaMaxLog2RAll) {
          int k = m - 1;
          int top = k == 0 ? uBlaLevels : min(int(log2(float(k & -k)) + 0.5), uBlaLevels);
          for (int l = top; l >= 1; l--) {
            int j = k >> l;
            if (j >= uBlaCount[l]) continue;
            int len = 1 << l;
            if (n + len > uMaxIter || lz >= uBlaMaxLog2R[l]) continue;
            ivec2 tc = texel(uBlaStart[l] + j);
            vec4 A = texelFetch(uBlaA, tc, 0);
            if (!(lz < A.w)) continue;
            vec4 B = texelFetch(uBlaB, tc, 0);
            if (plain) {
              w = zp;
              s = 0;
              renormalise(w, s);
              plain = false;
            }
            // z ← A·z + B·δc, each term at its own exponent.
            int e1 = int(A.z) + s;
            int e2 = int(B.z) + uE;
            int sNew = max(e1, e2);
            w = cmul(A.xy, w) * pow2i(e1 - sNew) + cmul(B.xy, d) * pow2i(e2 - sNew);
            s = sNew;
            renormalise(w, s);
            if (s >= ${PLAIN_MIN_LOG2}) {
              zp = w * pow2i(s);
              plain = true;
            }
            m += len;
            n += len;
            #ifdef DEBUG
            blaIters += len;
            actions++;
            #endif
            stepped = true;
            break;
          }
        }
      }
      if (!stepped) {
        int ze = int(Z.z);
        bool hasZ = Z.x != 0.0 || Z.y != 0.0;
        bool nearZero = !hasZ || ze < ${NEAR_ZERO_LOG2};
        if (plain && !nearZero) {
          // z ← 2Z·z + z² + δc in plain float32: the common step, kept flat in the loop because
          // nested loops leave GPU threads idle while their neighbours finish.
          zp = 2.0 * cmul(Z.xy * pow2i(ze), zp) + csqr(zp) + c;
          if (dot(zp, zp) < ${2 ** (2 * PLAIN_MIN_LOG2)}) {
            w = zp;
            s = 0;
            renormalise(w, s);
            plain = false;
          }
        } else {
          if (plain) {
            w = zp;
            s = 0;
            renormalise(w, s);
            plain = false;
          }
          if (nearZero) {
            // Near-zero Z (always at m = 0): 2Z·z, z² and δc as floatexp terms, since in plain
            // rescaled float z² and δc can underflow exactly when they are the terms that matter.
            int e1 = ze + s + 1;
            int e2 = 2 * s;
            int sNew = max(e2, uE);
            if (hasZ) sNew = max(sNew, e1);
            vec2 t1 = hasZ ? cmul(Z.xy, w) * pow2i(e1 - sNew) : vec2(0.0);
            w = t1 + csqr(w) * pow2i(e2 - sNew) + d * pow2i(uE - sNew);
            s = sNew;
          } else {
            // w ← 2Z·w + 2^s·w² + 2^(E−s)·d
            vec2 zv = Z.xy * pow2i(ze);
            w = 2.0 * cmul(zv, w) + pow2i(s) * csqr(w) + pow2i(min(uE - s, 126)) * d;
          }
          renormalise(w, s);
          if (s >= ${PLAIN_MIN_LOG2}) {
            zp = w * pow2i(s);
            plain = true;
          }
        }
        m++;
        n++;
        #ifdef DEBUG
        actions++;
        #endif
      }
      Z = texelFetch(uOrbit, texel(m), 0);
      int mBefore = m;
      escaped = checkPixel(Z, plain, zp, w, s, m, zf2);
      #ifdef DEBUG
      if (m != mBefore) rebases++;
      #endif
    }

    #ifdef DEBUG
    {
      // red: iteration ceiling · green → cyan: share of iterations BLA skipped · blue tint: rebased ·
      // brightness: cost (loop actions, log scale).
      float cost = clamp(log2(1.0 + float(actions)) / log2(1.0 + float(uMaxIter)), 0.0, 1.0);
      float v = 0.25 + 0.75 * cost;
      vec3 base;
      if (!escaped) {
        base = vec3(1.0, 0.0, 0.0);
      } else {
        base = mix(vec3(0.0, 1.0, 0.0), vec3(0.0, 1.0, 1.0), float(blaIters) / float(max(n, 1)));
        if (rebases > 0) base = mix(base, vec3(0.0, 0.0, 1.0), 0.5);
      }
      fragColor = vec4(base * v, 1.0);
      return;
    }
    #endif

    if (!escaped) {
      fragColor = vec4(uPaper, 1.0);
      return;
    }
    float smoothed = float(n) + 1.0 - log(log(zf2) * 0.5) / log(2.0);
    if (uLook == 0) {
      // Ink: tints of the ink on the Paper, banded every 6 smoothed iterations. Far from the set it is nearly the
      // Paper; the ink swells in and out every 63 iterations or so, so deep views keep their bands.
      float tint = mix(0.04, 0.62, 0.5 - 0.5 * cos(smoothed * 0.1));
      if (mod(smoothed, 12.0) < 6.0) tint *= 0.55;
      fragColor = vec4(mix(uPaper, uInk, tint), 1.0);
      return;
    }
    // Colour: the old site's green, banded every 6 smoothed iterations, its hue creeping on with depth through teal
    // and blue toward magenta.
    float saturation = 0.85;
    float value = 0.5 + sin(smoothed * 0.05) * 0.2;
    if (mod(smoothed, 12.0) < 6.0) {
      value *= 0.75;
      saturation *= 0.99;
    }
    fragColor = vec4(hsv2rgb(vec3(0.38 + smoothed * 0.0005, saturation, value)), 1.0);
  }
`;
