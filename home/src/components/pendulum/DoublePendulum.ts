import * as THREE from "three";
import { tracerFragmentShader, tracerVertexShader } from "./shaders/tracer";
import { toHexColor } from "@/lib/hex-color";
import { DAMPING, DEFAULTS, FADE_TIME, GRAVITY, TRAIL_LENGTH, type PendulumSettings } from "./settings";

const MASS1 = 1;
const MASS2 = 1;
/** Joint radius, as a share of an arm's length. The hinge is a ring just inside it. */
const JOINT_RADIUS = 0.05;
const HINGE_INNER_RADIUS = 0.04;
const ORIGIN = new THREE.Vector2();

function clamp(value: number, { min, max }: { min: number; max: number }): number {
  return Math.min(max, Math.max(min, value));
}

function armGeometry(): THREE.BufferGeometry {
  return new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
}

function placeArm(arm: THREE.Line, from: THREE.Vector2, to: THREE.Vector2) {
  const position = arm.geometry.getAttribute("position");
  position.setXYZ(0, from.x, from.y, 0);
  position.setXYZ(1, to.x, to.y, 0);
  position.needsUpdate = true;
}

/** Dots left behind by one joint, newest first, each fading out. The buffers are sized once, for the longest trail. */
class Trail {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly positions = new THREE.BufferAttribute(new Float32Array(TRAIL_LENGTH.max * 3), 3);
  private readonly alphas = new THREE.BufferAttribute(new Float32Array(TRAIL_LENGTH.max), 1);
  private count = 0;

  constructor() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", this.positions.setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute("alpha", this.alphas.setUsage(THREE.DynamicDrawUsage));
    geometry.setDrawRange(0, 0);
    const material = new THREE.ShaderMaterial({
      vertexShader: tracerVertexShader,
      fragmentShader: tracerFragmentShader,
      uniforms: { color: { value: new THREE.Color() } },
      transparent: true,
      depthWrite: false
    });
    this.points = new THREE.Points(geometry, material);
    // Its extent changes every frame, so never cull it.
    this.points.frustumCulled = false;
  }

  setColor(color: string) {
    this.points.material.uniforms.color.value.set(color);
  }

  /** Adds a dot at full strength, dropping the oldest beyond `length`. */
  push(x: number, y: number, length: number) {
    this.count = Math.min(this.count + 1, length);
    this.positions.array.copyWithin(3, 0, (this.count - 1) * 3);
    this.alphas.array.copyWithin(1, 0, this.count - 1);
    this.positions.setXYZ(0, x, y, 0);
    this.alphas.setX(0, 1);
    this.changed();
  }

  fade(factor: number) {
    for (let i = 0; i < this.count; i++) this.alphas.array[i] *= factor;
    this.changed();
  }

  /** Drops the dots beyond `length`. */
  limit(length: number) {
    if (this.count <= length) return;
    this.count = length;
    this.changed();
  }

  /** Scales every dot about the hinge, to follow a change in arm length. */
  scale(ratio: number) {
    for (let i = 0; i < this.count * 3; i++) this.positions.array[i] *= ratio;
    this.changed();
  }

  clear() {
    this.count = 0;
    this.changed();
  }

  dispose() {
    this.points.geometry.dispose();
    this.points.material.dispose();
  }

  private changed() {
    this.points.geometry.setDrawRange(0, this.count);
    this.positions.needsUpdate = true;
    this.alphas.needsUpdate = true;
  }
}

/**
 * Two equal arms hanging from a hinge at the origin, in CSS pixels with y up. While held, the bob
 * reaches for the pointer and the elbow bends to get it there; let go, it swings. It starts held,
 * so it follows the pointer until the first release.
 */
export class DoublePendulum {
  private armLength = 1;
  // Swing angles: 0 hangs straight down.
  private angle1 = 0;
  private angle2 = 0;
  private velocity1 = 0;
  private velocity2 = 0;
  private held = true;
  /** The pointer moved since the last update. */
  private aimed = false;
  private readonly target = new THREE.Vector2();
  private readonly elbow = new THREE.Vector2();
  private readonly bob = new THREE.Vector2();

  private gravity = DEFAULTS.gravity;
  private damping = DEFAULTS.damping;
  private trailLength = DEFAULTS.trailLength;
  private fadeTime = DEFAULTS.fadeTime;

  // Unit sizes; the meshes are scaled by the arm length.
  private readonly jointGeometry = new THREE.SphereGeometry(JOINT_RADIUS);
  private readonly hingeGeometry = new THREE.RingGeometry(HINGE_INNER_RADIUS, JOINT_RADIUS, 32);
  private readonly elbowMaterial = new THREE.MeshBasicMaterial();
  private readonly bobMaterial = new THREE.MeshBasicMaterial();
  /** The arms and the hinge, in the Paper's ink (see `setInk`). */
  private readonly lineMaterial = new THREE.LineBasicMaterial();
  private readonly hinge = new THREE.LineLoop(this.hingeGeometry, this.lineMaterial);
  private readonly elbowJoint = new THREE.Mesh(this.jointGeometry, this.elbowMaterial);
  private readonly bobJoint = new THREE.Mesh(this.jointGeometry, this.bobMaterial);
  private readonly upperArm = new THREE.Line(armGeometry(), this.lineMaterial);
  private readonly lowerArm = new THREE.Line(armGeometry(), this.lineMaterial);
  private readonly elbowTrail = new Trail();
  private readonly bobTrail = new Trail();

  constructor(scene: THREE.Scene) {
    this.upperArm.frustumCulled = false;
    this.lowerArm.frustumCulled = false;
    scene.add(
      this.hinge,
      this.elbowJoint,
      this.bobJoint,
      this.upperArm,
      this.lowerArm,
      this.elbowTrail.points,
      this.bobTrail.points
    );
    this.apply(DEFAULTS);
  }

  /** Takes new settings. Saved values outside what the Controls allow are pulled back in. */
  apply(settings: PendulumSettings) {
    this.gravity = clamp(settings.gravity, GRAVITY);
    this.damping = clamp(settings.damping, DAMPING);
    this.trailLength = Math.round(clamp(settings.trailLength, TRAIL_LENGTH));
    this.fadeTime = clamp(settings.fadeTime, FADE_TIME);
    this.elbowTrail.limit(this.trailLength);
    this.bobTrail.limit(this.trailLength);

    const elbowColor = toHexColor(settings.elbowColor) ?? DEFAULTS.elbowColor;
    const bobColor = toHexColor(settings.bobColor) ?? DEFAULTS.bobColor;
    this.elbowMaterial.color.set(elbowColor);
    this.elbowTrail.setColor(elbowColor);
    this.bobMaterial.color.set(bobColor);
    this.bobTrail.setColor(bobColor);
  }

  /** Draws the arms and the hinge in `ink`, the Paper's (any CSS colour). */
  setInk(ink: string) {
    this.lineMaterial.color.set(ink);
  }

  /** Sizes the arms, in pixels. The trails and the current pose scale with them. */
  setArmLength(length: number) {
    const ratio = length / this.armLength;
    this.armLength = length;
    for (const object of [this.hinge, this.elbowJoint, this.bobJoint]) object.scale.setScalar(length);
    this.elbowTrail.scale(ratio);
    this.bobTrail.scale(ratio);
    if (this.held) this.follow();
    else this.pose();
    this.place();
  }

  /** Where the pointer is, relative to the hinge. */
  aim(x: number, y: number) {
    this.target.set(x, y);
    this.aimed = true;
  }

  /** Takes hold of the pendulum, wiping its trails. */
  hold() {
    this.held = true;
    this.elbowTrail.clear();
    this.bobTrail.clear();
  }

  release() {
    this.held = false;
  }

  /**
   * Moves on one frame: a held pendulum follows the pointer, a free one swings, and both leave
   * trails that fade. While paused nothing swings or fades; a held pendulum still follows the
   * pointer when it moves. Returns whether anything changed.
   */
  update(seconds: number, paused: boolean): boolean {
    const aimed = this.aimed;
    this.aimed = false;
    if (paused && !(this.held && aimed)) return false;

    if (this.held) this.follow();
    else this.swing(seconds);
    this.place();
    this.elbowTrail.push(this.elbow.x, this.elbow.y, this.trailLength);
    this.bobTrail.push(this.bob.x, this.bob.y, this.trailLength);
    if (!paused) {
      // A dot is down to a thousandth of its strength after `fadeTime` seconds.
      const kept = Math.pow(0.001, seconds / this.fadeTime);
      this.elbowTrail.fade(kept);
      this.bobTrail.fade(kept);
    }
    return true;
  }

  dispose() {
    this.jointGeometry.dispose();
    this.hingeGeometry.dispose();
    this.upperArm.geometry.dispose();
    this.lowerArm.geometry.dispose();
    this.elbowMaterial.dispose();
    this.bobMaterial.dispose();
    this.lineMaterial.dispose();
    this.elbowTrail.dispose();
    this.bobTrail.dispose();
  }

  /** Bends the arms so the bob reaches toward the pointer, and stops the swing there. */
  private follow() {
    const reach = 2 * this.armLength;
    const distance = Math.hypot(this.target.x, this.target.y);
    // Out of reach: stretch toward it along the same line.
    const scale = distance > reach ? reach / distance : 1;
    const x = this.target.x * scale;
    const y = this.target.y * scale;

    if (distance * scale < 0.001) {
      // Right on the hinge: fold straight up.
      this.elbow.set(0, this.armLength);
      this.bob.set(0, reach);
    } else {
      // With equal arms the shoulder opens by acos(distance / reach) from the line to the target.
      const shoulder = Math.atan2(y, x) - Math.acos(Math.min(1, (distance * scale) / reach));
      this.elbow.set(this.armLength * Math.cos(shoulder), this.armLength * Math.sin(shoulder));
      this.bob.set(x, y);
    }

    // The same pose as swing angles, so letting go swings on from here.
    this.angle1 = Math.atan2(this.elbow.y, this.elbow.x) + Math.PI / 2;
    this.angle2 = Math.atan2(this.bob.y - this.elbow.y, this.bob.x - this.elbow.x) + Math.PI / 2;
    this.velocity1 = 0;
    this.velocity2 = 0;
  }

  /** One step of the double pendulum's equations of motion. */
  private swing(seconds: number) {
    const g = this.gravity;
    const l = this.armLength;
    const a1 = this.angle1;
    const a2 = this.angle2;
    const v1 = this.velocity1;

    const denominator = l * (2 * MASS1 + MASS2 - MASS2 * Math.cos(2 * a1 - 2 * a2));
    const acceleration1 = (-g * (2 * MASS1 + MASS2) * Math.sin(a1) - MASS2 * g * Math.sin(a1 - 2 * a2)) / denominator;
    const acceleration2 =
      (2 * Math.sin(a1 - a2) * (v1 * v1 * l * (MASS1 + MASS2) + g * (MASS1 + MASS2) * Math.cos(a1))) / denominator;

    // `damping` is the speed kept per sixtieth of a second, whatever the frame rate.
    const kept = Math.pow(this.damping, seconds * 60);
    this.velocity1 = (this.velocity1 + acceleration1 * seconds) * kept;
    this.velocity2 = (this.velocity2 + acceleration2 * seconds) * kept;
    this.angle1 += this.velocity1 * seconds;
    this.angle2 += this.velocity2 * seconds;
    this.pose();
  }

  /** Joint positions from the swing angles. */
  private pose() {
    const l = this.armLength;
    this.elbow.set(l * Math.sin(this.angle1), -l * Math.cos(this.angle1));
    this.bob.set(this.elbow.x + l * Math.sin(this.angle2), this.elbow.y - l * Math.cos(this.angle2));
  }

  private place() {
    this.elbowJoint.position.set(this.elbow.x, this.elbow.y, 0);
    this.bobJoint.position.set(this.bob.x, this.bob.y, 0);
    placeArm(this.upperArm, ORIGIN, this.elbow);
    placeArm(this.lowerArm, this.elbow, this.bob);
  }
}
