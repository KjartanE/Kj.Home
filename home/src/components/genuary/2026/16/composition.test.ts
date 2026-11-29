import { describe, expect, test } from "bun:test";
import { recordingContext } from "@/components/genuary/port/recorder";
import { JANUARY, sketch, type Params } from "./composition";

function drawnAt(time: number, params: Params = JANUARY) {
  const { context, log } = recordingContext();
  const props = { context, width: 2048, height: 2048, time, playhead: time / 24, params } as Parameters<
    ReturnType<typeof sketch>
  >[0];
  (sketch()(props) as (p: typeof props) => void)(props);
  return log;
}

describe("Day 16's moiré", () => {
  // Recorded from January's sketch 13.5 s into its 24 s loop.
  test("two sets of white rings on black, inverting each other where they cross", () => {
    const log = drawnAt(13.5);
    expect(log).toHaveLength(93);
    expect(log[0]).toEqual({ op: "fillRect", alpha: 1, blend: "source-over", style: "#000", rect: [0, 0, 2048, 2048] });
    expect(log[1]).toEqual({
      op: "stroke",
      alpha: 1,
      blend: "difference",
      style: "#fff",
      width: 8,
      path: [["A", 968.5672, 1001.039, 32, 0, 6.2832, false]]
    });
    expect(log[92]).toEqual({
      op: "stroke",
      alpha: 1,
      blend: "difference",
      style: "#fff",
      width: 8,
      path: [["A", 1066.4264, 981.5736, 1472, 0, 6.2832, false]]
    });
  });

  test("closer rings, more of them", () => {
    expect(drawnAt(13.5, { ...JANUARY, spacing: 16 }).length).toBeGreaterThan(drawnAt(13.5).length * 1.9);
  });
});
