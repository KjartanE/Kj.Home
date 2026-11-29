"use client";

import { useSketchPaused } from "@/components/shell/contract";

/*
 * Genuary 2026, day 28, "No libraries, no canvas, only HTML elements": an ocean of forty by twenty cells, each a div
 * that swells and brightens on a three-second CSS keyframe, each a little later than the cell before it across and
 * down, so a wave rolls through them. Ported from the January page as written: still only elements and CSS. Its pixel
 * sizes are scaled to the plate by the 1904 CSS pixels its page was wide when recorded, and its wave is paused with
 * the rest of the Rail's play.
 */

const COLS = 40;
const ROWS = 20;

const CSS = `
.day28-ocean {
  position: absolute;
  inset: 0;
  background: #0a1628;
  container-type: size;
  display: flex;
  align-items: center;
  justify-content: center;
}
.day28-grid {
  --px: calc(100cqw / 1904);
  width: min(calc(1896 * var(--px)), 100%);
  height: 100%;
  display: grid;
  grid-template-columns: repeat(${COLS}, 1fr);
  grid-template-rows: repeat(${ROWS}, 1fr);
  gap: calc(2 * var(--px));
  padding: calc(8 * var(--px));
  box-sizing: border-box;
}
.day28-cell {
  background: #0d2137;
  border-radius: calc(2 * var(--px));
  transform-origin: center bottom;
  animation: day28-wave 3s ease-in-out infinite;
  animation-delay: calc((var(--col) * 0.04 + var(--row) * 0.02) * 1s);
}
.day28-ocean[data-paused] .day28-cell {
  animation-play-state: paused;
}
@keyframes day28-wave {
  0%, 100% {
    background: #0d2137;
    transform: scaleY(0.85);
    box-shadow: 0 0 0 transparent;
  }
  25% {
    background: #1a3a52;
    transform: scaleY(0.95);
    box-shadow: 0 calc(-2 * var(--px)) calc(8 * var(--px)) rgba(74, 144, 164, 0.2);
  }
  50% {
    background: #2d5a73;
    transform: scaleY(1.15);
    box-shadow: 0 calc(-4 * var(--px)) calc(12 * var(--px)) rgba(126, 184, 196, 0.4);
  }
  75% {
    background: #1a3a52;
    transform: scaleY(0.95);
    box-shadow: 0 calc(-2 * var(--px)) calc(8 * var(--px)) rgba(74, 144, 164, 0.2);
  }
}
`;

const CELLS = Array.from({ length: ROWS * COLS }, (_, i) => ({ col: i % COLS, row: Math.floor(i / COLS) }));

/** Genuary 2026, day 28, live: a wave rolling through a grid of HTML elements, moved by CSS alone. */
export default function Day28() {
  const paused = useSketchPaused();
  return (
    <div
      className="day28-ocean"
      // January's own HTML and CSS: the site's no-motion, square chrome rule leaves it be.
      data-port=""
      data-paused={paused ? "" : undefined}
      role="img"
      aria-label="An ocean of small navy tiles, a wave of brighter, taller tiles rolling through them">
      <style>{CSS}</style>
      <div className="day28-grid" aria-hidden="true">
        {CELLS.map(({ col, row }) => (
          <div
            key={`${col},${row}`}
            className="day28-cell"
            style={{ "--col": col, "--row": row } as React.CSSProperties}
          />
        ))}
      </div>
    </div>
  );
}
