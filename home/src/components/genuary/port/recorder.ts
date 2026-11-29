/**
 * For tests: a 2D context that records what is drawn instead of drawing it. Each fill, stroke, rectangle and text
 * is logged with its points transformed to canvas units (to 1e-4), its style, alpha and blending, so a port's drawing
 * can be checked against what its January sketch drew, recorded the same way.
 */
export interface Drawn {
  op: string;
  alpha: number;
  blend: string;
  style?: string;
  width?: number;
  rect?: number[];
  path?: unknown[][];
  text?: string;
  at?: number[];
}

const round = (value: number) => Math.round(value * 1e4) / 1e4;

export function recordingContext(width = 2048, height = 2048): { context: CanvasRenderingContext2D; log: Drawn[] } {
  let m = [1, 0, 0, 1, 0, 0];
  const stack: { m: number[]; props: Record<string, unknown> }[] = [];
  let path: unknown[][] = [];
  const log: Drawn[] = [];
  const props: Record<string, unknown> = {
    fillStyle: "#000000",
    strokeStyle: "#000000",
    lineWidth: 1,
    globalAlpha: 1,
    globalCompositeOperation: "source-over",
    font: "10px sans-serif",
    textAlign: "start",
    textBaseline: "alphabetic",
    lineCap: "butt",
    lineJoin: "miter"
  };
  const apply = (x: number, y: number) => [round(m[0] * x + m[2] * y + m[4]), round(m[1] * x + m[3] * y + m[5])];
  const multiply = (n: number[]) => {
    const [a, b, c, d, e, f] = m;
    m = [
      a * n[0] + c * n[1],
      b * n[0] + d * n[1],
      a * n[2] + c * n[3],
      b * n[2] + d * n[3],
      a * n[4] + c * n[5] + e,
      b * n[4] + d * n[5] + f
    ];
  };
  const scale = () => round(Math.hypot(m[0], m[1]));
  const style = (value: unknown) => (value && typeof value === "object" ? JSON.stringify(value) : String(value));
  const push = (op: string, extra: Partial<Drawn>) =>
    log.push({
      op,
      alpha: round(props.globalAlpha as number),
      blend: props.globalCompositeOperation as string,
      ...extra
    });

  /** A gradient records its stops, and prints as its kind, its geometry and its stops. */
  const gradient = (kind: string, a: number[]) => {
    const made = { kind, a: a.map(round), stops: [] as [number, string][] };
    return Object.assign(made, {
      addColorStop: (offset: number, colour: string) => void made.stops.push([round(offset), colour])
    });
  };

  const context = {
    canvas: { width, height },
    save: () => stack.push({ m: m.slice(), props: { ...props } }),
    restore: () => {
      const saved = stack.pop();
      if (!saved) return;
      m = saved.m;
      Object.assign(props, saved.props);
    },
    translate: (x: number, y: number) => multiply([1, 0, 0, 1, x, y]),
    rotate: (t: number) => multiply([Math.cos(t), Math.sin(t), -Math.sin(t), Math.cos(t), 0, 0]),
    scale: (x: number, y: number) => multiply([x, 0, 0, y, 0, 0]),
    transform: (a: number, b: number, c: number, d: number, e: number, f: number) => multiply([a, b, c, d, e, f]),
    setTransform: (a: number, b: number, c: number, d: number, e: number, f: number) => (m = [a, b, c, d, e, f]),
    resetTransform: () => (m = [1, 0, 0, 1, 0, 0]),
    beginPath: () => (path = []),
    moveTo: (x: number, y: number) => path.push(["M", ...apply(x, y)]),
    lineTo: (x: number, y: number) => path.push(["L", ...apply(x, y)]),
    closePath: () => path.push(["Z"]),
    rect: (x: number, y: number, w: number, h: number) => path.push(["R", ...apply(x, y), ...apply(x + w, y + h)]),
    arc: (x: number, y: number, r: number, a0: number, a1: number, ccw?: boolean) =>
      path.push(["A", ...apply(x, y), round(r * scale()), round(a0), round(a1), !!ccw]),
    ellipse: (x: number, y: number, rx: number, ry: number, rot: number, a0: number, a1: number, ccw?: boolean) =>
      path.push([
        "E",
        ...apply(x, y),
        round(rx * scale()),
        round(ry * scale()),
        round(rot),
        round(a0),
        round(a1),
        !!ccw
      ]),
    quadraticCurveTo: (cx: number, cy: number, x: number, y: number) =>
      path.push(["Q", ...apply(cx, cy), ...apply(x, y)]),
    bezierCurveTo: (a: number, b: number, c: number, d: number, x: number, y: number) =>
      path.push(["C", ...apply(a, b), ...apply(c, d), ...apply(x, y)]),
    fill: () => push("fill", { style: style(props.fillStyle), path: path.slice() }),
    stroke: () =>
      push("stroke", {
        style: style(props.strokeStyle),
        width: round((props.lineWidth as number) * scale()),
        path: path.slice()
      }),
    fillRect: (x: number, y: number, w: number, h: number) =>
      push("fillRect", { style: style(props.fillStyle), rect: [...apply(x, y), ...apply(x + w, y + h)] }),
    strokeRect: (x: number, y: number, w: number, h: number) =>
      push("strokeRect", {
        style: style(props.strokeStyle),
        width: round((props.lineWidth as number) * scale()),
        rect: [...apply(x, y), ...apply(x + w, y + h)]
      }),
    clearRect: (x: number, y: number, w: number, h: number) =>
      push("clearRect", { rect: [...apply(x, y), ...apply(x + w, y + h)] }),
    fillText: (text: string, x: number, y: number) =>
      push("fillText", { style: style(props.fillStyle), text, at: apply(x, y) }),
    measureText: (text: string) => ({ width: String(text).length * 10 }),
    setLineDash: () => {},
    createLinearGradient: (...a: number[]) => gradient("linear", a),
    createRadialGradient: (...a: number[]) => gradient("radial", a),
    drawImage: () => {}
  };
  const proxy = new Proxy(context, {
    get: (target, key: string) => (key in target ? target[key as keyof typeof target] : props[key]),
    set: (_target, key: string, value) => {
      props[key] = value;
      return true;
    }
  });
  return { context: proxy as unknown as CanvasRenderingContext2D, log };
}
