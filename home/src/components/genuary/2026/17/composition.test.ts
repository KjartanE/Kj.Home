import { describe, expect, test } from "bun:test";
import { recordingContext } from "@/components/genuary/port/recorder";
import { drawWallpaper, JANUARY, type Settings } from "./composition";
import { GROUP_NAMES } from "./wallpaper-groups";

function drawn(settings: Settings) {
  const { context, log } = recordingContext();
  drawWallpaper(context, 2048, 2048, settings);
  return log;
}

describe("Day 17's wallpaper", () => {
  // Recorded from January's sketch at its own settings: p4m, 200 px cells, arrows, the lattice showing.
  test("at January's settings: its lattice, then arrows repeated by the p4m group", () => {
    const log = drawn(JANUARY);
    expect(log).toHaveLength(3602);
    expect(log[0]).toEqual({
      op: "fillRect",
      alpha: 1,
      blend: "source-over",
      style: "#111111",
      rect: [0, 0, 2048, 2048]
    });
    expect(log[1].style).toBe("rgba(255, 255, 255, 0.15)");
    expect(log[1].path?.slice(0, 2)).toEqual([
      ["M", -3400, -3000],
      ["L", -3400, 3000]
    ]);
    expect(log[2]).toEqual({
      op: "stroke",
      alpha: 1,
      blend: "source-over",
      style: "#ffffff",
      width: 4,
      path: [
        ["M", -267, -280],
        ["L", -257.375, -280],
        ["M", -253, -280],
        ["L", -257.375, -282.625],
        ["M", -253, -280],
        ["L", -257.375, -277.375]
      ]
    });
    expect(log[3601]).toEqual({
      op: "fill",
      alpha: 1,
      blend: "source-over",
      style: "#ffffff",
      path: [["A", 2520, 2533, 1.4, 0, 6.2832, false]]
    });
  });

  test("all seventeen groups tile the canvas", () => {
    expect(GROUP_NAMES).toHaveLength(17);
    for (const group of GROUP_NAMES) expect(drawn({ ...JANUARY, group, showGrid: false }).length).toBeGreaterThan(100);
  });

  test("without its lattice it draws the motifs alone", () => {
    expect(drawn({ ...JANUARY, showGrid: false })).toHaveLength(3601);
  });
});
