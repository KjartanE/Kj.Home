"use client";

import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { useStageKeydown } from "@/components/shell/contract";
import { bufferSize, observeBox } from "@/lib/observe-size";
import { heavyRuleNear } from "@/lib/ruling";
import {
  depthFor,
  hatchThick,
  PHI,
  rhombCounts,
  ROOT_EDGE,
  START_VIEW,
  trianglesIn,
  uniqueEdges,
  worldRect,
  ZOOM,
  type View
} from "./lib/plane";
import { planeSvg } from "./lib/svg";

/** What the Rail reports of the plane: how far in it is, and the rhombs in view. */
export interface PlaneStats {
  zoom: number;
  thick: number;
  thin: number;
}

/** The Stage as the plane is laid on it: its size in CSS pixels, its buffer, and its centre crossing. */
interface Frame {
  width: number;
  height: number;
  buffer: { width: number; height: number };
  pinX: number;
  pinY: number;
}

/**
 * Section lines in the thick rhombs, as the patch hatches them: up to the right at 45°, a tenth of an edge apart (four
 * pixels or so on screen), in this share of the line's colour. They belong to the tiling, so they pan with it.
 */
const HATCH = { angle: -45, perEdge: 10, strength: 0.35 };

/** How much one notch of a mouse wheel zooms, at most either way. */
const WHEEL = { rate: 0.0015, most: 1.25 };

/** A view's zoom kept within what floating point can draw. */
function clampZoom(zoom: number): number {
  return Math.min(ZOOM.max, Math.max(ZOOM.min, zoom));
}

interface PlaneProps {
  /** Where it opens, and where the visitor last left it; not followed after the first draw. */
  view: View;
  /** Told where the visitor has moved the view, once each gesture ends. */
  onView: (view: View) => void;
  onStats: (stats: PlaneStats) => void;
  line: string;
  hatch: boolean;
  /** The Paper's colour, to draw on when the grid is off; null leaves the Paper's ruling showing. */
  background: string | null;
  /** Set to a function that gives the view as an SVG file. */
  svgRef: MutableRefObject<(() => string) | null>;
}

/**
 * The tiling on a plane that never ends, filling the Stage: drag to pan, scroll or pinch to zoom, home to go back to
 * the centre. Nothing moves on its own.
 */
export function Plane({ view: opening, onView, onStats, line, hatch, background, svgRef }: PlaneProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [frame, setFrame] = useState<Frame | null>(null);
  /** The Stage's frame, for the gestures, which outlive renders. */
  const frameRef = useRef<Frame | null>(null);

  const viewRef = useRef<View>({ ...opening });
  const depthRef = useRef(0);
  const look = useRef({ line, hatch, background });
  const callbacks = useRef({ onView, onStats });
  const drawRef = useRef<() => void>(() => {});
  const pending = useRef(0);

  useEffect(() => {
    callbacks.current = { onView, onStats };
  }, [onView, onStats]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    return observeBox(root, (box) => {
      // Fullscreen, the Stage is ruled from its own centre; otherwise the Paper is ruled from the page's corner.
      const fullscreen = document.fullscreenElement?.contains(root) ?? false;
      const next = {
        width: box.width,
        height: box.height,
        buffer: bufferSize(box),
        pinX: fullscreen ? box.width / 2 : heavyRuleNear(box.left, box.width),
        pinY: fullscreen ? box.height / 2 : heavyRuleNear(box.top, box.height)
      };
      frameRef.current = next;
      setFrame(next);
    });
  }, []);

  // The drawing, redone whenever the view, the Stage or the look changes: at most once a frame.
  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context || !frame) return;
    if (canvas.width !== frame.buffer.width) canvas.width = frame.buffer.width;
    if (canvas.height !== frame.buffer.height) canvas.height = frame.buffer.height;

    const draw = () => {
      pending.current = 0;
      const view = viewRef.current;
      const { width, height, pinX, pinY } = frame;
      const depth = (depthRef.current = depthFor(depthRef.current, view.zoom, width, height));
      const triangles = trianglesIn(worldRect(view, width, height, pinX, pinY), depth);
      const edge = ROOT_EDGE / PHI ** depth;
      const x = (worldX: number) => (worldX - view.x) * view.zoom + pinX;
      const y = (worldY: number) => (worldY - view.y) * view.zoom + pinY;
      const { line: ink, hatch: hatched, background: paper } = look.current;
      // Device pixels per CSS pixel: lines are one device pixel wide, as the patch's are.
      const ratio = canvas.width / width;

      context.setTransform(1, 0, 0, 1, 0, 0);
      if (paper) {
        context.fillStyle = paper;
        context.fillRect(0, 0, canvas.width, canvas.height);
      } else {
        context.clearRect(0, 0, canvas.width, canvas.height);
      }
      context.setTransform(ratio, 0, 0, canvas.height / height, 0, 0);
      context.lineWidth = 1 / ratio;
      context.strokeStyle = ink;
      context.lineCap = "round";

      if (hatched) {
        context.globalAlpha = HATCH.strength;
        context.beginPath();
        hatchThick(triangles, HATCH.angle, edge / HATCH.perEdge, (x1, y1, x2, y2) => {
          context.moveTo(x(x1), y(y1));
          context.lineTo(x(x2), y(y2));
        });
        context.stroke();
        context.globalAlpha = 1;
      }

      const edges = uniqueEdges(triangles, edge);
      context.beginPath();
      for (let i = 0; i < edges.length; i += 4) {
        context.moveTo(x(edges[i]), y(edges[i + 1]));
        context.lineTo(x(edges[i + 2]), y(edges[i + 3]));
      }
      context.stroke();

      callbacks.current.onStats({ zoom: view.zoom, ...rhombCounts(triangles) });
    };
    drawRef.current = () => {
      if (!pending.current) pending.current = requestAnimationFrame(draw);
    };
    svgRef.current = () =>
      planeSvg({
        view: viewRef.current,
        width: frame.width,
        height: frame.height,
        pinX: frame.pinX,
        pinY: frame.pinY,
        depth: depthRef.current,
        line: look.current.line,
        hatch: look.current.hatch ? { angle: HATCH.angle, strength: HATCH.strength } : null
      });
    draw();
    return () => {
      cancelAnimationFrame(pending.current);
      pending.current = 0;
      svgRef.current = null;
    };
  }, [frame, svgRef]);

  useEffect(() => {
    look.current = { line, hatch, background };
    drawRef.current();
  }, [line, hatch, background]);

  // Panning and zooming: drag with one pointer, pinch with two, scroll the wheel.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const pointers = new Map<number, { x: number; y: number }>();
    /** The view as last told to the Sketch, so a gesture that went nowhere isn't saved. */
    let told = { ...viewRef.current };
    let wheelTimer: ReturnType<typeof setTimeout> | undefined;

    const tell = () => {
      const view = viewRef.current;
      if (view.x === told.x && view.y === told.y && view.zoom === told.zoom) return;
      told = { ...view };
      callbacks.current.onView(told);
    };

    /** Where a client point is on the canvas, in CSS pixels. */
    const local = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      return { x: clientX - rect.left, y: clientY - rect.top };
    };

    /** Zooms by `factor`, keeping the world point under (`px`, `py`) where it is. */
    const zoomAt = (factor: number, px: number, py: number) => {
      const view = viewRef.current;
      const zoom = clampZoom(view.zoom * factor);
      const pin = frameRef.current;
      if (!pin || zoom === view.zoom) return;
      const worldX = view.x + (px - pin.pinX) / view.zoom;
      const worldY = view.y + (py - pin.pinY) / view.zoom;
      viewRef.current = { x: worldX - (px - pin.pinX) / zoom, y: worldY - (py - pin.pinY) / zoom, zoom };
      drawRef.current();
    };

    const panBy = (dx: number, dy: number) => {
      const view = viewRef.current;
      viewRef.current = { ...view, x: view.x - dx / view.zoom, y: view.y - dy / view.zoom };
      drawRef.current();
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0 && event.pointerType === "mouse") return;
      // No preventDefault: the press must still focus the Stage, so its keys work.
      canvas.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, local(event.clientX, event.clientY));
      canvas.style.cursor = "grabbing";
    };

    const onPointerMove = (event: PointerEvent) => {
      const last = pointers.get(event.pointerId);
      if (!last) return;
      const now = local(event.clientX, event.clientY);
      if (pointers.size === 1) {
        panBy(now.x - last.x, now.y - last.y);
      } else if (pointers.size === 2) {
        const [other] = [...pointers].filter(([id]) => id !== event.pointerId).map(([, point]) => point);
        const before = Math.hypot(last.x - other.x, last.y - other.y);
        const after = Math.hypot(now.x - other.x, now.y - other.y);
        // The pinch's middle moves by half this pointer's move; the zoom is about the new middle.
        panBy((now.x - last.x) / 2, (now.y - last.y) / 2);
        if (before > 0) zoomAt(after / before, (now.x + other.x) / 2, (now.y + other.y) / 2);
      }
      pointers.set(event.pointerId, now);
    };

    const onPointerUp = (event: PointerEvent) => {
      if (!pointers.delete(event.pointerId)) return;
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
      if (pointers.size === 0) {
        canvas.style.cursor = "";
        tell();
      }
    };

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      // Lines and pages scroll further than pixels; scale them to about the same.
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1);
      const factor = Math.min(WHEEL.most, Math.max(1 / WHEEL.most, Math.exp(-delta * WHEEL.rate)));
      const point = local(event.clientX, event.clientY);
      zoomAt(factor, point.x, point.y);
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(tell, 250);
    };

    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerUp);
    canvas.addEventListener("lostpointercapture", onPointerUp);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      clearTimeout(wheelTimer);
      tell();
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      canvas.removeEventListener("lostpointercapture", onPointerUp);
      canvas.removeEventListener("wheel", onWheel);
    };
  }, []);

  useStageKeydown((event) => {
    if (event.key !== "Home") return;
    event.preventDefault();
    viewRef.current = { ...START_VIEW };
    drawRef.current();
    callbacks.current.onView({ ...START_VIEW });
  });

  return (
    // Drags pan the tiling, so they never scroll the page or select text.
    <div ref={rootRef} className="absolute inset-0 touch-none select-none">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full cursor-grab" />
    </div>
  );
}
