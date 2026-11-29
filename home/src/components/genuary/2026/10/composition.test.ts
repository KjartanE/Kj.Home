import { describe, expect, test } from "bun:test";
import { recordingContext } from "@/components/genuary/port/recorder";
import { JANUARY, sketch, type Params } from "./composition";

function drawnAt(time: number, params: Params = JANUARY) {
  const { context, log } = recordingContext();
  const props = { context, width: 2048, height: 2048, time, playhead: time / 20, params } as Parameters<
    ReturnType<typeof sketch>
  >[0];
  (sketch()(props) as (p: typeof props) => void)(props);
  return log;
}

describe("Day 10's polar waves", () => {
  // Recorded from January's sketch at its cover's moment, 10 s into the 20 s loop.
  test("halfway through the loop it draws what January drew: space, the polar grid, four waves and three roses", () => {
    const log = drawnAt(10);
    expect(log).toHaveLength(29);
    expect(log[0].style).toContain('"stops":[[0,"hsl(240, 30%, 8%)"],[0.5,"hsl(220, 40%, 5%)"]');
    const strokes = log.filter((d) => d.op === "stroke");
    expect(strokes.slice(20).map((d) => `${d.style}|${d.width}`)).toEqual([
      "rgba(232, 196, 125, 0.3)|1",
      "rgba(230, 245, 159, 0.425)|1.75",
      "rgba(190, 247, 161, 0.55)|2.5",
      "rgba(163, 245, 177, 0.675)|3.25",
      "rgba(163, 245, 177, 0.675)|1.95",
      "rgba(190, 247, 161, 0.5)|1.2",
      "rgba(163, 245, 177, 0.5)|1.2",
      "rgba(168, 240, 216, 0.5)|1.2"
    ]);
    expect(strokes[20].path?.slice(0, 2)).toEqual([
      ["M", 540.8457, 1024],
      ["Q", 554.0203, 1012.9243, 561.8941, 1007.7516]
    ]);
    expect(strokes[27].path?.slice(0, 2)).toEqual([
      ["M", 1155.0178, 951.9724],
      ["Q", 1160.1699, 950.5267, 1162.8719, 949.7836]
    ]);
  });

  test("more layers draw more waves", () => {
    const waves = (params: Params) => drawnAt(10, params).filter((d) => d.op === "stroke").length;
    expect(waves({ ...JANUARY, numLayers: 6 }) - waves(JANUARY)).toBe(2 + 1);
  });
});
