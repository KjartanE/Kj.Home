/*
 * The Paper's ruling as the Sketches measure it. `globals.css` rules it in rem: a light square is half a rem, a heavy
 * square one and a half, a bold square seven and a half, and the site draws a rem at 120% of the browser's text size,
 * so they are usually 9.6, 28.8 and 144px, fractions of a pixel included. Off the page, as in tests, a rem is the
 * browser's usual 16px, which rules them 8, 24 and 120px.
 */

/** CSS pixels to a rem: the root's font size, which the Paper and the Chrome are measured in. */
export function remPixels(): number {
  if (typeof document === "undefined") return 16;
  return Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
}

/** How far apart the Paper's heavy rules are, in CSS pixels, from the page's corner (or a fullscreen Stage's centre). */
export function heavyRule(): number {
  return 1.5 * remPixels();
}

/** How far apart an open sheet's bold rules are, in CSS pixels, from the Stage's centre: every fifth heavy rule. */
export function boldRule(): number {
  return 5 * heavyRule();
}

/**
 * How many whole `square`s fit in `length`. Where the ruling is a fraction of a pixel, a length meant to be whole
 * squares can come out a hair short in floating point; it still counts as whole.
 */
export function wholeSquares(length: number, square: number): number {
  return Math.floor(length / square + 1e-6);
}

/**
 * Along one side of an element that starts `start` pixels from the page's edge and is `length` long, how far from its
 * start the heavy rule nearest its middle is, where the Paper is ruled every `heavy` pixels from the page's corner: the
 * rule whose 1px line is centred nearest the middle, the nearer the start when two are as near. In the frame on a wide
 * screen, that is the rule through the Stage's centre. A fraction of a pixel wherever the ruling or the box is.
 */
export function heavyRuleNear(start: number, length: number, heavy = heavyRule()): number {
  const rule = Math.ceil((start + length / 2 - 0.5) / heavy - 0.5) * heavy;
  return rule - start;
}
