/**
 * A phone held up as a window onto the scene: which way its camera looks, from the phone's orientation as a
 * `deviceorientation` event gives it. The camera looks out of the back of the phone, and its up is the screen's up
 * however the screen has turned. The rotation is the one three.js's DeviceOrientationControls used, turned into
 * Camera3D's yaw, pitch and roll (world y up; yaw 0 looks along +z, yaw grows turning right).
 */

/** A camera's heading in Camera3D's terms, in radians. */
export interface Look {
  yaw: number;
  pitch: number;
  roll: number;
}

type Quat = readonly [number, number, number, number];
type Vec = readonly [number, number, number];

const multiply = ([ax, ay, az, aw]: Quat, [bx, by, bz, bw]: Quat): Quat => [
  ax * bw + aw * bx + ay * bz - az * by,
  ay * bw + aw * by + az * bx - ax * bz,
  az * bw + aw * bz + ax * by - ay * bx,
  aw * bw - ax * bx - ay * by - az * bz
];

const rotate = ([qx, qy, qz, qw]: Quat, [x, y, z]: Vec): Vec => {
  const ix = qw * x + qy * z - qz * y;
  const iy = qw * y + qz * x - qx * z;
  const iz = qw * z + qx * y - qy * x;
  const iw = -qx * x - qy * y - qz * z;
  return [
    ix * qw + iw * -qx + iy * -qz - iz * -qy,
    iy * qw + iw * -qy + iz * -qx - ix * -qz,
    iz * qw + iw * -qz + ix * -qy - iy * -qx
  ];
};

/** The camera turned to look out of the back of the phone rather than out of its top: -90° about x. */
const BACK: Quat = [-Math.SQRT1_2, 0, 0, Math.SQRT1_2];
const RADIANS = Math.PI / 180;

/**
 * The look of a phone whose orientation is `alpha`, `beta`, `gamma` (degrees, as the event gives them: intrinsic
 * z-x'-y'') with its screen turned `screenAngle` degrees (`screen.orientation.angle`). Yaw is relative to wherever
 * alpha counts from, which is arbitrary unless the event is absolute.
 */
export function deviceLook(alpha: number, beta: number, gamma: number, screenAngle: number): Look {
  // The device's rotation, as Euler angles (beta, alpha, -gamma) in y-x-z order in three.js's y-up world.
  const x = (beta * RADIANS) / 2;
  const y = (alpha * RADIANS) / 2;
  const z = (-gamma * RADIANS) / 2;
  const [c1, c2, c3] = [Math.cos(x), Math.cos(y), Math.cos(z)];
  const [s1, s2, s3] = [Math.sin(x), Math.sin(y), Math.sin(z)];
  const device: Quat = [
    s1 * c2 * c3 + c1 * s2 * s3,
    c1 * s2 * c3 - s1 * c2 * s3,
    c1 * c2 * s3 - s1 * s2 * c3,
    c1 * c2 * c3 + s1 * s2 * s3
  ];
  const half = (-screenAngle * RADIANS) / 2;
  const camera = multiply(multiply(device, BACK), [0, 0, Math.sin(half), Math.cos(half)]);

  // three.js's camera looks along -z with x right; Camera3D's along +z with x right: z flips.
  const [fx, fy, fz] = rotate(camera, [0, 0, -1]);
  const [rx, ry, rz] = rotate(camera, [1, 0, 0]);
  const forward: Vec = [fx, fy, -fz];
  const right: Vec = [rx, ry, -rz];

  const yaw = Math.atan2(forward[0], forward[2]);
  const pitch = Math.asin(Math.max(-1, Math.min(1, forward[1])));
  // Roll is how far the camera's right has turned from the level right, towards its up (as Camera3D applies it).
  const level: Vec = [Math.cos(yaw), 0, -Math.sin(yaw)];
  const up: Vec = [
    forward[1] * level[2] - forward[2] * level[1],
    forward[2] * level[0] - forward[0] * level[2],
    forward[0] * level[1] - forward[1] * level[0]
  ];
  const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const roll = Math.atan2(dot(right, up), dot(right, level));
  return { yaw, pitch, roll };
}

/** The screen's turn from its natural orientation, in degrees: 0, 90, 180 or 270. */
export function screenAngle(): number {
  if (typeof screen !== "undefined" && screen.orientation) return screen.orientation.angle;
  // Older Safari has only the deprecated window.orientation (-90, 0, 90, 180).
  const legacy = (window as { orientation?: number }).orientation;
  return typeof legacy === "number" ? (legacy + 360) % 360 : 0;
}

/** The smallest turn from angle `a` to angle `b`, in radians: across the ±π seam the short way. */
export function turnBetween(a: number, b: number): number {
  return Math.atan2(Math.sin(b - a), Math.cos(b - a));
}
