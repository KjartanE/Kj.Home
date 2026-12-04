import { roman, type CellPlace, type StaveDrawing } from "./stave";

/** The Stage as a stave is fitted to it, in CSS pixels: its size, and the heavy crossing it is centred on. */
export interface StageFrame {
  width: number;
  height: number;
  pinX: number;
  pinY: number;
}

/** Where a drawing goes: its point (0, 0) at (x, y), each stave unit `scale` CSS pixels. */
export interface Placement {
  x: number;
  y: number;
  scale: number;
}

/** The most a stave unit is drawn at: about a 860-pixel stave, where its details are already far apart. */
const MOST_SCALE = 3.6;

/**
 * Where `drawing` goes on the Stage, as large as fits inside `margin`: a stave with its centre on the pin, a page with
 * the middle of its box there.
 */
export function placeOnStage(drawing: StaveDrawing, frame: StageFrame, margin: number, page: boolean): Placement {
  const { box } = drawing;
  if (page) {
    const scale = Math.min(
      MOST_SCALE,
      Math.max(frame.width - margin * 2, 1) / Math.max(box.maxX - box.minX, 1e-9),
      Math.max(frame.height - margin * 2, 1) / Math.max(box.maxY - box.minY, 1e-9)
    );
    // The page's middle on the pin, unless that would push it off the Stage.
    const width = (box.maxX - box.minX) * scale,
      height = (box.maxY - box.minY) * scale;
    const left = Math.min(Math.max(frame.pinX - width / 2, margin), frame.width - margin - width);
    const top = Math.min(Math.max(frame.pinY - height / 2, margin), frame.height - margin - height);
    return { x: left - box.minX * scale, y: top - box.minY * scale, scale };
  }
  const room = (space: number, extent: number) => (extent > 1e-9 ? Math.max(space, 0) / extent : Infinity);
  const scale = Math.min(
    MOST_SCALE,
    room(frame.pinX - margin, -box.minX),
    room(frame.width - margin - frame.pinX, box.maxX),
    room(frame.pinY - margin, -box.minY),
    room(frame.height - margin - frame.pinY, box.maxY)
  );
  return { x: frame.pinX, y: frame.pinY, scale: Math.max(scale, 1e-3) };
}

/** The pen's width at `scale`: thinner as a stave shrinks, so its small parts stay apart. */
export function penWidth(scale: number): number {
  return Math.max(0.6, Math.min(1.5, 1.2 * scale));
}

/** How a stave is inked. */
export interface Inks {
  ink: string;
  /** The page's numbers. */
  soft: string;
}

/**
 * Draws `drawing` placed `at`, in CSS pixels on a context already scaled to them: its lines and rings in ink, and on a
 * page each cell's number in its corner, in Plex Mono.
 */
export function paintStave(
  context: CanvasRenderingContext2D,
  drawing: StaveDrawing,
  at: Placement,
  inks: Inks,
  fontFamily: string,
  cells: readonly CellPlace[] = []
): void {
  const { x, y, scale } = at;
  context.lineCap = "round";
  context.lineJoin = "round";
  context.lineWidth = penWidth(scale);
  context.strokeStyle = inks.ink;
  context.beginPath();
  for (const line of drawing.lines) {
    context.moveTo(x + line[0] * scale, y + line[1] * scale);
    for (let i = 2; i < line.length; i += 2) context.lineTo(x + line[i] * scale, y + line[i + 1] * scale);
  }
  for (const ring of drawing.rings) {
    context.moveTo(x + (ring.x + ring.r) * scale, y + ring.y * scale);
    context.arc(x + ring.x * scale, y + ring.y * scale, ring.r * scale, 0, Math.PI * 2);
  }
  context.stroke();

  if (cells.length === 0) return;
  context.font = `${Math.max(11, Math.min(14, 12 * scale * 0.9))}px ${fontFamily}`;
  context.textAlign = "left";
  context.textBaseline = "top";
  context.fillStyle = inks.soft;
  for (const cell of cells)
    context.fillText(`No. ${roman(cell.number)}`, x + (cell.x + 10) * scale, y + (cell.y + 9) * scale);
}
