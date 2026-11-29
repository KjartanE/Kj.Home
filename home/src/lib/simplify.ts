/**
 * A polyline with fewer points, none of the dropped ones further than `tolerance` from it (Ramer–Douglas–Peucker).
 * Points are x, y pairs, [x0, y0, x1, y1, …]; the first and last are always kept. Iterative, so a path of millions
 * of points can't overflow the stack.
 */
export function simplify(xy: Float64Array, tolerance: number): Float64Array {
  const count = xy.length / 2;
  if (count <= 2) return xy.slice();

  const keep = new Uint8Array(count);
  keep[0] = 1;
  keep[count - 1] = 1;
  const limit = tolerance * tolerance;
  const stack: number[] = [0, count - 1];

  while (stack.length > 0) {
    const last = stack.pop()!;
    const first = stack.pop()!;
    if (last - first < 2) continue;

    const ax = xy[first * 2];
    const ay = xy[first * 2 + 1];
    const dx = xy[last * 2] - ax;
    const dy = xy[last * 2 + 1] - ay;
    const length2 = dx * dx + dy * dy;

    let farthest = -1;
    let farthest2 = limit;
    for (let i = first + 1; i < last; i++) {
      const px = xy[i * 2] - ax;
      const py = xy[i * 2 + 1] - ay;
      let distance2: number;
      if (length2 === 0) {
        // The ends meet (a closed curve's start and end): measure from that point.
        distance2 = px * px + py * py;
      } else {
        const cross = px * dy - py * dx;
        distance2 = (cross * cross) / length2;
        // Past either end of the chord, the nearest point of it is that end.
        const along = (px * dx + py * dy) / length2;
        if (along < 0) distance2 = px * px + py * py;
        else if (along > 1) {
          const qx = px - dx;
          const qy = py - dy;
          distance2 = qx * qx + qy * qy;
        }
      }
      if (distance2 > farthest2) {
        farthest2 = distance2;
        farthest = i;
      }
    }

    if (farthest !== -1) {
      keep[farthest] = 1;
      stack.push(first, farthest, farthest, last);
    }
  }

  let kept = 0;
  for (let i = 0; i < count; i++) kept += keep[i];
  const out = new Float64Array(kept * 2);
  let at = 0;
  for (let i = 0; i < count; i++) {
    if (!keep[i]) continue;
    out[at++] = xy[i * 2];
    out[at++] = xy[i * 2 + 1];
  }
  return out;
}
