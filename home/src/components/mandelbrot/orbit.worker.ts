/**
 * Computes reference orbits and BLA tables off the main thread, so a deep view never freezes the page.
 * The newest request always wins: work runs in short slices, and a slice that finds a newer request
 * waiting abandons its job.
 */
import { type BlaTable, buildBla } from "./bla";
import { cLog2Abs } from "./floatexp";
import { rescale, toComplexExp } from "./fixed";
import { blaBoundLog2 } from "./frame";
import { type InteriorPolynomials, interiorPolynomials } from "./interior";
import { packOrbit } from "./perturb";
import {
  NUCLEUS_ZOOM_LOG2,
  type ReferenceOrbit,
  minibrotShape,
  minibrotSize,
  nucleusSteps,
  orbitSteps,
  truePeriod,
  type Steps
} from "./reference";
import { TEX_WIDTH } from "./shader";

export interface ReferenceJob {
  type: "reference";
  id: number;
  cx: bigint;
  cy: bigint;
  bits: number;
  zoomLog2: number;
  aspect: number;
  /** Iterations the pixels may run, and the most orbit entries a reference may store. */
  budget: number;
  maxLength: number;
}

export interface BlaJob {
  type: "bla";
  /** The reference request whose orbit to rebuild the table for; ignored if that orbit has been replaced. */
  reference: number;
  log2CMax: number;
}

export type WorkerRequest = ReferenceJob | BlaJob;

/** A reference as the main thread needs it: everything but the float64 orbit. */
export type ReferenceMeta = Omit<ReferenceOrbit, "z">;

export type WorkerResponse =
  | { type: "progress"; id: number; fraction: number | null }
  | {
      type: "reference";
      id: number;
      /** False for the view-centre reference sent while the nucleus search runs. */
      final: boolean;
      reference: ReferenceMeta;
      /** The orbit packed for the shader's RGBA32F texture, TEX_WIDTH texels per row. */
      orbit: Float32Array;
      bla: BlaTable;
      interior: InteriorPolynomials;
    }
  | { type: "bla"; reference: number; bla: BlaTable };

const SLICE_MS = 12;
/** Give up looking for a nucleus after this long; the centre reference stays. */
const NEWTON_LIMIT_MS = 8000;

/** The worker's global scope, typed locally (a `webworker` lib reference would retype the whole app's globals). */
const scope = self as unknown as {
  postMessage(message: WorkerResponse, transfer: Transferable[]): void;
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
};

let latest = 0;
let job: { id: number; steps: Generator<unknown, void, void> } | null = null;
let scheduled = false;
/** The last orbit sent and the request it answered, for BLA rebuilds without recomputing it. */
let lastOrbit: ReferenceOrbit | null = null;
let lastOrbitRequest = 0;

function post(message: WorkerResponse, transfer: Transferable[] = []) {
  scope.postMessage(message, transfer);
}

function blaFor(reference: ReferenceOrbit, log2CMax: number): BlaTable {
  return buildBla(reference.z, reference.length, log2CMax);
}

/** The last nucleus found: re-requests near the same minibrot reuse it instead of searching again. */
let lastNucleus: ReferenceOrbit | null = null;

/** The cached nucleus, if it still suits this view: precise enough, and within four view radii. */
function cachedNucleus(request: ReferenceJob): ReferenceOrbit | null {
  if (!lastNucleus || lastNucleus.bits < request.bits || request.zoomLog2 < NUCLEUS_ZOOM_LOG2) return null;
  const bits = lastNucleus.bits;
  const offset = toComplexExp(
    rescale(request.cx, request.bits, bits) - lastNucleus.cx,
    rescale(request.cy, request.bits, bits) - lastNucleus.cy,
    bits
  );
  return cLog2Abs(offset) <= 1 - request.zoomLog2 + 2 ? lastNucleus : null;
}

function send(id: number, final: boolean, reference: ReferenceOrbit, request: ReferenceJob) {
  lastOrbit = reference;
  lastOrbitRequest = id;
  const rows = Math.max(1, Math.ceil(reference.length / TEX_WIDTH));
  const orbit = new Float32Array(rows * TEX_WIDTH * 4);
  packOrbit(reference.z, reference.length, orbit);
  const bla = blaFor(reference, blaBoundLog2(request, reference));
  const { cx, cy, bits, length, kind, period, size, shape } = reference;
  const meta: ReferenceMeta = { cx, cy, bits, length, kind, period, size, shape };
  post(
    {
      type: "reference",
      id,
      final,
      reference: meta,
      orbit,
      bla,
      interior: interiorPolynomials(reference.cx, reference.cy, reference.bits)
    },
    [orbit.buffer, bla.a.buffer, bla.b.buffer]
  );
}

function* referenceJob(request: ReferenceJob): Generator<unknown, void, void> {
  const { id, cx, cy, bits, zoomLog2, budget, maxLength } = request;
  const cached = cachedNucleus(request);
  if (cached) {
    send(id, true, cached, request);
    return;
  }
  const length = Math.min(budget + 1, maxLength);
  // Progress for the centre orbit, the one part whose length is known up front.
  const counted = function* <T>(steps: Steps<T>, total: number): Steps<T> {
    for (;;) {
      const next = steps.next();
      if (next.done) return next.value;
      post({ type: "progress", id, fraction: Math.min(1, next.value / total) });
      yield next.value;
    }
  };
  const centre = yield* counted(orbitSteps(cx, cy, bits, length), length);
  const centreReference: ReferenceOrbit = {
    cx,
    cy,
    bits,
    z: centre.z,
    length: centre.length,
    kind: centre.escaped ? "escaped" : "full",
    period: 0,
    size: null,
    shape: null
  };
  const period = centre.atomPeriod;
  if (zoomLog2 < NUCLEUS_ZOOM_LOG2 || period < 1 || period + 1 > maxLength) {
    send(id, true, centreReference, request);
    return;
  }
  // The centre goes out now; the nucleus, if Newton finds one, follows.
  send(id, false, centreReference, request);
  post({ type: "progress", id, fraction: null });
  const started = performance.now();
  const search = nucleusSteps(cx, cy, bits, period, { viewLog2Radius: 1 - zoomLog2 });
  let nucleus: { cx: bigint; cy: bigint } | null = null;
  for (;;) {
    const next = search.next();
    if (next.done) {
      nucleus = next.value;
      break;
    }
    if (performance.now() - started > NEWTON_LIMIT_MS) break;
    yield;
  }
  if (!nucleus) {
    send(id, true, centreReference, request);
    return;
  }
  const orbit = yield* orbitSteps(nucleus.cx, nucleus.cy, bits, period + 1);
  if (orbit.escaped || orbit.length !== period + 1) {
    send(id, true, centreReference, request);
    return;
  }
  const p = truePeriod(orbit.z, period);
  const z = p === period ? orbit.z : orbit.z.slice(0, (p + 1) * 3);
  lastNucleus = {
    cx: nucleus.cx,
    cy: nucleus.cy,
    bits,
    z,
    length: p + 1,
    kind: "periodic",
    period: p,
    size: minibrotSize(z, p),
    shape: minibrotShape(z, p)
  };
  send(id, true, lastNucleus, request);
}

function run() {
  scheduled = false;
  if (!job) return;
  const until = performance.now() + SLICE_MS;
  while (performance.now() < until) {
    if (job.id !== latest) {
      job = null;
      return;
    }
    const next = job.steps.next();
    if (next.done) {
      job = null;
      return;
    }
  }
  schedule();
}

// Between slices the worker returns to its event loop, so a newer request can arrive.
function schedule() {
  if (scheduled) return;
  scheduled = true;
  setTimeout(run, 0);
}

scope.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  if (request.type === "bla") {
    // A table rebuild never cancels a reference job.
    if (lastOrbit && lastOrbitRequest === request.reference) {
      const bla = blaFor(lastOrbit, request.log2CMax);
      post({ type: "bla", reference: request.reference, bla }, [bla.a.buffer, bla.b.buffer]);
    }
    return;
  }
  latest = request.id;
  job = { id: request.id, steps: referenceJob(request) };
  schedule();
};
