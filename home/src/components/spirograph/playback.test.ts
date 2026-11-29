import { describe, expect, test } from "bun:test";
import { playbackDone, playbackProgress } from "./playback";

// A 2 s pass that moves for its first 70% (1.4 s) and rests for the last 30%.
const DURATION = 2000;
const HOLD = 0.3;
const at = (seconds: number, loop: "Once" | "Loop" | "Ping-Pong") =>
  playbackProgress(seconds * 1000, DURATION, HOLD, loop);

describe("playbackProgress", () => {
  test("every mode moves through the first pass the same way, then rests at the end", () => {
    for (const loop of ["Once", "Loop", "Ping-Pong"] as const) {
      expect(at(0, loop)).toBe(0);
      expect(at(0.7, loop)).toBeCloseTo(0.5);
      expect(at(1.4, loop)).toBe(1);
      expect(at(1.9, loop)).toBe(1);
    }
  });

  test("once stays at the end for good", () => {
    expect(at(2, "Once")).toBe(1);
    expect(at(2.7, "Once")).toBe(1);
    expect(at(60, "Once")).toBe(1);
  });

  test("loop starts each pass from the beginning and rests on the finished end, never the start", () => {
    expect(at(2, "Loop")).toBe(0);
    expect(at(2.7, "Loop")).toBeCloseTo(0.5);
    expect(at(3.9, "Loop")).toBe(1);
  });

  test("ping-pong goes back to the beginning on every other pass and rests there", () => {
    expect(at(2, "Ping-Pong")).toBe(1);
    expect(at(2.7, "Ping-Pong")).toBeCloseTo(0.5);
    expect(at(3.4, "Ping-Pong")).toBe(0);
    expect(at(3.9, "Ping-Pong")).toBe(0);
    expect(at(4.7, "Ping-Pong")).toBeCloseTo(0.5);
  });

  test("with no rest at all, the pass moves for its whole length", () => {
    expect(playbackProgress(1000, DURATION, 0, "Loop")).toBeCloseTo(0.5);
  });
});

describe("playbackDone", () => {
  test("only a single pass ends", () => {
    expect(playbackDone(1999, DURATION, "Once")).toBe(false);
    expect(playbackDone(2000, DURATION, "Once")).toBe(true);
    expect(playbackDone(1e7, DURATION, "Loop")).toBe(false);
    expect(playbackDone(1e7, DURATION, "Ping-Pong")).toBe(false);
  });
});
