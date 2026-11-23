import { describe, expect, test } from "bun:test";
import { memoryStorage } from "./memory-storage";
import { rememberTab, startTab } from "./start-tab";

const TABS = ["about", "penrose", "spirograph", "life"];

describe("start tab", () => {
  test("a first visit starts at the fallback", () => {
    const storage = memoryStorage();

    expect(startTab(() => storage, TABS, "spirograph")).toBe("spirograph");
  });

  test("a returning visitor starts at the tab they last had open", () => {
    const storage = memoryStorage();
    rememberTab(() => storage, "life");

    expect(startTab(() => storage, TABS, "spirograph")).toBe("life");
  });

  test("a remembered tab that no longer exists falls back", () => {
    const storage = memoryStorage({ "kj.home:last-tab": "blog" });

    expect(startTab(() => storage, TABS, "spirograph")).toBe("spirograph");
  });

  test("storage that can't be reached falls back without breaking the page", () => {
    const unreachable = () => {
      throw new DOMException("denied", "SecurityError");
    };

    rememberTab(unreachable, "life");

    expect(startTab(unreachable, TABS, "spirograph")).toBe("spirograph");
  });
});
