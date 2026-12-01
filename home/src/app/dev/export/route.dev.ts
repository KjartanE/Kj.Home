import { execFile, spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { promisify } from "node:util";
import type { NextRequest } from "next/server";

/*
 * A Day's exports, from its `save png · record` Controls, written on this machine: only under `next dev` (the `.dev.ts`
 * page extension is one only the dev server reads, see next.config.mjs), so nothing of it is in a build.
 *
 *   POST ?op=png&tab=genuary/2027/04                          body: the PNG               → { file }
 *   POST ?op=start&tab=…&width=2048&height=2048&fps=60        starts an MP4               → { id, file }
 *   POST ?op=frame&id=…                                       body: one frame, RGBA       → { frames }
 *   POST ?op=end&id=…                                         finishes it                 → { file, frames }
 *   POST ?op=cancel&id=…                                      drops it, file and all
 *
 * Files go to exports/<tab>/ (gitignored), named as canvas-sketch named its exports: when they were made,
 * `YYYY.MM.DD-HH.MM.SS.png`. A recording is streamed to ffmpeg as canvas-sketch streamed one, with its encoder
 * settings: H.264, High profile, crf 18, slow, yuv420p, faststart.
 */

const EXPORTS = join(process.cwd(), "exports");
/** Only a Day's address: it names the folder, so nothing else may reach the disk. */
const TAB = /^genuary\/\d{4}\/\d{2}$/;
/** A recording left without a frame this long is finished as it stands, as if stopped (its tab was closed, say). */
const IDLE = 60_000;

interface Recording {
  ffmpeg: ChildProcessWithoutNullStreams;
  file: string;
  bytesPerFrame: number;
  frames: number;
  exited: Promise<number | null>;
  errors: string[];
  idle?: ReturnType<typeof setTimeout>;
}

const recordings = new Map<string, Recording>();

/**
 * Now, as canvas-sketch stamped an export (`2026.01.04-13.37.14`), by this machine's clock: `date` reads the system's
 * own time zone rules, which Node's may lag (it put Vancouver an hour behind on 2026-11-30).
 */
async function stamp(): Promise<string> {
  try {
    return (await promisify(execFile)("date", ["+%Y.%m.%d-%H.%M.%S"])).stdout.trim();
  } catch {
    const date = new Date();
    const two = (n: number) => String(n).padStart(2, "0");
    const day = `${date.getFullYear()}.${two(date.getMonth() + 1)}.${two(date.getDate())}`;
    return `${day}-${two(date.getHours())}.${two(date.getMinutes())}.${two(date.getSeconds())}`;
  }
}

/** A new file in the tab's folder, named for now: a second export in the same second gets `-2`. */
async function newFile(tab: string, extension: string): Promise<string> {
  const folder = join(EXPORTS, tab);
  await mkdir(folder, { recursive: true });
  const name = await stamp();
  for (let n = 1; ; n++) {
    const file = join(folder, `${name}${n > 1 ? `-${n}` : ""}.${extension}`);
    if (!existsSync(file)) return file;
  }
}

const shown = (file: string) => relative(process.cwd(), file);

/**
 * The request's body. Next types its request on a narrower Request than the global one this repo's types (Bun's)
 * declare, without the body readers, though at run time it is that Request.
 */
async function bodyOf(request: NextRequest): Promise<Buffer> {
  return Buffer.from(await (request as unknown as Request).arrayBuffer());
}

function fail(status: number, message: string): Response {
  return Response.json({ error: message }, { status });
}

/** A whole number from the query, within bounds, or null. */
function whole(query: URLSearchParams, key: string, min: number, max: number): number | null {
  const value = Number(query.get(key));
  return Number.isInteger(value) && value >= min && value <= max ? value : null;
}

async function finish(id: string, recording: Recording): Promise<number | null> {
  recordings.delete(id);
  clearTimeout(recording.idle);
  recording.ffmpeg.stdin.end();
  return recording.exited;
}

function keepAlive(id: string, recording: Recording) {
  clearTimeout(recording.idle);
  recording.idle = setTimeout(() => void finish(id, recording), IDLE);
}

export async function POST(request: NextRequest): Promise<Response> {
  const query = new URL(request.url).searchParams;
  const op = query.get("op");

  if (op === "png" || op === "start") {
    const tab = query.get("tab") ?? "";
    if (!TAB.test(tab)) return fail(400, "not a Day's address");
    if (op === "png") {
      const file = await newFile(tab, "png");
      await writeFile(file, await bodyOf(request));
      return Response.json({ file: shown(file) });
    }
    const width = whole(query, "width", 2, 8192);
    const height = whole(query, "height", 2, 8192);
    const fps = whole(query, "fps", 1, 240);
    if (!width || !height || !fps) return fail(400, "a recording needs its width, height and fps");
    const file = await newFile(tab, "mp4");
    // canvas-sketch's ffmpeg arguments (canvas-sketch-cli's buildMP4Args), its PNG frames read raw instead; an odd
    // side is padded to even, which 4:2:0 needs. Quiet but for errors, which are kept to report.
    const ffmpeg = spawn("ffmpeg", [
      ...["-v", "error", "-nostats"],
      ...["-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${width}x${height}`, "-framerate", String(fps), "-i", "-"],
      ...["-vf", `fps=${fps},pad=ceil(iw/2)*2:ceil(ih/2)*2`, "-y", "-an", "-preset", "slow", "-c:v", "libx264"],
      ...["-movflags", "faststart", "-profile:v", "high", "-crf", "18", "-pix_fmt", "yuv420p", file]
    ]);
    const started = await new Promise<Error | null>((resolve) => {
      ffmpeg.once("spawn", () => resolve(null));
      ffmpeg.once("error", resolve);
    });
    if (started) return fail(500, `ffmpeg didn't start: ${started.message}`);
    const errors: string[] = [];
    ffmpeg.stderr.on("data", (chunk: Buffer) => errors.push(...chunk.toString().split("\n").filter(Boolean)));
    // A frame written after ffmpeg has gone is reported by its exit, not thrown here.
    ffmpeg.stdin.on("error", () => {});
    const exited = new Promise<number | null>((resolve) => ffmpeg.once("close", resolve));
    const id = crypto.randomUUID();
    const recording: Recording = {
      ffmpeg,
      file,
      bytesPerFrame: width * height * 4,
      frames: 0,
      exited,
      errors
    };
    recordings.set(id, recording);
    keepAlive(id, recording);
    return Response.json({ id, file: shown(file) });
  }

  const id = query.get("id") ?? "";
  const recording = recordings.get(id);
  if (!recording) return fail(404, "no such recording");

  if (op === "frame") {
    const frame = await bodyOf(request);
    if (frame.length !== recording.bytesPerFrame) return fail(400, `a frame is ${recording.bytesPerFrame} bytes`);
    keepAlive(id, recording);
    if (recording.ffmpeg.exitCode !== null) {
      recordings.delete(id);
      return fail(
        500,
        `ffmpeg stopped: ${recording.errors.slice(-3).join(" ") || `exit ${recording.ffmpeg.exitCode}`}`
      );
    }
    // Written as ffmpeg takes it in: the reply waits for room, so the page draws no faster than ffmpeg encodes.
    if (!recording.ffmpeg.stdin.write(frame)) {
      await new Promise((resolve) => {
        recording.ffmpeg.stdin.once("drain", resolve);
        recording.ffmpeg.once("close", resolve);
      });
    }
    recording.frames += 1;
    return Response.json({ frames: recording.frames });
  }

  if (op === "end") {
    const code = await finish(id, recording);
    if (code !== 0) return fail(500, `ffmpeg failed: ${recording.errors.slice(-3).join(" ") || `exit ${code}`}`);
    return Response.json({ file: shown(recording.file), frames: recording.frames });
  }

  if (op === "cancel") {
    recordings.delete(id);
    clearTimeout(recording.idle);
    recording.ffmpeg.kill("SIGKILL");
    await recording.exited;
    await rm(recording.file, { force: true });
    return Response.json({ cancelled: true });
  }

  return fail(400, "no such op");
}
