import * as THREE from "three";

/*
 * The Penrose tiling as an L-system: five seeds around the origin, rewritten once per deflation.
 * In the program, `F` draws one step forward, `+` and `-` turn by 36°, a digit repeats the next
 * turn, and `[` and `]` save and restore the pen.
 */
const AXIOM = "[X]++[X]++[X]++[X]++[X]";
const RULES = new Map([
  ["W", "YF++ZF4-XF[-YF4-WF]++"],
  ["X", "+YF--ZF[3-WF--XF]+"],
  ["Y", "-WF++XF[+++YF++ZF]-"],
  ["Z", "--YF++++WF[+ZF++++XF]--XF"]
]);
const START_STEP = 460;
const TURN = (36 * Math.PI) / 180;
const LINE_WIDTH = 0.04;

export interface KaleidoscopeGeometry {
  geometry: THREE.BufferGeometry;
  maxRadius: number;
}

/** The pen program after `generations` rewrites. Each rewrite drops the old `F`s and halves the step. */
function rewrite(generations: number): { program: string; step: number } {
  let program = AXIOM;
  let step = START_STEP;
  for (let generation = 0; generation < generations; generation++) {
    let next = "";
    for (const symbol of program) {
      const rule = RULES.get(symbol);
      if (rule) next += rule;
      else if (symbol !== "F") next += symbol;
    }
    program = next;
    step *= 0.5;
  }
  return { program, step };
}

/** The tiling's edges as line segments around the origin, with a `width` attribute for the kaleidoscope shader. */
export function buildKaleidoscopePenrose(generations: number): KaleidoscopeGeometry {
  const { program, step } = rewrite(generations);

  const positions: number[] = [];
  const widths: number[] = [];
  const stack: { x: number; y: number; rotation: number }[] = [];

  let x = 0;
  let y = 0;
  let rotation = 0;
  let repeats = 1;
  let maxRadius = 0;

  for (const symbol of program) {
    if (symbol === "F") {
      const nx = x + step * Math.cos(rotation);
      const ny = y + step * Math.sin(rotation);
      positions.push(x, y, 0, nx, ny, 0);
      widths.push(LINE_WIDTH, LINE_WIDTH);
      maxRadius = Math.max(maxRadius, Math.hypot(x, y), Math.hypot(nx, ny));
      x = nx;
      y = ny;
      repeats = 1;
    } else if (symbol === "+") {
      rotation += TURN * repeats;
      repeats = 1;
    } else if (symbol === "-") {
      rotation -= TURN * repeats;
      repeats = 1;
    } else if (symbol === "[") {
      stack.push({ x, y, rotation });
    } else if (symbol === "]") {
      const saved = stack.pop();
      if (saved) ({ x, y, rotation } = saved);
    } else if (symbol >= "0" && symbol <= "9") {
      repeats = Number(symbol);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("width", new THREE.BufferAttribute(new Float32Array(widths), 1));

  return { geometry, maxRadius };
}
