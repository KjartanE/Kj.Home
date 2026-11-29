import { describe, expect, test } from "bun:test";
import { crc32, readPngText, withPngText } from "./png";

/** A real 1×1 PNG (black pixel), as produced by a browser canvas. */
const TINY = Uint8Array.from(
  atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="),
  (c) => c.charCodeAt(0)
);

describe("png text", () => {
  test("crc32 matches the standard check value", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });

  test("text written in comes back out, unicode and all", () => {
    const text = JSON.stringify({
      centerX: "-0.7436438870371587",
      centerY: "0.1318",
      zoomLog2: 123.4,
      name: "spiral ✦"
    });
    const png = withPngText(TINY, "mandelbrot", text);
    expect(readPngText(png, "mandelbrot")).toBe(text);
    expect(readPngText(png, "other")).toBeNull();
    expect(readPngText(TINY, "mandelbrot")).toBeNull();
  });

  test("the chunk goes before IEND with a valid CRC, leaving the image intact", () => {
    const png = withPngText(TINY, "k", "v");
    expect(png.length).toBe(TINY.length + 12 + 1 + 5 + 1);
    // The original bytes up to IEND are unchanged, and the file still ends with IEND's CRC.
    const iend = TINY.length - 12;
    expect([...png.subarray(0, iend)]).toEqual([...TINY.subarray(0, iend)]);
    expect([...png.subarray(png.length - 12)]).toEqual([...TINY.subarray(iend)]);
    const chunk = png.subarray(iend, iend + 12 + 7);
    const length = new DataView(chunk.buffer, chunk.byteOffset).getUint32(0);
    const crc = new DataView(chunk.buffer, chunk.byteOffset).getUint32(8 + length);
    expect(crc).toBe(crc32(chunk.subarray(4, 8 + length)));
  });

  test("anything that isn't a PNG is refused", () => {
    expect(() => withPngText(new Uint8Array([1, 2, 3]), "k", "v")).toThrow();
  });
});
