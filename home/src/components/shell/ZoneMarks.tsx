/**
 * Zone marks: the margin around the Stage frame, divided as on an A3 drawing sheet (ISO 5457) into 8 columns
 * numbered along the top and bottom and 6 rows lettered down the sides, with a heavier centring mark at the
 * middle of each side. They sit outside the frame, so they never cover a Sketch. Wide screens only: the narrow
 * margin is too small to letter.
 */

const COLUMNS = ["1", "2", "3", "4", "5", "6", "7", "8"];
const ROWS = ["A", "B", "C", "D", "E", "F"];

type Side = "top" | "right" | "bottom" | "left";

const SIDES: readonly Side[] = ["top", "right", "bottom", "left"];

/** Each side's strip of margin, placed just outside the frame. */
const PLACEMENT: Record<Side, string> = {
  top: "bottom-full left-0 h-6 w-full",
  bottom: "top-full left-0 h-6 w-full",
  left: "right-full top-0 h-full w-6",
  right: "left-full top-0 h-full w-6"
};

/** How far a mark reaches from the frame, as a share of the margin. */
const TICK = 0.25;
const CENTRING = 0.4;

export function ZoneMarks() {
  return (
    <div aria-hidden="true" className="pointer-events-none hidden text-label tracking-normal text-ink-soft wide:block">
      {SIDES.map((side) => (
        <MarginStrip key={side} side={side} />
      ))}
    </div>
  );
}

function MarginStrip({ side }: { side: Side }) {
  const across = side === "top" || side === "bottom";
  const labels = across ? COLUMNS : ROWS;
  const percent = (share: number) => `${share * 100}%`;
  // Distance out from the frame. The top and left strips have the frame on their far side.
  const out = (share: number) => percent(side === "top" || side === "left" ? 1 - share : share);
  // A mark at `along` (a share of the side's length), reaching `reach` of the way out from the frame.
  const mark = (along: number, reach: number) =>
    across
      ? { x1: percent(along), x2: percent(along), y1: out(0), y2: out(reach) }
      : { x1: out(0), x2: out(reach), y1: percent(along), y2: percent(along) };

  return (
    <svg className={`absolute overflow-visible ${PLACEMENT[side]}`}>
      <g className="stroke-ink" fill="none" shapeRendering="crispEdges">
        {labels.slice(1).map((label, index) => (
          <line key={label} {...mark((index + 1) / labels.length, TICK)} strokeWidth={1} />
        ))}
        <line {...mark(0.5, CENTRING)} strokeWidth={2} />
      </g>
      <g fill="currentColor" textAnchor="middle" dominantBaseline="central">
        {labels.map((label, index) => {
          const along = percent((index + 0.5) / labels.length);
          return (
            <text key={label} x={across ? along : "50%"} y={across ? "50%" : along}>
              {label}
            </text>
          );
        })}
      </g>
    </svg>
  );
}
