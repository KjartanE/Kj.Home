import { describe, expect, test } from "bun:test";
import { advance, frameMoment, framesToRecord, momentAt } from "./clock";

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

describe("a recording, as canvas-sketch's export made one", () => {
  test("takes a loop's frames, all of a sketch that doesn't loop, or runs until it's stopped", () => {
    expect(framesToRecord({ duration: 30, fps: 30 })).toBe(900);
    expect(framesToRecord({ duration: 10, fps: 60, loop: false })).toBe(600);
    expect(framesToRecord({ duration: 2.5 })).toBe(60);
    expect(framesToRecord({ fps: 60 })).toBe(Infinity);
  });

  test("steps from the start a frame at a time, each frame its own number", () => {
    expect(frameMoment(0, { duration: 30, fps: 30 })).toEqual({ time: 0, playhead: 0, frame: 0, deltaTime: 0 });
    expect(frameMoment(450, { duration: 30, fps: 30 })).toEqual({
      time: 15,
      playhead: 0.5,
      frame: 450,
      deltaTime: 1 / 30
    });
    expect(frameMoment(899, { duration: 30, fps: 30 }).playhead).toBeLessThan(1);
    expect(frameMoment(120, { fps: 60 })).toEqual({ time: 2, playhead: 0, frame: 120, deltaTime: 1 / 60 });
  });
});
