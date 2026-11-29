/**
 * Calls `onSize` with the element's content size now and whenever it changes,
 * including Stage resizes that never fire a window `resize` (Rail reflow, fullscreen).
 * Sizes are whole CSS pixels rounded up, never below 1: a canvas that size always covers the
 * container (the Stage clips the sub-pixel overhang) instead of leaving a hairline of Paper.
 * Returns the unsubscribe function.
 */
export function observeSize(element: Element, onSize: (width: number, height: number) => void): () => void {
  const report = (width: number, height: number) =>
    onSize(Math.max(1, Math.ceil(width)), Math.max(1, Math.ceil(height)));

  const observer = new ResizeObserver((entries) => {
    const entry = entries[entries.length - 1];
    if (entry) report(entry.contentRect.width, entry.contentRect.height);
  });
  observer.observe(element);

  return () => observer.disconnect();
}

/** An element's box on the page, as the browser laid it out. */
export interface PageBox {
  /** Its border box in CSS pixels from the viewport's corner: fractional where the browser snapped the layout to device pixels. */
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  /** Device pixels per CSS pixel. */
  readonly ratio: number;
  /**
   * The device pixels the browser draws its content box with, where it says (`devicePixelContentBoxSize`): a canvas
   * buffer this size is shown one to one. Browsers round this their own way: Chrome rounds the size alone.
   */
  readonly devicePixels: { readonly width: number; readonly height: number } | null;
}

/**
 * Calls `onBox` with the element's exact box on the page now, and whenever its size or the device pixel ratio
 * changes. For drawing that must land on the Paper's ruling, which `observeSize`'s whole pixels can miss: browsers
 * snap borders to device pixels, so at 120% the Stage's 1px frame is 0.83px and its inside isn't a whole size.
 * Returns the unsubscribe function.
 */
export function observeBox(element: Element, onBox: (box: PageBox) => void): () => void {
  const observer = new ResizeObserver((entries) => {
    const rect = element.getBoundingClientRect();
    const device = entries[entries.length - 1]?.devicePixelContentBoxSize?.[0];
    onBox({
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
      ratio: window.devicePixelRatio || 1,
      devicePixels: device ? { width: device.inlineSize, height: device.blockSize } : null
    });
  });
  try {
    // The device-pixel box also changes with the ratio alone, as when the window moves to another screen.
    observer.observe(element, { box: "device-pixel-content-box" });
  } catch {
    observer.observe(element);
  }

  return () => observer.disconnect();
}

/**
 * The device pixels under a box, for a canvas buffer drawn one to one: the browser's own count where it gives one that
 * agrees with the box, else the box's size times the ratio, rounded; never below 1. Under emulated pixel ratios
 * (DevTools' device mode, a test browser) Chrome reports CSS pixels as device pixels, which would halve a 2× canvas.
 */
export function bufferSize(box: PageBox): { width: number; height: number } {
  const pixels = (css: number, reported: number | undefined) => {
    const exact = css * box.ratio;
    return Math.max(1, reported !== undefined && Math.abs(reported - exact) <= 1 ? reported : Math.round(exact));
  };
  return { width: pixels(box.width, box.devicePixels?.width), height: pixels(box.height, box.devicePixels?.height) };
}
