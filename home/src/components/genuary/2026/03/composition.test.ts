import { describe, expect, test } from "bun:test";
import { recordingContext } from "@/components/genuary/port/recorder";
import { JANUARY_SEED, sketchFor } from "./composition";

/** Draws the build `time` seconds in, as the port runtime would, and returns what was drawn. */
function drawnAt(time: number, seed = JANUARY_SEED) {
  const { context, log } = recordingContext();
  const base = { context, width: 2048, height: 2048 } as Parameters<ReturnType<typeof sketchFor>>[0];
  const render = sketchFor(seed)(base) as (props: typeof base) => void;
  render({ ...base, time });
  return log;
}

describe("Day 03's build", () => {
  // Recorded from January's sketch: the cream, then each rectangle grown in so far, filled and outlined.
  test("1.5 s in, 1110 rectangles have begun to grow, the first the whole canvas", () => {
    const log = drawnAt(1.5);
    expect(log).toHaveLength(2221);
    expect(log[1]).toEqual({
      op: "fillRect",
      alpha: 0.8,
      blend: "source-over",
      style: "#0d2835",
      rect: [0, 0, 2048, 2048]
    });
    expect(log[2219]).toEqual({
      op: "fillRect",
      alpha: 0.8,
      blend: "source-over",
      style: "#e06010",
      rect: [520.127, 277.3347, 530.963, 298.6653]
    });
  });

  test("by 10 s all 9295 have grown in, and it holds there", () => {
    const log = drawnAt(10);
    expect(log).toHaveLength(18591);
    expect(log[18589]).toEqual({
      op: "fillRect",
      alpha: 0.8,
      blend: "source-over",
      style: "#061a24",
      rect: [1150.781, 1950.4762, 1170.2857, 1974.8571]
    });
    expect(drawnAt(30)).toEqual(log);
  });

  test("another seed cuts the canvas another way", () => {
    expect(drawnAt(10, 7)).not.toEqual(drawnAt(10));
  });
});
