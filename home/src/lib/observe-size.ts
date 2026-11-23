/**
 * Calls `onSize` with the element's content size now and whenever it changes,
 * including Stage resizes that never fire a window `resize` (Rail reflow, fullscreen).
 * Sizes are whole CSS pixels, never below 1. Returns the unsubscribe function.
 */
export function observeSize(element: Element, onSize: (width: number, height: number) => void): () => void {
  const report = (width: number, height: number) =>
    onSize(Math.max(1, Math.floor(width)), Math.max(1, Math.floor(height)));

  const observer = new ResizeObserver((entries) => {
    const entry = entries[entries.length - 1];
    if (entry) report(entry.contentRect.width, entry.contentRect.height);
  });
  observer.observe(element);

  return () => observer.disconnect();
}
