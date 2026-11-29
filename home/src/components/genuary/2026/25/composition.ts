import type { Port2DProps, PortSettings, PortSketch } from "@/components/genuary/port/PortCanvas";

/*
 * Genuary 2026, day 25, "Organic Geometry": differential line growth. A closed line of nodes, each pushed away from
 * the nodes near it and pulled toward the middle of its two neighbours, splits any edge grown too long with a new node
 * at its midpoint, so the loop grows and folds like coral or a brain. Ported from the January sketch as written; it
 * finds each node's near neighbours on a grid rather than among them all, visiting the same pairs in the same order,
 * so it grows the same far sooner.
 */

export const SETTINGS: PortSettings = { dimensions: [1280, 720], animate: true };

/** January drew at 60 frames a second and grew the line a step a frame. */
export const STEPS_PER_SECOND = 60;

/** The forces and growth January's presets set. */
export interface Forces {
  maxForce: number;
  maxSpeed: number;
  desiredSeparation: number;
  separationCohesionRatio: number;
  maxEdgeLen: number;
}

export const PRESETS: Record<string, Forces> = {
  default: { maxForce: 0.2, maxSpeed: 2, desiredSeparation: 10, separationCohesionRatio: 1.1, maxEdgeLen: 5 },
  tight: { maxForce: 0.15, maxSpeed: 1.0, desiredSeparation: 15, separationCohesionRatio: 1.3, maxEdgeLen: 3 },
  chaotic: { maxForce: 0.3, maxSpeed: 3.0, desiredSeparation: 7, separationCohesionRatio: 0.9, maxEdgeLen: 8 },
  dense: { maxForce: 0.25, maxSpeed: 2.5, desiredSeparation: 8, separationCohesionRatio: 1.2, maxEdgeLen: 3 },
  organic: { maxForce: 0.18, maxSpeed: 1.5, desiredSeparation: 12, separationCohesionRatio: 1.0, maxEdgeLen: 4 },
  coral: { maxForce: 0.22, maxSpeed: 1.8, desiredSeparation: 6, separationCohesionRatio: 1.4, maxEdgeLen: 4 }
};

/** January's parameters: the forces, how the line starts and how far it grows, and its look. */
export interface Params extends Forces {
  /** Nodes and radius of the circle the line starts as. */
  nodesStart: number;
  rayStart: number;
  maxNodes: number;
  backgroundColor: string;
  strokeColor: string;
  strokeWeight: number;
  showNodes: boolean;
  fillShape: boolean;
  fillColor: string;
  fillOpacity: number;
}

export const JANUARY: Params = {
  ...PRESETS.default,
  nodesStart: 20,
  rayStart: 10,
  maxNodes: 5000,
  backgroundColor: "#000510",
  strokeColor: "#fffadc",
  strokeWeight: 1,
  showNodes: false,
  fillShape: false,
  fillColor: "#1a2030",
  fillOpacity: 0.3
};

class Vec2 {
  constructor(
    public x = 0,
    public y = 0
  ) {}
  static random(random: () => number) {
    const angle = random() * Math.PI * 2;
    return new Vec2(Math.cos(angle), Math.sin(angle));
  }
  static sub(a: Vec2, b: Vec2) {
    return new Vec2(a.x - b.x, a.y - b.y);
  }
  static add(a: Vec2, b: Vec2) {
    return new Vec2(a.x + b.x, a.y + b.y);
  }
  clone() {
    return new Vec2(this.x, this.y);
  }
  add(v: Vec2) {
    this.x += v.x;
    this.y += v.y;
    return this;
  }
  sub(v: Vec2) {
    this.x -= v.x;
    this.y -= v.y;
    return this;
  }
  mult(s: number) {
    this.x *= s;
    this.y *= s;
    return this;
  }
  div(s: number) {
    if (s !== 0) {
      this.x /= s;
      this.y /= s;
    }
    return this;
  }
  mag() {
    return Math.sqrt(this.x * this.x + this.y * this.y);
  }
  normalize() {
    const m = this.mag();
    if (m > 0) this.div(m);
    return this;
  }
  setMag(m: number) {
    return this.normalize().mult(m);
  }
  limit(max: number) {
    if (this.mag() > max) this.setMag(max);
    return this;
  }
  dist(v: Vec2) {
    return Math.sqrt((this.x - v.x) ** 2 + (this.y - v.y) ** 2);
  }
}

class Node {
  position: Vec2;
  velocity: Vec2;
  acceleration = new Vec2(0, 0);
  constructor(
    x: number,
    y: number,
    public maxSpeed: number,
    public maxForce: number,
    random: () => number
  ) {
    this.position = new Vec2(x, y);
    this.velocity = Vec2.random(random);
  }
  applyForce(force: Vec2) {
    this.acceleration.add(force);
  }
  update() {
    this.velocity.add(this.acceleration);
    this.velocity.limit(this.maxSpeed);
    this.position.add(this.velocity);
    this.acceleration.mult(0);
  }
  seek(target: Vec2) {
    const desired = Vec2.sub(target, this.position);
    desired.setMag(this.maxSpeed);
    const steer = Vec2.sub(desired, this.velocity);
    steer.limit(this.maxForce);
    return steer;
  }
}

export class DifferentialLine {
  nodes: Node[] = [];
  private forces: Forces;
  private maxNodes: number;

  constructor(
    params: Params,
    private random: () => number
  ) {
    this.forces = { ...params };
    this.maxNodes = params.maxNodes;
  }

  /** The forces and growth as they now stand, for every node, as January's controls set them while it grew. */
  updateParams(params: Params) {
    this.forces = { ...params };
    this.maxNodes = params.maxNodes;
    for (const node of this.nodes) {
      node.maxSpeed = params.maxSpeed;
      node.maxForce = params.maxForce;
    }
  }

  addNode(x: number, y: number) {
    this.nodes.push(new Node(x, y, this.forces.maxSpeed, this.forces.maxForce, this.random));
  }

  /** One step: every node pushed and pulled and moved, then each edge grown too long split at its midpoint. */
  run() {
    this.differentiate();
    this.growth();
  }

  private growth() {
    if (this.nodes.length >= this.maxNodes) return;
    const newNodes: { index: number; node: Node }[] = [];
    for (let i = 0; i < this.nodes.length; i++) {
      const n1 = this.nodes[i];
      const n2 = this.nodes[(i + 1) % this.nodes.length];
      const d = n1.position.dist(n2.position);
      if (d > this.forces.maxEdgeLen && this.nodes.length + newNodes.length < this.maxNodes) {
        const mid = Vec2.add(n1.position, n2.position).div(2);
        newNodes.push({
          index: i + 1 + newNodes.length,
          node: new Node(mid.x, mid.y, this.forces.maxSpeed, this.forces.maxForce, this.random)
        });
      }
    }
    for (const { index, node } of newNodes) this.nodes.splice(index, 0, node);
  }

  private differentiate() {
    const separationForces = this.getSeparationForces();
    const cohesionForces = this.getEdgeCohesionForces();
    for (let i = 0; i < this.nodes.length; i++) {
      this.nodes[i].applyForce(separationForces[i].clone().mult(this.forces.separationCohesionRatio));
      this.nodes[i].applyForce(cohesionForces[i]);
      this.nodes[i].update();
    }
  }

  /**
   * Each node's push from the nodes nearer than the separation, averaged and steered toward, as January summed it:
   * pair by pair, each later node in order. Only nodes in the same or a neighbouring grid square can be that near.
   */
  private getSeparationForces() {
    const n = this.nodes.length;
    const separation = this.forces.desiredSeparation;
    const sqDesiredSeparation = separation ** 2;
    const separateForces = Array.from({ length: n }, () => new Vec2(0, 0));
    const nearNodes = new Array<number>(n).fill(0);
    const cells = new Map<string, number[]>();
    const cellOf = (node: Node) => [Math.floor(node.position.x / separation), Math.floor(node.position.y / separation)];
    this.nodes.forEach((node, i) => {
      const key = cellOf(node).join();
      const cell = cells.get(key);
      if (cell) cell.push(i);
      else cells.set(key, [i]);
    });
    for (let i = 0; i < n; i++) {
      const nodei = this.nodes[i];
      const [cx, cy] = cellOf(nodei);
      const later: number[] = [];
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++)
          for (const j of cells.get(`${cx + dx},${cy + dy}`) ?? []) if (j > i) later.push(j);
      later.sort((a, b) => a - b);
      for (const j of later) {
        const nodej = this.nodes[j];
        const ddx = nodej.position.x - nodei.position.x;
        const ddy = nodej.position.y - nodei.position.y;
        const sqD = ddx * ddx + ddy * ddy;
        if (sqD > 0 && sqD < sqDesiredSeparation) {
          const forceij = Vec2.sub(nodei.position, nodej.position).normalize().div(Math.sqrt(sqD));
          if (forceij.mag() > 0) {
            separateForces[i].add(forceij);
            separateForces[j].sub(forceij);
            nearNodes[i]++;
            nearNodes[j]++;
          }
        }
      }
      if (nearNodes[i] > 0) separateForces[i].div(nearNodes[i]);
      if (separateForces[i].mag() > 0) {
        separateForces[i].setMag(this.forces.maxSpeed);
        separateForces[i].sub(nodei.velocity);
        separateForces[i].limit(this.forces.maxForce);
      }
    }
    return separateForces;
  }

  /** Each node's pull toward the midpoint of its two neighbours along the line. */
  private getEdgeCohesionForces() {
    const n = this.nodes.length;
    return this.nodes.map((node, i) => {
      const prev = this.nodes[(i - 1 + n) % n];
      const next = this.nodes[(i + 1) % n];
      return node.seek(Vec2.add(prev.position, next.position).div(2));
    });
  }
}

/** January's start: `nodesStart` nodes on a circle of `rayStart` about the middle, each moving off at random. */
export function createLine(params: Params, width: number, height: number, random: () => number): DifferentialLine {
  const line = new DifferentialLine(params, random);
  const angInc = (Math.PI * 2) / params.nodesStart;
  for (let a = 0; a < Math.PI * 2; a += angInc)
    line.addNode(width / 2 + Math.cos(a) * params.rayStart, height / 2 + Math.sin(a) * params.rayStart);
  return line;
}

/** January's frame: its ground, the line's fill if asked, the line, and its nodes if asked. */
export function drawLine(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  line: DifferentialLine,
  params: Params
) {
  ctx.fillStyle = params.backgroundColor;
  ctx.fillRect(0, 0, width, height);
  const { nodes } = line;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (params.fillShape && nodes.length > 2) {
    ctx.beginPath();
    ctx.moveTo(nodes[0].position.x, nodes[0].position.y);
    for (let i = 1; i < nodes.length; i++) ctx.lineTo(nodes[i].position.x, nodes[i].position.y);
    ctx.closePath();
    ctx.fillStyle = params.fillColor;
    ctx.globalAlpha = params.fillOpacity;
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.strokeStyle = params.strokeColor;
  ctx.lineWidth = params.strokeWeight;
  ctx.beginPath();
  if (nodes.length > 0) {
    ctx.moveTo(nodes[0].position.x, nodes[0].position.y);
    for (let i = 1; i < nodes.length; i++) ctx.lineTo(nodes[i].position.x, nodes[i].position.y);
    ctx.closePath();
  }
  ctx.stroke();
  if (params.showNodes) {
    ctx.fillStyle = params.strokeColor;
    for (const node of nodes) {
      ctx.beginPath();
      ctx.arc(node.position.x, node.position.y, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** A line growing, and the steps it owes the clock. */
export interface World {
  line: DifferentialLine;
  pending: number;
}

/** The most steps a frame catches up: a large line slows down rather than stalling the page. */
const MOST_STEPS_A_FRAME = 4;

/** Starts the line over, as January's reset did: a new circle, from the parameters as they stand. */
export function startOver(world: World, params: Params, random: () => number): void {
  world.line = createLine(params, SETTINGS.dimensions[0], SETTINGS.dimensions[1], random);
  world.pending = 0;
}

/**
 * January's sketch: the line grown at January's sixty steps a second of play (not a step a frame drawn), with the
 * Controls' forces and growth as they stand, and drawn.
 */
export function sketchFor(world: World): PortSketch<Port2DProps<Params>> {
  return () => {
    let applied: Params | null = null;
    return ({ context, width, height, deltaTime, params }) => {
      if (params !== applied) {
        world.line.updateParams(params);
        applied = params;
      }
      world.pending = Math.min(MOST_STEPS_A_FRAME, world.pending + deltaTime * STEPS_PER_SECOND);
      for (; world.pending >= 1; world.pending--) world.line.run();
      drawLine(context, width, height, world.line, params);
    };
  };
}
