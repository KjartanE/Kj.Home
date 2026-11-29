import { describe, expect, test } from "bun:test";
import { recordingContext } from "@/components/genuary/port/recorder";
import { JANUARY, sketchFor, type Settings } from "./composition";

/** A stand-in for the photo's pixels: smooth gradients, as January's drawing was recorded over. */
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

const IMAGE = gradientImage(2048, 2048);

function drawn(settings: Settings) {
  const { context, log } = recordingContext();
  const props = { context, width: 2048, height: 2048 } as Parameters<ReturnType<typeof sketchFor>>[0];
  const render = sketchFor(settings, IMAGE, 1)(props) as (p: typeof props) => void;
  render(props);
  return log;
}

describe("Day 04's kumiko", () => {
  test("at the settings in January's code it draws January's tiles: dark wood, its grain, a lattice per hexagon, a vignette", () => {
    const log = drawn(JANUARY);
    expect(log).toHaveLength(294);
    expect(log[0]).toEqual({
      op: "fillRect",
      alpha: 1,
      blend: "source-over",
      style: "#2a1810",
      rect: [0, 0, 2048, 2048]
    });
    // Recorded from January's sketch over the same image: the first tile's outer hexagon, past the grain.
    expect(log[51]).toEqual({
      op: "stroke",
      alpha: 1,
      blend: "source-over",
      style: "rgb(200, 180, 150)",
      width: 5,
      path: [
        ["M", -886.81, -983.04],
        ["L", -478.8774, -747.52],
        ["L", -478.8774, -276.48],
        ["L", -886.81, -40.96],
        ["L", -1294.7426, -276.48],
        ["L", -1294.7426, -747.52],
        ["Z"]
      ]
    });
    expect(log[292]).toEqual({
      op: "stroke",
      alpha: 1,
      blend: "source-over",
      style: "rgb(255, 243, 126)",
      width: 5,
      path: [
        ["M", 2217.025, 1320.96],
        ["L", 2115.0419, 1615.36]
      ]
    });
    expect(log[293].style).toBe(
      JSON.stringify({
        kind: "radial",
        a: [1024, 1024, 0, 1024, 1024, 1433.6],
        stops: [
          [0, "rgba(0, 0, 0, 0)"],
          [1, "rgba(0, 0, 0, 0.3)"]
        ]
      })
    );
  });

  test("smaller tiles sample the photo more finely: many more hexagons", () => {
    // A hexagon's outline is a closed path of six corners: one per tile, two for bishamon and goma.
    const outlines = (settings: Settings) =>
      drawn(settings).filter((d) => d.op === "stroke" && d.path?.length === 7 && d.path[6][0] === "Z").length;
    expect(outlines({ ...JANUARY, tileSize: 128 })).toBeGreaterThan(4 * outlines(JANUARY));
  });

  test("one pattern for every tile, or January's mix", () => {
    // An asanoha tile is its hexagon, six spokes to the corners, six to the edges and twelve inner lines: 25 strokes.
    const lattice = drawn({ ...JANUARY, pattern: "asanoha" }).filter((d) => d.op === "stroke" && d.width === 5);
    expect(lattice.length % 25).toBe(0);
  });
});
