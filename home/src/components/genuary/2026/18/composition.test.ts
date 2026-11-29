import { describe, expect, test } from "bun:test";
import { recordingContext } from "@/components/genuary/port/recorder";
import { generateSegments, sketch } from "./composition";

function drawnAt(time: number) {
  const { context, log } = recordingContext();
  const props = { context, width: 2048, height: 2048, time, playhead: time / 60 } as Parameters<
    ReturnType<typeof sketch>
  >[0];
  (sketch()(props) as (p: typeof props) => void)(props);
  return log;
}

describe("Day 18's route", () => {
  test("the island curve is 676 straight steps, every turn a right angle, closing where it began", () => {
    const segments = generateSegments(2048, 2048);
    expect(segments).toHaveLength(676);
    for (const s of segments) expect(Math.abs(s.x2 - s.x1) < 1e-9 || Math.abs(s.y2 - s.y1) < 1e-9).toBe(true);
    const last = segments[segments.length - 1];
    expect(Math.hypot(last.x2 - segments[0].x1, last.y2 - segments[0].y1)).toBeLessThan(1e-6);
  });

  // Recorded from January's sketch.
  test("20 s in, a third of the way round: the drawn steps, the growing one, and the light at its head", () => {
    const log = drawnAt(20);
    expect(log).toHaveLength(269);
    expect(log[1]).toEqual({
      op: "stroke",
      alpha: 1,
      blend: "source-over",
      style: "hsl(180, 75%, 55%)",
      width: 3,
      path: [
        ["M", 860.16, 1290.24],
        ["L", 972.16, 1290.24]
      ]
    });
    expect(log[266].path).toEqual([
      ["M", 748.16, 618.24],
      ["L", 748.16, 629.2204]
    ]);
    expect(log[268]).toEqual({
      op: "fill",
      alpha: 1,
      blend: "source-over",
      style: "#ffffff",
      path: [["A", 748.16, 629.2204, 5, 0, 6.2832, false]]
    });
  });

  test("by 85% of the minute the route is drawn, and holds", () => {
    expect(drawnAt(59)).toHaveLength(679);
    expect(drawnAt(55)).toEqual(drawnAt(59));
  });
});
