import { strokesOf } from "./alphabets";
import type { Setting } from "./layout";

/** Where a setting goes: its origin at (x, y), each glyph unit `scale` CSS pixels. */
export interface Placement {
  x: number;
  y: number;
  scale: number;
}

/** How a page is inked: glyphs in ink, headings, numbers and key letters soft. */
export interface Inks {
  ink: string;
  soft: string;
}

/** A dot's radius, in glyph units. */
export const DOT_RADIUS = 0.45;

/** The pen's width at `scale`: thinner as the glyphs shrink, so their strokes stay apart. */
export function penWidth(scale: number): number {
  return Math.max(0.8, Math.min(1.6, 0.42 * scale));
}

/** The flat x, y pairs of every glyph stroke, placed on the page, with each ring and dot as a circle. */
export function settingStrokes(setting: Setting): {
  lines: Float64Array[];
  rings: { x: number; y: number; r: number }[];
  dots: { x: number; y: number }[];
} {
  const lines: Float64Array[] = [];
  const rings: { x: number; y: number; r: number }[] = [];
  const dots: { x: number; y: number }[] = [];
  for (const glyph of setting.glyphs) {
    const strokes = strokesOf(glyph.path);
    for (const line of strokes.lines) {
      const moved = new Float64Array(line.length);
      for (let i = 0; i < line.length; i += 2) {
        moved[i] = line[i] + glyph.x;
        moved[i + 1] = line[i + 1] + glyph.y;
      }
      lines.push(moved);
    }
    for (const ring of strokes.rings) rings.push({ x: ring.x + glyph.x, y: ring.y + glyph.y, r: ring.r });
    for (const dot of strokes.dots) dots.push({ x: dot.x + glyph.x, y: dot.y + glyph.y });
  }
  return { lines, rings, dots };
}

/** Draws `setting` placed `at`, on a context already scaled to CSS pixels. */
export function paintSetting(
  context: CanvasRenderingContext2D,
  setting: Setting,
  at: Placement,
  inks: Inks,
  fontFamily: string
): void {
  const { x, y, scale } = at;
  const { lines, rings, dots } = settingStrokes(setting);
  context.lineCap = "round";
  context.lineJoin = "round";
  context.lineWidth = penWidth(scale);
  context.strokeStyle = inks.ink;
  context.beginPath();
  for (const line of lines) {
    context.moveTo(x + line[0] * scale, y + line[1] * scale);
    for (let i = 2; i < line.length; i += 2) context.lineTo(x + line[i] * scale, y + line[i + 1] * scale);
  }
  for (const ring of rings) {
    context.moveTo(x + (ring.x + ring.r) * scale, y + ring.y * scale);
    context.arc(x + ring.x * scale, y + ring.y * scale, ring.r * scale, 0, Math.PI * 2);
  }
  context.stroke();

  const dot = (cx: number, cy: number, r: number) => {
    context.moveTo(x + cx * scale + r, y + cy * scale);
    context.arc(x + cx * scale, y + cy * scale, r, 0, Math.PI * 2);
  };
  context.fillStyle = inks.ink;
  context.beginPath();
  for (const d of dots) dot(d.x, d.y, Math.max(1.3, DOT_RADIUS * scale));
  context.fill();
  context.fillStyle = inks.soft;
  context.beginPath();
  for (const gap of setting.gaps) dot(gap.x, gap.y, Math.max(1.1, 0.35 * scale));
  context.fill();

  context.textBaseline = "middle";
  for (const letter of setting.lettering) {
    context.font = `${Math.max(10, letter.size * scale)}px ${fontFamily}`;
    context.textAlign = letter.align;
    context.fillText(letter.text, x + letter.x * scale, y + letter.y * scale);
  }
}
