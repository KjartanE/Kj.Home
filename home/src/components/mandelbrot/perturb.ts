import type { BlaTable } from "./bla";
import { exponentOf, pow2 } from "./floatexp";
import { type MinibrotFrame, insideMainComponents, insideMinibrot } from "./interior";

/**
 * The shader's per-pixel algorithm in TypeScript, step for step, so tests can check it against
 * exact iteration. In "f32" mode every operation rounds to float32 and flushes subnormals to zero,
 * as the GPU does; "f64" mode runs the same algorithm in double precision.
 *
 * A pixel tracks its difference z from the reference orbit Z as z = 2^s·w (w a float pair kept with
 * max(|w.x|, |w.y|) in [1, 2), s an integer), and its offset from the reference as δc = 2^E·d.
 */

export type Precision = "f32" | "f64";

/** Orbit entries Z_0 … Z_{length-1} as (re, im, e) mantissa-exponent triples, `stride` numbers apart. */
export interface OrbitData {
  values: ArrayLike<number>;
  stride: number;
  length: number;
}

/** What the shader gets per frame. */
export interface FrameInputs {
  /** (view centre − reference) · 2^−E and the pixel scale (2/zoom) · 2^−E. */
  d0x: number;
  d0y: number;
  dScale: number;
  aspect: number;
  /** The frame exponent: δc = 2^E·d. */
  E: number;
  maxIter: number;
  /** log2 of the |δc| the BLA radii allow for; pixels beyond it take single steps. */
  blaLog2CMax: number;
  /** Interior test coefficients (interiorUniforms), or null to skip the test. */
  interior: Float32Array | null;
  /** The reference minibrot's inverse size, for its interior test, or null. */
  mini: MinibrotFrame | null;
}

export interface PixelResult {
  /** The escape iteration, or maxIter. */
  n: number;
  escaped: boolean;
  /** |z|² at escape, for smooth colouring. */
  zf2: number;
  /** Decided by an interior test without iterating. */
  interior: boolean;
  blaIters: number;
  rebases: number;
  actions: number;
}

/** z switches to plain float32 when |z| ≥ 2^PLAIN_MIN_LOG2 and back to rescaled form below it. */
export const PLAIN_MIN_LOG2 = -60;
/** Reference values smaller than 2^NEAR_ZERO_LOG2 take the floatexp single step. */
export const NEAR_ZERO_LOG2 = -32;

const f32 = new Float32Array(1);
const i32 = new Int32Array(f32.buffer);

/** Round to float32, flushing subnormals to zero like GPUs do. */
function round32(x: number): number {
  const r = Math.fround(x);
  return Math.abs(r) < 1.1754943508222875e-38 ? 0 : r;
}

function identity(x: number): number {
  return x;
}

/** 2^k as the shader builds it from bits: 0 below 2^-126, clamped at 2^127. */
function pow2f(k: number): number {
  if (k < -126) return 0;
  return 2 ** Math.min(k, 127);
}

function pow2d(k: number): number {
  if (k < -1022) return 0;
  return pow2(Math.min(k, 1023));
}

function exp32(x: number): number {
  f32[0] = x;
  return ((i32[0] >> 23) & 0xff) - 127;
}

function ctz(k: number): number {
  return 31 - Math.clz32(k & -k);
}

/**
 * The shader's per-pixel loop. While |z| ≥ 2^-60 (nearly every single step), z lives in plain
 * float32 and a step is a handful of operations; below that it is rescaled (z = 2^s·w) so it can
 * shrink without limit. BLA steps always run rescaled.
 */
export function perturbPixel(
  orbit: OrbitData,
  bla: BlaTable | null,
  frame: FrameInputs,
  ndcX: number,
  ndcY: number,
  precision: Precision = "f32"
): PixelResult {
  const R = precision === "f32" ? round32 : identity;
  const P2 = precision === "f32" ? pow2f : pow2d;
  const EXP = precision === "f32" ? exp32 : exponentOf;
  const { values, stride, length } = orbit;
  const { E, maxIter } = frame;

  const result: PixelResult = {
    n: maxIter,
    escaped: false,
    zf2: 0,
    interior: false,
    blaIters: 0,
    rebases: 0,
    actions: 0
  };
  const dx = R(frame.d0x + R(ndcX * frame.dScale));
  const dy = R(frame.d0y + R(R(ndcY / frame.aspect) * frame.dScale));
  if (
    (frame.interior && insideMainComponents(frame.interior, dx, dy, R)) ||
    (frame.mini && insideMinibrot(frame.mini, E, dx, dy, R))
  ) {
    result.interior = true;
    return result;
  }

  // δc in plain float32 (0 when below float32's range: then it is negligible next to any plain z).
  const pE = P2(E);
  const cx = R(dx * pE);
  const cy = R(dy * pE);
  // The reference value at m in plain float32, as the plain orbit texture holds it.
  const plainZ = (k: number, out: number[]) => {
    const scale = P2(values[k + 2]);
    out[0] = R(values[k] * scale);
    out[1] = R(values[k + 1] * scale);
  };
  const Zp = [0, 0];

  let plain = false;
  let px = 0;
  let py = 0;
  let wx = dx;
  let wy = dy;
  let s = E;
  const renormalise = () => {
    const big = Math.max(Math.abs(wx), Math.abs(wy));
    if (big === 0) return;
    const k = EXP(big);
    const scale = P2(-k);
    wx = R(wx * scale);
    wy = R(wy * scale);
    s += k;
  };
  const toScaled = () => {
    if (!plain) return;
    wx = px;
    wy = py;
    s = 0;
    renormalise();
    plain = false;
  };
  const toPlainIfLarge = () => {
    if (plain || s < PLAIN_MIN_LOG2) return;
    const scale = P2(s);
    px = R(wx * scale);
    py = R(wy * scale);
    plain = true;
  };
  renormalise();
  toPlainIfLarge();
  let m = 1;
  let n = 1;
  const blaAllowed = bla !== null && bla.levels > 0 && E + 0.5 * Math.log2(dx * dx + dy * dy) <= frame.blaLog2CMax;

  /** Escape test, then rebase test; true once the pixel has escaped. */
  const check = (): boolean => {
    const k = m * stride;
    if (plain) {
      plainZ(k, Zp);
      const fx = R(Zp[0] + px);
      const fy = R(Zp[1] + py);
      const f2 = R(R(fx * fx) + R(fy * fy));
      if (f2 > 4) {
        result.n = n;
        result.escaped = true;
        result.zf2 = f2;
        return true;
      }
      if (f2 < R(R(px * px) + R(py * py)) || m >= length - 1) {
        px = fx;
        py = fy;
        m = 0;
        result.rebases++;
        if (R(R(px * px) + R(py * py)) < 2 ** (2 * PLAIN_MIN_LOG2)) toScaled();
      }
      return false;
    }
    const zr = values[k];
    const zi = values[k + 1];
    const ze = values[k + 2];
    const sz = P2(ze);
    const sw = P2(s);
    const fx = R(R(zr * sz) + R(wx * sw));
    const fy = R(R(zi * sz) + R(wy * sw));
    const f2 = R(R(fx * fx) + R(fy * fy));
    if (f2 > 4) {
      result.n = n;
      result.escaped = true;
      result.zf2 = f2;
      return true;
    }
    // Rebase when |Z + z| < |z| (Zhuoran), compared in a frame both fit: 2^e with e = max(ze, s).
    const hasZ = zr !== 0 || zi !== 0;
    const e = hasZ ? Math.max(ze, s) : s;
    const a = P2(s - e);
    const b = hasZ ? P2(ze - e) : 0;
    const wzx = R(wx * a);
    const wzy = R(wy * a);
    const ux = R(R(zr * b) + wzx);
    const uy = R(R(zi * b) + wzy);
    if (R(R(ux * ux) + R(uy * uy)) < R(R(wzx * wzx) + R(wzy * wzy)) || m >= length - 1) {
      wx = ux;
      wy = uy;
      s = e;
      renormalise();
      m = 0;
      result.rebases++;
      toPlainIfLarge();
    }
    return false;
  };

  /** One perturbation step in rescaled form (z = 2^s·w). */
  const scaledStep = () => {
    const k = m * stride;
    const zr = values[k];
    const zi = values[k + 1];
    const ze = values[k + 2];
    const hasZ = zr !== 0 || zi !== 0;
    if (!hasZ || ze < NEAR_ZERO_LOG2) {
      // Near-zero Z (always at m = 0): add 2Z·z, z² and δc as floatexp terms, since in plain
      // rescaled float z² and δc can underflow exactly when they are the terms that matter.
      const e1 = ze + s + 1;
      const e2 = 2 * s;
      let sNew = Math.max(e2, E);
      if (hasZ) sNew = Math.max(sNew, e1);
      const s1 = hasZ ? P2(e1 - sNew) : 0;
      const s2 = P2(e2 - sNew);
      const s3 = P2(E - sNew);
      const t1x = R(R(zr * wx) - R(zi * wy));
      const t1y = R(R(zr * wy) + R(zi * wx));
      const t2x = R(R(wx * wx) - R(wy * wy));
      const t2y = R(R(2 * wx) * wy);
      wx = R(R(R(t1x * s1) + R(t2x * s2)) + R(dx * s3));
      wy = R(R(R(t1y * s1) + R(t2y * s2)) + R(dy * s3));
      s = sNew;
    } else {
      // w ← 2Z·w + 2^s·w² + 2^(E−s)·d
      const sz = P2(ze);
      const zx = R(zr * sz);
      const zy = R(zi * sz);
      const ps = P2(s);
      const pd = P2(Math.min(E - s, 126));
      const nx = R(R(R(2 * R(R(zx * wx) - R(zy * wy))) + R(ps * R(R(wx * wx) - R(wy * wy)))) + R(pd * dx));
      const ny = R(R(R(2 * R(R(zx * wy) + R(zy * wx))) + R(ps * R(R(2 * wx) * wy))) + R(pd * dy));
      wx = nx;
      wy = ny;
    }
    renormalise();
  };

  if (check()) return result;
  while (n < maxIter) {
    let stepped = false;
    if (blaAllowed && m >= 1) {
      const lz = plain ? 0.5 * Math.log2(R(R(px * px) + R(py * py))) : s + 0.5 * Math.log2(R(R(wx * wx) + R(wy * wy)));
      if (lz < bla.maxLog2RAll) {
        const k = m - 1;
        for (let l = k === 0 ? bla.levels : Math.min(ctz(k), bla.levels); l >= 1; l--) {
          const j = k >> l;
          if (j >= bla.count[l]) continue;
          const step = 2 ** l;
          if (n + step > maxIter || lz >= bla.maxLog2R[l]) continue;
          const o = (bla.start[l] + j) * 4;
          if (!(lz < bla.a[o + 3])) continue;
          toScaled();
          const ar = bla.a[o];
          const ai = bla.a[o + 1];
          const br = bla.b[o];
          const bi = bla.b[o + 1];
          const e1 = bla.a[o + 2] + s;
          const e2 = bla.b[o + 2] + E;
          const sNew = Math.max(e1, e2);
          const s1 = P2(e1 - sNew);
          const s2 = P2(e2 - sNew);
          const t1x = R(R(ar * wx) - R(ai * wy));
          const t1y = R(R(ar * wy) + R(ai * wx));
          const t2x = R(R(br * dx) - R(bi * dy));
          const t2y = R(R(br * dy) + R(bi * dx));
          wx = R(R(t1x * s1) + R(t2x * s2));
          wy = R(R(t1y * s1) + R(t2y * s2));
          s = sNew;
          renormalise();
          toPlainIfLarge();
          m += step;
          n += step;
          result.blaIters += step;
          result.actions++;
          stepped = true;
          break;
        }
      }
    }
    if (!stepped) {
      if (plain) {
        plainZ(m * stride, Zp);
        if (Math.max(Math.abs(Zp[0]), Math.abs(Zp[1])) < 2 ** NEAR_ZERO_LOG2) {
          toScaled();
          scaledStep();
          toPlainIfLarge();
        } else {
          // z ← 2Z·z + z² + δc in plain float32.
          const nx = R(R(R(2 * R(R(Zp[0] * px) - R(Zp[1] * py))) + R(R(px * px) - R(py * py))) + cx);
          const ny = R(R(R(2 * R(R(Zp[0] * py) + R(Zp[1] * px))) + R(R(2 * px) * py)) + cy);
          px = nx;
          py = ny;
          if (R(R(px * px) + R(py * py)) < 2 ** (2 * PLAIN_MIN_LOG2)) toScaled();
        }
      } else {
        scaledStep();
        toPlainIfLarge();
      }
      m++;
      n++;
      result.actions++;
    }
    if (check()) return result;
  }
  return result;
}

/** Packs float64 orbit triples into the shader's RGBA32F layout (mantissas rounded to float32). */
export function packOrbit(z: Float64Array, length: number, out: Float32Array): void {
  for (let i = 0; i < length; i++) {
    let re = Math.fround(z[i * 3]);
    let im = Math.fround(z[i * 3 + 1]);
    let e = z[i * 3 + 2];
    if (Math.max(Math.abs(re), Math.abs(im)) >= 2) {
      re /= 2;
      im /= 2;
      e += 1;
    }
    out[i * 4] = re;
    out[i * 4 + 1] = im;
    out[i * 4 + 2] = e;
    out[i * 4 + 3] = 0;
  }
}
