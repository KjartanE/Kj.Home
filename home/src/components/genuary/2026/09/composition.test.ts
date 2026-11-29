import { describe, expect, test } from "bun:test";
import { recordingContext } from "@/components/genuary/port/recorder";
import { createAutomata, drawAutomata, STEPS, stepAutomata } from "./composition";

/** The panels as January drew them after `steps` of its frames. */
function drawnAfter(steps: number) {
  const state = createAutomata(2048, 2048);
  for (let i = 0; i < steps; i++) stepAutomata(state);
  const { context, log } = recordingContext();
  drawAutomata(context, state, 2048, 2048);
  return log;
}

describe("Day 09's automata", () => {
  // Recorded from January's sketch, render by render.
  test("its first frame: rules 0 to 24, each from one live cell, three rows grown", () => {
    const log = drawnAfter(1);
    expect(log).toHaveLength(1029);
    expect(log[2]).toEqual({
      op: "fillRect",
      alpha: 1,
      blend: "source-over",
      style: "#000000",
      rect: [609, 0, 614, 5]
    });
    expect(log.filter((d) => d.op === "fillText").map((d) => d.text)).toEqual(["0"]);
  });

  test("forty frames grow every panel to the bottom", () => {
    expect(drawnAfter(40)).toHaveLength(41486);
  });

  test("after a pause of thirty frames, the next batch of rules starts from the top", () => {
    const log = drawnAfter(75);
    expect(log).toHaveLength(5504);
    expect(log.filter((d) => d.op === "fillText").map((d) => d.text)).toEqual(["25"]);
  });

  test("it ends after the batch from rule 250, and holds", () => {
    expect(drawnAfter(STEPS + 50)).toEqual(drawnAfter(STEPS));
    expect(
      drawnAfter(STEPS)
        .filter((d) => d.op === "fillText")
        .map((d) => d.text)
    ).toEqual(["250"]);
  });
});
