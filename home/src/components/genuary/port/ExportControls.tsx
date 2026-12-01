"use client";

import { useEffect, useRef, useState } from "react";
import { usePlayback } from "@/components/shell/contract";
import { Action, Actions } from "@/components/ui/action";
import { ControlGroup, Readout } from "@/components/ui/controls";
import { frameMoment, framesToRecord } from "./clock";
import type { Exporter } from "./exporter";

/** The dev server's export route: see `app/dev/export/route.dev.ts`. */
const ROUTE = "/dev/export";

type Status =
  | { kind: "ready" }
  | { kind: "saving" }
  | { kind: "recording"; frame: number; frames: number }
  | { kind: "saved"; file: string }
  | { kind: "failed"; message: string };

async function call(query: Record<string, string | number>, body?: BodyInit): Promise<Record<string, unknown>> {
  const search = new URLSearchParams(Object.entries(query).map(([key, value]) => [key, String(value)]));
  const response = await fetch(`${ROUTE}?${search}`, { method: "POST", body });
  const reply: Record<string, unknown> = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(typeof reply.error === "string" ? reply.error : `the dev server said ${response.status}`);
  return reply;
}

/** The port's canvas flattened onto what the plate shows behind it, at January's size: what an export holds. */
function flatten(exporter: Exporter, onto: HTMLCanvasElement): CanvasRenderingContext2D {
  const [width, height] = exporter.dimensions;
  if (onto.width !== width || onto.height !== height) {
    onto.width = width;
    onto.height = height;
  }
  const context = onto.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("no 2d canvas to export through");
  context.fillStyle = exporter.background();
  context.fillRect(0, 0, width, height);
  context.drawImage(exporter.canvas, 0, 0, width, height);
  return context;
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * A live Day's export Controls, in development only: `save png` saves the moment showing, and `record` records the Day
 * from its start, a frame at a time at its frame rate, as canvas-sketch's export did, for as long as it lasts (or until
 * `stop`), and whatever is done to it meanwhile. Both at January's full size, into exports/<the Day's address>/ on this
 * machine, through the dev server.
 */
export default function ExportControls({ exporter, tab }: { exporter: Exporter; tab: string }) {
  const [status, setStatus] = useState<Status>({ kind: "ready" });
  const { setPaused } = usePlayback();
  const scratch = useRef<HTMLCanvasElement | null>(null);
  const stopping = useRef(false);
  const mounted = useRef(false);
  const offered = useRef(exporter);
  useEffect(() => {
    offered.current = exporter;
  }, [exporter]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      // Another sheet opened mid-recording: it ends with the frames it has.
      mounted.current = false;
      stopping.current = true;
    };
  }, []);
  const busy = status.kind === "saving" || status.kind === "recording";
  const canvas = () => (scratch.current ??= document.createElement("canvas"));

  const savePng = async () => {
    if (busy || !exporter.hold()) return;
    setStatus({ kind: "saving" });
    try {
      // Drawn, flattened and handed back within one task, so a WebGL canvas still holds the moment when it's read.
      try {
        exporter.draw({ ...exporter.now(), deltaTime: 0 });
        flatten(exporter, canvas());
      } finally {
        exporter.release();
      }
      const png = await new Promise<Blob>((resolve, reject) =>
        canvas().toBlob((blob) => (blob ? resolve(blob) : reject(new Error("the canvas gave no png"))), "image/png")
      );
      const { file } = await call({ op: "png", tab }, png);
      setStatus({ kind: "saved", file: String(file) });
    } catch (error) {
      setStatus({ kind: "failed", message: message(error) });
    }
  };

  const record = async () => {
    if (busy) return;
    const [width, height] = exporter.dimensions;
    const clock = { fps: exporter.fps, duration: exporter.duration };
    const frames = framesToRecord(clock);
    stopping.current = false;
    setStatus({ kind: "recording", frame: 0, frames });
    let id: string | null = null;
    let held = false;
    try {
      id = String((await call({ op: "start", tab, width, height, fps: exporter.fps })).id);
      held = exporter.hold();
      if (!held) throw new Error("the port isn't running yet");
      for (let frame = 0; frame < frames && !stopping.current && offered.current === exporter; frame++) {
        exporter.draw(frameMoment(frame, clock));
        const pixels = flatten(exporter, canvas()).getImageData(0, 0, width, height).data;
        // While the dev server takes the frame in, what a visitor does to the Day (a Control, painting) gets in.
        await call({ op: "frame", id }, pixels);
        setStatus({ kind: "recording", frame: frame + 1, frames });
      }
      const { file } = await call({ op: "end", id });
      id = null;
      setStatus({ kind: "saved", file: String(file) });
    } catch (error) {
      if (id) await call({ op: "cancel", id }).catch(() => {});
      setStatus({ kind: "failed", message: message(error) });
    } finally {
      if (held) exporter.release();
      // It rests on the last frame recorded, as a Day that doesn't loop rests at its end.
      if (held && mounted.current && offered.current === exporter) setPaused(true);
    }
  };

  return (
    <ControlGroup title="export">
      <Actions>
        <Action onClick={savePng} disabled={busy}>
          save png
        </Action>
        {exporter.animate &&
          (status.kind === "recording" ? (
            <Action aria-pressed onClick={() => (stopping.current = true)}>
              stop
            </Action>
          ) : (
            <Action onClick={record} disabled={busy}>
              record
            </Action>
          ))}
      </Actions>
      {status.kind === "recording" && (
        <Readout label="frame">
          {status.frame}
          {Number.isFinite(status.frames) ? ` of ${status.frames}` : ""}
        </Readout>
      )}
      {status.kind === "saved" && <Readout label="saved">{status.file.split("/").pop()}</Readout>}
      {status.kind === "failed" && <Readout label="failed">{status.message}</Readout>}
    </ControlGroup>
  );
}
