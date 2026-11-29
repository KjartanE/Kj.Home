/** The Paper's heavy rules are this far apart, from the page's corner (or a fullscreen Stage's centre). */
export const HEAVY_RULE = 24;

/**
 * Along one side of an element that starts `start` pixels from the page's edge and is `length` long, the pixel of
 * the heavy rule nearest its middle, where the Paper is ruled from the page's corner. In the frame on a wide
 * screen, that is the rule through the Stage's centre.
 */
export function heavyRuleNear(start: number, length: number): number {
  const middle = Math.floor(length / 2);
  const past = (((Math.round(start) + middle) % HEAVY_RULE) + HEAVY_RULE) % HEAVY_RULE;
  return past <= HEAVY_RULE / 2 ? middle - past : middle - past + HEAVY_RULE;
}
