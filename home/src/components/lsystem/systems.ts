/**
 * The L-systems the Sketch draws, as the pen plotter sketch had them (`esper-tiles/Pen_Plotter/L_System/main.js`): an
 * axiom, rules that rewrite each symbol every generation, and how the turtle reads the result. Symbols in `draw` step
 * forward drawing a line; `+` turns by the angle one way and `-` the other; `[` saves the turtle and `]` brings it
 * back. Every other symbol only steers the rewriting.
 */
export interface LSystem {
  /** What its Saved state and G-code file are named by. */
  name: string;
  /** Its full name, in the Rail's dropdown of systems and the G-code's comments. */
  title: string;
  axiom: string;
  rules: Readonly<Record<string, string>>;
  /** Degrees each `+` or `-` turns. */
  angle: number;
  /** The generations it opens on. */
  generations: number;
  /** Which way the turtle faces before it starts, in degrees clockwise from the screen's right (y runs down). */
  heading: number;
  /** The symbols that step forward drawing. */
  draw: readonly string[];
}

export const SYSTEMS = [
  {
    name: "koch",
    title: "Koch curve",
    axiom: "F",
    rules: { F: "F+F--F+F" },
    angle: 80,
    generations: 5,
    heading: -45,
    draw: ["F"]
  },
  {
    name: "sierpinski",
    title: "Sierpinski triangle",
    axiom: "F-G-G",
    rules: { F: "F-G+F+G-F", G: "GG" },
    angle: 120,
    generations: 6,
    heading: 0,
    draw: ["F", "G"]
  },
  {
    name: "arrowhead",
    title: "Sierpinski arrowhead",
    axiom: "A",
    rules: { A: "B-A-B", B: "A+B+A" },
    angle: 60,
    generations: 5,
    heading: -60,
    draw: ["A", "B"]
  },
  {
    name: "dragon",
    title: "Dragon curve",
    axiom: "F",
    rules: { F: "F+G", G: "F-G" },
    angle: 90,
    generations: 9,
    heading: 0,
    draw: ["F", "G"]
  },
  {
    name: "plant",
    title: "Fractal plant",
    axiom: "-X",
    rules: { X: "F+[[X]-X]-F[-FX]+X", F: "FF" },
    angle: 25,
    generations: 6,
    heading: -100,
    draw: ["F"]
  },
  {
    name: "tree",
    title: "Fractal tree",
    axiom: "F",
    rules: { F: "F[+FF][-FF]F[-F][+F]F" },
    angle: 25,
    generations: 4,
    heading: -90,
    draw: ["F"]
  },
  {
    name: "hilbert",
    title: "Hilbert curve",
    axiom: "A",
    rules: { A: "-BF+AFA+FB-", B: "+AF-BFB-FA+" },
    angle: 90,
    generations: 6,
    heading: 0,
    draw: ["F"]
  },
  {
    name: "gosper",
    title: "Gosper curve",
    axiom: "A",
    rules: { A: "A-B--B+A++AA+B-", B: "+A-BB--B-A++A+B" },
    angle: 60,
    generations: 4,
    heading: 0,
    draw: ["A", "B"]
  },
  {
    name: "icy",
    title: "Icy",
    axiom: "F+F+F+F",
    rules: { F: "FF+F++F+F" },
    angle: 90,
    generations: 4,
    heading: 90,
    draw: ["F"]
  },
  {
    name: "pentadendrite",
    title: "Pentadendrite",
    axiom: "F-F-F-F-F",
    rules: { F: "F-F-F++F+F-F" },
    angle: 72,
    generations: 4,
    heading: 0,
    draw: ["F"]
  },
  {
    name: "star",
    title: "Round star",
    axiom: "F",
    rules: { F: "F++F" },
    angle: 77,
    generations: 7,
    heading: 0,
    draw: ["F"]
  },
  {
    name: "island",
    title: "Island curve",
    axiom: "F-F-F-F",
    rules: { F: "F-Fb-FF+b-FF+F+FF+Fb+FFF", b: "bbbbbb" },
    angle: 90,
    generations: 3,
    heading: 0,
    draw: ["F"]
  },
  {
    name: "penrose",
    title: "Penrose",
    axiom: "[7]++[7]++[7]++[7]++[7]",
    rules: {
      "6": "81++91----71[-81----61]++",
      "7": "+81--91[---61--71]+",
      "8": "-61++71[+++81++91]-",
      "9": "--81++++61[+91++++71]--71",
      "1": ""
    },
    angle: 36,
    generations: 5,
    heading: 0,
    draw: ["6", "7", "8", "9"]
  },
  {
    name: "moore",
    title: "Moore curve",
    axiom: "LFL+F+LFL",
    rules: { L: "-RF+LFL+FR-", R: "+LF-RFR-FL+" },
    angle: 90,
    generations: 4,
    heading: -90,
    draw: ["F"]
  },
  {
    name: "peano",
    title: "Peano curve",
    axiom: "+FA",
    rules: { A: "A-F-FA+F+FA+F+FA+F+FA-F-FA-F-FA-F-FA+F+FA" },
    angle: 45,
    generations: 3,
    heading: 0,
    draw: ["F"]
  }
] as const satisfies readonly LSystem[];

export type SystemName = (typeof SYSTEMS)[number]["name"];

/** The system called `name`, or the first if there is none (a saved name the Sketch no longer has). */
export function systemNamed(name: string): LSystem {
  return SYSTEMS.find((system) => system.name === name) ?? SYSTEMS[0];
}
