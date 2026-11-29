import { describe, expect, test } from "bun:test";
import { advance, momentAt } from "./clock";

describe("a port's clock, as canvas-sketch kept it", () => {
  test("with a duration, the playhead is the share of the loop, and frames count across the loop's frames", () => {
    // 10 s at 60 fps is 600 frames: halfway is frame floor(0.5 × 599).
    expect(momentAt(5, { duration: 10, fps: 60 })).toEqual({ time: 5, playhead: 0.5, frame: 299, deltaTime: 0 });
  });

  test("without one, time runs on: no playhead, and frames counted at the frame rate (24 unless given)", () => {
    expect(momentAt(2.5, {})).toEqual({ time: 2.5, playhead: 0, frame: 60, deltaTime: 0 });
    expect(momentAt(2.5, { fps: 30 }).frame).toBe(75);
  });

  test("a loop wraps at its end", () => {
    const { moment, finished } = advance(9.5, 1, { duration: 10, fps: 60 });
    expect(moment.time).toBeCloseTo(0.5, 9);
    expect(moment.deltaTime).toBe(1);
    expect(finished).toBe(false);
  });

  test("a sketch that doesn't loop stops at its end", () => {
    const { moment, finished } = advance(9.5, 1, { duration: 10, fps: 60, loop: false });
    expect(moment.time).toBe(10);
    expect(moment.playhead).toBe(1);
    expect(finished).toBe(true);
  });
});
