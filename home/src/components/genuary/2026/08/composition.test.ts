import { describe, expect, test } from "bun:test";
import { recordingContext } from "@/components/genuary/port/recorder";
import { createRandom } from "@/components/genuary/2026/lib/random";
import { drawCity } from "./composition";

/**
 * The city drawn from `seed`'s sequence, 256 values in: January's random was Math.random through canvas-sketch-util,
 * which drew 256 of them for its noise table as it loaded, before the sketch drew any.
 */
function drawn(seed: number) {
  const { context, log } = recordingContext(2048, 1024);
  const random = createRandom(seed);
  for (let i = 0; i < 256; i++) random.value();
  drawCity(context, 2048, 1024, random);
  return log;
}

describe("Day 08's city", () => {
  // Recorded from January's sketch with Math.random seeded the same way (mulberry32, seed 1).
  test("seeded alike, it is January's city: 1530 shapes from the white sky to the black street", () => {
    const log = drawn(1);
    expect(log).toHaveLength(1530);
    expect(log[0]).toEqual({ op: "fillRect", alpha: 1, blend: "source-over", style: "#fff", rect: [0, 0, 2048, 1024] });
    expect(log[1]).toEqual({
      op: "fillRect",
      alpha: 1,
      blend: "source-over",
      style: "rgb(104, 104, 104)",
      rect: [-31.25, 828.2193, 19.3456, 885.6]
    });
    expect(log[1528]).toEqual({
      op: "fillRect",
      alpha: 1,
      blend: "source-over",
      style: "rgb(255, 255, 255)",
      rect: [2101.5167, 898.1817, 2117.9395, 909.6]
    });
    expect(log[1529]).toEqual({
      op: "fillRect",
      alpha: 1,
      blend: "source-over",
      style: "#000",
      rect: [0, 921.6, 2048, 1024]
    });
  });

  test("the same seed draws the same city every time, lights and all; another seed, another city", () => {
    expect(drawn(1)).toEqual(drawn(1));
    expect(drawn(2)).not.toEqual(drawn(1));
  });
});
