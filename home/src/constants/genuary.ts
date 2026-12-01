import PICTURES_2026 from "./genuary-2026.json";

/**
 * Genuary (genuary.art): a prompt a day through January, and a piece made for each. Each year is a Set of Days,
 * numbered by the day of January, which is its Sheet number. A Day is shown on the Stage by its Pictures, or once it
 * is ported, runs live from its port with its Pictures a step away.
 */

/** One picture kept from a Day: an image, and its natural size in CSS pixels. */
export interface Picture {
  /** The file, under `public/`. */
  src: string;
  width: number;
  height: number;
}

export interface Day {
  /** The day of January it was made for, 1 to 31: its Sheet number. */
  day: number;
  /** The day's prompt as genuary.art prints it, without the full stop: the Day's title. */
  prompt: string;
  /** The prompt's longer line, where it has one. */
  brief?: string;
  tech: readonly string[];
  /** What it is shown by, first to last; the first is its still, on the cover sheet. Empty while there are none. */
  pictures: readonly Picture[];
  /** How it runs once it has a port: live on its plate, its pictures a step away. */
  live?: Live;
}

/**
 * A Day running live on the Stage, under the Sketch contract, from its port: `components/genuary/<year>/<dd>/Sketch.tsx`,
 * drawing it in its own look on a plate centred on the Stage. 2026's were ported from January's code; from 2027 a Day is
 * written in the site, started by `bun run day`.
 */
export interface Live {
  /** The canvas it is drawn on (canvas-sketch's `dimensions`): its plate keeps this shape, and its exports this size. */
  dimensions: readonly [number, number];
  /** Nothing in it moves on its own: the Rail offers no pause, and its Status line reads `still`. */
  still?: boolean;
}

export interface GenuaryYear {
  year: number;
  /** The cover sheet's one line. */
  description: string;
  /** The cover sheet's tech line: what the year was made with, in the main. */
  tech: readonly string[];
  /** Its Days so far, in order. */
  days: readonly Day[];
}

/** A Genuary year's Sheet numbers run to the last day of January, whether or not every Day is done. */
export const DAYS_IN_JANUARY = 31;

/**
 * Each year's pictures by day: what was kept from January, as AVIF images 600px on their long side, in
 * `public/genuary/<year>/<dd>-<n>.avif`, listed in `genuary-<year>.json`. Both written by `scripts/pictures.ts`.
 */
const PICTURES: Record<number, readonly { day: number; pictures: readonly Picture[] }[]> = { 2026: PICTURES_2026 };

const CANVAS = ["canvas-sketch", "Canvas 2D"] as const;
const THREE = ["canvas-sketch", "Three.js"] as const;
const P5 = ["canvas-sketch", "p5.js"] as const;

function day(year: number, number: number, prompt: string, tech: readonly string[], brief?: string): Day {
  const pictures = PICTURES[year]?.find((entry) => entry.day === number)?.pictures ?? [];
  return { day: number, prompt, tech, brief, pictures };
}

/** A Day once its port runs live: see `Live`. */
function ported(day: Day, live: Live): Day {
  return { ...day, live };
}

/** Every Genuary year, oldest first. */
export const GENUARY: readonly GenuaryYear[] = [
  {
    year: 2026,
    description: "A piece a day through January, one for each of genuary.art's prompts",
    tech: ["canvas-sketch", "p5.js", "Three.js", "GLSL"],
    days: [
      ported(day(2026, 1, "One color, one shape", CANVAS), { dimensions: [2048, 2048], still: true }),
      ported(day(2026, 2, "Twelve principles of animation", P5), { dimensions: [2048, 2048] }),
      ported(day(2026, 3, "Fibonacci forever", CANVAS, "Create a work that uses the Fibonacci sequence in some way."), {
        dimensions: [2048, 2048]
      }),
      ported(
        day(
          2026,
          4,
          "Lowres",
          CANVAS,
          "An image or graphic with low resolution, where details are simplified or pixelated."
        ),
        { dimensions: [2048, 2048], still: true }
      ),
      ported(day(2026, 5, "Write “Genuary”", CANVAS, "Avoid using a font."), { dimensions: [2048, 2048] }),
      ported(
        day(
          2026,
          6,
          "Lights on/off",
          CANVAS,
          "Make something that changes when you switch on or off the “digital” lights."
        ),
        { dimensions: [1024, 1024] }
      ),
      ported(day(2026, 7, "Boolean algebra", CANVAS, "Get inspired by Boolean algebra, in any way."), {
        dimensions: [1024, 1024]
      }),
      ported(day(2026, 8, "A City", CANVAS, "Create a generative metropolis."), {
        dimensions: [2048, 1024],
        still: true
      }),
      ported(day(2026, 9, "Crazy automaton", CANVAS, "Cellular automata with crazy rules."), {
        dimensions: [2048, 2048]
      }),
      ported(day(2026, 10, "Polar coordinates", CANVAS), { dimensions: [2048, 2048] }),
      ported(
        day(
          2026,
          11,
          "Quine",
          THREE,
          "A Quine is a form of code poetry, it’s a computer program that outputs exactly its own source code."
        ),
        { dimensions: [2048, 2048] }
      ),
      ported(day(2026, 12, "Boxes only", THREE), { dimensions: [2048, 2048] }),
      ported(day(2026, 13, "Self portrait", CANVAS), { dimensions: [2048, 2048], still: true }),
      ported(day(2026, 14, "Everything fits perfectly", CANVAS), { dimensions: [2048, 2048] }),
      ported(day(2026, 15, "Create an invisible object where only the shadows can be seen", THREE), {
        dimensions: [2048, 2048]
      }),
      ported(day(2026, 16, "Order and disorder", CANVAS), { dimensions: [2048, 2048] }),
      ported(
        day(
          2026,
          17,
          "Wallpaper group",
          CANVAS,
          "There are only 17 ways to cover a plane with a repeating pattern, choose your favourite."
        ),
        { dimensions: [2048, 2048], still: true }
      ),
      ported(
        day(2026, 18, "Unexpected path", CANVAS, "Draw a route that changes direction based on one very simple rule."),
        { dimensions: [2048, 2048] }
      ),
      ported(day(2026, 19, "16x16", CANVAS), { dimensions: [2048, 2048], still: true }),
      ported(day(2026, 20, "One line", CANVAS, "An artwork that is made of a single line only."), {
        dimensions: [2048, 2048]
      }),
      ported(
        day(2026, 21, "Bauhaus Poster", CANVAS, "Create a poster design inspired by the German art school Bauhaus."),
        { dimensions: [1536, 2048], still: true }
      ),
      day(2026, 22, "Pen plotter ready", ["canvas-sketch", "G-code", "pen plotter"]),
      ported(day(2026, 23, "Transparency", [...THREE, "GLSL"], "Explore the concept of transparency."), {
        dimensions: [2048, 2048]
      }),
      ported(day(2026, 24, "Perfectionist’s nightmare", CANVAS), { dimensions: [2048, 2048] }),
      ported(
        day(
          2026,
          25,
          "Organic Geometry",
          CANVAS,
          "Forms that look or act organic but are constructed entirely from geometric shapes."
        ),
        { dimensions: [1280, 720] }
      ),
      ported(
        day(
          2026,
          26,
          "Recursive Grids",
          CANVAS,
          "Split the canvas into a grid of some kind and recurse on each cell again and again."
        ),
        { dimensions: [2048, 2048] }
      ),
      ported(
        day(2026, 27, "Lifeform", [...THREE, "GLSL"], "A shape or structure that behaves as if it’s alive or growing."),
        { dimensions: [2048, 2048] }
      ),
      ported(day(2026, 28, "No libraries, no canvas, only HTML elements", ["HTML", "CSS"]), {
        dimensions: [1904, 948]
      }),
      ported(day(2026, 29, "Genetic evolution and mutation", CANVAS), { dimensions: [1024, 1024] }),
      ported(day(2026, 30, "Its not a bug, its a feature", CANVAS), { dimensions: [2048, 2048], still: true }),
      ported(day(2026, 31, "GLSL day", ["WebGL", "GLSL"], "Create an artwork using only shaders."), {
        dimensions: [2048, 2048]
      })
    ]
  }
];
