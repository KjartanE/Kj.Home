"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { SketchControls, SketchStatus, usePaper, useStageKeydown } from "@/components/shell/contract";
import { useSavedState } from "@/hooks/useSavedState";
import { useStatusLine } from "@/hooks/useStatusLine";
import { downloadBlob } from "@/lib/download";
import { bufferSize, observeBox } from "@/lib/observe-size";
import type { Paper } from "@/lib/paper";
import { heavyRule, heavyRuleNear } from "@/lib/ruling";
import { Controls } from "./Controls";
import {
  analyse,
  facetColours,
  hatch,
  samplePoints,
  selectAccents,
  triangulate,
  type Mesh,
  type Raster
} from "./pipeline";
import { DEFAULTS, DRAWING_SIZE, RANGES, type DelaunaySettings } from "./settings";
import { delaunaySvg } from "./svg";

/** Esper, the photo the Sketch opens on: re-encoded without any of the camera's metadata. */
const ESPER = { name: "esper", src: "/sketches/esper.avif" };

/** Analysis is done at no more than this many pixels a side, and colours read from at most this many. */
const ANALYSIS_SIZE = 256;
const COLOUR_SIZE = 1600;

/** Points along each side of the frame, besides its corners: the plotter sketch's. */
const BORDER = 12;

/**
 * Line weights in drawing units. An 800-unit drawing saves at 200 mm, so a unit is a quarter millimetre: the hatching
 * is drawn as wide as a 0.25 mm pen would plot it, the wire finer.
 */
const WEIGHT = { hatch: 1, wire: 0.5, accent: 1 };

/** How strongly the photo shows under the drawing when asked. */
const UNDERLAY = 0.35;

/** A photo ready to triangulate: its name, its pixels at two sizes, and the decoded image for the underlay. */
interface Photo {
  name: string;
  full: Raster;
  small: Raster;
  image: HTMLImageElement;
}

/** The Stage as the drawing is fitted to it. */
interface Frame {
  width: number;
  height: number;
  buffer: { width: number; height: number };
  pinX: number;
  pinY: number;
}

function rasterOf(image: HTMLImageElement, most: number): Raster {
  const scale = Math.min(1, most / Math.max(image.naturalWidth, image.naturalHeight));
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("no 2d context");
  context.drawImage(image, 0, 0, width, height);
  return { width, height, data: context.getImageData(0, 0, width, height).data };
}

async function loadPhoto(src: string, name: string): Promise<Photo> {
  const image = new Image();
  image.decoding = "async";
  image.src = src;
  await image.decode();
  return { name, full: rasterOf(image, COLOUR_SIZE), small: rasterOf(image, ANALYSIS_SIZE), image };
}

/** What the drawing shows, worked out from the photo and the settings. */
interface Drawing {
  mesh: Mesh;
  width: number;
  height: number;
  fills: string[] | null;
  hatch: Float32Array | null;
  accents: Uint8Array | null;
}

function rgba(hex: string, alpha: number): string {
  const value = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
}

/**
 * Paints `drawing` at `scale` with its corner at (`left`, `top`), in the context's current units: fills, then
 * hatching, accents and the wire, with the photo under them if asked.
 */
function paintDrawing(
  context: CanvasRenderingContext2D,
  drawing: Drawing,
  settings: DelaunaySettings,
  paper: Paper,
  photo: Photo,
  left: number,
  top: number,
  scale: number,
  hairline: number
) {
  const { mesh } = drawing;
  const { coords } = mesh;
  const x = (index: number) => left + coords[2 * index] * scale;
  const y = (index: number) => top + coords[2 * index + 1] * scale;
  const weight = (units: number) => Math.max(units * scale, hairline);
  const facetPath = (a: number, b: number, c: number) => {
    context.moveTo(x(a), y(a));
    context.lineTo(x(b), y(b));
    context.lineTo(x(c), y(c));
    context.closePath();
  };

  if (settings.underlay) {
    context.globalAlpha = UNDERLAY;
    context.drawImage(photo.image, left, top, drawing.width * scale, drawing.height * scale);
    context.globalAlpha = 1;
  }
  if (drawing.fills) {
    context.lineWidth = Math.max(hairline, 0.6);
    mesh.facets.forEach(({ a, b, c }, index) => {
      // Stroked in its own colour too, so no hairline of Paper shows between neighbours.
      context.fillStyle = context.strokeStyle = drawing.fills![index];
      context.beginPath();
      facetPath(a, b, c);
      context.fill();
      context.stroke();
    });
  }
  if (drawing.hatch) {
    const segments = drawing.hatch;
    context.strokeStyle = paper.ink;
    context.lineWidth = weight(WEIGHT.hatch);
    context.lineCap = "butt";
    context.beginPath();
    for (let i = 0; i < segments.length; i += 4) {
      context.moveTo(left + segments[i] * scale, top + segments[i + 1] * scale);
      context.lineTo(left + segments[i + 2] * scale, top + segments[i + 3] * scale);
    }
    context.stroke();
  }
  if (drawing.accents) {
    const colour = settings.accentColour;
    mesh.facets.forEach(({ a, b, c, lum }, index) => {
      if (!drawing.accents![index]) return;
      // Shaded by the photo's light under it, as the source's gold facets were.
      context.fillStyle = rgba(colour, 0.35 + 0.65 * Math.min(Math.max(lum, 0), 1));
      context.strokeStyle = colour;
      context.lineWidth = weight(WEIGHT.accent);
      context.beginPath();
      facetPath(a, b, c);
      context.fill();
      context.stroke();
    });
  }
  if (settings.wire) {
    context.strokeStyle = rgba(paper.ink, settings.wireInk);
    context.lineWidth = weight(WEIGHT.wire);
    context.lineJoin = "round";
    context.beginPath();
    for (let i = 0; i < mesh.edges.length; i += 2) {
      context.moveTo(x(mesh.edges[i]), y(mesh.edges[i]));
      context.lineTo(x(mesh.edges[i + 1]), y(mesh.edges[i + 1]));
    }
    context.stroke();
  }
}

/** Delaunay: a photo drawn as triangles, hatched like a plot. */
export default function DelaunaySketch() {
  const [settings, setSettings] = useSavedState("delaunay", DEFAULTS, 1);
  const paper = usePaper();
  const [status, say] = useStatusLine();
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [loading, setLoading] = useState(true);
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [frame, setFrame] = useState<Frame | null>(null);
  // The drawing follows the settings a beat behind, so dragging a slider never waits on the triangulation.
  const deferred = useDeferredValue(settings);

  /** Loads a photo and shows it once it has decoded; the one showing stays until then. */
  const fetchPhoto = useCallback(
    (src: string, name: string, after?: () => void) => {
      loadPhoto(src, name)
        .then((loaded) => {
          setPhoto(loaded);
          if (name !== ESPER.name) say(`loaded ${name}`);
        })
        .catch(() => say(name === ESPER.name ? "couldn't load the photo" : "couldn't read that image"))
        .finally(() => {
          setLoading(false);
          after?.();
        });
    },
    [say]
  );

  const open = (src: string, name: string, after?: () => void) => {
    setLoading(true);
    fetchPhoto(src, name, after);
  };

  // Opens on Esper: loading is already on.
  useEffect(() => {
    fetchPhoto(ESPER.src, ESPER.name);
  }, [fetchPhoto]);

  const openFile = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      say(`not an image: ${file.name}`);
      return;
    }
    const url = URL.createObjectURL(file);
    open(url, file.name, () => URL.revokeObjectURL(url));
  };

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    return observeBox(root, (box) => {
      // Fullscreen, the Stage is ruled from its own centre; otherwise the Paper is ruled from the page's corner.
      const fullscreen = document.fullscreenElement?.contains(root) ?? false;
      setFrame({
        width: box.width,
        height: box.height,
        buffer: bufferSize(box),
        pinX: fullscreen ? box.width / 2 : heavyRuleNear(box.left, box.width),
        pinY: fullscreen ? box.height / 2 : heavyRuleNear(box.top, box.height)
      });
    });
  }, []);

  // The pipeline, stage by stage: each reruns only when what it depends on changes.
  const size = useMemo(() => {
    if (!photo) return null;
    const scale = DRAWING_SIZE / Math.max(photo.full.width, photo.full.height);
    return { width: photo.full.width * scale, height: photo.full.height * scale };
  }, [photo]);
  const fields = useMemo(
    () => (photo ? analyse(photo.small, { softness: deferred.softness, gamma: 1 }) : null),
    [photo, deferred.softness]
  );
  const points = useMemo(
    () =>
      fields
        ? samplePoints(fields, { count: deferred.count, bias: deferred.bias, border: BORDER, seed: deferred.seed })
            .points
        : null,
    [fields, deferred.count, deferred.bias, deferred.seed]
  );
  const mesh = useMemo(
    () =>
      points && fields && size
        ? triangulate(points, size.width, size.height, fields, {
            passes: deferred.passes,
            detail: deferred.detail,
            minArea: deferred.minArea
          })
        : null,
    [points, fields, size, deferred.passes, deferred.detail, deferred.minArea]
  );
  const colours = useMemo(
    () =>
      mesh && photo && size && deferred.fills === "colour"
        ? facetColours(mesh, photo.full, size.width, size.height)
        : null,
    [mesh, photo, size, deferred.fills]
  );
  const lines = useMemo(
    () =>
      mesh && deferred.hatch
        ? hatch(mesh, {
            angle: deferred.angle,
            closest: deferred.closest,
            widest: deferred.widest,
            gamma: 1,
            lightest: deferred.lightest,
            crossBelow: deferred.crossBelow,
            invert: paper.dark
          }).segments
        : null,
    [
      mesh,
      deferred.hatch,
      deferred.angle,
      deferred.closest,
      deferred.widest,
      deferred.lightest,
      deferred.crossBelow,
      paper.dark
    ]
  );
  const accents = useMemo(
    () => (mesh && deferred.accents ? selectAccents(mesh, deferred.accentPick, deferred.accentAmount) : null),
    [mesh, deferred.accents, deferred.accentPick, deferred.accentAmount]
  );
  const drawing = useMemo((): Drawing | null => {
    if (!mesh || !size) return null;
    let fills: string[] | null = null;
    if (deferred.fills === "tone") {
      fills = mesh.facets.map(({ lum }) => {
        // True greys, whatever the Paper: a photo's darks stay dark.
        const grey = Math.round(255 * Math.min(1, Math.max(0, lum)));
        return `rgb(${grey}, ${grey}, ${grey})`;
      });
    } else if (deferred.fills === "colour" && colours) {
      fills = mesh.facets.map((_, index) => {
        const [r, g, b] = colours.subarray(index * 3, index * 3 + 3);
        return `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
      });
    }
    return { mesh, width: size.width, height: size.height, fills, hatch: lines, accents };
  }, [mesh, size, deferred.fills, colours, lines, accents]);

  /** Where the drawing sits on the Stage: fitted inside a margin, its middle on the centre crossing where it fits. */
  const placement = useMemo(() => {
    if (!frame || !drawing) return null;
    // Two heavy squares of Paper around it, less on a small Stage.
    const margin = Math.min(2 * heavyRule(), Math.min(frame.width, frame.height) * 0.1);
    const scale = Math.min((frame.width - margin * 2) / drawing.width, (frame.height - margin * 2) / drawing.height);
    const width = drawing.width * scale;
    const height = drawing.height * scale;
    const left = Math.min(Math.max(frame.pinX - width / 2, margin), frame.width - margin - width);
    const top = Math.min(Math.max(frame.pinY - height / 2, margin), frame.height - margin - height);
    return { scale, left, top };
  }, [frame, drawing]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context || !frame) return;
    if (canvas.width !== frame.buffer.width) canvas.width = frame.buffer.width;
    if (canvas.height !== frame.buffer.height) canvas.height = frame.buffer.height;
    context.setTransform(1, 0, 0, 1, 0, 0);
    if (deferred.grid) {
      context.clearRect(0, 0, canvas.width, canvas.height);
    } else {
      context.fillStyle = paper.paper;
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
    if (!drawing || !placement || !photo) return;
    const ratio = canvas.width / frame.width;
    context.setTransform(ratio, 0, 0, canvas.height / frame.height, 0, 0);
    paintDrawing(context, drawing, deferred, paper, photo, placement.left, placement.top, placement.scale, 1 / ratio);
  }, [frame, drawing, placement, deferred, paper, photo]);

  const reseed = () => setSettings((previous) => ({ ...previous, seed: Math.floor(Math.random() * RANGES.seed.max) }));

  useStageKeydown((event) => {
    if (event.key.toLowerCase() !== "r" || event.repeat) return;
    event.preventDefault();
    reseed();
  });

  const savePng = () => {
    if (!drawing || !photo) return;
    // Twice the drawing's size, on the Paper, without the ruling.
    const scale = 2;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(drawing.width * scale);
    canvas.height = Math.round(drawing.height * scale);
    const context = canvas.getContext("2d");
    if (!context) return;
    context.fillStyle = paper.paper;
    context.fillRect(0, 0, canvas.width, canvas.height);
    paintDrawing(context, drawing, deferred, paper, photo, 0, 0, scale, 1);
    canvas.toBlob((blob) => {
      if (blob) downloadBlob(blob, `delaunay_${deferred.seed}_${Date.now()}.png`);
    }, "image/png");
  };

  const saveSvg = () => {
    if (!drawing) return;
    const svg = delaunaySvg({
      mesh: drawing.mesh,
      width: drawing.width,
      height: drawing.height,
      fills: drawing.fills,
      hatch: drawing.hatch,
      wire: deferred.wire ? { colour: paper.ink, opacity: deferred.wireInk } : null,
      accents: drawing.accents ? { flags: drawing.accents, colour: deferred.accentColour } : null,
      ink: paper.ink
    });
    downloadBlob(new Blob([svg], { type: "image/svg+xml" }), `delaunay_${deferred.seed}_${Date.now()}.svg`);
  };

  const onDragOver = (event: DragEvent) => {
    if (event.dataTransfer.types.includes("Files")) event.preventDefault();
  };
  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    openFile(event.dataTransfer.files[0]);
  };

  const line = status ?? (loading ? "loading…" : null);

  return (
    <div ref={rootRef} className="relative h-full w-full" onDragOver={onDragOver} onDrop={onDrop}>
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          openFile(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
      {line && <SketchStatus>{line}</SketchStatus>}
      <SketchControls>
        <Controls
          settings={settings}
          onChange={setSettings}
          image={photo?.name ?? "…"}
          points={mesh ? mesh.coords.length / 2 : 0}
          facets={mesh?.facets.length ?? 0}
          lines={lines ? lines.length / 4 : 0}
          onEsper={() => open(ESPER.src, ESPER.name)}
          onLoad={() => fileRef.current?.click()}
          onReseed={reseed}
          onSavePng={savePng}
          onSaveSvg={saveSvg}
        />
      </SketchControls>
    </div>
  );
}
