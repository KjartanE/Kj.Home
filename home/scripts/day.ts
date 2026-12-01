// bun run day <year> <day> "<prompt>" [--three | --glsl] [--size 2048x2048] [--brief "<the prompt's longer line>"]
//
// Starts a Genuary Day, live on the site from its first save, in 2026's frame: its own look on a ruled plate the shape
// of its canvas, the prompt in the title block, playing from its start, its Controls in the Rail.
//   src/components/genuary/<year>/<dd>/composition.ts   its sketch on the port runtime: Canvas 2D (the default), a
//                                                       Three.js scene (--three), or a fragment shader (--glsl)
//   src/components/genuary/<year>/<dd>/Sketch.tsx       the sketch on its plate, with one Control to start from
//   src/components/genuary/<year>/<dd>/composition.test.ts   that it draws (Canvas 2D only: tests have no WebGL)
//   src/constants/genuary.ts                            its line in the registry (the year too, the first time, with
//                                                       an empty genuary-<year>.json for its pictures)
//   src/components/genuary/DayHost.tsx                  its port, in PORTS
// The canvas is 2048 × 2048 unless --size says (January mostly drew at that). Nothing is overwritten: a Day that is
// already there in any of these is refused. The registry and the host are edited where TypeScript parses them to be,
// and Prettier formats what changed.

import { $ } from "bun";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import ts from "typescript";

const HOME = join(import.meta.dir, "..");
const REGISTRY = join(HOME, "src", "constants", "genuary.ts");
const HOST = join(HOME, "src", "components", "genuary", "DayHost.tsx");

type Kind = "canvas" | "three" | "glsl";

/** What a Day of each kind is made with: its tech line, and what the year's adds. */
const TECH: Record<Kind, readonly string[]> = {
  canvas: ["Canvas 2D"],
  three: ["Three.js"],
  glsl: ["WebGL", "GLSL"]
};

/** A new year's cover line, as 2026's reads. */
const YEAR_DESCRIPTION = "A piece a day through January, one for each of genuary.art's prompts";

interface Plan {
  year: number;
  day: number;
  dd: string;
  prompt: string;
  brief?: string;
  kind: Kind;
  width: number;
  height: number;
}

function usage(problem: string): never {
  console.error(`${problem}\nusage: bun run day <year> <day> "<prompt>" [--three | --glsl] [--size WxH] [--brief "…"]`);
  process.exit(1);
}

function readArguments(argv: readonly string[]): Plan {
  const positional: string[] = [];
  let kind: Kind = "canvas";
  let size = "2048x2048";
  let brief: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const argument = argv[i];
    if (argument === "--three" || argument === "--glsl") kind = argument === "--three" ? "three" : "glsl";
    else if (argument === "--size") size = argv[++i] ?? "";
    else if (argument === "--brief") brief = argv[++i];
    else if (argument.startsWith("--")) usage(`no option ${argument}`);
    else positional.push(argument);
  }
  const [yearText, dayText, prompt] = positional;
  if (!/^\d{4}$/.test(yearText ?? "")) usage("the year is four digits: 2027");
  const day = Number(dayText);
  if (!Number.isInteger(day) || day < 1 || day > 31) usage("the day is a day of January, 1 to 31");
  if (!prompt?.trim()) usage("the prompt, as genuary.art prints it, is the Day's title");
  if (positional.length > 3) usage("the prompt goes in quotes");
  const match = /^(\d+)x(\d+)$/.exec(size);
  const [width, height] = match ? [Number(match[1]), Number(match[2])] : [0, 0];
  if (!match || width < 16 || height < 16 || width > 8192 || height > 8192)
    usage("the size is WxH in pixels: 2048x1024");
  if (width % 2 || height % 2) usage("the size is even each way, as a recording's H.264 needs");
  if (brief !== undefined && !brief.trim()) usage("--brief needs its line");
  return {
    year: Number(yearText),
    day,
    dd: String(day).padStart(2, "0"),
    prompt: prompt.trim(),
    brief,
    kind,
    width,
    height
  };
}

/** One insertion into a file's text. */
interface Insert {
  at: number;
  text: string;
}

function applied(text: string, inserts: readonly Insert[]): string {
  // From the end back, so each position still points where it did.
  return [...inserts]
    .sort((a, b) => b.at - a.at)
    .reduce((out, { at, text: add }) => out.slice(0, at) + add + out.slice(at), text);
}

function parse(file: string): ts.SourceFile {
  return ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
}

/** The initializer of the top-level `const name = …`, which must be the kind asked for. */
function initializerOf<T extends ts.Node>(source: ts.SourceFile, name: string, is: (node: ts.Node) => node is T): T {
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const declaration of statement.declarationList.declarations) {
      if (ts.isIdentifier(declaration.name) && declaration.name.text === name && declaration.initializer) {
        if (is(declaration.initializer)) return declaration.initializer;
      }
    }
  }
  throw new Error(`${source.fileName}: no \`const ${name}\` of the shape this script edits`);
}

function propertyOf(object: ts.ObjectLiteralExpression, name: string): ts.Expression | undefined {
  for (const property of object.properties) {
    if (ts.isPropertyAssignment(property) && ts.isIdentifier(property.name) && property.name.text === name) {
      return property.initializer;
    }
  }
  return undefined;
}

/** The day a registry line is for: `ported(day(2027, 4, …), …)` or `day(2027, 4, …)`. */
function dayOfLine(line: ts.Expression): number | null {
  let call = ts.isCallExpression(line) ? line : null;
  if (call && ts.isIdentifier(call.expression) && call.expression.text === "ported") {
    const inner = call.arguments[0];
    call = inner && ts.isCallExpression(inner) ? inner : null;
  }
  const number = call?.arguments[1];
  return number && ts.isNumericLiteral(number) ? Number(number.text) : null;
}

/** Where `text` goes in an array or object literal's elements, in order by `key`: before the first with a later key. */
function insertInOrder<T extends ts.Node>(
  elements: readonly T[],
  key: (element: T) => number | string | null,
  newKey: number | string,
  text: string,
  open: ts.Node
): Insert {
  const before = elements.find((element) => {
    const at = key(element);
    return at !== null && at > newKey;
  });
  if (before) return { at: before.getStart(), text: `${text},\n` };
  const last = elements[elements.length - 1];
  return last ? { at: last.end, text: `,\n${text}` } : { at: open.getStart() + 1, text };
}

function registryLine(plan: Plan): string {
  const call = [plan.year, plan.day, JSON.stringify(plan.prompt), JSON.stringify(TECH[plan.kind])];
  if (plan.brief) call.push(JSON.stringify(plan.brief));
  return `ported(day(${call.join(", ")}), { dimensions: [${plan.width}, ${plan.height}] })`;
}

/** The registry's edits: the Day's line, and the year the first time (its pictures' manifest, its cover). */
function registryEdits(plan: Plan): { text: string; newYear: boolean } {
  const source = parse(REGISTRY);
  const years = initializerOf(source, "GENUARY", ts.isArrayLiteralExpression);
  const yearOf = (element: ts.Expression) => {
    const year = ts.isObjectLiteralExpression(element) ? propertyOf(element, "year") : undefined;
    return year && ts.isNumericLiteral(year) ? Number(year.text) : null;
  };
  const entry = years.elements.find((element): element is ts.ObjectLiteralExpression => yearOf(element) === plan.year);
  const inserts: Insert[] = [];
  const line = registryLine(plan);
  if (entry) {
    const days = propertyOf(entry, "days");
    if (!days || !ts.isArrayLiteralExpression(days)) throw new Error(`genuary.ts: ${plan.year} has no days list`);
    if (days.elements.some((element) => dayOfLine(element) === plan.day)) {
      throw new Error(`genuary.ts already has ${plan.year}'s day ${plan.day}`);
    }
    inserts.push(insertInOrder(days.elements, dayOfLine, plan.day, line, days));
    // The cover's tech line takes up what the year is newly made with.
    const tech = propertyOf(entry, "tech");
    if (tech && ts.isArrayLiteralExpression(tech)) {
      const has = new Set(tech.elements.filter(ts.isStringLiteral).map((element) => element.text));
      const adds = TECH[plan.kind].filter((item) => !has.has(item)).map((item) => JSON.stringify(item));
      if (adds.length > 0) {
        const last = tech.elements[tech.elements.length - 1];
        inserts.push(
          last ? { at: last.end, text: `, ${adds.join(", ")}` } : { at: tech.getStart() + 1, text: adds.join(", ") }
        );
      }
    }
    return { text: applied(source.text, inserts), newYear: false };
  }
  // A new year, after the last: its Days, its cover, and its pictures, read from its manifest.
  const newYear = [
    "{",
    `year: ${plan.year},`,
    `description: ${JSON.stringify(YEAR_DESCRIPTION)},`,
    `tech: ${JSON.stringify(TECH[plan.kind])},`,
    `days: [${line}]`,
    "}"
  ].join("\n");
  const lastYear = years.elements[years.elements.length - 1];
  inserts.push(lastYear ? { at: lastYear.end, text: `,\n${newYear}` } : { at: years.getStart() + 1, text: newYear });
  const pictures = initializerOf(source, "PICTURES", ts.isObjectLiteralExpression);
  const lastPictures = pictures.properties[pictures.properties.length - 1];
  const picturesEntry = `${plan.year}: PICTURES_${plan.year}`;
  inserts.push(
    lastPictures
      ? { at: lastPictures.end, text: `, ${picturesEntry}` }
      : { at: pictures.getStart() + 1, text: picturesEntry }
  );
  const manifests = source.statements.filter(
    (statement): statement is ts.ImportDeclaration =>
      ts.isImportDeclaration(statement) &&
      /^\.\/genuary-\d{4}\.json$/.test((statement.moduleSpecifier as ts.StringLiteral).text)
  );
  const anchor = manifests[manifests.length - 1] ?? source.statements[0];
  inserts.push({ at: anchor.end, text: `\nimport PICTURES_${plan.year} from "./genuary-${plan.year}.json";` });
  return { text: applied(source.text, inserts), newYear: true };
}

/** The host's edit: the Day's port, loaded on demand, in PORTS by its address. */
function hostEdit(plan: Plan): string {
  const source = parse(HOST);
  const ports = initializerOf(source, "PORTS", ts.isObjectLiteralExpression);
  const tab = `genuary/${plan.year}/${plan.dd}`;
  const keyOf = (property: ts.ObjectLiteralElementLike) =>
    ts.isPropertyAssignment(property) && ts.isStringLiteral(property.name) ? property.name.text : null;
  if (ports.properties.some((property) => keyOf(property) === tab)) throw new Error(`DayHost.tsx already has ${tab}`);
  const entry = `${JSON.stringify(tab)}: dynamic(() => import("@/components/genuary/${plan.year}/${plan.dd}/Sketch"), {\nssr: false,\nloading: SketchLoading\n})`;
  return applied(source.text, [insertInOrder(ports.properties, keyOf, tab, entry, ports)]);
}

/** The Control each kind starts with: one live setting, as a slider. */
const CONTROL: Record<Kind, { key: string; label: string; min: number; max: number; initial: number }> = {
  canvas: { key: "dots", label: "dots", min: 1, max: 48, initial: 12 },
  three: { key: "turns", label: "turns", min: 1, max: 4, initial: 1 },
  glsl: { key: "rings", label: "rings", min: 1, max: 24, initial: 8 }
};

function title(plan: Plan): string {
  return `Genuary ${plan.year}, day ${plan.day}, “${plan.prompt}”`;
}

function compositionOf(plan: Plan): string {
  const { key, initial } = CONTROL[plan.kind];
  const head = `/*
 * ${title(plan)}: what it draws, and how. It starts as ${
   plan.kind === "canvas"
     ? "a ring of dots going round once a loop"
     : plan.kind === "three"
       ? "a torus knot turning once a loop"
       : "rings of light moving out once a loop"
 }, to be replaced by the Day's own.
 */

/** What the plate shows behind the drawing: before the first frame, and under what \`save png\` and \`record\` export. */
export const BACKGROUND = "${plan.kind === "canvas" ? "#f4f1ea" : "#0b0b0f"}";

/**
 * Its canvas and clock, as canvas-sketch took them: the plate keeps the canvas's shape, a loop lasts \`duration\` seconds,
 * and \`record\` records one, a frame at a time at \`fps\`. Drop \`duration\` to run on, or set \`loop: false\` to stop at its end.
 */
export const SETTINGS: PortSettings = { dimensions: [${plan.width}, ${plan.height}], animate: true, duration: 8, fps: 30 };

/** What its Controls change while it runs, handed to every frame. */
export interface Params {
  ${key}: number;
}

export const DEFAULTS: Params = { ${key}: ${initial} };
`;
  if (plan.kind === "canvas") {
    return `import type { Port2DProps, PortSettings, PortSketch } from "@/components/genuary/port/PortCanvas";

${head}
/** Set up once, it gives back its render, which draws a moment in the canvas's units (${plan.width} × ${plan.height}). */
export const sketch: PortSketch<Port2DProps<Params>> = () => {
  return ({ context, width, height, playhead, params }) => {
    context.fillStyle = BACKGROUND;
    context.fillRect(0, 0, width, height);
    const radius = Math.min(width, height) * 0.3;
    context.fillStyle = "#1d1d1b";
    for (let i = 0; i < params.dots; i++) {
      const angle = (i / params.dots + playhead) * Math.PI * 2;
      context.beginPath();
      context.arc(width / 2 + Math.cos(angle) * radius, height / 2 + Math.sin(angle) * radius, width * 0.02, 0, Math.PI * 2);
      context.fill();
    }
  };
};
`;
  }
  if (plan.kind === "three") {
    return `import * as THREE from "three";
import type { PortProps, PortSettings, PortSketch } from "@/components/genuary/port/PortCanvas";

${head}
/** Set up once on its canvas, it makes its renderer, sizes it in \`resize\`, and lets it go in \`unload\`. */
export const sketch: PortSketch<PortProps<Params>> = ({ canvas }) => {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setClearColor(BACKGROUND);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
  camera.position.set(0, 0, 7);
  const geometry = new THREE.TorusKnotGeometry(1, 0.32, 200, 24);
  const material = new THREE.MeshNormalMaterial();
  const knot = new THREE.Mesh(geometry, material);
  scene.add(knot);
  return {
    resize({ pixelRatio, viewportWidth, viewportHeight }) {
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(viewportWidth, viewportHeight, false);
      camera.aspect = viewportWidth / viewportHeight;
      camera.updateProjectionMatrix();
    },
    render({ playhead, params }) {
      // Whole turns a loop, so the loop closes.
      knot.rotation.set(playhead * Math.PI * 2 * params.turns, playhead * Math.PI * 2, 0);
      renderer.render(scene, camera);
    },
    unload() {
      geometry.dispose();
      material.dispose();
      renderer.dispose();
    }
  };
};
`;
  }
  return `import * as THREE from "three";
import type { PortProps, PortSettings, PortSketch } from "@/components/genuary/port/PortCanvas";

${head}
const VERTEX = /* glsl */ \`
  void main() {
    gl_Position = vec4(position, 1.0);
  }
\`;

/** The Day's shader: u_resolution is the canvas in pixels, u_playhead the share of the loop played. */
const FRAGMENT = /* glsl */ \`
  precision highp float;

  uniform vec2 u_resolution;
  uniform float u_playhead;
  uniform float u_rings;

  void main() {
    vec2 st = (gl_FragCoord.xy - 0.5 * u_resolution) / min(u_resolution.x, u_resolution.y);
    float light = 0.5 + 0.5 * cos(6.2831853 * (length(st) * u_rings - u_playhead));
    gl_FragColor = vec4(vec3(light), 1.0);
  }
\`;

/** Set up once on its canvas: a shader drawn over the whole of it, sized in \`resize\` and let go in \`unload\`. */
export const sketch: PortSketch<PortProps<Params>> = ({ canvas, width, height }) => {
  const renderer = new THREE.WebGLRenderer({ canvas });
  // The shader's colours go out as it writes them.
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  const camera = new THREE.Camera();
  const scene = new THREE.Scene();
  const resolution = new THREE.Vector2(width, height);
  const uniforms = {
    u_resolution: { value: resolution },
    u_playhead: { value: 0 },
    u_rings: { value: DEFAULTS.rings }
  };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT });
  const geometry = new THREE.PlaneGeometry(2, 2);
  scene.add(new THREE.Mesh(geometry, material));
  return {
    resize({ pixelRatio, viewportWidth, viewportHeight }) {
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(viewportWidth, viewportHeight, false);
      renderer.getDrawingBufferSize(resolution);
    },
    render({ playhead, params }) {
      uniforms.u_playhead.value = playhead;
      uniforms.u_rings.value = params.rings;
      renderer.render(scene, camera);
    },
    unload() {
      geometry.dispose();
      material.dispose();
      renderer.dispose();
    }
  };
};
`;
}

function sketchOf(plan: Plan): string {
  const { key, label, min, max } = CONTROL[plan.kind];
  const component = plan.kind === "canvas" ? "PortCanvas" : "PortGL";
  const name = key.toUpperCase();
  const description =
    plan.kind === "canvas"
      ? "a ring of dots going round"
      : plan.kind === "three"
        ? "a torus knot turning"
        : "rings of light moving out from the centre";
  return `"use client";

import { useMemo } from "react";
import { ${component} } from "@/components/genuary/port/PortCanvas";
import { SketchControls } from "@/components/shell/contract";
import { ControlGroup } from "@/components/ui/controls";
import { SliderField } from "@/components/ui/slider";
import { dayTab } from "@/constants/sheets";
import { useSavedState } from "@/hooks/useSavedState";
import { BACKGROUND, DEFAULTS, SETTINGS, sketch, type Params } from "./composition";

/** How far its Control goes. */
const ${name} = { min: ${min}, max: ${max} };

/** Saved settings as they can be drawn: a whole number in range, whatever was saved. */
function drawable(saved: Params): Params {
  const value = Number.isFinite(saved.${key}) ? Math.round(saved.${key}) : DEFAULTS.${key};
  return { ${key}: Math.min(${name}.max, Math.max(${name}.min, value)) };
}

/** ${title(plan)}, live: ${description}. */
export default function Day${plan.dd}() {
  const [saved, setSaved] = useSavedState(dayTab(${plan.year}, ${plan.day}), DEFAULTS, 1);
  const params = useMemo(() => drawable(saved), [saved]);

  return (
    <>
      <${component}
        sketch={sketch}
        settings={SETTINGS}
        params={params}
        background={BACKGROUND}
        label=${JSON.stringify(`${plan.prompt}: ${description}`)}
      />
      <SketchControls>
        <ControlGroup>
          <SliderField
            label="${label}"
            value={params.${key}}
            min={${name}.min}
            max={${name}.max}
            onChange={(value) => setSaved((previous) => ({ ...previous, ${key}: value }))}
          />
        </ControlGroup>
      </SketchControls>
    </>
  );
}
`;
}

function testOf(plan: Plan): string {
  return `import { describe, expect, test } from "bun:test";
import type { Port2DProps } from "@/components/genuary/port/PortCanvas";
import { recordingContext } from "@/components/genuary/port/recorder";
import { DEFAULTS, SETTINGS, sketch, type Params } from "./composition";

/** What the port runtime hands the sketch at \`time\`: its canvas at January's size, one unit to a pixel. */
function propsAt(time: number) {
  const [width, height] = SETTINGS.dimensions;
  const { context, log } = recordingContext(width, height);
  const duration = SETTINGS.duration ?? Infinity;
  const props: Port2DProps<Params> = {
    context,
    canvas: context.canvas,
    width,
    height,
    canvasWidth: width,
    canvasHeight: height,
    viewportWidth: width,
    viewportHeight: height,
    pixelRatio: 1,
    time,
    playhead: Number.isFinite(duration) ? time / duration : 0,
    frame: 0,
    deltaTime: 0,
    duration,
    fps: SETTINGS.fps ?? 24,
    params: DEFAULTS
  };
  return { props, log };
}

describe(${JSON.stringify(`${title(plan)}`)}, () => {
  test("draws on its canvas", () => {
    const { props, log } = propsAt(0);
    const made = sketch(props);
    (typeof made === "function" ? made : made.render)(props);
    expect(log.length).toBeGreaterThan(0);
  });
});
`;
}

async function main() {
  const plan = readArguments(process.argv.slice(2));
  const folder = join(HOME, "src", "components", "genuary", String(plan.year), plan.dd);
  if (existsSync(folder)) throw new Error(`${folder} is already there`);
  // Every edit is worked out before anything is written, so a Day that is partly there is refused whole.
  const registry = registryEdits(plan);
  const host = hostEdit(plan);
  const files: [string, string][] = [
    [join(folder, "composition.ts"), compositionOf(plan)],
    [join(folder, "Sketch.tsx"), sketchOf(plan)]
  ];
  if (plan.kind === "canvas") files.push([join(folder, "composition.test.ts"), testOf(plan)]);
  const manifest = join(HOME, "src", "constants", `genuary-${plan.year}.json`);

  await mkdir(folder, { recursive: true });
  for (const [file, text] of files) await writeFile(file, text);
  await writeFile(REGISTRY, registry.text);
  await writeFile(HOST, host);
  if (registry.newYear && !existsSync(manifest)) await writeFile(manifest, "[]\n");
  const written = [...files.map(([file]) => file), REGISTRY, HOST, ...(registry.newYear ? [manifest] : [])];
  await $`bunx prettier --write --log-level warn ${written}`.cwd(HOME);

  const tab = `genuary/${plan.year}/${plan.dd}`;
  const shown = (file: string) => file.slice(HOME.length + 1);
  console.log(
    `${title(plan)}: ${plan.kind === "canvas" ? "Canvas 2D" : plan.kind === "three" ? "Three.js" : "GLSL"}, ${plan.width} × ${plan.height}`
  );
  for (const file of written) console.log(`  ${shown(file)}`);
  if (registry.newYear)
    console.log(`  (the year ${plan.year} is new: its cover line and tech are in genuary.ts to change)`);
  console.log(`
Open http://localhost:4444/${tab} with \`bun run dev\` running. Before it lands:
  its pictures    save png (and record) in its Rail, then  bun run pictures ${plan.year}
  its preview     bun scripts/previews.ts ${tab} genuary/${plan.year} home
  and             bun test`);
}

if (import.meta.main) {
  try {
    await main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
