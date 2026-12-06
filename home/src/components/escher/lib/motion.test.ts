import { describe, expect, test } from "bun:test";
import { Camera3D } from "./camera";
import { deviceLook, turnBetween } from "./motion";

const DEG = Math.PI / 180;

/** Where a camera with this look points: its forward, right and up, rounded. */
function basisOf(look: { yaw: number; pitch: number; roll: number }) {
  const camera = new Camera3D();
  Object.assign(camera, look);
  const { fwd, right, up } = camera.basis();
  const round = (v: { x: number; y: number; z: number }) => [v.x, v.y, v.z].map((n) => Math.round(n * 1e6) / 1e6 + 0);
  return { fwd: round(fwd), right: round(right), up: round(up) };
}

describe("a phone as a window", () => {
  test("held upright in portrait, it looks level out of its back", () => {
    const look = deviceLook(0, 90, 0, 0);
    expect(look.yaw).toBeCloseTo(0, 9);
    expect(look.pitch).toBeCloseTo(0, 9);
    expect(look.roll).toBeCloseTo(0, 9);
    expect(basisOf(look)).toEqual({ fwd: [0, 0, 1], right: [1, 0, 0], up: [0, 1, 0] });
  });

  test("turned left, it looks left; tilted back, it looks down; flat on a table, straight down", () => {
    expect(deviceLook(30, 90, 0, 0).yaw).toBeCloseTo(-30 * DEG, 9);
    expect(deviceLook(-45, 90, 0, 0).yaw).toBeCloseTo(45 * DEG, 9);
    const tilted = deviceLook(0, 60, 0, 0);
    expect(tilted.pitch).toBeCloseTo(-30 * DEG, 9);
    expect(tilted.roll).toBeCloseTo(0, 9);
    expect(deviceLook(0, 0, 0, 0).pitch).toBeCloseTo(-90 * DEG, 6);
    expect(deviceLook(0, 120, 0, 0).pitch).toBeCloseTo(30 * DEG, 9);
  });

  test("held upright in landscape, the screen's turn keeps the view level", () => {
    // Top of the phone to the left, screen to the viewer, looking where portrait's alpha 0 looks.
    const landscape = deviceLook(90, 0, -90, 90);
    expect(turnBetween(0, landscape.yaw)).toBeCloseTo(0, 6);
    expect(landscape.pitch).toBeCloseTo(0, 6);
    expect(landscape.roll).toBeCloseTo(0, 6);
    // With the screen held in portrait, the same pose is the view rolled a quarter turn anticlockwise.
    const locked = deviceLook(90, 0, -90, 0);
    expect(locked.pitch).toBeCloseTo(0, 6);
    expect(locked.roll).toBeCloseTo(90 * DEG, 6);
    expect(basisOf(locked).right).toEqual([0, 1, 0]);
  });

  test("turns between angles the short way across the seam", () => {
    expect(turnBetween(170 * DEG, -170 * DEG)).toBeCloseTo(20 * DEG, 9);
    expect(turnBetween(-170 * DEG, 170 * DEG)).toBeCloseTo(-20 * DEG, 9);
  });
});
