import { describe, expect, test } from "bun:test";
import { recordingContext } from "@/components/genuary/port/recorder";
import { createRandom } from "@/components/genuary/2026/lib/random";
import { computeEdgeMap, drawPortrait } from "./composition";

/** A stand-in for the photo's pixels, as January's drawing was recorded over: smooth gradients and a blue sawtooth. */
function gradientImage(w: number, h: number) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      data[i] = (x * 255) / w;
      data[i + 1] = (y * 255) / h;
      data[i + 2] = ((x + y) * 3) % 256;
      data[i + 3] = 255;
    }
  return { data, width: w, height: h };
}

describe("Day 13's edges", () => {
  test("Sobel finds a vertical edge, its gradient pointing across it", () => {
    const image = gradientImage(8, 8);
    image.data.fill(0);
    for (let y = 0; y < 8; y++) for (let x = 4; x < 8; x++) image.data.set([255, 255, 255, 255], (y * 8 + x) * 4);
    const { edgeMap, angleMap } = computeEdgeMap(image, 8, 8);
    expect(edgeMap[3 * 8 + 1]).toBe(0);
    expect(edgeMap[3 * 8 + 4]).toBeGreaterThan(0);
    expect(angleMap[3 * 8 + 4]).toBe(0);
  });

  // Recorded from January's sketch over the same image, its random seeded alike (256 values in, as Day 08's).
  test("over the photo, January's portrait: 49,934 lines traced along the edges, each in the photo's colour", () => {
    const { context, log } = recordingContext(2048, 2040);
    const random = createRandom(1);
    for (let i = 0; i < 256; i++) random.value();
    drawPortrait(context, 2048, 2040, gradientImage(2048, 2040), random);
    expect(log).toHaveLength(49935);
    expect(log[0]).toEqual({
      op: "fillRect",
      alpha: 1,
      blend: "source-over",
      style: "#0a0a0f",
      rect: [0, 0, 2048, 2040]
    });
    expect(log[1].style).toBe("rgba(179, 9, 160, 0.3251843654180327)");
    expect(log[1].width).toBe(0.5839);
    expect(log[1].path?.slice(0, 2)).toEqual([
      ["M", 1533.9872, 0.2701],
      ["Q", 1532.7335, 1.0937, 1532.1066, 1.5055]
    ]);
    expect(log[49934].style).toBe("rgba(240, 4, 254, 0.7322367343035612)");
    expect(log[49934].path?.[0]).toEqual(["M", 1894.0785, 67.8255]);
  });
});
