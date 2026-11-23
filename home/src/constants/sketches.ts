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
  /** Still used as the link-preview image. */
  image?: string;
}

/** Every Sketch, in Rail order. */
export const SKETCHES = [
  {
    slug: "penrose",
    title: "Penrose Tiling",
    description: "Interactive aperiodic tiling pattern generator",
    longDescription:
      "Generates aperiodic Penrose tilings that never repeat regardless of how far they extend. Explore different deflation levels and color schemes interactively.",
    tech: ["Three.js", "WebGL", "TypeScript"],
    image: "/projects/penrose-preview.png"
  },
  {
    slug: "mandelbrot",
    title: "Mandelbrot Set",
    description: "GPU-accelerated Mandelbrot set explorer",
    longDescription:
      "Explore the Mandelbrot set with smooth infinite zooming powered by GLSL fragment shaders running entirely on the GPU.",
    tech: ["Three.js", "GLSL", "WebGL", "TypeScript"],
    image: "/projects/mandelbrot-preview.png"
  },
  {
    slug: "pendulum",
    title: "Double Pendulum",
    description: "Chaotic double pendulum simulation",
    longDescription:
      "Interactive double pendulum exhibiting chaotic behaviour. Control the simulation with your cursor and watch the trail trace complex paths.",
    tech: ["Three.js", "Physics", "TypeScript"],
    image: "/projects/pendulum-preview.png"
  },
  {
    slug: "chladni",
    title: "Chladni Patterns",
    description: "Chladni plate vibration pattern visualizer",
    longDescription:
      "Visualizes the nodal patterns formed on vibrating plates. Adjust frequency mode numbers to reveal different standing wave geometries.",
    tech: ["Three.js", "WebGL", "GLSL", "TypeScript"],
    image: "/projects/chladni-preview.png"
  },
  {
    slug: "spirograph",
    title: "Spirograph",
    description: "Interactive spirograph / hypotrochoid simulator",
    longDescription:
      "Draws hypotrochoids and epitrochoids in real time. Tune the radii and offset to produce classic spirograph patterns or discover new ones.",
    tech: ["Canvas 2D", "React", "TypeScript"],
    image: "/projects/spiro-preview.png"
  },
  {
    slug: "life",
    title: "Game of Life",
    description: "Conway's Game of Life simulation",
    longDescription:
      "Conway's cellular automaton on a near-infinite sparse grid. Pan, zoom, stamp classic patterns, and watch emergent structures form.",
    tech: ["Canvas 2D", "TypeScript"],
    image: "/projects/life-preview.png"
  },
  {
    slug: "solar",
    title: "Solar System",
    description: "Interactive 3D solar system model",
    longDescription:
      "A real-time 3D model of the solar system with accurate relative scales and orbital mechanics. Click any body to follow it.",
    tech: ["Three.js", "React", "TypeScript"],
    image: "/projects/solar-preview.png"
  },
  {
    slug: "cube",
    title: "Cube Visualization",
    description: "3D dot-matrix cube you can orbit",
    longDescription: "An interactive 3D dot-matrix cube rendered with Three.js. Rotate and zoom around it.",
    tech: ["Three.js", "React", "TypeScript"],
    image: "/projects/cube-preview.png"
  },
  {
    slug: "geometry",
    title: "Geometry",
    description: "Interactive 3D geometry explorer",
    longDescription:
      "Explore geometric shapes and transformations in an interactive environment with step-by-step construction.",
    tech: ["Three.js", "TypeScript"]
  },
  {
    slug: "waveform",
    title: "Waveform",
    description: "Real-time audio waveform visualizer",
    longDescription:
      "Captures microphone or tab audio and renders the waveform in real time using the Web Audio API and Three.js.",
    tech: ["Three.js", "Web Audio API", "TypeScript"],
    image: "/projects/waveform-preview.png"
  },
  {
    slug: "butterchurn",
    title: "Butterchurn",
    description: "Milkdrop-style music visualizer",
    longDescription:
      "A WebGL port of the legendary Milkdrop visualizer. Reacts to microphone or tab audio with GPU-rendered presets.",
    tech: ["WebGL", "Web Audio API", "TypeScript"],
    image: "/projects/butterchurn-preview.png"
  }
] as const satisfies readonly Sketch[];

/** The name of a Sketch that exists: its Tab label and its address. */
export type SketchSlug = (typeof SKETCHES)[number]["slug"];

/** What `/` opens on a first visit. */
export const FIRST_VISIT_SLUG: SketchSlug = "spirograph";

/** The About Tab's address. */
export const ABOUT_TAB = "about";

/** Every Tab `/` may reopen. */
export const ALL_TABS: readonly string[] = [ABOUT_TAB, ...SKETCHES.map((sketch) => sketch.slug)];

export function getSketch(slug: string): (Sketch & { slug: SketchSlug }) | undefined {
  return SKETCHES.find((sketch) => sketch.slug === slug);
}
