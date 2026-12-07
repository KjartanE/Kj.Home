import { describe, expect, test } from "bun:test";
import { watchGestures, type Drag, type GestureHandlers, type Pinch, type Point, type Tap } from "./gestures";

type Listener = (event: object) => void;

/** Just enough of an element: listeners, a box at (100, 50), pointer capture. */
function fakeElement() {
  const listeners = new Map<string, Listener>();
  const captured = new Set<number>();
  const element = {
    addEventListener: (type: string, listener: Listener) => listeners.set(type, listener),
    removeEventListener: (type: string) => listeners.delete(type),
    getBoundingClientRect: () => ({ left: 100, top: 50, width: 400, height: 300 }),
    setPointerCapture: (id: number) => captured.add(id),
    hasPointerCapture: (id: number) => captured.has(id),
    releasePointerCapture: (id: number) => captured.delete(id)
  };
  let time = 0;
  /** A pointer event at (x, y) on the element, `ms` after the last one. */
  const fire = (type: string, id: number, x: number, y: number, more: Record<string, unknown> = {}) => {
    time += (more.ms as number | undefined) ?? 16;
    listeners.get(type)?.({
      pointerId: id,
      pointerType: "touch",
      button: 0,
      shiftKey: false,
      clientX: x + 100,
      clientY: y + 50,
      timeStamp: time,
      type,
      ...more
    });
  };
  return { element: element as unknown as HTMLElement, fire, listeners };
}

/** Everything the handlers were called with, in order. */
function record(only?: (keyof GestureHandlers)[]) {
  const calls: [string, unknown][] = [];
  const handler = (name: keyof GestureHandlers) => (value?: unknown, more?: unknown) =>
    calls.push([name, more === undefined ? value : [value, more]]);
  const names: (keyof GestureHandlers)[] = only ?? [
    "drag",
    "pinch",
    "tap",
    "doubleTap",
    "twoFingerTap",
    "start",
    "end"
  ];
  const handlers = Object.fromEntries(names.map((name) => [name, handler(name)])) as GestureHandlers;
  return { calls, handlers, kinds: () => calls.map(([name]) => name) };
}

describe("gestures", () => {
  test("a press that doesn't move is a tap where it lifted, and a drag doesn't tap", () => {
    const { element, fire } = fakeElement();
    const { calls, handlers, kinds } = record();
    watchGestures(element, handlers);
    fire("pointerdown", 1, 40, 60);
    fire("pointermove", 1, 45, 63);
    fire("pointerup", 1, 45, 63);
    expect(calls).toEqual([["tap", { x: 45, y: 63, pointerType: "touch", shiftKey: false }]]);

    fire("pointerdown", 2, 40, 60, { ms: 1000 });
    fire("pointermove", 2, 60, 60);
    fire("pointerup", 2, 60, 60);
    expect(kinds()).toEqual(["tap", "start", "drag", "end"]);
  });

  test("a drag starts once past the slop and loses none of the way there", () => {
    const { element, fire } = fakeElement();
    const drags: Drag[] = [];
    watchGestures(element, { drag: (drag) => drags.push(drag) });
    fire("pointerdown", 1, 10, 10, { pointerType: "mouse" });
    fire("pointermove", 1, 13, 10, { pointerType: "mouse" });
    expect(drags).toEqual([]);
    fire("pointermove", 1, 20, 14, { pointerType: "mouse" });
    fire("pointermove", 1, 25, 10, { pointerType: "mouse" });
    expect(drags.map(({ dx, dy }) => [dx, dy])).toEqual([
      [10, 4],
      [5, -4]
    ]);
    // Together they add up to the whole way from the press.
    expect(drags.reduce((sum, drag) => sum + drag.dx, 0)).toBe(15);
  });

  test("a mouse's other buttons are left alone", () => {
    const { element, fire } = fakeElement();
    const { calls, handlers } = record();
    watchGestures(element, handlers);
    fire("pointerdown", 1, 10, 10, { pointerType: "mouse", button: 2 });
    fire("pointermove", 1, 80, 10, { pointerType: "mouse", button: 2 });
    fire("pointerup", 1, 80, 10, { pointerType: "mouse", button: 2 });
    expect(calls).toEqual([]);
  });

  test("two quick taps in one place are a double tap; far apart or slow, two taps", () => {
    const { element, fire } = fakeElement();
    const { handlers, kinds } = record();
    watchGestures(element, handlers);
    const tapAt = (x: number, ms: number) => {
      fire("pointerdown", 1, x, 100, { ms });
      fire("pointerup", 1, x, 100, { ms: 60 });
    };
    tapAt(100, 1000);
    tapAt(110, 150);
    expect(kinds()).toEqual(["tap", "doubleTap"]);
    tapAt(100, 1000);
    tapAt(200, 150);
    tapAt(200, 600);
    expect(kinds().slice(2)).toEqual(["tap", "tap", "tap"]);
  });

  test("a pinch reports the spread's growth and the middle's move, starting from where the fingers landed", () => {
    const { element, fire } = fakeElement();
    const pinches: Pinch[] = [];
    const { handlers, kinds } = record(["start", "end", "tap", "twoFingerTap"]);
    watchGestures(element, { ...handlers, pinch: (pinch) => pinches.push(pinch) });
    fire("pointerdown", 1, 100, 100);
    fire("pointerdown", 2, 200, 100);
    // Within the slop: nothing yet.
    fire("pointermove", 2, 205, 100);
    expect(pinches).toEqual([]);
    fire("pointermove", 2, 300, 100);
    fire("pointermove", 1, 100, 140);
    expect(pinches[0].scale).toBeCloseTo(2, 9);
    expect(pinches[0].dx).toBeCloseTo(50, 9);
    expect(pinches[0].x).toBeCloseTo(200, 9);
    expect(pinches[1].dy).toBeCloseTo(20, 9);
    expect(pinches[1].scale).toBeCloseTo(Math.hypot(200, 40) / 200, 9);
    fire("pointerup", 1, 100, 140);
    fire("pointerup", 2, 300, 100);
    expect(kinds()).toEqual(["start", "end"]);
  });

  test("a twist reports how far the line between the fingers turned, clockwise as drawn", () => {
    const { element, fire } = fakeElement();
    const pinches: Pinch[] = [];
    watchGestures(element, { pinch: (pinch) => pinches.push(pinch) });
    fire("pointerdown", 1, 100, 100);
    fire("pointerdown", 2, 200, 100);
    // The second finger swings a twelfth of a turn clockwise about the first, then back past where it began.
    const around = (angle: number): [number, number] => [100 + 100 * Math.cos(angle), 100 + 100 * Math.sin(angle)];
    fire("pointermove", 2, ...around(Math.PI / 12));
    fire("pointermove", 2, ...around(Math.PI / 6));
    expect(pinches.reduce((sum, pinch) => sum + pinch.rotation, 0)).toBeCloseTo(Math.PI / 6, 9);
    expect(pinches.at(-1)!.scale).toBeCloseTo(1, 9);
    fire("pointermove", 2, ...around(-Math.PI / 4));
    expect(pinches.at(-1)!.rotation).toBeCloseTo(-Math.PI / 4 - Math.PI / 6, 9);
  });

  test("a twist through the line pointing left reads as the small turn it is", () => {
    const { element, fire } = fakeElement();
    const pinches: Pinch[] = [];
    watchGestures(element, { pinch: (pinch) => pinches.push(pinch) });
    fire("pointerdown", 1, 200, 100);
    fire("pointerdown", 2, 100, 100);
    const tenth = Math.PI / 18;
    fire("pointermove", 2, 200 - 100 * Math.cos(tenth), 100 - 100 * Math.sin(tenth));
    expect(pinches.at(-1)!.rotation).toBeCloseTo(tenth, 9);
  });

  test("two fingers landing and lifting together without moving are a two-finger tap, at their middle", () => {
    const { element, fire } = fakeElement();
    const { calls, handlers } = record();
    watchGestures(element, handlers);
    fire("pointerdown", 1, 100, 100);
    fire("pointerdown", 2, 200, 120, { ms: 40 });
    fire("pointermove", 2, 203, 121);
    fire("pointerup", 1, 100, 100, { ms: 80 });
    fire("pointerup", 2, 203, 121, { ms: 20 });
    expect(calls).toEqual([["twoFingerTap", { x: 151.5, y: 110.5 } satisfies Point]]);
  });

  test("the finger left after a pinch drags on from where it is, and never taps", () => {
    const { element, fire } = fakeElement();
    const drags: Drag[] = [];
    const taps: Tap[] = [];
    watchGestures(element, { drag: (drag) => drags.push(drag), tap: (tap) => taps.push(tap), pinch: () => {} });
    fire("pointerdown", 1, 100, 100);
    fire("pointerdown", 2, 200, 100);
    fire("pointermove", 2, 260, 100);
    fire("pointerup", 2, 260, 100);
    fire("pointermove", 1, 130, 100);
    fire("pointerup", 1, 130, 100);
    expect(drags.map(({ dx }) => dx)).toEqual([30]);
    expect(taps).toEqual([]);
  });

  test("with swipe, a finger steps each time it has travelled a step, and a short flick is one step", () => {
    const { element, fire } = fakeElement();
    const swipes: [number, number][] = [];
    const drags: Drag[] = [];
    watchGestures(
      element,
      { swipe: (dx, dy) => swipes.push([dx, dy]), drag: (drag) => drags.push(drag) },
      { swipeStep: () => 50 }
    );
    fire("pointerdown", 1, 100, 100);
    fire("pointermove", 1, 130, 100);
    expect(swipes).toEqual([]);
    fire("pointermove", 1, 160, 100);
    fire("pointermove", 1, 190, 110);
    fire("pointermove", 1, 215, 110);
    fire("pointerup", 1, 215, 110);
    expect(swipes).toEqual([
      [60, 0],
      [55, 10]
    ]);

    fire("pointerdown", 1, 100, 100, { ms: 500 });
    fire("pointermove", 1, 100, 85);
    fire("pointerup", 1, 100, 82);
    expect(swipes.at(-1)).toEqual([0, -18]);
    expect(drags).toEqual([]);

    // A mouse still drags.
    fire("pointerdown", 3, 100, 100, { pointerType: "mouse", ms: 500 });
    fire("pointermove", 3, 180, 100, { pointerType: "mouse" });
    fire("pointerup", 3, 180, 100, { pointerType: "mouse" });
    expect(swipes).toHaveLength(3);
    expect(drags.map(({ dx }) => dx)).toEqual([80]);
  });

  test("with swipe, the finger left after a pinch is spent until it lifts", () => {
    const { element, fire } = fakeElement();
    const swipes: [number, number][] = [];
    watchGestures(element, { swipe: (dx, dy) => swipes.push([dx, dy]), pinch: () => {} });
    fire("pointerdown", 1, 100, 100);
    fire("pointerdown", 2, 200, 100);
    fire("pointermove", 2, 260, 100);
    fire("pointerup", 2, 260, 100);
    fire("pointermove", 1, 200, 100);
    fire("pointerup", 1, 200, 100);
    expect(swipes).toEqual([]);
  });

  test("a cancelled press neither taps nor swipes, and a third finger is ignored", () => {
    const { element, fire } = fakeElement();
    const { calls, handlers } = record();
    watchGestures(element, { ...handlers, swipe: (dx, dy) => calls.push(["swipe", [dx, dy]]) });
    fire("pointerdown", 1, 100, 100);
    fire("pointercancel", 1, 100, 100);
    fire("pointerdown", 1, 100, 100, { ms: 1000 });
    fire("pointermove", 1, 120, 100);
    fire("pointercancel", 1, 120, 100);
    expect(calls).toEqual([]);

    fire("pointerdown", 1, 100, 100, { ms: 1000 });
    fire("pointerdown", 2, 200, 100);
    fire("pointerdown", 3, 300, 100);
    fire("pointermove", 3, 400, 100);
    expect(calls).toEqual([]);
  });

  test("stops reading gestures once disposed", () => {
    const { element, listeners } = fakeElement();
    const stop = watchGestures(element, {});
    expect(listeners.size).toBe(5);
    stop();
    expect(listeners.size).toBe(0);
  });
});

describe("gestures, flicks", () => {
  test("a flick whose only move past the slop is its lift still drags or swipes, not taps", () => {
    const { element, fire } = fakeElement();
    const { calls, handlers } = record(["tap", "drag", "end"]);
    watchGestures(element, handlers);
    fire("pointerdown", 1, 100, 100);
    fire("pointerup", 1, 160, 100);
    expect(calls.map(([name]) => name)).toEqual(["drag", "end"]);

    const swipes: [number, number][] = [];
    const second = fakeElement();
    watchGestures(second.element, { swipe: (dx, dy) => swipes.push([dx, dy]), tap: () => swipes.push([0, 0]) });
    second.fire("pointerdown", 1, 100, 100);
    second.fire("pointerup", 1, 100, 70);
    expect(swipes).toEqual([[0, -30]]);
  });
});
