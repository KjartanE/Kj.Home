// bun scripts/previews.ts [base] [tab …]
//
// Draws each page's link-preview picture into public/previews/ (see src/lib/previews.ts), as JPEG, since most link
// scrapers can't read AVIF:
//   a Sketch          its Stage, photographed as it opens on the light Paper, in a sheet frame with its title block
//   a Genuary cover   its contact sheet, the same way
//   a Day             its still on its Plate, the same way
//   home and About    their title block drawn large, as they have no drawing of their own
// The site must be running (`bun run dev`, or `bun run build && bun run start`), at http://localhost:4444 unless `base`
// says otherwise. Name tabs (`penrose`, `genuary/2026/03`, `home`) to draw only those. Run it again when a Sketch's
// look changes or a sheet is added: src/lib/previews.test.ts fails while a page has no picture.
//
// Needs Google Chrome (set CHROME to its path if it isn't in /Applications) and the network, for the lettering.

import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GENUARY } from "../src/constants/genuary";
import { ALL_TABS, captionOf, setSizeOf, sheetAt, sheetNumberOf, type Sheet } from "../src/constants/sheets";
import { ABOUT_TAB } from "../src/constants/sketches";
import { PREVIEW_SIZE, previewName } from "../src/lib/previews";

const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const HOME = join(import.meta.dir, "..");
const OUT = join(HOME, "public", "previews");
const TEMPLATE = `file://${join(import.meta.dir, "preview-sheet.html")}`;
/** The drawing's room in the sheet frame (see preview-sheet.html): a Stage is photographed at this size. */
const DRAWING = { width: 1080, height: 450 };
/** A cover's contact sheet is taller than that: photographed whole, then fitted. */
const COVER = { width: 1080, height: 620 };
/** Sketches whose opening view fills the Stage's width, which a Stage that wide would cut: photographed squarer. */
const SQUARER: Record<string, { width: number; height: number }> = { mandelbrot: { width: 640, height: 450 } };
const QUALITY = 85;

const args = process.argv.slice(2);
const base = args[0]?.startsWith("http") ? args.shift()! : "http://localhost:4444";
const wanted = new Set(args.map((tab) => (tab === "home" ? "" : tab)));

type Drawing = { kind: "stage"; src: string } | { kind: "plate"; src: string; width: number; height: number };
type Preview =
  | { kind: "sheet"; title: string; sheet: string; drawing: Drawing }
  | {
      kind: "block";
      title: string;
      line?: { label: string; text: string };
      tech?: readonly string[];
      set?: string;
    };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Headless Chrome over the DevTools protocol, in a profile of its own, so every Sketch opens on its defaults. */
async function launchChrome(dir: string, flags: string[]) {
  const port = 9300 + Math.floor(Math.random() * 600);
  const proc = Bun.spawn(
    [
      CHROME,
      "--headless=new",
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${join(dir, "profile")}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--hide-scrollbars",
      "--force-color-profile=srgb",
      ...flags,
      "about:blank"
    ],
    { stdout: "ignore", stderr: "ignore" }
  );
  let socketUrl: string | undefined;
  for (let i = 0; i < 100 && !socketUrl; i++) {
    try {
      const targets: { type: string; webSocketDebuggerUrl: string }[] = await (
        await fetch(`http://127.0.0.1:${port}/json/list`)
      ).json();
      socketUrl = targets.find((target) => target.type === "page")?.webSocketDebuggerUrl;
    } catch {
      await sleep(100);
    }
  }
  if (!socketUrl) throw new Error(`Chrome did not start: is it at ${CHROME}? Set CHROME to its path.`);
  const ws = new WebSocket(socketUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  let nextId = 0;
  const pending = new Map<number, (message: { result?: unknown; error?: unknown }) => void>();
  ws.onmessage = (event: MessageEvent) => {
    const message = JSON.parse(String(event.data));
    pending.get(message.id)?.(message);
    pending.delete(message.id);
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- DevTools protocol results, read field by field
  const send = (method: string, params: object = {}): Promise<any> =>
    new Promise((resolve, reject) => {
      const id = ++nextId;
      pending.set(id, (message) =>
        message.error ? reject(new Error(`${method}: ${JSON.stringify(message.error)}`)) : resolve(message.result)
      );
      ws.send(JSON.stringify({ id, method, params }));
    });
  const evaluate = async <T>(expression: string): Promise<T> => {
    const { result, exceptionDetails } = await send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true
    });
    if (exceptionDetails)
      throw new Error(`in the page: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`);
    return result.value;
  };
  await send("Page.enable");
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] });

  return {
    evaluate,
    /** Opens `url` in a viewport `width` × `height`, running `before` ahead of the page's own scripts. */
    async open(url: string, width: number, height: number, before?: string) {
      await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
      const script = before ? await send("Page.addScriptToEvaluateOnNewDocument", { source: before }) : null;
      await send("Page.navigate", { url });
      for (let i = 0; i < 150; i++) {
        await sleep(100);
        if (await evaluate<boolean>(`location.href === ${JSON.stringify(url)} && document.readyState === "complete"`))
          break;
      }
      if (script) await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: script.identifier });
    },
    async shot(width: number, height: number, format: "png" | "jpeg"): Promise<Buffer> {
      const { data } = await send("Page.captureScreenshot", {
        format,
        ...(format === "jpeg" ? { quality: QUALITY } : {}),
        clip: { x: 0, y: 0, width, height, scale: 1 }
      });
      return Buffer.from(data, "base64");
    },
    async close() {
      ws.close();
      proc.kill();
      await proc.exited;
    }
  };
}
type Chrome = Awaited<ReturnType<typeof launchChrome>>;

/**
 * A microphone for the page: a soft A major chord with a slow swell, made in the page itself (Chrome's own fake
 * microphone is silent when headless), so a Sketch that draws sound has something to draw.
 */
const CHORD = `(() => {
  const devices = navigator.mediaDevices;
  if (!devices) return;
  const real = devices.getUserMedia.bind(devices);
  devices.getUserMedia = async (constraints) => {
    if (!constraints || !constraints.audio) return real(constraints);
    const context = new AudioContext();
    await context.resume();
    const out = context.createMediaStreamDestination();
    const level = context.createGain();
    level.gain.value = 0.35;
    level.connect(out);
    for (const [hz, gain] of [[220, 1], [277.18, 0.6], [329.63, 0.45]]) {
      const tone = context.createOscillator();
      const toneLevel = context.createGain();
      tone.frequency.value = hz;
      toneLevel.gain.value = gain;
      tone.connect(toneLevel).connect(level);
      tone.start();
    }
    const swell = context.createOscillator();
    const depth = context.createGain();
    swell.frequency.value = 0.5;
    depth.gain.value = 0.15;
    swell.connect(depth).connect(level.gain);
    swell.start();
    return out.stream;
  };
})();`;

/**
 * The Stage at `tab`, alone on white at `size`: the ruling and the Rail hidden, the Stage pinned to the corner.
 * Waits until two photographs a second and a half apart agree, or 12 seconds for a Sketch that keeps moving.
 */
async function photographStage(chrome: Chrome, tab: string, size: { width: number; height: number }) {
  const css = `
    html, body { background-image: none !important; }
    [data-stage] { position: fixed !important; left: 0 !important; top: 0 !important; width: ${size.width}px !important;
      height: ${size.height}px !important; z-index: 2147483000 !important; border: 0 !important; background: #fff !important; }
    nextjs-portal { display: none !important; }`;
  const before = `${CHORD}
  document.addEventListener("DOMContentLoaded", () => {
    const style = document.createElement("style");
    style.textContent = ${JSON.stringify(css)};
    document.head.append(style);
  });`;
  await chrome.open(`${base}/${tab}`, 1440, 900, before);
  // A Sketch that draws sound listens to the chord, once it has mounted and offers the microphone.
  for (let waited = 0; waited < 3000; waited += 250) {
    await sleep(250);
    const listening = await chrome.evaluate<boolean>(`(() => {
      const mic = [...document.querySelectorAll("button")].find((button) => button.textContent.trim() === "mic");
      mic?.click();
      document.activeElement?.blur?.();
      return Boolean(mic);
    })()`);
    if (listening) break;
  }
  await sleep(2000);
  let last = await chrome.shot(size.width, size.height, "png");
  for (let waited = 3000; waited < 12000; waited += 1500) {
    await sleep(1500);
    const next = await chrome.shot(size.width, size.height, "png");
    if (next.equals(last)) break;
    last = next;
  }
  return last;
}

function sheetPreview(sheet: Sheet, drawing: Drawing): Preview {
  return {
    kind: "sheet",
    title: captionOf(sheet).title,
    sheet: `${sheetNumberOf(sheet)} / ${setSizeOf(sheet)}`,
    drawing
  };
}

async function previewOf(chrome: Chrome, tab: string, work: string): Promise<Preview> {
  if (tab === "") {
    return {
      kind: "block",
      title: "kj.home",
      line: { label: "subject", text: "Sketches and Genuary Days, each a sheet of one drawing set" },
      tech: ["Next.js", "React", "three.js"],
      set: ["sketches", ...GENUARY.map((year) => `genuary ${year.year}`)].join(" · ")
    };
  }
  if (tab === ABOUT_TAB) {
    return {
      kind: "block",
      title: "About",
      line: { label: "subject", text: "Kjartan Einarsson: work history, links and résumé" }
    };
  }
  const sheet = sheetAt(tab);
  if (!sheet) throw new Error(`no sheet at ${tab}`);
  if (sheet.kind === "day") {
    const still = sheet.day.pictures[0];
    if (!still) throw new Error(`${tab} has no still yet`);
    return sheetPreview(sheet, { kind: "plate", ...still, src: `file://${join(HOME, "public", still.src)}` });
  }
  const size = sheet.kind === "cover" ? COVER : (SQUARER[tab] ?? DRAWING);
  const file = join(work, `${previewName(tab)}.png`);
  await Bun.write(file, await photographStage(chrome, tab, size));
  return sheetPreview(sheet, { kind: "stage", src: `file://${file}` });
}

const work = await mkdtemp(join(tmpdir(), "previews-"));
await mkdir(OUT, { recursive: true });
const chrome = await launchChrome(work, ["--autoplay-policy=no-user-gesture-required"]);
let bytes = 0;
let drawn = 0;
try {
  for (const tab of ["", ...ALL_TABS]) {
    if (wanted.size && !wanted.has(tab)) continue;
    const preview = await previewOf(chrome, tab, work);
    await chrome.open(
      TEMPLATE,
      PREVIEW_SIZE.width,
      PREVIEW_SIZE.height,
      `window.PREVIEW = ${JSON.stringify(preview)};`
    );
    let ready = "";
    for (let i = 0; i < 100 && !ready; i++) {
      await sleep(100);
      ready = await chrome.evaluate<string>(`document.body.dataset.ready ?? ""`);
    }
    if (ready !== "1") throw new Error(`${tab || "home"}: the lettering didn't load (${ready || "timed out"})`);
    const jpeg = await chrome.shot(PREVIEW_SIZE.width, PREVIEW_SIZE.height, "jpeg");
    await Bun.write(join(OUT, `${previewName(tab)}.jpg`), jpeg);
    bytes += jpeg.length;
    drawn++;
    console.log(`${previewName(tab).padEnd(18)} ${Math.round(jpeg.length / 1000)} KB`);
  }
} finally {
  await chrome.close();
  await rm(work, { recursive: true, force: true });
}
console.log(`${drawn} pictures, ${(bytes / 1e6).toFixed(1)} MB, in public/previews/`);
process.exit(0);
