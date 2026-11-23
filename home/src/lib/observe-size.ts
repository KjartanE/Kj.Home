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
