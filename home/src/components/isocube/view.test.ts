import { describe, expect, test } from "bun:test";
import { arena, iso, key, type Cell } from "./game";
import {
  cutDown,
  cutHeight,
  depth,
  nearestStop,
  plumbUnder,
  QUARTER,
  stopIndex,
  SWING_SECONDS,
  swingAt,
  tallStructures,
  towardCamera,
  turnPan,
  turningBox,
  twistTurner,
  TWIST_THRESHOLD
} from "./view";

type XY = [number, number];

/** The outline a cube is drawn with from `angle`: the hull of its eight corners. */
function silhouette([c, r, z]: Cell, angle: number): XY[] {
  const corners: XY[] = [];
  for (const dc of [-0.5, 0.5])
    for (const dr of [-0.5, 0.5]) for (const dz of [-0.5, 0.5]) corners.push(iso([c + dc, r + dr, z + dz], angle));
  const sorted = corners.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: XY, a: XY, b: XY) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (points: XY[]) => {
    const kept: XY[] = [];
    for (const point of points) {
      while (kept.length >= 2 && cross(kept[kept.length - 2], kept[kept.length - 1], point) <= 1e-12) kept.pop();
      kept.push(point);
    }
    return kept.slice(0, -1);
  };
  return [...half(sorted), ...half([...sorted].reverse())];
}

/** Whether two convex outlines overlap by more than a touch. */
function overlap(a: XY[], b: XY[]): boolean {
  for (const shape of [a, b]) {
    for (let i = 0; i < shape.length; i++) {
      const [x0, y0] = shape[i];
      const [x1, y1] = shape[(i + 1) % shape.length];
      const length = Math.hypot(x1 - x0, y1 - y0);
      const along = (points: XY[]) => points.map(([x, y]) => (x * (y1 - y0) - y * (x1 - x0)) / length);
      const [pa, pb] = [along(a), along(b)];
      if (Math.max(...pa) <= Math.min(...pb) + 1e-6 || Math.max(...pb) <= Math.min(...pa) + 1e-6) return false;
    }
  }
  return true;
}

const ANGLES = [
  ...Array.from({ length: 49 }, (_, n) => (n * 2 * Math.PI) / 48),
  ...Array.from({ length: 12 }, (_, n) => 0.37 + n * 0.53)
];

describe("the stops", () => {
  test("are a quarter turn apart, and a turn settles on the nearest", () => {
    expect(nearestStop(0.4 * QUARTER)).toBe(0);
    expect(nearestStop(0.6 * QUARTER)).toBe(QUARTER);
    expect(nearestStop(-1.7 * QUARTER)).toBe(-2 * QUARTER);
    expect(stopIndex(-QUARTER)).toBe(3);
    expect(stopIndex(5 * QUARTER)).toBe(1);
    expect(stopIndex(2.4 * QUARTER)).toBe(2);
  });

  test("look from each corner of the arena in turn: q swings the near side left", () => {
    const corner = (angle: number) => towardCamera(angle).map((v) => Math.sign(Math.round(v * 1e9)));
    expect(corner(0)).toEqual([1, 1]);
    expect(corner(QUARTER)).toEqual([1, -1]);
    expect(corner(2 * QUARTER)).toEqual([-1, -1]);
    expect(corner(-QUARTER)).toEqual([-1, 1]);
    // The near corner of the floor, drawn at the bottom from the start, heads left as q turns it.
    const near: Cell = [5, 5, -1];
    expect(iso(near, 0)[0]).toBeCloseTo(0, 9);
    expect(iso(near, 0.1)[0]).toBeLessThan(0);
  });
});

describe("the painter's order", () => {
  test("from any angle, any two cubes that overlap as drawn differ along every axis the way the camera looks", () => {
    const origin: Cell = [0, 0, 0];
    const others: Cell[] = [];
    for (let c = -2; c <= 2; c++) for (let r = -2; r <= 2; r++) for (let z = -2; z <= 2; z++) others.push([c, r, z]);
    others.push([3, -1, 4], [-4, 2, -3], [1, 5, -4]);
    let overlaps = 0;
    for (const angle of ANGLES) {
      const toward = [Math.cos(angle) + Math.sin(angle), Math.cos(angle) - Math.sin(angle), 1];
      const drawn = silhouette(origin, angle);
      for (const other of others) {
        if (key(other) === key(origin) || !overlap(drawn, silhouette(other, angle))) continue;
        overlaps++;
        const ways = other.map((v, axis) => Math.sign(v * toward[axis])).filter((way, axis) => other[axis] !== 0);
        const inFront = ways[0];
        expect(ways.every((way) => way === inFront)).toBe(true);
        expect(Math.sign(depth(other, angle) - depth(origin, angle))).toBe(inFront);
      }
    }
    expect(overlaps).toBeGreaterThan(1000);
  });

  test("from the opening side, stacks after what's under them and the near rows after the far", () => {
    expect(depth([0, 0, 1], 0)).toBeGreaterThan(depth([0, 0, 0], 0));
    expect(depth([1, 0, 0], 0)).toBeGreaterThan(depth([0, 0, 0], 0));
    expect(depth([0, 1, 0], 0)).toBeGreaterThan(depth([0, 0, 0], 0));
    // From the back, the other way across the floor, and still up.
    expect(depth([1, 0, 0], 2 * QUARTER)).toBeLessThan(depth([0, 0, 0], 2 * QUARTER));
    expect(depth([0, 0, 1], 2 * QUARTER)).toBeGreaterThan(depth([0, 0, 0], 2 * QUARTER));
  });
});

describe("turning the view", () => {
  test("keeps the floor under the middle of the Stage put, as a map turns under a pin", () => {
    const side = 35;
    for (const [c, r] of [
      [2, -3],
      [-4.5, 1.25],
      [0, 6]
    ]) {
      for (const angle of [0, 0.7, QUARTER, 4.1]) {
        // The pan that draws the floor's (c, r) at the middle, at `angle`.
        const pan = (at: number) => iso([c, r, 0], at).map((v) => -v * side);
        const [panX, panY] = pan(angle);
        for (const delta of [QUARTER, -QUARTER, 0.3, Math.PI]) {
          const [turnedX, turnedY] = turnPan(panX, panY, delta);
          const [x, y] = pan(angle + delta);
          expect(turnedX).toBeCloseTo(x, 9);
          expect(turnedY).toBeCloseTo(y, 9);
        }
      }
    }
  });

  test("leaves the pan where it was after a whole turn, and an unpanned view unpanned", () => {
    let [x, y] = [120, -45];
    for (let n = 0; n < 4; n++) [x, y] = turnPan(x, y, QUARTER);
    expect(x).toBeCloseTo(120, 9);
    expect(y).toBeCloseTo(-45, 9);
    expect(turnPan(0, 0, 1.2)).toEqual([0, 0]);
  });

  test("fits the arena from every side at one scale: the box holds every corner from any angle, tightly", () => {
    const cells = arena().map(({ cell }) => cell);
    const box = turningBox(cells);
    let [widest, highest, lowest] = [0, Infinity, -Infinity];
    for (let degree = 0; degree < 360; degree += 0.5) {
      const angle = (degree * Math.PI) / 180;
      for (const [c, r, z] of cells)
        for (const dc of [-0.5, 0.5])
          for (const dr of [-0.5, 0.5])
            for (const dz of [-0.5, 0.5]) {
              const [x, y] = iso([c + dc, r + dr, z + dz], angle);
              widest = Math.max(widest, Math.abs(x));
              highest = Math.min(highest, y);
              lowest = Math.max(lowest, y);
            }
    }
    expect(widest).toBeLessThanOrEqual(box.halfWidth + 1e-9);
    expect(highest).toBeGreaterThanOrEqual(box.minY - 1e-9);
    expect(lowest).toBeLessThanOrEqual(box.maxY + 1e-9);
    expect(box.halfWidth - widest).toBeLessThan(1e-3);
    expect(highest - box.minY).toBeLessThan(1e-3);
    expect(box.maxY - lowest).toBeLessThan(1e-3);
    // As tall as the arena is from the opening side, so a Stage that fits it by height draws it at today's scale.
    expect(box.maxY - box.minY).toBeCloseTo(20, 9);
  });
});

describe("the swing", () => {
  test("from rest eases in and out to the stop, and lands on it at rest", () => {
    const swing = { from: 0, to: QUARTER, velocity: 0 };
    expect(swingAt(swing, 0)).toEqual({ angle: 0, velocity: 0, done: false });
    expect(swingAt(swing, SWING_SECONDS / 2).angle).toBeCloseTo(QUARTER / 2, 9);
    expect(swingAt(swing, SWING_SECONDS * 0.1).velocity).toBeLessThan(swingAt(swing, SWING_SECONDS / 2).velocity);
    expect(swingAt(swing, SWING_SECONDS)).toEqual({ angle: QUARTER, velocity: 0, done: true });
    expect(swingAt(swing, 5)).toEqual({ angle: QUARTER, velocity: 0, done: true });
  });

  test("a press while it swings heads on to the next stop without stopping in between, or overshooting", () => {
    const first = { from: 0, to: QUARTER, velocity: 0 };
    const pressed = swingAt(first, SWING_SECONDS * 0.4);
    const second = { from: pressed.angle, to: 2 * QUARTER, velocity: pressed.velocity };
    let last = pressed.angle;
    for (let t = 0; t < SWING_SECONDS; t += SWING_SECONDS / 60) {
      const now = swingAt(second, t);
      expect(now.velocity).toBeGreaterThan(0);
      expect(now.angle).toBeGreaterThanOrEqual(last);
      expect(now.angle).toBeLessThanOrEqual(2 * QUARTER);
      last = now.angle;
    }
    // In step with how fast it was going when pressed.
    expect(swingAt(second, 0).velocity).toBeCloseTo(pressed.velocity, 9);
    expect(swingAt(second, SWING_SECONDS).angle).toBe(2 * QUARTER);
  });
});

describe("a twist", () => {
  test("turns nothing until it has gone the threshold either way, then all of it beyond, without a jump", () => {
    const turn = twistTurner();
    const step = TWIST_THRESHOLD / 4;
    expect([turn(step), turn(step), turn(-step), turn(step), turn(step)]).toEqual([0, 0, 0, 0, 0]);
    // Now at three steps: the next two cross the threshold by one step's worth.
    turn(step);
    expect(turn(step)).toBeCloseTo(step, 12);
    expect(turn(-0.3)).toBe(-0.3);

    const other = twistTurner();
    expect(other(-TWIST_THRESHOLD - 0.1)).toBeCloseTo(-0.1, 12);
  });
});

describe("the cut-away", () => {
  const structures = arena();
  const tall = tallStructures(structures);
  const wall = tall.get(key([0, -6, 3]))!;
  const back = tall.get(key([-5, -5, 0]))!;
  const left = tall.get(key([-5, 5, 7]))!;

  test("knows the wall and the two columns, and leaves the floor and the line alone", () => {
    expect(new Set(tall.values()).size).toBe(3);
    expect(tall.has(key([0, 0, -1]))).toBe(false);
    expect(tall.has(key([0, 3, 0]))).toBe(false);
    expect(wall).toMatchObject({ c: [-5.5, 5.5], r: [-6.5, -5.5], bottom: -0.5, top: 5.5 });
    expect(back).toMatchObject({ c: [-5.5, -4.5], r: [-5.5, -4.5], top: 7.5 });
  });

  test("cuts down what stands on the near side at each stop, to its first course", () => {
    const cutAt = (stop: number) =>
      [wall, back, left].map((each) => Math.round(cutDown(each, stop * QUARTER) * 1e9) / 1e9);
    expect(cutAt(0)).toEqual([0, 0, 0]);
    expect(cutAt(1)).toEqual([1, 0, 0]);
    expect(cutAt(2)).toEqual([1, 1, 0]);
    expect(cutAt(-1)).toEqual([0, 0, 1]);
    expect(cutHeight(wall, QUARTER)).toBeCloseTo(0.5, 9);
    expect(cutHeight(back, 2 * QUARTER)).toBeCloseTo(0.5, 9);
    expect(cutHeight(wall, 0)).toBe(5.5);
    expect(cutHeight(left, QUARTER)).toBe(7.5);
  });

  test("sinks as it swings to the front, and rises again as it leaves", () => {
    let last = 0;
    for (let n = 0; n <= 40; n++) {
      const cut = cutDown(back, QUARTER + (n / 40) * QUARTER);
      expect(cut).toBeGreaterThanOrEqual(last - 1e-12);
      last = cut;
    }
    expect(cutDown(back, 1.25 * QUARTER)).toBeGreaterThan(0);
    expect(cutDown(back, 1.25 * QUARTER)).toBeLessThan(1);
    for (let n = 0; n <= 40; n++) {
      const cut = cutDown(back, 2 * QUARTER + (n / 40) * QUARTER);
      expect(cut).toBeLessThanOrEqual(last + 1e-12);
      last = cut;
    }
    expect(last).toBeCloseTo(0, 12);
  });
});

describe("a plumb line", () => {
  const structures = arena();
  const occupied = new Set(structures.map(({ cell }) => key(cell)));

  test("runs down to the floor from an apple up in the air, a dash a level", () => {
    expect(plumbUnder([2, 1, 4], occupied, -1)).toBe(-1);
  });

  test("isn't there for what rests on something", () => {
    expect(plumbUnder([2, 1, 0], occupied, -1)).toBeNull();
    expect(plumbUnder([-4, 3, 1], occupied, -1)).toBeNull();
  });

  test("stops at whatever is under it, the snake included", () => {
    const withSnake = new Set([...occupied, key([1, 1, 1])]);
    expect(plumbUnder([1, 1, 5], withSnake, -1)).toBe(1);
    // Over the wall, onto its top.
    expect(plumbUnder([0, -6, 9], occupied, -1)).toBe(5);
  });

  test("off the floor, runs down to the floor's height", () => {
    expect(plumbUnder([8, 0, 3], occupied, -1)).toBe(-1);
    expect(plumbUnder([8, 0, 0], occupied, -1)).toBeNull();
  });
});
