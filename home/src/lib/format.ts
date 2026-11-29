/*
 * Numbers as the Rail prints them: a real minus sign (−, which IBM Plex Mono's latin subset has) and no
 * trailing zeros, so `−5`, `0.5`, `15°`. Fields read them back with `readNumber`.
 */

const MINUS = "−";

/** `value` to at most `digits` decimals, without trailing zeros, with a real minus sign. */
export function formatNumber(value: number, digits = 0): string {
  const rounded = Number(value.toFixed(digits));
  // -0 prints as 0.
  if (rounded === 0) return "0";
  return rounded < 0 ? `${MINUS}${-rounded}` : String(rounded);
}

/** Radians as whole degrees: `−45°`. */
export function formatDegrees(radians: number): string {
  return `${formatNumber((radians * 180) / Math.PI)}°`;
}

export function toDegrees(radians: number): number {
  return (radians * 180) / Math.PI;
}

export function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/**
 * The number in what someone typed, or null: accepts any minus or dash, a comma for the decimal point, and a unit
 * after it (`45°`, `20s`, `3 mm`, `12%`), which is ignored.
 */
export function readNumber(text: string): number | null {
  const cleaned = text
    .trim()
    .replace(/[−‒–—﹣－]/g, "-")
    .replace(",", ".")
    .replace(/^\+/, "");
  const match = /^(-?(?:\d+\.?\d*|\.\d+))\s*[a-z°%]*$/i.exec(cleaned);
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : null;
}
