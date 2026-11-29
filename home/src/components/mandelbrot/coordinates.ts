import { formatDecimalDigits, scaledToFixed } from "./fixed";
import type { FixedView } from "./MandelbrotNavigation";

/**
 * Coordinates as the Rail shows them. A view is 2^(2 − zoomLog2) wide, so the point at (x, y) in
 * [-1, 1] view units (y up) is centre + (x, y / aspect)·2^(1 − zoomLog2).
 */

/** The complex point at (x, y) in [-1, 1] view units of `view` (y up), in the view's fixed point. */
export function pointAt(view: FixedView, aspect: number, x: number, y: number): [bigint, bigint] {
  const unitLog2 = 1 - view.zoomLog2;
  return [view.cx + scaledToFixed(x, unitLog2, view.bits), view.cy + scaledToFixed(y / aspect, unitLog2, view.bits)];
}

/** Digits after the point that tell apart points a tenth of a pixel apart, in a view `pixels` CSS pixels wide. */
export function coordinateDecimals(zoomLog2: number, pixels: number): number {
  const pixelLog10 = (2 - zoomLog2) * Math.log10(2) - Math.log10(Math.max(pixels, 1));
  return Math.max(1, Math.ceil(-pixelLog10)) + 1;
}

/** Fractions longer than this show their first and last digits either side of an ellipsis. */
const FULL_DECIMALS = 48;
const HEAD_DECIMALS = 24;
const TAIL_DECIMALS = 20;

/**
 * n / 2^bits for a Readout, rounded to `decimals` places. A space stands where a minus would go,
 * so x and y line up and the width never jumps as a value crosses zero. Past FULL_DECIMALS the
 * middle of the fraction is elided: the first digits say where, the last ones are those that move.
 */
export function formatCoordinate(n: bigint, bits: number, decimals: number): string {
  const text = formatDecimalDigits(n, bits, decimals);
  const negative = text.startsWith("-");
  const digits = negative ? text.slice(1) : text;
  const point = digits.indexOf(".");
  const shown =
    point >= 0 && decimals > FULL_DECIMALS
      ? `${digits.slice(0, point + 1 + HEAD_DECIMALS)}…${digits.slice(-TAIL_DECIMALS)}`
      : digits;
  return `${negative ? "-" : " "}${shown}`;
}

/** `1.15×`, `2.35e12×`, `4.00× out`, from the zoom's log2 (so 1e1000 formats as well as 10). */
export function formatZoom(zoomLog2: number): string {
  const decimal = Math.abs(zoomLog2) * Math.log10(2);
  let text: string;
  if (decimal < 4) {
    text = (10 ** decimal).toFixed(2);
  } else {
    let exponent = Math.floor(decimal);
    let mantissa = (10 ** (decimal - exponent)).toFixed(2);
    if (mantissa === "10.00") {
      mantissa = "1.00";
      exponent++;
    }
    text = `${mantissa}e${exponent}`;
  }
  return zoomLog2 >= 0 ? `${text}×` : `${text}× out`;
}

/** The zoom as a plain factor for other programs, `1.23456789012e15`; zoomLog2 is the exact one. */
export function zoomFactor(zoomLog2: number): string {
  const decimal = zoomLog2 * Math.log10(2);
  let exponent = Math.floor(decimal);
  let mantissa = (10 ** (decimal - exponent)).toFixed(11);
  if (Number(mantissa) >= 10) {
    mantissa = (1).toFixed(11);
    exponent++;
  }
  return `${mantissa}e${exponent}`;
}
