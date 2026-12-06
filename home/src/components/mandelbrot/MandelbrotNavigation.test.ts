import { beforeAll, describe, expect, test } from "bun:test";
import { formatDecimal, parseDecimal, rescale, scaledToFixed, toNumber } from "./fixed";
import { HOME, MandelbrotNavigation, usable } from "./MandelbrotNavigation";

type Listener = (event: object) => void;

/** Just enough of a canvas for the navigation: listeners, a 1000×500 box, pointer capture. */
function fakeCanvas() {
  const listeners = new Map<string, Listener>();
  const canvas = {
    style: {} as Record<string, string>,
    clientWidth: 1000,
    addEventListener: (type: string, listener: Listener) => listeners.set(type, listener),
    removeEventListener: (type: string) => listeners.delete(type),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1000, height: 500 }),
    setPointerCapture: () => {},
    hasPointerCapture: () => false
  };
  const fire = (type: string, event: object) => listeners.get(type)?.({ preventDefault: () => {}, type, ...event });
  return { canvas: canvas as unknown as HTMLCanvasElement, fire };
}

beforeAll(() => {
  // The glide is driven by animation frames; these tests only read where it is heading.
  globalThis.requestAnimationFrame ??= (() => 0) as typeof requestAnimationFrame;
  globalThis.cancelAnimationFrame ??= (() => {}) as typeof cancelAnimationFrame;
});

function navigationAt(centerX: string, centerY: string, zoomLog2: number) {
  const { canvas, fire } = fakeCanvas();
  const navigation = new MandelbrotNavigation(canvas);
  navigation.init();
  navigation.setAspect(2);
  navigation.setView({ centerX, centerY, zoomLog2 });
  return { navigation, fire };
}

/** The complex point at view coordinates (x, y) in [-1, 1] of the view the navigation is heading for. */
function pointAt(navigation: MandelbrotNavigation, x: number, y: number, bits: number) {
  const view = navigation.getTargetView();
  const cx = rescale(view.cx, view.bits, bits);
  const cy = rescale(view.cy, view.bits, bits);
  return [cx + scaledToFixed(x, 1 - view.zoomLog2, bits), cy + scaledToFixed(y / 2, 1 - view.zoomLog2, bits)] as const;
}

describe("navigation", () => {
  test("a wheel turn at 1e100 keeps the point under the cursor where it is", () => {
    const centre = formatDecimal((1n << 600n) / 7n, 600);
    const { navigation, fire } = navigationAt(centre, "0.1318259042053305242356262207", 332);
    const bits = 1024;
    // The cursor at (750, 125) is view point (0.5, 0.5).
    const before = pointAt(navigation, 0.5, 0.5, bits);
    fire("wheel", { deltaY: -100, deltaX: 0, shiftKey: false, clientX: 750, clientY: 125 });
    const after = pointAt(navigation, 0.5, 0.5, bits);
    expect(navigation.getTargetView().zoomLog2).toBeCloseTo(332 + Math.log2(1.15), 12);
    // Within a millionth of a pixel (a pixel is 2^(2 − zoom) / 1000 wide).
    const pixel = 2 ** (2 - 332) / 1000;
    expect(Math.abs(toNumber(after[0] - before[0], bits))).toBeLessThan(pixel * 1e-6);
    expect(Math.abs(toNumber(after[1] - before[1], bits))).toBeLessThan(pixel * 1e-6);
  });

  test("Shift makes a wheel step 8×, and reads the sideways delta macOS sends with it", () => {
    const { navigation, fire } = navigationAt("0", "0", 10);
    fire("wheel", { deltaY: 0, deltaX: -100, shiftKey: true, clientX: 500, clientY: 250 });
    expect(navigation.getTargetView().zoomLog2).toBeCloseTo(13, 12);
    // A sideways swipe without Shift is not a zoom.
    fire("wheel", { deltaY: 0, deltaX: -100, shiftKey: false, clientX: 500, clientY: 250 });
    expect(navigation.getTargetView().zoomLog2).toBeCloseTo(13, 12);
    navigation.zoomOut(true);
    expect(navigation.getTargetView().zoomLog2).toBeCloseTo(10, 12);
    navigation.zoomIn();
    expect(navigation.getTargetView().zoomLog2).toBeCloseTo(10 + Math.log2(1.2), 12);
  });

  test("a drag at 1e100 moves the centre by exactly the dragged distance", () => {
    const { navigation, fire } = navigationAt("-0.75", "0.1", 332);
    const start = navigation.getCurrentView();
    fire("pointerdown", { button: 0, pointerId: 1, clientX: 100, clientY: 100 });
    fire("pointermove", { pointerId: 1, clientX: 350, clientY: 40 });
    fire("pointerup", { button: 0, pointerId: 1, clientX: 350, clientY: 40 });
    const end = navigation.getCurrentView();
    // The view is 2^(2 − zoom) wide over 1000 CSS pixels: 250 px right moves the centre left by a quarter.
    const width = 2 ** (2 - 332);
    expect(toNumber(end.cx - start.cx, end.bits) / width).toBeCloseTo(-0.25, 12);
    expect(toNumber(end.cy - start.cy, end.bits) / width).toBeCloseTo(-0.06, 12);
  });

  test("a pinch at 1e100 zooms with the fingers' spread and keeps the point between them under them", () => {
    const centre = formatDecimal((1n << 600n) / 7n, 600);
    const { navigation, fire } = navigationAt(centre, "0.1318259042053305242356262207", 332);
    const bits = 1024;
    const touch = { pointerType: "touch", button: 0 };
    // The fingers' middle starts at (750, 125), view point (0.5, 0.5), and ends at (800, 125), (0.6, 0.5).
    const before = pointAt(navigation, 0.5, 0.5, bits);
    fire("pointerdown", { ...touch, pointerId: 1, clientX: 700, clientY: 125, timeStamp: 0 });
    fire("pointerdown", { ...touch, pointerId: 2, clientX: 800, clientY: 125, timeStamp: 10 });
    fire("pointermove", { ...touch, pointerId: 2, clientX: 900, clientY: 125, timeStamp: 30 });
    fire("pointerup", { ...touch, pointerId: 2, clientX: 900, clientY: 125, timeStamp: 600 });
    fire("pointerup", { ...touch, pointerId: 1, clientX: 700, clientY: 125, timeStamp: 610 });
    expect(navigation.getCurrentView().zoomLog2).toBeCloseTo(333, 12);
    expect(navigation.getTargetView().zoomLog2).toBeCloseTo(333, 12);
    const after = pointAt(navigation, 0.6, 0.5, bits);
    const pixel = 2 ** (2 - 333) / 1000;
    expect(Math.abs(toNumber(after[0] - before[0], bits))).toBeLessThan(pixel * 1e-6);
    expect(Math.abs(toNumber(after[1] - before[1], bits))).toBeLessThan(pixel * 1e-6);
  });

  test("a double tap zooms in 2× about the tap and a two-finger tap out 2× about the fingers", () => {
    const { navigation, fire } = navigationAt("-0.75", "0.1", 20);
    const bits = 256;
    const tap = (timeStamp: number) => {
      const event = { pointerType: "touch", button: 0, pointerId: 1, clientX: 750, clientY: 125 };
      fire("pointerdown", { ...event, timeStamp });
      fire("pointerup", { ...event, timeStamp: timeStamp + 60 });
    };
    const before = pointAt(navigation, 0.5, 0.5, bits);
    tap(0);
    expect(navigation.getTargetView().zoomLog2).toBe(20);
    tap(150);
    expect(navigation.getTargetView().zoomLog2).toBeCloseTo(21, 12);
    const after = pointAt(navigation, 0.5, 0.5, bits);
    expect(Math.abs(toNumber(after[0] - before[0], bits))).toBeLessThan(1e-15);
    expect(Math.abs(toNumber(after[1] - before[1], bits))).toBeLessThan(1e-15);

    const touch = { pointerType: "touch", button: 0 };
    fire("pointerdown", { ...touch, pointerId: 3, clientX: 700, clientY: 125, timeStamp: 2000 });
    fire("pointerdown", { ...touch, pointerId: 4, clientX: 800, clientY: 125, timeStamp: 2030 });
    fire("pointerup", { ...touch, pointerId: 3, clientX: 700, clientY: 125, timeStamp: 2100 });
    fire("pointerup", { ...touch, pointerId: 4, clientX: 800, clientY: 125, timeStamp: 2110 });
    expect(navigation.getTargetView().zoomLog2).toBeCloseTo(20, 12);
    const back = pointAt(navigation, 0.5, 0.5, bits);
    expect(Math.abs(toNumber(back[0] - before[0], bits))).toBeLessThan(1e-15);
    expect(Math.abs(toNumber(back[1] - before[1], bits))).toBeLessThan(1e-15);
  });

  test("fraction bits grow with the zoom so a deep view stays exact", () => {
    const { navigation } = navigationAt("0", "1", 0);
    const shallow = navigation.getTargetView().bits;
    for (let i = 0; i < 400; i++) navigation.zoomIn(true);
    const deep = navigation.getTargetView();
    expect(deep.zoomLog2).toBeCloseTo(1200, 9);
    expect(deep.bits).toBeGreaterThanOrEqual(1200 + 64);
    expect(deep.bits).toBeGreaterThan(shallow);
    // Zooming about the centre never moved it.
    expect(deep.cx).toBe(0n);
    expect(deep.cy).toBe(1n << BigInt(deep.bits));
  });

  test("the saved view round-trips through text exactly", () => {
    const centre = "-0.74364388703715870347307816772460937500012345678901234567890123456789";
    const { navigation } = navigationAt(centre, "0.1", 200);
    const saved = navigation.getView();
    const bits = navigation.getTargetView().bits;
    expect(parseDecimal(saved.centerX, bits)).toBe(parseDecimal(centre, bits));
    expect(saved.zoomLog2).toBe(200);
  });

  test("unusable saved views fall back to the whole set", () => {
    expect(usable({ centerX: "abc", centerY: "0", zoomLog2: 3 })).toEqual(HOME);
    expect(usable({ centerX: "0", centerY: "0", zoomLog2: Number.NaN })).toEqual(HOME);
    expect(usable({ centerX: "0", centerY: "0", zoomLog2: 1e6 })).toEqual(HOME);
    expect(usable({ centerX: "1".repeat(5000), centerY: "0", zoomLog2: 3 })).toEqual(HOME);
    expect(usable({ centerX: "-1.5", centerY: "0.25", zoomLog2: 3 })).toEqual({
      centerX: "-1.5",
      centerY: "0.25",
      zoomLog2: 3
    });
  });
});
