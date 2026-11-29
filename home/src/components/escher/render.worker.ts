/*
 * Builds polylines off the main thread (`MC_Escher/lib/render-worker.js`): takes the scene once per edit, then
 * renders its interleaved share of the segments for each request and posts them back as transferable typed arrays.
 */
import { Camera3D } from "./lib/camera";
import { Occluder } from "./lib/occluder";
import { Projection } from "./lib/projection";
import type { WorkerMessage, WorkerResult } from "./lib/render-pool";
import { Renderer, type PathPoint } from "./lib/renderer";
import type { Segment } from "./lib/types";

let version = -1;
let segments: Float64Array | null = null;
let occluder: Occluder | null = null;
const renderer = new Renderer();

self.onmessage = (event: MessageEvent<WorkerMessage>) => {
  const message = event.data;
  if (message.type === "scene") {
    version = message.version;
    segments = message.segments;
    occluder = message.quads.length ? new Occluder(message.quads) : null;
    return;
  }
  if (message.type !== "render" || message.version !== version || !segments) return;

  const projection = new Projection(message.proj.width, message.proj.height);
  projection.setCurvature(message.proj.curvature);
  projection.setFov(message.proj.fov);
  const camera = new Camera3D();
  camera.pos = { x: message.camera.x, y: message.camera.y, z: message.camera.z };
  camera.yaw = message.camera.yaw;
  camera.pitch = message.camera.pitch;
  camera.roll = message.camera.roll || 0;
  renderer.tolerance = message.quality.tolerance;
  renderer.occlusionStepPx = message.quality.step;
  renderer.occlusionMinPx = message.quality.stepMin;
  renderer.maxSegPx = message.quality.maxSeg;
  renderer.focalPx = projection.focal;
  renderer.farDist = message.quality.farDist || 0;

  // An interleaved share of the segments: statistically load-balanced.
  const share: Segment[] = [];
  const count = segments.length / 6;
  for (let i = message.index; i < count; i += message.stride) {
    const b = i * 6;
    share.push([segments[b], segments[b + 1], segments[b + 2], segments[b + 3], segments[b + 4], segments[b + 5]]);
  }

  let occludes: Occluder | null = null;
  if (message.solid && occluder) {
    occluder.setCamera(camera.pos);
    occludes = occluder;
  }
  const basis = camera.basis();
  const projectWorld = (x: number, y: number, z: number): PathPoint | null => {
    const v = camera.toCam(x, y, z, basis);
    const s = projection.project(v);
    if (!s) return null;
    s.d = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
    return s;
  };
  const polylines = renderer.build(share, projectWorld, occludes);

  let total = 0;
  for (const line of polylines) total += line.length;
  const points = new Float32Array(total * 2);
  const offsets = new Uint32Array(polylines.length + 1);
  let at = 0;
  let line = 0;
  for (const polyline of polylines) {
    for (const point of polyline) {
      points[at++] = point.x;
      points[at++] = point.y;
    }
    offsets[++line] = at / 2;
  }
  const result: WorkerResult = { type: "result", seq: message.seq, points, offsets };
  self.postMessage(result, { transfer: [points.buffer, offsets.buffer] });
};
