import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getSource } from "./quine";

describe("Day 11's quine", () => {
  test("the text it wears is exactly its own file", () => {
    expect(getSource()).toBe(readFileSync(join(import.meta.dir, "quine.ts"), "utf8"));
  });

  test("it is long enough to read on the torus: lettered at about 30 px on its 2048 by 1024 texture", () => {
    const fontSize = Math.sqrt((2048 * 1024) / (getSource().length * 0.6 * 1.3));
    expect(fontSize).toBeGreaterThan(15);
    expect(fontSize).toBeLessThan(40);
  });
});
