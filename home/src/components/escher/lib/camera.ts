import type { CameraPoint } from "./projection";

/** A position in the world: y is up. */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Basis {
  right: Vec3;
  up: Vec3;
  fwd: Vec3;
}

/**
 * A position plus a yaw and pitch view, as the plotter sketch's Camera3D (`MC_Escher/lib/Camera3D.js`). World y is up;
 * camera space is x right, y up, z forward. Roll is derived, never steered: it stays 0 here.
 */
export class Camera3D {
  pos: Vec3 = { x: 0, y: 0, z: 0 };
  yaw = 0;
  pitch = 0;
  roll = 0;

  reset(pos: Vec3 = { x: 0, y: 0, z: 0 }, yawDeg = 0, pitchDeg = 0): void {
    this.pos = { ...pos };
    this.yaw = (yawDeg * Math.PI) / 180;
    this.pitch = (pitchDeg * Math.PI) / 180;
    this.roll = 0;
  }

  look(dYaw: number, dPitch: number): void {
    this.yaw += dYaw;
    const limit = Math.PI / 2 - 0.01;
    this.pitch = Math.max(-limit, Math.min(limit, this.pitch + dPitch));
  }

  /** Moves in the horizontal plane relative to the heading, plus straight up or down. */
  move(dRight: number, dUp: number, dForward: number): void {
    const sy = Math.sin(this.yaw);
    const cy = Math.cos(this.yaw);
    this.pos.x += dRight * cy + dForward * sy;
    this.pos.z += -dRight * sy + dForward * cy;
    this.pos.y += dUp;
  }

  /** Moves along the view itself: its right, its up and where it looks, pitch and roll included. */
  slide(dRight: number, dUp: number, dForward: number): void {
    const { right, up, fwd } = this.basis();
    this.pos.x += right.x * dRight + up.x * dUp + fwd.x * dForward;
    this.pos.y += right.y * dRight + up.y * dUp + fwd.y * dForward;
    this.pos.z += right.z * dRight + up.z * dUp + fwd.z * dForward;
  }

  basis(): Basis {
    const sy = Math.sin(this.yaw);
    const cy = Math.cos(this.yaw);
    const sp = Math.sin(this.pitch);
    const cp = Math.cos(this.pitch);
    const fwd = { x: sy * cp, y: sp, z: cy * cp };
    let right = { x: cy, y: 0, z: -sy };
    let up = {
      x: fwd.y * right.z - fwd.z * right.y,
      y: fwd.z * right.x - fwd.x * right.z,
      z: fwd.x * right.y - fwd.y * right.x
    };
    if (this.roll) {
      const cr = Math.cos(this.roll);
      const sr = Math.sin(this.roll);
      const turned = { x: right.x * cr + up.x * sr, y: right.y * cr + up.y * sr, z: right.z * cr + up.z * sr };
      up = { x: up.x * cr - right.x * sr, y: up.y * cr - right.y * sr, z: up.z * cr - right.z * sr };
      right = turned;
    }
    return { right, up, fwd };
  }

  /** A world point in camera space. Pass a cached `basis()` when projecting many points. */
  toCam(px: number, py: number, pz: number, basis: Basis = this.basis()): CameraPoint {
    const tx = px - this.pos.x;
    const ty = py - this.pos.y;
    const tz = pz - this.pos.z;
    return {
      x: tx * basis.right.x + ty * basis.right.y + tz * basis.right.z,
      y: tx * basis.up.x + ty * basis.up.y + tz * basis.up.z,
      z: tx * basis.fwd.x + ty * basis.fwd.y + tz * basis.fwd.z
    };
  }
}
