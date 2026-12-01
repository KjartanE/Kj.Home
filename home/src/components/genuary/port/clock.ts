/**
 * A port's clock, kept as canvas-sketch kept its January sketch's: seconds of play, the share of a loop played, and a
 * frame count, from the sketch's own `duration`, `fps` and `loop` settings.
 */
export interface ClockSettings {
  /** Seconds a loop lasts; without one, time runs on. */
  duration?: number;
  /** Frames a second, for the frame count: canvas-sketch's default is 24. */
  fps?: number;
  /** Whether time wraps at the end of `duration` (canvas-sketch's default) or stops there. */
  loop?: boolean;
}

/** One moment of the clock, as canvas-sketch handed it to a sketch's render. */
export interface Moment {
  /** Seconds of play. */
  time: number;
  /** The share of the loop played, 0 to 1; 0 without a duration. */
  playhead: number;
  frame: number;
  /** Seconds since the moment before. */
  deltaTime: number;
}

export const DEFAULT_FPS = 24;

/** The moment at `time` seconds of play. */
export function momentAt(time: number, settings: ClockSettings, deltaTime = 0): Moment {
  const fps = settings.fps ?? DEFAULT_FPS;
  const duration = settings.duration;
  if (duration === undefined || !Number.isFinite(duration)) {
    return { time, playhead: 0, frame: Math.floor(fps * time), deltaTime };
  }
  const playhead = time / duration;
  const totalFrames = Math.floor(fps * duration);
  const frame = totalFrames > 1 ? Math.floor(playhead * (totalFrames - 1)) : Math.floor(fps * time);
  return { time, playhead, frame, deltaTime };
}

/** `deltaTime` seconds of play after `time`: past the end of a loop it wraps, or holds there for a sketch that doesn't loop. */
export function advance(
  time: number,
  deltaTime: number,
  settings: ClockSettings
): { moment: Moment; finished: boolean } {
  let next = time + deltaTime;
  const duration = settings.duration;
  let finished = false;
  if (duration !== undefined && Number.isFinite(duration) && next >= duration) {
    if (settings.loop === false) {
      next = duration;
      finished = true;
    } else {
      next %= duration;
    }
  }
  return { moment: momentAt(next, settings, deltaTime), finished };
}

/**
 * How many frames a recording of the sketch takes, as canvas-sketch's export counted them: its whole duration at its
 * frame rate (one loop, or all of a sketch that doesn't loop), or without a duration, as many as are recorded before
 * it is stopped.
 */
export function framesToRecord(settings: ClockSettings): number {
  const duration = settings.duration;
  if (duration === undefined || !Number.isFinite(duration)) return Infinity;
  return Math.floor((settings.fps ?? DEFAULT_FPS) * duration);
}

/**
 * The moment of a recording's frame `frame`, as canvas-sketch's export stepped it: from the start, frame by frame at
 * the sketch's frame rate, whatever the time it takes to draw. Every frame after the first moves the clock on a frame.
 */
export function frameMoment(frame: number, settings: ClockSettings): Moment {
  const fps = settings.fps ?? DEFAULT_FPS;
  const time = frame / fps;
  const duration = settings.duration;
  const playhead = duration !== undefined && Number.isFinite(duration) ? time / duration : 0;
  return { time, playhead, frame, deltaTime: frame === 0 ? 0 : 1 / fps };
}
