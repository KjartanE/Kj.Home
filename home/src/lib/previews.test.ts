import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ALL_TABS } from "@/constants/sheets";
import { PREVIEW_SIZE, previewImage, previewName } from "./previews";

const PREVIEWS = join(import.meta.dir, "../../public/previews");
const PAGES = ["", ...ALL_TABS];

/** A JPEG's size, from its first frame header (an SOF marker; C4, C8 and CC share the range but aren't frames). */
function jpegSize(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let at = 2;
  while (at + 9 < bytes.length && bytes[at] === 0xff) {
    const marker = bytes[at + 1];
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: (bytes[at + 5] << 8) | bytes[at + 6], width: (bytes[at + 7] << 8) | bytes[at + 8] };
    }
    at += 2 + ((bytes[at + 2] << 8) | bytes[at + 3]);
  }
  return null;
}

describe("link previews", () => {
  test("are named by Tab, the site itself as home", () => {
    expect(previewName("")).toBe("home");
    expect(previewName("penrose")).toBe("penrose");
    expect(previewName("genuary/2026/03")).toBe("genuary-2026-03");
    expect(previewImage("genuary/2026", "the cover").url).toBe("/previews/genuary-2026.jpg");
  });

  test("every page has its picture at 1200 × 630 (scripts/previews.ts draws a new page's)", () => {
    const wrong = PAGES.flatMap((tab) => {
      const name = `${previewName(tab)}.jpg`;
      let size: ReturnType<typeof jpegSize>;
      try {
        size = jpegSize(readFileSync(join(PREVIEWS, name)));
      } catch {
        return [`${name} is missing`];
      }
      return size?.width === PREVIEW_SIZE.width && size.height === PREVIEW_SIZE.height
        ? []
        : [`${name} is ${size ? `${size.width} × ${size.height}` : "not a JPEG"}`];
    });
    expect(wrong).toEqual([]);
  });

  test("no picture is left over from a page that's gone", () => {
    const named = new Set(PAGES.map((tab) => `${previewName(tab)}.jpg`));
    expect(readdirSync(PREVIEWS).filter((file) => !named.has(file))).toEqual([]);
  });
});
