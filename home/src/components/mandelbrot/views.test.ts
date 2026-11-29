import { describe, expect, test } from "bun:test";
import { HOME } from "./MandelbrotNavigation";
import { withPngText } from "./png";
import { PNG_KEYWORD, fitView, parseViews, viewFromPng, viewText, viewsToJson } from "./views";

const DEEP = {
  name: "deep minibrot",
  centerX: "-0.7436438870371591058389367590396989327768095179769867923201913339733334223913275",
  centerY: "0.1318259042053127030469884373278031854867180590346782572854983861602691866399262",
  zoomLog2: 69.9839985518967
};

/** A real 1×1 PNG. */
const TINY = Uint8Array.from(
  atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="),
  (c) => c.charCodeAt(0)
);

describe("saved views", () => {
  test("copied JSON pastes back to exactly the same views", () => {
    const views = [DEEP, { name: "home", ...HOME }];
    const pasted = parseViews(viewsToJson(views), () => "unused");
    expect(pasted).toEqual(views);
    // The copy also says the zoom as a factor, for people and other programs.
    const zoom = Number(JSON.parse(viewsToJson([DEEP]))[0].zoom);
    expect(Math.abs(zoom / 2 ** DEEP.zoomLog2 - 1)).toBeLessThan(1e-11);
  });

  test("one view pastes as well as a list, named when it has no name", () => {
    const { centerX, centerY, zoomLog2 } = DEEP;
    expect(parseViews(JSON.stringify({ centerX, centerY, zoomLog2 }), (index) => `view ${index + 4}`)).toEqual([
      { ...DEEP, name: "view 4" }
    ]);
  });

  test("the zoom may be a factor, even one far outside a double's range", () => {
    expect(fitView({ centerX: "-0.75", centerY: "0.1", zoom: "1e300" }, "x")?.zoomLog2).toBeCloseTo(
      300 * Math.log2(10),
      9
    );
    expect(fitView({ centerX: "-0.75", centerY: "0.1", zoom: 2.5e12 }, "x")?.zoomLog2).toBeCloseTo(
      Math.log2(2.5e12),
      9
    );
    expect(fitView({ centerX: "-0.75", centerY: "0.1", zoom: "1.5E400" }, "x")?.zoomLog2).toBeCloseTo(
      Math.log2(1.5) + 400 * Math.log2(10),
      9
    );
  });

  test("anything the explorer can't show is left out", () => {
    const text = JSON.stringify([
      { centerX: "abc", centerY: "0", zoomLog2: 3 },
      { centerX: "0", centerY: "0", zoomLog2: 1e6 },
      { centerX: 1e-7, centerY: "0", zoomLog2: 3 },
      { centerX: "0", centerY: "0" },
      { centerX: "0", centerY: "0", zoom: "-5" },
      "a string",
      { centerX: -0.75, centerY: "0.1", zoomLog2: 3, name: "  numbers are fine  " }
    ]);
    expect(parseViews(text, () => "unnamed")).toEqual([
      { name: "numbers are fine", centerX: "-0.75", centerY: "0.1", zoomLog2: 3 }
    ]);
    expect(parseViews("not json", () => "x")).toBeNull();
    expect(fitView({ ...DEEP, name: "n".repeat(100) }, "x")?.name).toHaveLength(40);
  });

  test("a saved png carries its view", () => {
    const png = withPngText(TINY, PNG_KEYWORD, viewText(DEEP));
    expect(viewFromPng(png, "from a png")).toEqual({ ...DEEP, name: "from a png" });
    expect(viewFromPng(TINY, "from a png")).toBeNull();
    expect(viewFromPng(new Uint8Array([1, 2, 3]), "from a png")).toBeNull();
  });
});
