/**
 * A Sketch colour as `#rrggbb`: `ff6b6b`, `#FF6B6B` and `#f6b` all read as hex (the last as `#ff66bb`);
 * anything else, including a non-string, is null.
 */
export function toHexColor(text: unknown): string | null {
  if (typeof text !== "string") return null;
  let hex = text.trim().toLowerCase();
  if (!hex.startsWith("#")) hex = `#${hex}`;
  if (/^#[0-9a-f]{3}$/.test(hex)) hex = `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`;
  return /^#[0-9a-f]{6}$/.test(hex) ? hex : null;
}
