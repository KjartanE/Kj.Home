import { describe, expect, test } from "bun:test";
import { waveLayout, type Box, type Ruling } from "./layout";

const HEAVY = 24;
const BOLD = 120;

/** Whether `value` is one of the rules `step` apart through `origin` (to float precision). */
const onGrid = (value: number, step: number, origin = 0) => {
  const offset = (((value - origin) % step) + step) % step;
  return Math.min(offset, step - offset) < 1e-6;
};

describe("the Waveform's layout", () => {
  test("in the frame at 1440 × 900, everything at rest is on a rule around the Stage's centre crossing", () => {
    // The frame's inside starts at (313, 25) on the page and is 1103 × 815: its middle pixel is the crossing (864, 432).
    const layout = waveLayout({ left: 313, top: 25, width: 1103, height: 815 }, "frame", HEAVY);

    expect(layout.amplitude).toBeCloseTo(0.8 * 551.5);
    // The left channel's zero on the Stage's bold crossing, the right's two of the Paper's heavy squares above,
    // and the spectrum's floor two bold squares below.
    expect(layout.leftZero).toEqual({ at: 432, stage: true });
    expect(layout.rightZero).toEqual({ at: 432 - 2 * HEAVY, stage: false });
    expect(layout.spectrumFloor).toEqual({ at: 432 + 2 * BOLD, stage: true });
  });

  test("in Firefox at 120%, where the 1px frame is 0.83px and the inside a fraction of a pixel off whole, it still is", () => {
    // Measured in Firefox at a device pixel ratio of 1.2 in a 1700 × 915 window.
    const layout = waveLayout(
      { left: 312.66668701171875, top: 24.833328247070312, width: 1343.5, height: 863.3333740234375 },
      "frame",
      HEAVY
    );

    // The bold crossing is the middle of the inside, which lands on the Paper's heavy rule at 456.
    expect(layout.leftZero.at).toBeCloseTo(456, 4);
    expect(layout.rightZero.at).toBe(456 - 3 * HEAVY);
    expect(layout.spectrumFloor.at).toBeCloseTo(456 + 3 * BOLD, 4);
  });

  test("fullscreen, where the Stage rules itself from its middle, it centres there", () => {
    const layout = waveLayout({ left: 0, top: 0, width: 1440, height: 900 }, "fullscreen", HEAVY);

    expect(layout.leftZero).toEqual({ at: 450, stage: true });
    expect(layout.rightZero).toEqual({ at: 450 - 3 * HEAVY, stage: true });
    expect(layout.spectrumFloor).toEqual({ at: 450 + 3 * BOLD, stage: true });
  });

  test("on a narrow screen, with no bold rules, it rests on the Paper's heavy rules nearest the middle", () => {
    // The Stage at 390 × 844.
    const layout = waveLayout({ left: 13, top: 54, width: 364, height: 440 }, "paper", HEAVY);

    expect(layout.leftZero).toEqual({ at: 264, stage: false });
    expect(layout.rightZero).toEqual({ at: 240, stage: false });
    expect(layout.spectrumFloor).toEqual({ at: 360, stage: false });
  });

  test("at any size and place, everything at rest is on a rule of the ruling it's drawn over, and on the canvas", () => {
    const rulings: Ruling[] = ["frame", "fullscreen", "paper"];
    // At a 16px rem, and at the site's 120%, where the rules fall on fractions of a pixel.
    for (const [heavy, ruling] of [HEAVY, 1.2 * HEAVY].flatMap((size) => rulings.map((r) => [size, r] as const))) {
      const bold = 5 * heavy;
      for (let width = 150; width <= 3500; width += 97) {
        for (let height = 150; height <= 1600; height += 83) {
          for (const nudge of [0, 0.2, 0.6666]) {
            const box: Box = {
              left: 313 - nudge,
              top: 25 - nudge,
              width: width + nudge / 2,
              height: height + nudge / 2
            };
            const { leftZero, rightZero, spectrumFloor } = waveLayout(box, ruling, heavy);
            const middleY = box.top + box.height / 2;
            const bottom = box.top + box.height - 1;

            // The crossing it centres on: the Stage's bold one, or the Paper's heavy one nearest the middle.
            if (ruling === "frame") expect(leftZero.at).toBeCloseTo(middleY - 0.5, 9);
            if (ruling === "fullscreen") expect(leftZero.at).toBeCloseTo(middleY, 9);
            if (ruling === "paper") {
              expect(onGrid(leftZero.at, heavy)).toBe(true);
              expect(Math.abs(leftZero.at + 0.5 - middleY)).toBeLessThanOrEqual(heavy / 2);
            }
            expect(leftZero.stage).toBe(ruling !== "paper");

            // Heavy rules: the Paper's, from the page's corner, except fullscreen, where the Stage's run from its middle.
            const heavyY = ruling === "fullscreen" ? leftZero.at : 0;
            const isHeavy = (rule: { stage: boolean }) => rule.stage === (ruling === "fullscreen");

            expect(onGrid(rightZero.at, heavy, heavyY)).toBe(true);
            expect(isHeavy(rightZero)).toBe(true);
            expect(rightZero.at).toBeGreaterThanOrEqual(box.top);
            expect(rightZero.at).toBeLessThan(leftZero.at);

            const boldFloor = ruling !== "paper" && onGrid(spectrumFloor.at - leftZero.at, bold);
            expect(
              boldFloor ? spectrumFloor.stage : onGrid(spectrumFloor.at, heavy, heavyY) && isHeavy(spectrumFloor)
            ).toBe(true);
            expect(spectrumFloor.at).toBeGreaterThan(leftZero.at);
            expect(spectrumFloor.at).toBeLessThanOrEqual(bottom);
            // Bold wherever a bold rule is nearest where it used to be (half the half-width down) and fits.
            if (ruling !== "paper" && box.width / 4 >= bold / 2 && leftZero.at + bold <= bottom) {
              expect(boldFloor).toBe(true);
            }
          }
        }
      }
    }
  });

  test("the lines keep their old proportions: a full-scale sample at 0.8 of the half-width", () => {
    expect(waveLayout({ left: 313, top: 25, width: 1583, height: 1007 }, "frame", HEAVY).amplitude).toBeCloseTo(
      0.8 * 791.5
    );
  });
});
