import { describe, expect, test } from "bun:test";
import { memoryStorage } from "./memory-storage";
import { createSavedStateStore, type StorageLike } from "./saved-state";

const DEFAULTS = { radius: 120, trails: true, palette: "ink" };

describe("saved state", () => {
  test("a sketch with nothing saved starts from its defaults", () => {
    const store = createSavedStateStore(() => memoryStorage());

    expect(store.read("spirograph", 1, DEFAULTS)).toEqual({ radius: 120, trails: true, palette: "ink" });
  });

  test("what a sketch saves comes back on the next visit", () => {
    const storage = memoryStorage();
    const firstVisit = createSavedStateStore(() => storage);
    firstVisit.write("spirograph", 1, { radius: 64, trails: false, palette: "ink" }, firstVisit.epoch("spirograph"));

    const nextVisit = createSavedStateStore(() => storage);

    expect(nextVisit.read("spirograph", 1, DEFAULTS)).toEqual({ radius: 64, trails: false, palette: "ink" });
  });

  test("state saved by an older version of the sketch is thrown away", () => {
    const storage = memoryStorage({
      "kj.home:sketch:spirograph": JSON.stringify({ v: 1, data: { radius: 64, trails: false, palette: "ink" } })
    });
    const store = createSavedStateStore(() => storage);

    expect(store.read("spirograph", 2, DEFAULTS)).toEqual({ radius: 120, trails: true, palette: "ink" });
  });

  test("corrupt saved data falls back to the defaults", () => {
    const storage = memoryStorage({ "kj.home:sketch:spirograph": "{not json" });
    const store = createSavedStateStore(() => storage);

    expect(store.read("spirograph", 1, DEFAULTS)).toEqual({ radius: 120, trails: true, palette: "ink" });
  });

  test("saved data that isn't a saved state falls back to the defaults", () => {
    const storage = memoryStorage({ "kj.home:sketch:spirograph": "null" });
    const store = createSavedStateStore(() => storage);

    expect(store.read("spirograph", 1, DEFAULTS)).toEqual({ radius: 120, trails: true, palette: "ink" });
  });

  test("a saved setting of the wrong type falls back to its default while the others survive", () => {
    const storage = memoryStorage({
      "kj.home:sketch:spirograph": JSON.stringify({ v: 1, data: { radius: "64", trails: false, palette: "ink" } })
    });
    const store = createSavedStateStore(() => storage);

    expect(store.read("spirograph", 1, DEFAULTS)).toEqual({ radius: 120, trails: false, palette: "ink" });
  });

  test("after a code change, settings the sketch no longer has are dropped and new ones start at their defaults", () => {
    const defaults = { view: { x: -0.5, y: 0, zoom: 1 }, iterations: 500 };
    const storage = memoryStorage({
      "kj.home:sketch:mandelbrot": JSON.stringify({
        v: 1,
        data: { view: { x: -0.74, zoom: 40, angle: 2 }, debug: true }
      })
    });
    const store = createSavedStateStore(() => storage);

    expect(store.read("mandelbrot", 1, defaults)).toEqual({ view: { x: -0.74, y: 0, zoom: 40 }, iterations: 500 });
  });

  test("a saved list is kept only when its items match the default list's items", () => {
    const defaults = { colours: ["#1a1a1a"], stops: [0, 1] };
    const storage = memoryStorage({
      "kj.home:sketch:penrose": JSON.stringify({ v: 1, data: { colours: ["#ff0000", "#00ff00"], stops: ["0", "1"] } })
    });
    const store = createSavedStateStore(() => storage);

    expect(store.read("penrose", 1, defaults)).toEqual({ colours: ["#ff0000", "#00ff00"], stops: [0, 1] });
  });

  test("a setting whose default is nothing keeps the saved choice", () => {
    const defaults: { following: string | null; speed: number } = { following: null, speed: 1 };
    const storage = memoryStorage({
      "kj.home:sketch:solar": JSON.stringify({ v: 1, data: { following: "earth", speed: 3 } })
    });
    const store = createSavedStateStore(() => storage);

    expect(store.read("solar", 1, defaults)).toEqual({ following: "earth", speed: 3 });
  });

  test("after a reset the sketch starts from its defaults", () => {
    const storage = memoryStorage();
    const store = createSavedStateStore(() => storage);
    store.write("spirograph", 1, { radius: 64, trails: false, palette: "ink" }, store.epoch("spirograph"));

    store.clear("spirograph");

    expect(store.read("spirograph", 1, DEFAULTS)).toEqual({ radius: 120, trails: true, palette: "ink" });
  });

  test("a save from before a reset doesn't bring the old settings back", () => {
    const storage = memoryStorage();
    const store = createSavedStateStore(() => storage);
    const openedAt = store.epoch("spirograph");

    store.clear("spirograph");
    store.write("spirograph", 1, { radius: 64, trails: false, palette: "ink" }, openedAt);

    expect(store.read("spirograph", 1, DEFAULTS)).toEqual({ radius: 120, trails: true, palette: "ink" });
  });

  test("storage that refuses every call behaves like empty storage", () => {
    const refusing: StorageLike = {
      getItem: () => {
        throw new DOMException("denied", "SecurityError");
      },
      setItem: () => {
        throw new DOMException("full", "QuotaExceededError");
      },
      removeItem: () => {
        throw new DOMException("denied", "SecurityError");
      }
    };
    const store = createSavedStateStore(() => refusing);

    store.write("spirograph", 1, { radius: 64, trails: false, palette: "ink" }, store.epoch("spirograph"));
    store.clear("spirograph");

    expect(store.read("spirograph", 1, DEFAULTS)).toEqual({ radius: 120, trails: true, palette: "ink" });
  });

  test("storage that can't be reached at all behaves like empty storage", () => {
    const store = createSavedStateStore(() => {
      throw new DOMException("denied", "SecurityError");
    });

    store.write("spirograph", 1, { radius: 64, trails: false, palette: "ink" }, store.epoch("spirograph"));

    expect(store.read("spirograph", 1, DEFAULTS)).toEqual({ radius: 120, trails: true, palette: "ink" });
  });

  test("a sketch opened after a reset saves normally", () => {
    const storage = memoryStorage();
    const store = createSavedStateStore(() => storage);
    store.clear("spirograph");

    store.write("spirograph", 1, { radius: 64, trails: false, palette: "ink" }, store.epoch("spirograph"));

    expect(store.read("spirograph", 1, DEFAULTS)).toEqual({ radius: 64, trails: false, palette: "ink" });
  });
});
