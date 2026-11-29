import { cDiv, cfe, cLog2Abs, scaledParts } from "./floatexp";
import { rescale, toComplexExp } from "./fixed";
import type { MinibrotFrame } from "./interior";
import type { FrameInputs } from "./perturb";
import type { ReferenceOrbit } from "./reference";

/** What the frame maths needs of a reference: everything but the orbit itself. */
type Reference = Omit<ReferenceOrbit, "z">;

/** A view as the renderer needs it: the centre in fixed point, the zoom as log2, the canvas's width/height. */
export interface FrameView {
  cx: bigint;
  cy: bigint;
  bits: number;
  zoomLog2: number;
  aspect: number;
}

/**
 * Iterations a pixel may run: a floor plus a slow climb per octave of zoom. Pixels that would need
 * more are drawn as inside the set. Kept modest because near the main cardioid's edge nearly every
 * outside pixel runs the whole budget, and BLA can't shorten that.
 */
export const ITER_FLOOR = 1024;
export const ITER_PER_OCTAVE = 256;
/** Near a minibrot the interesting escapes take a few of its periods; BLA makes those cheap. */
export const PERIODS_PER_BUDGET = 8;

/** Iterations a pixel may run at this zoom, raised to a few periods of the reference minibrot when there is one. */
export function iterationBudget(zoomLog2: number, cap: number, period = 0): number {
  const base = Math.ceil(ITER_FLOOR + ITER_PER_OCTAVE * Math.max(zoomLog2, 0));
  return Math.min(cap, Math.max(base, PERIODS_PER_BUDGET * period));
}

/** The frame exponent: pixel offsets are δc = 2^E·d with |d| about 1 across the view. */
export function frameExponent(zoomLog2: number): number {
  return Math.floor(1 - zoomLog2);
}

/** log2 |view centre − reference|, −Infinity when they coincide. */
export function log2Offset(view: FrameView, ref: Reference): number {
  const bits = Math.max(view.bits, ref.bits);
  const dx = rescale(view.cx, view.bits, bits) - rescale(ref.cx, ref.bits, bits);
  const dy = rescale(view.cy, view.bits, bits) - rescale(ref.cy, ref.bits, bits);
  return cLog2Abs(toComplexExp(dx, dy, bits));
}

/**
 * log2 of the largest |δc| a BLA table built now should allow: the reference's distance from the view
 * centre plus the view's half-diagonal, doubled for headroom.
 */
export function blaBoundLog2(view: FrameView, ref: Reference): number {
  const halfDiagonal = 1 - view.zoomLog2 + 0.5 * Math.log2(1 + 1 / (view.aspect * view.aspect));
  const offset = log2Offset(view, ref);
  const larger = Math.max(offset, halfDiagonal);
  const smaller = Math.min(offset, halfDiagonal);
  const sum = smaller === -Infinity ? larger : larger + Math.log2(1 + 2 ** (smaller - larger));
  return sum + 1;
}

/** The largest |δc| in the view right now, as log2 (to check against a table's bound). */
export function viewReachLog2(view: FrameView, ref: Reference): number {
  return blaBoundLog2(view, ref) - 1;
}

/**
 * The uniforms for one frame. `maxIter` is clamped to the orbit when the reference is neither
 * periodic nor escaped, so a pixel never has to rebase at the end of an orbit that is still going.
 */
export function frameInputs(
  view: FrameView,
  ref: Reference,
  budget: number,
  blaLog2CMax: number,
  interior: Float32Array | null
): FrameInputs {
  const E = frameExponent(view.zoomLog2);
  const bits = Math.max(view.bits, ref.bits);
  const offset = toComplexExp(
    rescale(view.cx, view.bits, bits) - rescale(ref.cx, ref.bits, bits),
    rescale(view.cy, view.bits, bits) - rescale(ref.cy, ref.bits, bits),
    bits
  );
  const [d0x, d0y] = scaledParts(offset, E);
  return {
    d0x: Math.fround(d0x),
    d0y: Math.fround(d0y),
    dScale: Math.fround(2 ** (1 - view.zoomLog2 - E)),
    aspect: view.aspect,
    E,
    maxIter: ref.kind === "full" ? Math.min(budget, ref.length - 1) : budget,
    blaLog2CMax,
    interior,
    mini: minibrotFrame(ref)
  };
}

/** The reference minibrot's inverse size in the shader's form, or null without one. */
export function minibrotFrame(ref: Reference): MinibrotFrame | null {
  if (!ref.size) return null;
  const inv = cDiv(cfe(1, 0), ref.size);
  // Round the mantissa to float32 the way the shader will see it, keeping it in [1, 2).
  let re = Math.fround(inv.re);
  let im = Math.fround(inv.im);
  let exp = inv.e;
  if (Math.max(Math.abs(re), Math.abs(im)) >= 2) {
    re /= 2;
    im /= 2;
    exp += 1;
  }
  return { invRe: re, invIm: im, exp, circle: ref.shape === "circle" };
}
