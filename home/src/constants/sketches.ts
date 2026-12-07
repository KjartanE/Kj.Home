export interface Sketch {
  /** The Tab label and the address: `/<slug>`. */
  slug: string;
  /** Shown in the Caption and the page title. */
  title: string;
  /** The Caption's one line. */
  description: string;
  /** The page description for search results and link previews. */
  longDescription: string;
  tech: readonly string[];
  /** Nothing in it moves on its own, only when the visitor moves it: the Rail offers no pause and its status reads `still`. */
  still?: boolean;
}

/** Every Sketch, in Rail order. */
export const SKETCHES = [
  {
    slug: "penrose",
    title: "Penrose Tiling",
    description: "Aperiodic tiling grown by an L-system pen",
    longDescription:
      "An L-system pen grows a Penrose tiling one generation at a time, each finer than the last and drawn over it: an aperiodic pattern that never repeats, however far it extends. Drag across it to make the rhombs under your hand finer or coarser, hatch the thick ones, and save the sheet as SVG to print or plot. Or set it to the infinite plane, and pan and zoom across a tiling that never ends.",
    tech: ["Three.js", "WebGL", "TypeScript"]
  },
  {
    slug: "mandelbrot",
    title: "Mandelbrot Set",
    description: "Deep-zoom Mandelbrot set explorer",
    longDescription:
      "Zoom up to 1e1000× into the Mandelbrot set. The GPU draws every pixel by perturbation from one reference orbit, worked out exactly in a background worker. Save views to come back to, or a PNG that takes you back to its view when dropped on the Stage.",
    tech: ["Three.js", "GLSL", "WebGL", "TypeScript"],
    still: true
  },
  {
    slug: "pendulum",
    title: "Double Pendulum",
    description: "Chaotic double pendulum simulation",
    longDescription:
      "Interactive double pendulum exhibiting chaotic behaviour. Drag the bob into place, let go, and watch its trails trace complex paths.",
    tech: ["Three.js", "Physics", "TypeScript"]
  },
  {
    slug: "chladni",
    title: "Chladni Patterns",
    description: "Chladni plate vibration pattern visualizer",
    longDescription:
      "Visualizes the nodal patterns formed on vibrating plates. Adjust frequency mode numbers to reveal different standing wave geometries.",
    tech: ["Three.js", "WebGL", "GLSL", "TypeScript"]
  },
  {
    slug: "spirograph",
    title: "Spirograph",
    description: "Curves traced by up to four spinning arms",
    longDescription:
      "Up to four arms, each spinning at its own speed on the end of the last, trace spirograph curves. Set each arm's radius, speed and phase exactly, step through variations, let the pattern drift, keep the best in a catalogue, and export G-code for a pen plotter.",
    tech: ["Canvas 2D", "React", "TypeScript"]
  },
  {
    slug: "life",
    title: "Game of Life",
    description: "Conway's Game of Life simulation",
    longDescription:
      "Conway's cellular automaton on a near-infinite sparse grid. Pan, zoom, stamp classic patterns, and watch emergent structures form.",
    tech: ["Canvas 2D", "TypeScript"]
  },
  {
    slug: "solar",
    title: "Solar System",
    description: "Interactive 3D solar system model",
    longDescription:
      "A real-time 3D model of the solar system drawn in ink, with real orbital mechanics and distances compressed to fit. Orbit it, look down on it in plan, and click any body to follow it.",
    tech: ["Three.js", "React", "TypeScript"]
  },
  {
    slug: "cube",
    title: "Dot Cube",
    description: "3D dot-matrix cube you can orbit",
    longDescription:
      "An interactive 3D dot-matrix cube drawn in ink, its dots smaller and fainter with distance. Rotate and zoom around it.",
    tech: ["Three.js", "React", "TypeScript"],
    still: true
  },
  {
    slug: "geometry",
    title: "Geometry",
    description: "Compass constructions and the five solids, drawn in step by step",
    longDescription:
      "Figures built with a compass over a hexagonal grid, one step at a time: Euclid's first construction, circles on a circle, the hexafoil, overlapping and touching circles, then the five Platonic solids drawn from their true corners. Three land on the grid; the icosahedron and dodecahedron need the golden ratio, which it can't give. Each figure has a note on where it comes from. Step through with the arrow keys or a swipe, or pick a figure.",
    tech: ["Three.js", "TypeScript"]
  },
  {
    slug: "waveform",
    title: "Waveform",
    description: "Real-time audio waveform visualizer",
    longDescription:
      "Captures microphone or tab audio and renders the waveform in real time using the Web Audio API and Three.js.",
    tech: ["Three.js", "Web Audio API", "TypeScript"]
  },
  {
    slug: "butterchurn",
    title: "Butterchurn",
    description: "Milkdrop-style music visualizer",
    longDescription:
      "A WebGL port of the legendary Milkdrop visualizer. Reacts to microphone or tab audio with GPU-rendered presets.",
    tech: ["WebGL", "Web Audio API", "TypeScript"]
  },
  {
    slug: "lsystem",
    title: "L-System",
    description: "Fractal curves drawn by a turtle from rewrite rules",
    longDescription:
      "Lindenmayer systems: a word of symbols rewritten by its rules, generation after generation, then read by a turtle that draws a line for each step and turns at each sign. Pick one of fifteen, from Koch's curve and the dragon to Hilbert's curve and a fractal plant, change its angle and how far it grows, and save it as G-code for a pen plotter.",
    tech: ["Canvas 2D", "TypeScript"],
    still: true
  },
  {
    slug: "hypercube",
    title: "Hyper Cube",
    description: "A tesseract turned in its six planes, by hand or by sound",
    longDescription:
      "A four-dimensional cube, turned in the six planes of four dimensions and drawn in ink, its lines heavier the nearer they are in the fourth dimension. Drag it, flick it, turn it a plane at a time, set it turning, or let the microphone or a tab's sound turn it, each band of the spectrum its own plane.",
    tech: ["Canvas 2D", "Web Audio API", "TypeScript"]
  },
  {
    slug: "isocube",
    title: "Iso Cube",
    description: "A snake in three dimensions on an isometric grid",
    longDescription:
      "A snake that climbs and dives as well as turning, on a grid of isometric cubes shaded in ink: steer it up, down, left and right through the arena's columns and wall, and grow it with the apples. Turn the arena to see it from each of its four sides, the wall cut down when it stands in front, and read how high an apple or the snake's head hangs from the plumb line under it. Pan and zoom to follow it.",
    tech: ["Canvas 2D", "TypeScript"]
  },
  {
    slug: "delaunay",
    title: "Delaunay",
    description: "A photo drawn as triangles, hatched like a plot",
    longDescription:
      "A photo of Esper the cat triangulated: points drawn to its edges, Delaunay triangles split again where the photo is busy, then each facet hatched in ink, closer where it is darker, as a pen plotter would draw it. Fill the facets with the photo's greys or colours, pick out accents, drop in a photo of your own, and save it as PNG or as layered SVG to plot.",
    tech: ["Canvas 2D", "Delaunator", "TypeScript"],
    still: true
  },
  {
    slug: "escher",
    title: "MC Escher",
    description: "Curvilinear perspective after House of Stairs",
    longDescription:
      "Stand inside a lattice of beams and look through a lens that bends from classical perspective through Escher's stereographic arcs to a fisheye. The scaffold of House of Stairs' study, Cubic Space Division's endless lattice drawn per pixel on the GPU, a tube of stairs and a ruled room, with hidden lines removed: fly through them, and save the view as an A3 SVG for a pen plotter.",
    tech: ["WebGL2", "GLSL", "Web Workers", "Canvas 2D", "TypeScript"],
    still: true
  },
  {
    slug: "rhombux",
    title: "Rhombux",
    description: "Solids tipped end over end: a painter and three puzzles",
    longDescription:
      "A rhombohedron tipped end over end, rocking at its own angles and painting the tumbling-blocks star its footprints close into. Then three rolling puzzles on the same engine: roll it onto the goal sitting as its phantom does, stand a block on its end on the goal, and roll a triangular bipyramid over every triangle of its board. Drawn shaded in ink, outlined, hatched, or in rhombux's own colours.",
    tech: ["Canvas 2D", "TypeScript"],
    still: true
  },
  {
    slug: "staves",
    title: "Stave Book",
    description: "Icelandic magic staves, built from their parts",
    longDescription:
      "Staves as the Icelandic grimoires draw them, from wheels of arms like Ægishjálmur to Talbyrðingur's hall of frames, built from their parts: a number picks a form, a symmetry and the few caps and ornaments a stave keeps to, and the staves go on from Huld's thirty, at No. XXXI. Raise the complexity for more members, branches and arms that end in arms; set four on a page as Huld does. Save one as SVG or G-code for a pen plotter.",
    tech: ["Canvas 2D", "TypeScript"],
    still: true
  },
  {
    slug: "runes",
    title: "Letters and Runes",
    description: "A message in the rune and cipher alphabets of an Icelandic book",
    longDescription:
      "Huld, an Icelandic book of the 1800s, sets out some 300 alphabets, rune rows and the made-up secret scripts called villuletur, each on a ruled row under its key letters. Redrawn here as pen strokes: write a message and it is set on a page in any of them, compared row by row, or laid out as Huld's own table. Save a page as SVG or G-code for a pen plotter.",
    tech: ["Canvas 2D", "TypeScript"],
    still: true
  }
] as const satisfies readonly Sketch[];

/** The name of a Sketch that exists: its Tab label and its address. */
export type SketchSlug = (typeof SKETCHES)[number]["slug"];

/** What `/` opens on a first visit. */
export const FIRST_VISIT_SLUG: SketchSlug = "spirograph";

/** The About Tab's address. */
export const ABOUT_TAB = "about";

export function getSketch(slug: string): (Sketch & { slug: SketchSlug }) | undefined {
  return SKETCHES.find((sketch) => sketch.slug === slug);
}

/** A Sketch's Sheet number as printed on its Tab and in its title block: its place in the Rail, `01` up. */
export function sheetNumber(slug: SketchSlug): string {
  return String(SKETCHES.findIndex((sketch) => sketch.slug === slug) + 1).padStart(2, "0");
}
