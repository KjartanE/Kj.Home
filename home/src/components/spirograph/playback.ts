import type { LoopMode } from "./types";

/**
 * How far through its animation the Spirograph is, from 0 to 1, after `elapsed` ms of play. A pass lasts `duration`
 * ms: it moves over the first `1 - hold` of that and rests at the end for the rest.
 * - once: one pass, then it rests at the end for good;
 * - loop: pass after pass, each from the beginning again;
 * - ping-pong: forward, then back to the beginning, resting at each end.
 */
export function playbackProgress(elapsed: number, duration: number, hold: number, loop: LoopMode): number {
  const pass = Math.floor(elapsed / duration);
  if (loop === "Once" && pass >= 1) return 1;
  const into = elapsed / duration - pass;
  const moving = Math.max(0.01, 1 - hold);
  const forward = into < moving ? into / moving : 1;
  return loop === "Ping-Pong" && pass % 2 === 1 ? 1 - forward : forward;
}

/** Whether a single pass has ended: from then on nothing moves until it is drawn again. */
export function playbackDone(elapsed: number, duration: number, loop: LoopMode): boolean {
  return loop === "Once" && elapsed >= duration;
}
