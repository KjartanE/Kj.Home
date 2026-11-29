import type { Port2DProps, PortSettings, PortSketch } from "@/components/genuary/port/PortCanvas";

/*
 * Genuary 2026, day 16, "Order and disorder": two sets of concentric white rings on black, their centres circling the
 * middle at different speeds and in opposite directions, inverting each other where they cross, so moiré patterns
 * grow and dissolve. Ported from the January sketch as written; its spacing, line and offset are Controls.
 */

export const LOOP = 24;
export const SETTINGS: PortSettings = { dimensions: [2048, 2048], animate: true, duration: LOOP, fps: 60 };

export interface Params {
  /** How far apart the rings are. */
  spacing: number;
  /** How wide each ring is drawn. */
  lineWidth: number;
  /** How far each set's centre is from the middle. */
  offset: number;
}

export const JANUARY: Params = { spacing: 32, lineWidth: 8, offset: 60 };

/** January's sketch, its rings as `params` set them, read afresh every frame. */
export function sketch(): PortSketch<Port2DProps<Params>> {
  return () =>
    ({ context, width, height, playhead, params }) => {
      const cx = width / 2;
      const cy = height / 2;
      context.fillStyle = "#000";
      context.fillRect(0, 0, width, height);
      const maxRadius = Math.sqrt(cx * cx + cy * cy) + params.spacing;
      const rotation = playhead * Math.PI * 2;
      context.strokeStyle = "#fff";
      context.lineWidth = params.lineWidth;
      context.globalCompositeOperation = "difference";
      // One set circles the middle once a loop; the other twice, the other way.
      for (const angle of [rotation, -rotation * 2]) {
        const ox = cx + Math.cos(angle) * params.offset;
        const oy = cy + Math.sin(angle) * params.offset;
        for (let r = params.spacing; r < maxRadius; r += params.spacing) {
          context.beginPath();
          context.arc(ox, oy, r, 0, Math.PI * 2);
          context.stroke();
        }
      }
      context.globalCompositeOperation = "source-over";
    };
}
