import { describe, expect, test } from "bun:test";
import { cn } from "./utils";

describe("cn", () => {
  test("keeps the theme's type sizes beside an ink colour", () => {
    expect(cn("text-chrome text-ink")).toBe("text-chrome text-ink");
    expect(cn("text-label text-ink-soft", "text-ink")).toBe("text-label text-ink");
  });

  test("a later size or colour still replaces an earlier one", () => {
    expect(cn("text-chrome", "text-label")).toBe("text-label");
    expect(cn("text-ink-soft", "text-ink")).toBe("text-ink");
  });
});
