import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  DARK_PAPER,
  LIGHT_PAPER,
  onPaper,
  overrideFor,
  paperFor,
  readOverride,
  swapsPaper,
  type Paper,
  type PaperKey
} from "./paper";

const css = readFileSync(join(import.meta.dir, "../app/globals.css"), "utf8");

/** The paper and ink tokens declared from `opening` up to the first closing brace after it. */
function tokensAfter(opening: string): Omit<Paper, "dark"> {
  const start = css.indexOf(opening);
  expect(start).toBeGreaterThan(-1);
  const block = css.slice(start, css.indexOf("}", start));
  const token = (name: string) => block.match(new RegExp(`--color-${name}:\\s*(#[0-9a-f]{6})\\s*;`))?.[1];
  return { paper: token("paper") ?? "", ink: token("ink") ?? "", inkSoft: token("ink-soft") ?? "" };
}

describe("the Paper", () => {
  test("the light Paper is the stylesheet's theme", () => {
    expect(tokensAfter("@theme {")).toEqual({
      paper: LIGHT_PAPER.paper,
      ink: LIGHT_PAPER.ink,
      inkSoft: LIGHT_PAPER.inkSoft
    });
  });

  test("the dark Paper is the stylesheet's paper-dark tokens", () => {
    expect(tokensAfter("@variant paper-dark")).toEqual({
      paper: DARK_PAPER.paper,
      ink: DARK_PAPER.ink,
      inkSoft: DARK_PAPER.inkSoft
    });
  });
});

describe("swapping the Paper", () => {
  test("without an override the system's appearance decides", () => {
    expect(paperFor(null, false)).toBe(LIGHT_PAPER);
    expect(paperFor(null, true)).toBe(DARK_PAPER);
  });

  test("an override wins over the system's appearance", () => {
    expect(paperFor("dark", false)).toBe(DARK_PAPER);
    expect(paperFor("light", true)).toBe(LIGHT_PAPER);
  });

  test("swapping away from the system's appearance overrides it", () => {
    expect(overrideFor("dark", false)).toBe("dark");
    expect(overrideFor("light", true)).toBe("light");
  });

  test("swapping back to the system's appearance hands the page back to the system", () => {
    expect(overrideFor("light", false)).toBeNull();
    expect(overrideFor("dark", true)).toBeNull();
  });

  test("only light and dark read as an override", () => {
    expect(readOverride("dark")).toBe("dark");
    expect(readOverride("light")).toBe("light");
    expect(readOverride("sepia")).toBeNull();
    expect(readOverride(undefined)).toBeNull();
  });

  const press = (key: Partial<PaperKey>): PaperKey => ({
    key: "`",
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    repeat: false,
    defaultPrevented: false,
    target: { tagName: "DIV", isContentEditable: false },
    ...key
  });

  test("` swaps it, wherever focus is outside a field", () => {
    expect(swapsPaper(press({}))).toBe(true);
    expect(swapsPaper(press({ target: { tagName: "BUTTON" } }))).toBe(true);
    expect(swapsPaper(press({ target: null }))).toBe(true);
  });

  test("other keys, held keys and keys with Ctrl, Cmd or Alt don't", () => {
    expect(swapsPaper(press({ key: "~" }))).toBe(false);
    expect(swapsPaper(press({ key: "d" }))).toBe(false);
    expect(swapsPaper(press({ repeat: true }))).toBe(false);
    expect(swapsPaper(press({ metaKey: true }))).toBe(false);
    expect(swapsPaper(press({ ctrlKey: true }))).toBe(false);
    expect(swapsPaper(press({ altKey: true }))).toBe(false);
    expect(swapsPaper(press({ defaultPrevented: true }))).toBe(false);
  });

  test("typed into a field, ` is just a character", () => {
    expect(swapsPaper(press({ target: { tagName: "INPUT" } }))).toBe(false);
    expect(swapsPaper(press({ target: { tagName: "TEXTAREA" } }))).toBe(false);
    expect(swapsPaper(press({ target: { tagName: "SELECT" } }))).toBe(false);
    expect(swapsPaper(press({ target: { tagName: "DIV", isContentEditable: true } }))).toBe(false);
  });
});

describe("a colour setting on the Paper", () => {
  const LINE = { light: "#000000", dark: "#ffffff" };

  test("left at its default, it is the default for the Paper in use", () => {
    expect(onPaper("#000000", LINE, LIGHT_PAPER)).toBe("#000000");
    expect(onPaper("#000000", LINE, DARK_PAPER)).toBe("#ffffff");
  });

  test("picked as the other Paper's default, it is still the default", () => {
    expect(onPaper("#ffffff", LINE, LIGHT_PAPER)).toBe("#000000");
    expect(onPaper("#FFF", LINE, DARK_PAPER)).toBe("#ffffff");
  });

  test("a colour the visitor picked stays as picked on both Papers", () => {
    expect(onPaper("#e4572e", LINE, LIGHT_PAPER)).toBe("#e4572e");
    expect(onPaper("#e4572e", LINE, DARK_PAPER)).toBe("#e4572e");
  });

  test("an unreadable colour falls back to the default for the Paper in use", () => {
    expect(onPaper("ink", LINE, DARK_PAPER)).toBe("#ffffff");
    expect(onPaper(undefined, LINE, LIGHT_PAPER)).toBe("#000000");
  });
});
