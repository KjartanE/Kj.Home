/**
 * Presses on a Sketch's canvas read one way for a mouse, a pen and fingers: a press that moves is a drag, two fingers
 * pinch (and twist), a press that doesn't move is a tap, two quick taps in one place a double tap, and two fingers
 * that land and lift together without moving a two-finger tap. Given `swipe`, a finger's drag steers instead: it
 * swipes a step each time it has travelled far enough, so a piece can be rolled or a snake turned without aiming at it.
 *
 * Positions are CSS pixels from the element's top left. Only the primary button presses: a mouse's other buttons, and
 * a third finger, are left alone. Nothing here calls preventDefault, so a press still focuses the Stage for its keys;
 * the element's `touch-action: none` keeps the browser from scrolling or zooming the page under a gesture.
 */

export interface Point {
  x: number;
  y: number;
}

/** One pointer dragging: moved by (dx, dy) since the last call, now at (x, y). */
export interface Drag extends Point {
  dx: number;
  dy: number;
  pointerType: string;
  shiftKey: boolean;
}

/**
 * Two fingers: since the last call their middle moved by (dx, dy), their spread grew `scale` times, and the line
 * between them turned by `rotation` radians, clockwise as drawn (y runs down); now at (x, y).
 */
export interface Pinch extends Point {
  dx: number;
  dy: number;
  scale: number;
  rotation: number;
}

export interface Tap extends Point {
  pointerType: string;
  shiftKey: boolean;
}

export interface GestureHandlers {
  drag?: (drag: Drag) => void;
  pinch?: (pinch: Pinch) => void;
  /**
   * Given, a finger's drag (not a mouse's or a pen's) is a swipe: called with its travel each time that reaches
   * `swipeStep` pixels, or once as it lifts if it went past a tap's reach but never that far.
   */
  swipe?: (dx: number, dy: number) => void;
  tap?: (tap: Tap) => void;
  /** Given, the second of two quick taps in one place calls this instead of `tap`. */
  doubleTap?: (tap: Tap) => void;
  twoFingerTap?: (at: Point) => void;
  /** A drag, pinch or swipe has begun to move something: e.g. to show a grabbing cursor. */
  start?: () => void;
  /** The last pointer of a gesture that moved something has lifted. */
  end?: () => void;
}

export interface GestureOptions {
  /** Pixels of travel per swipe step, read as each step is measured, so it can follow the zoom. */
  swipeStep?: () => number;
}

/** How far a press may wander and still be a tap: a finger further than a mouse. */
export const SLOP_PX = { touch: 10, other: 4 } as const;
/** A second tap this soon after the first, and this near it, is a double tap. */
const DOUBLE_TAP_MS = 350;
const DOUBLE_TAP_PX = 32;
/** Two fingers landing this close together and both lifted this soon after the first landed, unmoved, are a tap. */
const TWO_FINGER_LAND_MS = 250;
const TWO_FINGER_TAP_MS = 500;
const SWIPE_STEP_PX = 40;

interface Press extends Point {
  id: number;
  type: string;
  startX: number;
  startY: number;
  at: number;
  shift: boolean;
}

type Phase =
  /** One pointer down that hasn't gone past the slop: a tap so far. */
  | { kind: "tap" }
  | { kind: "drag"; last: Point }
  | { kind: "swipe"; anchor: Point; stepped: boolean }
  | {
      kind: "pinch";
      /** Where each finger was when the second landed: a pinch begins once either has moved past the slop from here. */
      from: Map<number, Point>;
      live: boolean;
      /** Still a two-finger tap, if both lift in time. */
      tap: boolean;
      at: number;
      last: { mid: Point; spread: number; angle: number };
    }
  /** The finger left after a pinch, where fingers swipe: ignored until it lifts. */
  | { kind: "spent" };

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const middle = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
/** Which way the line from `a` to `b` points, clockwise as drawn from the right. */
const bearing = (a: Point, b: Point) => Math.atan2(b.y - a.y, b.x - a.x);
/** An angle brought within half a turn either way. */
const withinHalfTurn = (angle: number) => angle - 2 * Math.PI * Math.round(angle / (2 * Math.PI));
const slopOf = (type: string) => (type === "touch" ? SLOP_PX.touch : SLOP_PX.other);

/** Reads gestures on `element` until the returned function is called. */
export function watchGestures(
  element: HTMLElement,
  handlers: GestureHandlers,
  options: GestureOptions = {}
): () => void {
  const presses = new Map<number, Press>();
  let phase: Phase = { kind: "tap" };
  /** Whether this gesture has moved anything, so its end is worth telling. */
  let moved = false;
  let lastTap: (Tap & { at: number }) | null = null;

  const local = (event: PointerEvent): Point => {
    const rect = element.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const begin = () => {
    if (!moved) handlers.start?.();
    moved = true;
  };

  const pair = (): [Press, Press] => {
    const [a, b] = [...presses.values()];
    return [a, b];
  };

  const swipesFor = (press: Press) => handlers.swipe !== undefined && press.type === "touch";

  const onDown = (event: PointerEvent) => {
    if (event.button !== 0 || presses.size >= 2) return;
    try {
      element.setPointerCapture(event.pointerId);
    } catch {
      // A pointer that has already gone (a synthetic event, or one lifted at once) can't be captured.
    }
    const at = local(event);
    const press: Press = {
      id: event.pointerId,
      type: event.pointerType,
      ...at,
      startX: at.x,
      startY: at.y,
      at: event.timeStamp,
      shift: event.shiftKey
    };
    if (presses.size === 0) {
      presses.set(press.id, press);
      phase = { kind: "tap" };
      moved = false;
      return;
    }
    // A second pointer makes it a pinch, whatever the first was doing.
    const [first] = presses.values();
    presses.set(press.id, press);
    const tap =
      phase.kind === "tap" &&
      first.type === "touch" &&
      press.type === "touch" &&
      event.timeStamp - first.at <= TWO_FINGER_LAND_MS;
    phase = {
      kind: "pinch",
      from: new Map([
        [first.id, { x: first.x, y: first.y }],
        [press.id, { x: press.x, y: press.y }]
      ]),
      live: false,
      tap,
      at: first.at,
      last: { mid: middle(first, press), spread: distance(first, press), angle: bearing(first, press) }
    };
  };

  /** Takes in where `press` has moved to: past the slop it drags, swipes or pinches. */
  const follow = (press: Press) => {
    if (phase.kind === "tap") {
      if (Math.hypot(press.x - press.startX, press.y - press.startY) <= slopOf(press.type)) return;
      // Past the slop: the drag starts from the press, so nothing of the way here is lost.
      phase = swipesFor(press)
        ? { kind: "swipe", anchor: { x: press.startX, y: press.startY }, stepped: false }
        : { kind: "drag", last: { x: press.startX, y: press.startY } };
    }

    switch (phase.kind) {
      case "drag": {
        const { last } = phase;
        if (press.x === last.x && press.y === last.y) return;
        phase.last = { x: press.x, y: press.y };
        if (!handlers.drag) return;
        begin();
        handlers.drag({
          dx: press.x - last.x,
          dy: press.y - last.y,
          x: press.x,
          y: press.y,
          pointerType: press.type,
          shiftKey: press.shift
        });
        return;
      }
      case "swipe": {
        const dx = press.x - phase.anchor.x;
        const dy = press.y - phase.anchor.y;
        if (Math.hypot(dx, dy) < (options.swipeStep?.() ?? SWIPE_STEP_PX)) return;
        phase.anchor = { x: press.x, y: press.y };
        phase.stepped = true;
        begin();
        handlers.swipe?.(dx, dy);
        return;
      }
      case "pinch": {
        if (presses.size < 2) return;
        if (!phase.live) {
          const from = phase.from;
          const wandered = [...presses.values()].some((each) => {
            const start = from.get(each.id);
            return start !== undefined && distance(each, start) > slopOf(each.type);
          });
          if (!wandered) return;
          phase.live = true;
          phase.tap = false;
        }
        const [a, b] = pair();
        const mid = middle(a, b);
        const spread = distance(a, b);
        const angle = bearing(a, b);
        const { last } = phase;
        if (mid.x === last.mid.x && mid.y === last.mid.y && spread === last.spread && angle === last.angle) return;
        phase.last = { mid, spread, angle };
        if (!handlers.pinch) return;
        begin();
        const apart = last.spread > 0 && spread > 0;
        handlers.pinch({
          dx: mid.x - last.mid.x,
          dy: mid.y - last.mid.y,
          scale: apart ? spread / last.spread : 1,
          rotation: apart ? withinHalfTurn(angle - last.angle) : 0,
          x: mid.x,
          y: mid.y
        });
        return;
      }
      default:
        return;
    }
  };

  const onMove = (event: PointerEvent) => {
    const press = presses.get(event.pointerId);
    if (!press) return;
    Object.assign(press, local(event));
    press.shift = event.shiftKey;
    follow(press);
  };

  const tapped = (press: Press, time: number) => {
    const tap: Tap = { x: press.x, y: press.y, pointerType: press.type, shiftKey: press.shift };
    const double =
      handlers.doubleTap &&
      lastTap &&
      lastTap.pointerType === tap.pointerType &&
      time - lastTap.at <= DOUBLE_TAP_MS &&
      distance(lastTap, tap) <= DOUBLE_TAP_PX;
    if (double) {
      lastTap = null;
      handlers.doubleTap?.(tap);
    } else {
      lastTap = { ...tap, at: time };
      handlers.tap?.(tap);
    }
  };

  const onUp = (event: PointerEvent) => {
    const press = presses.get(event.pointerId);
    if (!press) return;
    const lifted = event.type === "pointerup";
    // Only a lift says where the pointer finally was (a cancel's position can't be trusted), and a quick flick may
    // have had no move past the slop before it.
    if (lifted) {
      Object.assign(press, local(event));
      follow(press);
    }
    const together = presses.size === 2 ? middle(...pair()) : null;
    presses.delete(press.id);
    if (event.type !== "lostpointercapture" && element.hasPointerCapture?.(press.id)) {
      element.releasePointerCapture(press.id);
    }

    switch (phase.kind) {
      case "tap":
        if (lifted) tapped(press, event.timeStamp);
        break;
      case "swipe": {
        const dx = press.x - press.startX;
        const dy = press.y - press.startY;
        // A flick too short for a step is still one.
        if (!phase.stepped && lifted) {
          begin();
          handlers.swipe?.(dx, dy);
        }
        break;
      }
      case "pinch": {
        const [left] = presses.values();
        if (phase.tap && lifted && together && event.timeStamp - phase.at <= TWO_FINGER_TAP_MS) {
          handlers.twoFingerTap?.(together);
          phase = { kind: "spent" };
        } else if (left && !swipesFor(left)) {
          // The finger left carries on dragging from where it is.
          phase = { kind: "drag", last: { x: left.x, y: left.y } };
        } else {
          phase = { kind: "spent" };
        }
        break;
      }
      default:
        break;
    }

    if (presses.size === 0) {
      if (moved) handlers.end?.();
      moved = false;
      phase = { kind: "tap" };
    }
  };

  element.addEventListener("pointerdown", onDown);
  element.addEventListener("pointermove", onMove);
  element.addEventListener("pointerup", onUp);
  element.addEventListener("pointercancel", onUp);
  element.addEventListener("lostpointercapture", onUp);
  return () => {
    element.removeEventListener("pointerdown", onDown);
    element.removeEventListener("pointermove", onMove);
    element.removeEventListener("pointerup", onUp);
    element.removeEventListener("pointercancel", onUp);
    element.removeEventListener("lostpointercapture", onUp);
  };
}
