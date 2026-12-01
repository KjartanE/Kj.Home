import { describe, expect, test } from "bun:test";
import { picturesOf, readPlan } from "./pictures";

describe("a Day's pictures", () => {
  test("are its images in name order, the first its still, whatever else was kept", () => {
    const kept = [
      "2027.01.04-15.10.12.png",
      "2027.01.04-15.09.01.mp4",
      "2027.01.04-15.08.00.PNG",
      ".DS_Store",
      "notes.txt"
    ];
    expect(picturesOf(kept)).toEqual([{ file: "2027.01.04-15.08.00.PNG" }, { file: "2027.01.04-15.10.12.png" }]);
  });

  test("are a frame of its first video when it kept no image", () => {
    expect(picturesOf(["b.mov", "a.mp4", "c.gif"])).toEqual([{ file: "a.mp4" }]);
  });

  test("are none when nothing was kept", () => {
    expect(picturesOf([".DS_Store"])).toEqual([]);
    expect(picturesOf([])).toEqual([]);
  });

  test("are what pictures.json lists, in its order, when it lists the Day", () => {
    const planned = ["b.png", { file: "a.mp4", at: 0.5, crop: "1904:948:42:120" }];
    expect(picturesOf(["a.mp4", "b.png", "c.png"], planned)).toEqual([
      { file: "b.png" },
      { file: "a.mp4", at: 0.5, crop: "1904:948:42:120" }
    ]);
  });
});

describe("pictures.json", () => {
  test("lists Days by their two-digit day", () => {
    const plan = readPlan(JSON.stringify({ "04": ["b.png", "a.png"], "31": [{ file: "a.mp4", at: 0.85 }] }));
    expect(Object.keys(plan).sort()).toEqual(["04", "31"]);
  });

  test("is refused when it says something the script can't do", () => {
    expect(() => readPlan("[]")).toThrow("not an object of days");
    expect(() => readPlan(JSON.stringify({ "4": ["a.png"] }))).toThrow(`"4" isn't a day`);
    expect(() => readPlan(JSON.stringify({ "32": ["a.png"] }))).toThrow(`"32" isn't a day`);
    expect(() => readPlan(JSON.stringify({ "04": "a.png" }))).toThrow("isn't a list");
    expect(() => readPlan(JSON.stringify({ "04": [{ at: 0.5 }] }))).toThrow("without a file");
    expect(() => readPlan(JSON.stringify({ "04": [{ file: "a.mp4", at: 1.5 }] }))).toThrow("outside 0 to 1");
    expect(() => readPlan(JSON.stringify({ "04": [{ file: "a.mp4", crop: "half" }] }))).toThrow("isn't w:h:x:y");
  });
});
