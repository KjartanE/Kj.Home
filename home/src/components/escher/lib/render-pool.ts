/*
 * Polyline building farmed out to a pool of module workers, one interleaved slice of the segments each
 * (`MC_Escher/lib/RenderPool.js`). Scheduling is latest-wins: at most one job runs at a time; while it runs, newer
 * requests overwrite the queued one, so a drag only ever renders the freshest camera.
 */

/** One render: the camera, the lens and how finely to draw. */
export interface RenderJob {
  seq: number;
  version: number;
  preview: boolean;
  solid: boolean;
  camera: { x: number; y: number; z: number; yaw: number; pitch: number; roll: number };
  proj: { width: number; height: number; curvature: number; fov: number };
  quality: Quality;
}

export interface Quality {
  tolerance: number;
  step: number;
  stepMin: number;
  maxSeg: number;
  farDist: number;
}

/** A worker's polylines: their points, x, y pairs, and where each starts (one past the last at the end). */
export interface Chunk {
  points: Float32Array;
  offsets: Uint32Array;
}

export type WorkerMessage =
  | { type: "scene"; version: number; segments: Float64Array; quads: Float64Array }
  | ({ type: "render"; index: number; stride: number } & RenderJob);

export interface WorkerResult {
  type: "result";
  seq: number;
  points: Float32Array;
  offsets: Uint32Array;
}

export class RenderPool {
  private readonly workers: Worker[] = [];
  private readonly onResult: (job: RenderJob, chunks: Chunk[] | null, ms: number) => void;
  busy = false;
  private queued: RenderJob | null = null;
  private current: { job: RenderJob; chunks: Chunk[]; remaining: number; t0: number } | null = null;
  private dead = false;

  /** `make` creates one worker; a `new Worker(new URL(…))` written where the bundler can see it. */
  constructor(make: () => Worker, onResult: (job: RenderJob, chunks: Chunk[] | null, ms: number) => void) {
    this.onResult = onResult;
    const count = Math.min(8, Math.max(1, (navigator.hardwareConcurrency || 4) - 1));
    try {
      for (let i = 0; i < count; i++) {
        const worker = make();
        worker.onmessage = (event: MessageEvent<WorkerResult>) => this.onMessage(i, event.data);
        worker.onerror = () => this.fail();
        this.workers.push(worker);
      }
    } catch {
      for (const worker of this.workers) worker.terminate();
      this.workers.length = 0;
    }
  }

  get available(): boolean {
    return this.workers.length > 0 && !this.dead;
  }

  /** Sends new scene geometry to every worker (each gets its own copy). */
  setScene(version: number, segments: Float64Array, quads: Float64Array): void {
    if (!this.available) return;
    for (const worker of this.workers)
      worker.postMessage({ type: "scene", version, segments, quads } satisfies WorkerMessage);
  }

  /** Asks for a render, in place of any not yet started. */
  render(job: RenderJob): void {
    this.queued = job;
    this.pump();
  }

  dispose(): void {
    for (const worker of this.workers) worker.terminate();
    this.workers.length = 0;
    this.dead = true;
  }

  private pump(): void {
    if (this.busy || !this.queued || !this.available) return;
    const job = this.queued;
    this.current = {
      job,
      chunks: new Array(this.workers.length),
      remaining: this.workers.length,
      t0: performance.now()
    };
    this.queued = null;
    this.busy = true;
    this.workers.forEach((worker, index) =>
      worker.postMessage({ type: "render", ...job, index, stride: this.workers.length } satisfies WorkerMessage)
    );
  }

  private onMessage(index: number, message: WorkerResult): void {
    if (message.type !== "result" || !this.current || message.seq !== this.current.job.seq) return;
    this.current.chunks[index] = { points: message.points, offsets: message.offsets };
    if (--this.current.remaining === 0) {
      const { job, chunks, t0 } = this.current;
      this.current = null;
      this.busy = false;
      this.onResult(job, chunks, performance.now() - t0);
      this.pump();
    }
  }

  private fail(): void {
    this.dead = true;
    if (this.current) {
      const { job } = this.current;
      this.current = null;
      this.busy = false;
      // Tells the caller to finish on the main thread.
      this.onResult(job, null, 0);
    }
  }
}
