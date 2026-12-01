// bun scripts/pictures.ts <year> [folder]
//
// Makes a Genuary year's Pictures from what was kept of its Days, and the manifest the registry reads them from
// (src/constants/genuary.ts):
//   public/genuary/<year>/<dd>-<n>.avif         every Day's pictures, its still first, in place of the ones before
//                                               (anything else there, such as a port's inputs, stays)
//   src/constants/genuary-<year>.json           each Day's pictures and their sizes, in day order
//
// The folder (exports/genuary/<year> unless named, where a Day's `save png` and `record` put their files) holds a folder
// for each Day, named by its day of January: `04`, or `day 04` as January 2026's were. A Day's pictures are its images
// (PNG, JPEG) in name order, which for files named by when they were saved (as `save png`, `record` and canvas-sketch
// name them) is the order they were made, so its first is its still. A Day that kept no image but a video (MP4, MOV,
// GIF) gets a frame of its first, 85% of the way through.
//
// pictures.json in the folder, when there is one, says otherwise for the Days it lists, by day: which files, in which
// order, its still first. A video can give its frame elsewhere and be cropped first (ffmpeg's crop: w:h:x:y):
//   { "04": ["b.png", "a.png"], "05": [{ "file": "a.mp4", "at": 0.5, "crop": "1904:948:42:120" }] }
// Its paths are relative to the Day's folder.
//
// Each picture is 600px on its long side at an even size, one AV1 image (single-image AVIF, which every browser
// decodes; macOS sips writes big ones as grids that Firefox can't) from ffmpeg's libsvtav1, with no metadata: nothing of
// a photo's camera, time or place gets through. The encoder is deterministic, so a Day kept as it was comes out the same.
// Needs ffmpeg (with libsvtav1, as Homebrew's has) and ffprobe.

import { $ } from "bun";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { DAYS_IN_JANUARY, type Picture } from "../src/constants/genuary";

const HOME = join(import.meta.dir, "..");
/** A picture's long side, in pixels. */
const LONG = 600;
/** libsvtav1's quality: at 26 the pictures are as sharp as the AVIFs sips made at quality 60, and as small. */
const CRF = 26;
const IMAGES = [".png", ".jpg", ".jpeg"];
const VIDEOS = [".mp4", ".mov", ".gif"];
/** How far through a video its frame is taken unless pictures.json says: near the end, where a piece has grown. */
const AT = 0.85;
/** A picture's file name in the year's folder: `04-1.avif`. */
const PICTURE = /^\d{2}-\d+\.avif$/;

/** One picture's source: a file in the Day's folder, and for a video, where its frame is and what of it to keep. */
export interface Source {
  file: string;
  /** How far through the video, 0 to 1. */
  at?: number;
  /** ffmpeg's crop, `w:h:x:y`, before the picture is scaled. */
  crop?: string;
}

/** What pictures.json says: a Day's sources by its two-digit day, as file names or `Source`s. */
export type Plan = Record<string, readonly (string | Source)[]>;

const isImage = (file: string) => IMAGES.includes(extname(file).toLowerCase());
const isVideo = (file: string) => VIDEOS.includes(extname(file).toLowerCase());

/**
 * A Day's pictures, its still first: as `planned` lists them, or else its images in name order, or else a frame of its
 * first video.
 */
export function picturesOf(files: readonly string[], planned?: readonly (string | Source)[]): Source[] {
  if (planned) return planned.map((entry) => (typeof entry === "string" ? { file: entry } : entry));
  const named = [...files].sort();
  const images = named.filter(isImage);
  if (images.length > 0) return images.map((file) => ({ file }));
  const video = named.find(isVideo);
  return video ? [{ file: video }] : [];
}

/** pictures.json read and checked: two-digit days of January, each a list of file names or `Source`s. */
export function readPlan(text: string): Plan {
  const plan: unknown = JSON.parse(text);
  if (!plan || typeof plan !== "object" || Array.isArray(plan)) throw new Error("pictures.json: not an object of days");
  for (const [day, entries] of Object.entries(plan)) {
    const number = Number(day);
    if (!/^\d{2}$/.test(day) || number < 1 || number > DAYS_IN_JANUARY)
      throw new Error(`pictures.json: "${day}" isn't a day`);
    if (!Array.isArray(entries)) throw new Error(`pictures.json: day ${day} isn't a list`);
    for (const entry of entries) {
      const source: Source = typeof entry === "string" ? { file: entry } : entry;
      if (typeof source?.file !== "string") throw new Error(`pictures.json: day ${day} has an entry without a file`);
      if (source.at !== undefined && !(source.at >= 0 && source.at <= 1)) {
        throw new Error(`pictures.json: day ${day}'s ${source.file} has "at" outside 0 to 1`);
      }
      if (source.crop !== undefined && !/^\d+:\d+:\d+:\d+$/.test(source.crop)) {
        throw new Error(`pictures.json: day ${day}'s ${source.file} has a crop that isn't w:h:x:y`);
      }
    }
  }
  return plan as Plan;
}

async function durationOf(file: string): Promise<number> {
  return Number((await $`ffprobe -v error -show_entries format=duration -of csv=p=0 ${file}`.text()).trim());
}

async function sizeOf(file: string): Promise<{ width: number; height: number }> {
  const [width, height] = (
    await $`ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=p=0 ${file}`.text()
  )
    .trim()
    .split(",")
    .map(Number);
  return { width, height };
}

/** One picture, from an image or a frame of a video, scaled with lanczos to its long side and encoded as AVIF. */
async function encode(input: string, source: Source, output: string) {
  // The other side rounded to even: 4:2:0 needs it, and Chromium paints an odd-sized AVIF transparent.
  const scale = `scale='if(gte(iw,ih),${LONG},-2)':'if(gte(iw,ih),-2,${LONG})':flags=lanczos:out_color_matrix=bt601:out_range=full`;
  // Tagged as what it is, sRGB in full-range BT.601, so browsers decode its colours as the source's.
  const tags = "setparams=range=pc:colorspace=smpte170m:color_primaries=bt709:color_trc=iec61966-2-1";
  const filters = [source.crop && `crop=${source.crop}`, scale, "format=yuv420p", tags].filter(Boolean).join(",");
  const seek = isVideo(input) ? ["-ss", ((await durationOf(input)) * (source.at ?? AT)).toFixed(3)] : [];
  // A GIF seeks reliably only once it is open; anything else seeks faster before.
  const open = extname(input).toLowerCase() === ".gif" ? ["-i", input, ...seek] : [...seek, "-i", input];
  await $`ffmpeg -v error -y ${open} -frames:v 1 -vf ${filters} -map_metadata -1 -map_chapters -1 -c:v libsvtav1 -preset 4 -crf ${CRF} -f avif ${output}`.env(
    { ...process.env, SVT_LOG: "1" }
  );
}

async function main() {
  const [yearArgument, folderArgument] = process.argv.slice(2);
  if (!/^\d{4}$/.test(yearArgument ?? "")) {
    console.error("usage: bun scripts/pictures.ts <year> [folder]");
    process.exit(1);
  }
  const year = Number(yearArgument);
  const folder = resolve(folderArgument ?? join(HOME, "exports", "genuary", String(year)));
  if (!existsSync(folder)) throw new Error(`no folder ${folder}`);
  const planFile = join(folder, "pictures.json");
  const plan = existsSync(planFile) ? readPlan(readFileSync(planFile, "utf8")) : {};

  const out = join(HOME, "public", "genuary", String(year));
  // Built beside it and swapped in at the end, so a run that fails leaves the pictures as they were.
  const building = join(HOME, "public", "genuary", `.${year}-building`);
  await rm(building, { recursive: true, force: true });
  await mkdir(building, { recursive: true });
  try {
    const days: { day: number; pictures: Picture[] }[] = [];
    let bytes = 0;
    for (let day = 1; day <= DAYS_IN_JANUARY; day++) {
      const dd = String(day).padStart(2, "0");
      const dayFolder = [dd, `day ${dd}`]
        .map((name) => join(folder, name))
        .find((path) => existsSync(path) && statSync(path).isDirectory());
      const sources = picturesOf(dayFolder ? readdirSync(dayFolder) : [], plan[dd]);
      if (sources.length === 0) continue;
      const pictures: Picture[] = [];
      for (const [index, source] of sources.entries()) {
        const input = resolve(dayFolder ?? join(folder, dd), source.file);
        if (!existsSync(input)) throw new Error(`day ${dd}: no ${source.file}`);
        const name = `${dd}-${index + 1}.avif`;
        await encode(input, source, join(building, name));
        const { width, height } = await sizeOf(join(building, name));
        const size = Bun.file(join(building, name)).size;
        bytes += size;
        pictures.push({ src: `/genuary/${year}/${name}`, width, height });
        console.log(`${name}  ${width}×${height}  ${(size / 1024).toFixed(1)} KB  from ${source.file}`);
      }
      days.push({ day, pictures });
    }
    // Only the pictures are replaced: whatever else is in the year's folder (a port's own inputs) stays.
    await mkdir(out, { recursive: true });
    for (const file of readdirSync(out)) if (PICTURE.test(file)) await rm(join(out, file));
    for (const file of readdirSync(building)) await rename(join(building, file), join(out, file));
    await writeFile(join(HOME, "src", "constants", `genuary-${year}.json`), JSON.stringify(days, null, 2) + "\n");
    const count = days.reduce((sum, entry) => sum + entry.pictures.length, 0);
    console.log(`${count} pictures for ${days.length} Days, ${(bytes / 1024 / 1024).toFixed(2)} MB`);
  } finally {
    await rm(building, { recursive: true, force: true });
  }
}

if (import.meta.main) await main();
