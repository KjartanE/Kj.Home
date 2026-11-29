import type { Port2DProps, PortSettings, PortSketch } from "@/components/genuary/port/PortCanvas";
import { slowInOut } from "@/components/genuary/2026/lib/easing";
import { lerp } from "@/components/genuary/2026/lib/math";

/*
 * Genuary 2026, day 20, "One line": a spirograph of up to four arms, each turning at its own speed on the end of the
 * one before, the pen at the last tracing a single line; drifts turn, push and grow it rotation by rotation. It draws
 * itself with its arms showing, or holds whole while its phase, drift or scale moves. Ported from the January sketch
 * as written, with its built-in presets and its G-code export.
 */

export const SETTINGS: PortSettings = { dimensions: [2048, 2048], animate: true, duration: 30, fps: 60 };

export const MODES = ["Draw", "Complete", "Animate Phase", "Animate Offset", "Animate Scale", "Animate All"] as const;
export type Mode = (typeof MODES)[number];
export const LOOP_MODES = ["Once", "Loop", "Ping-Pong"] as const;
export type LoopMode = (typeof LOOP_MODES)[number];

/** January's parameters, named as it named them. */
export interface Params {
  arm1Radius: number;
  arm1Speed: number;
  arm1Phase: number;
  arm2Radius: number;
  arm2Speed: number;
  arm2Phase: number;
  arm3Radius: number;
  arm3Speed: number;
  arm3Phase: number;
  arm3Enabled: boolean;
  arm4Radius: number;
  arm4Speed: number;
  arm4Phase: number;
  arm4Enabled: boolean;
  /** Pushed out along its own direction, per rotation. */
  radialOffset: number;
  /** Turned, in degrees per rotation. */
  phaseOffset: number;
  /** Grown, by this share per rotation. */
  scaleOffset: number;
  animationMode: Mode;
  /** The share of the loop it holds at its end. */
  holdAtEnd: number;
  animPhaseFrom: number;
  animPhaseTo: number;
  animOffsetFrom: number;
  animOffsetTo: number;
  animScaleFrom: number;
  animScaleTo: number;
  animLoopMode: LoopMode;
  rotations: number;
  lineWidth: number;
  lineColor: string;
  bgColor: string;
  showMechanism: boolean;
  mechanismAlpha: number;
  gradientLine: boolean;
  glowEffect: boolean;
  /** The plotter's bed and pen, in mm and mm/min. */
  gcodeWidth: number;
  gcodeHeight: number;
  gcodeFeedRate: number;
  gcodeTravelSpeed: number;
  gcodePenUpZ: number;
  gcodePenDownZ: number;
  gcodeMargin: number;
  gcodeOptimize: boolean;
  /** Keep every Nth point. */
  gcodePointSkip: number;
}

export const JANUARY: Params = {
  arm1Radius: 300,
  arm1Speed: 1,
  arm1Phase: 0,
  arm2Radius: 180,
  arm2Speed: -5,
  arm2Phase: 0,
  arm3Radius: 90,
  arm3Speed: 13,
  arm3Phase: 0,
  arm3Enabled: true,
  arm4Radius: 45,
  arm4Speed: -21,
  arm4Phase: 0,
  arm4Enabled: false,
  radialOffset: 0,
  phaseOffset: 0,
  scaleOffset: 0,
  animationMode: "Draw",
  holdAtEnd: 0.3,
  animPhaseFrom: 0,
  animPhaseTo: Math.PI * 2,
  animOffsetFrom: 0,
  animOffsetTo: 10,
  animScaleFrom: 0,
  animScaleTo: 0.03,
  animLoopMode: "Once",
  rotations: 10,
  lineWidth: 1.5,
  lineColor: "#1a1a2e",
  bgColor: "#f5f0e8",
  showMechanism: true,
  mechanismAlpha: 0.5,
  gradientLine: false,
  glowEffect: false,
  gcodeWidth: 200,
  gcodeHeight: 200,
  gcodeFeedRate: 1000,
  gcodeTravelSpeed: 3000,
  gcodePenUpZ: 3.0,
  gcodePenDownZ: 0.0,
  gcodeMargin: 10,
  gcodeOptimize: true,
  gcodePointSkip: 5
};

/** January's built-in presets, each laid over the parameters as they stand. */
export const PRESETS: Record<string, Partial<Params>> = {
  "Classic Spirograph": {
    arm1Radius: 280,
    arm1Speed: 1,
    arm1Phase: 0,
    arm2Radius: 180,
    arm2Speed: -3.5,
    arm2Phase: 0,
    arm3Enabled: false,
    arm4Enabled: false,
    radialOffset: 0,
    phaseOffset: 0,
    scaleOffset: 0,
    rotations: 14,
    animationMode: "Draw"
  },
  "Spiral Rose": {
    arm1Radius: 250,
    arm1Speed: 1,
    arm1Phase: 0,
    arm2Radius: 150,
    arm2Speed: 6,
    arm2Phase: 0,
    arm3Enabled: false,
    arm4Enabled: false,
    radialOffset: 3,
    phaseOffset: 2,
    scaleOffset: 0,
    rotations: 30,
    animationMode: "Draw"
  },
  "Concentric Waves": {
    arm1Radius: 200,
    arm1Speed: 1,
    arm1Phase: 0,
    arm2Radius: 80,
    arm2Speed: -7,
    arm2Phase: 0,
    arm3Radius: 40,
    arm3Speed: 17,
    arm3Phase: 0,
    arm3Enabled: true,
    arm4Enabled: false,
    radialOffset: 5,
    phaseOffset: 0,
    scaleOffset: 0,
    rotations: 40,
    animationMode: "Draw"
  },
  "Growing Flower": {
    arm1Radius: 150,
    arm1Speed: 1,
    arm1Phase: 0,
    arm2Radius: 100,
    arm2Speed: 5,
    arm2Phase: 0,
    arm3Enabled: false,
    arm4Enabled: false,
    radialOffset: 0,
    phaseOffset: 0,
    scaleOffset: 0.02,
    rotations: 25,
    animationMode: "Draw"
  },
  "Hypnotic Spiral": {
    arm1Radius: 200,
    arm1Speed: 1,
    arm1Phase: 0,
    arm2Radius: 100,
    arm2Speed: -8,
    arm2Phase: 0,
    arm3Radius: 50,
    arm3Speed: 15,
    arm3Phase: 0,
    arm3Enabled: true,
    arm4Enabled: false,
    radialOffset: 2,
    phaseOffset: 5,
    scaleOffset: 0.005,
    rotations: 50,
    animationMode: "Draw"
  },
  "Phase Animation": {
    arm1Radius: 280,
    arm1Speed: 1,
    arm1Phase: 0,
    arm2Radius: 180,
    arm2Speed: -5,
    arm2Phase: 0,
    arm3Enabled: false,
    arm4Enabled: false,
    radialOffset: 0,
    phaseOffset: 0,
    scaleOffset: 0,
    rotations: 10,
    animationMode: "Animate Phase",
    animPhaseFrom: 0,
    animPhaseTo: Math.PI * 2,
    animLoopMode: "Ping-Pong"
  },
  "Breathing Spiral": {
    arm1Radius: 250,
    arm1Speed: 1,
    arm1Phase: 0,
    arm2Radius: 120,
    arm2Speed: 7,
    arm2Phase: 0,
    arm3Enabled: false,
    arm4Enabled: false,
    radialOffset: 0,
    phaseOffset: 0,
    scaleOffset: 0,
    rotations: 14,
    animationMode: "Animate Offset",
    animOffsetFrom: 0,
    animOffsetTo: 8,
    animLoopMode: "Ping-Pong"
  },
  "Morphing Pattern": {
    arm1Radius: 200,
    arm1Speed: 1,
    arm1Phase: 0,
    arm2Radius: 150,
    arm2Speed: -6,
    arm2Phase: 0,
    arm3Radius: 80,
    arm3Speed: 11,
    arm3Phase: 0,
    arm3Enabled: true,
    arm4Enabled: false,
    radialOffset: 0,
    phaseOffset: 0,
    scaleOffset: 0,
    rotations: 12,
    animationMode: "Animate All",
    animPhaseFrom: 0,
    animPhaseTo: Math.PI,
    animOffsetFrom: 0,
    animOffsetTo: 5,
    animScaleFrom: 0,
    animScaleTo: 0.02,
    animLoopMode: "Ping-Pong"
  }
};

interface Arm {
  radius: number;
  speed: number;
  phase: number;
}

/** The arms that turn: the first two always, the third and fourth when on. */
function armsOf(params: Params): Arm[] {
  const arms = [
    { radius: params.arm1Radius, speed: params.arm1Speed, phase: params.arm1Phase },
    { radius: params.arm2Radius, speed: params.arm2Speed, phase: params.arm2Phase }
  ];
  if (params.arm3Enabled) arms.push({ radius: params.arm3Radius, speed: params.arm3Speed, phase: params.arm3Phase });
  if (params.arm4Enabled) arms.push({ radius: params.arm4Radius, speed: params.arm4Speed, phase: params.arm4Phase });
  return arms;
}

export interface Point {
  x: number;
  y: number;
  /** How far along the line, 0 to 1. */
  t: number;
}

/**
 * The line: a thousand points a rotation, the pen at the end of the arms, turned, pushed out and grown by the drifts
 * (plus any animated amount of each) as the rotations go by.
 */
export function calculatePoints(params: Params, animatedPhase = 0, animatedOffset = 0, animatedScale = 0): Point[] {
  const pts: Point[] = [];
  const totalRotations = params.rotations;
  const totalPoints = totalRotations * 1000;
  const usePhaseOffset = params.phaseOffset + animatedPhase;
  const useRadialOffset = params.radialOffset + animatedOffset;
  const useScaleOffset = params.scaleOffset + animatedScale;
  const arms = armsOf(params);
  for (let i = 0; i <= totalPoints; i++) {
    const t = i / totalPoints;
    const angle = t * totalRotations * Math.PI * 2;
    const rotationNumber = t * totalRotations;
    const radialDrift = useRadialOffset * rotationNumber;
    const phaseDrift = ((usePhaseOffset * Math.PI) / 180) * rotationNumber;
    const scaleDrift = 1 + useScaleOffset * rotationNumber;
    let x = 0;
    let y = 0;
    for (const arm of arms) {
      const armAngle = angle * arm.speed + arm.phase + phaseDrift;
      const armRadius = arm.radius * scaleDrift;
      x += armRadius * Math.cos(armAngle);
      y += armRadius * Math.sin(armAngle);
    }
    const currentAngle = Math.atan2(y, x);
    x += radialDrift * Math.cos(currentAngle);
    y += radialDrift * Math.sin(currentAngle);
    pts.push({ x, y, t });
  }
  return pts;
}

/** How far through its drawing or animating the loop is: done by the hold, then as the loop mode takes it. */
export function getAnimProgress(params: Params, playhead: number): number {
  const drawTime = 1 - params.holdAtEnd;
  let progress = playhead < drawTime ? playhead / drawTime : 1;
  switch (params.animLoopMode) {
    case "Loop":
      progress = progress % 1;
      break;
    case "Ping-Pong":
      progress = progress % 2;
      if (progress > 1) progress = 2 - progress;
      break;
    default:
      progress = Math.min(progress, 1);
  }
  return progress;
}

function lerpColor(color1: string, color2: string, t: number): string {
  const channel = (color: string, at: number) => parseInt(color.slice(at, at + 2), 16);
  const r = Math.round(lerp(channel(color1, 1), channel(color2, 1), t));
  const g = Math.round(lerp(channel(color1, 3), channel(color2, 3), t));
  const b = Math.round(lerp(channel(color1, 5), channel(color2, 5), t));
  return `rgb(${r}, ${g}, ${b})`;
}

const GRADIENT = ["#667eea", "#764ba2", "#f093fb", "#f5576c"];

function drawLine(ctx: CanvasRenderingContext2D, params: Params, points: Point[], upTo: number, scale: number) {
  ctx.lineWidth = params.lineWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (params.glowEffect) {
    ctx.shadowColor = params.lineColor;
    // A shadow's blur is in the canvas's pixels, which January's units are scaled to.
    ctx.shadowBlur = 15 * scale;
  }
  if (params.gradientLine) {
    const segmentSize = Math.max(1, Math.floor(upTo / 800));
    for (let i = 0; i < upTo; i += segmentSize) {
      const endIdx = Math.min(i + segmentSize + 1, upTo);
      if (endIdx - i < 2) continue;
      const colorIndex = (i / (points.length - 1)) * (GRADIENT.length - 1);
      const colorLower = Math.floor(colorIndex);
      const colorUpper = Math.min(colorLower + 1, GRADIENT.length - 1);
      ctx.strokeStyle = lerpColor(GRADIENT[colorLower], GRADIENT[colorUpper], colorIndex - colorLower);
      ctx.beginPath();
      ctx.moveTo(points[i].x, points[i].y);
      for (let j = i + 1; j < endIdx; j++) ctx.lineTo(points[j].x, points[j].y);
      ctx.stroke();
    }
  } else {
    ctx.strokeStyle = params.lineColor;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i <= upTo; i++) ctx.lineTo(points[i].x, points[i].y);
    ctx.stroke();
  }
  ctx.shadowBlur = 0;
}

/** The arms as they stand `eased` of the way through: each its circle and its spoke, the pen a dot at the end. */
function drawMechanism(ctx: CanvasRenderingContext2D, params: Params, eased: number) {
  const currentAngle = eased * params.rotations * Math.PI * 2;
  const rotationNumber = eased * params.rotations;
  const phaseDrift = ((params.phaseOffset * Math.PI) / 180) * rotationNumber;
  const scaleDrift = 1 + params.scaleOffset * rotationNumber;
  ctx.globalAlpha = params.mechanismAlpha;
  ctx.strokeStyle = "#ff6b6b";
  ctx.lineWidth = 2;
  let armX = 0;
  let armY = 0;
  for (const arm of armsOf(params)) {
    const armAngle = currentAngle * arm.speed + arm.phase + phaseDrift;
    const armRadius = arm.radius * scaleDrift;
    ctx.beginPath();
    ctx.arc(armX, armY, armRadius, 0, Math.PI * 2);
    ctx.stroke();
    const nextX = armX + armRadius * Math.cos(armAngle);
    const nextY = armY + armRadius * Math.sin(armAngle);
    ctx.beginPath();
    ctx.moveTo(armX, armY);
    ctx.lineTo(nextX, nextY);
    ctx.stroke();
    ctx.fillStyle = "#ff6b6b";
    ctx.beginPath();
    ctx.arc(armX, armY, 4, 0, Math.PI * 2);
    ctx.fill();
    armX = nextX;
    armY = nextY;
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = "#ff3366";
  ctx.beginPath();
  ctx.arc(armX, armY, 10, 0, Math.PI * 2);
  ctx.fill();
}

function drawProgressBar(ctx: CanvasRenderingContext2D, width: number, height: number, progress: number) {
  const barWidth = width * 0.3;
  const barX = (width - barWidth) / 2;
  const barY = height - 40;
  ctx.fillStyle = "rgba(0, 0, 0, 0.1)";
  ctx.fillRect(barX, barY, barWidth, 4);
  ctx.fillStyle = "rgba(0, 0, 0, 0.3)";
  ctx.fillRect(barX, barY, barWidth * progress, 4);
}

/**
 * January's sketch, its parameters (as the Controls stand) read afresh each frame: the line drawn as far as the loop has got (its points
 * worked out again only when the parameters change), or whole and moving, with its arms and its progress bar.
 */
export function sketch(): PortSketch<Port2DProps<Params>> {
  return () => {
    let cached: { params: Params; points: Point[] } | null = null;
    const pointsOf = (params: Params) => {
      if (cached?.params !== params) cached = { params, points: calculatePoints(params) };
      return cached.points;
    };
    return ({ context: ctx, width, height, playhead, canvasWidth, canvasHeight, params }) => {
      ctx.fillStyle = params.bgColor;
      ctx.fillRect(0, 0, width, height);
      const animProgress = getAnimProgress(params, playhead);
      const eased = slowInOut(animProgress, 1.5);
      const phase = () => lerp(params.animPhaseFrom, params.animPhaseTo, eased) * (180 / Math.PI);
      const offset = () => lerp(params.animOffsetFrom, params.animOffsetTo, eased);
      const growth = () => lerp(params.animScaleFrom, params.animScaleTo, eased);
      let drawProgress = 1;
      let showMech = false;
      let points: Point[];
      switch (params.animationMode) {
        case "Draw":
          drawProgress = eased;
          showMech = params.showMechanism && animProgress < 1;
          points = pointsOf(params);
          break;
        case "Complete":
          points = pointsOf(params);
          break;
        case "Animate Phase":
          points = calculatePoints(params, phase(), 0, 0);
          break;
        case "Animate Offset":
          points = calculatePoints(params, 0, offset(), 0);
          break;
        case "Animate Scale":
          points = calculatePoints(params, 0, 0, growth());
          break;
        case "Animate All":
          points = calculatePoints(params, phase(), offset(), growth());
          break;
      }
      const currentPointIndex = Math.floor(drawProgress * (points.length - 1));
      ctx.save();
      ctx.translate(width / 2, height / 2);
      if (currentPointIndex > 0)
        drawLine(ctx, params, points, currentPointIndex, Math.min(canvasWidth / width, canvasHeight / height));
      if (showMech) drawMechanism(ctx, params, eased);
      ctx.restore();
      if (params.animationMode !== "Complete") drawProgressBar(ctx, width, height, animProgress);
    };
  };
}

/** January's G-code for the whole line: fitted to the bed within its margins, every Nth point, pen down throughout. */
export function generateGCode(params: Params, generated: Date) {
  const pts = calculatePoints(params);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const pt of pts) {
    minX = Math.min(minX, pt.x);
    maxX = Math.max(maxX, pt.x);
    minY = Math.min(minY, pt.y);
    maxY = Math.max(maxY, pt.y);
  }
  const availableWidth = params.gcodeWidth - params.gcodeMargin * 2;
  const availableHeight = params.gcodeHeight - params.gcodeMargin * 2;
  const scale = Math.min(availableWidth / (maxX - minX), availableHeight / (maxY - minY));
  const centerX = params.gcodeWidth / 2;
  const centerY = params.gcodeHeight / 2;
  const transformPoint = (pt: Point) => ({
    x: Math.round((pt.x * scale + centerX) * 1000) / 1000,
    y: Math.round((pt.y * scale + centerY) * 1000) / 1000
  });
  const exportPoints =
    params.gcodeOptimize && params.gcodePointSkip > 1
      ? pts.filter((_, i) => i % params.gcodePointSkip === 0 || i === pts.length - 1)
      : pts;
  const gcode = [
    "; Spirograph G-Code",
    `; Generated: ${generated.toISOString()}`,
    ";",
    "; Pattern Settings:",
    `; Arm 1: R=${params.arm1Radius}, Speed=${params.arm1Speed}`,
    `; Arm 2: R=${params.arm2Radius}, Speed=${params.arm2Speed}`
  ];
  if (params.arm3Enabled) gcode.push(`; Arm 3: R=${params.arm3Radius}, Speed=${params.arm3Speed}`);
  if (params.arm4Enabled) gcode.push(`; Arm 4: R=${params.arm4Radius}, Speed=${params.arm4Speed}`);
  gcode.push(
    `; Rotations: ${params.rotations}`,
    ";",
    "; Machine Settings:",
    `; Bed Size: ${params.gcodeWidth} x ${params.gcodeHeight} mm`,
    `; Feed Rate: ${params.gcodeFeedRate} mm/min`,
    `; Travel Speed: ${params.gcodeTravelSpeed} mm/min`,
    `; Pen Up Z: ${params.gcodePenUpZ} mm`,
    `; Pen Down Z: ${params.gcodePenDownZ} mm`,
    `; Scale Factor: ${scale.toFixed(4)}`,
    `; Total Points: ${exportPoints.length} (from ${pts.length})`,
    ";",
    "G21 ; Set units to millimeters",
    "G90 ; Absolute positioning",
    `G1 Z${params.gcodePenUpZ} F${params.gcodeTravelSpeed} ; Pen up`,
    ""
  );
  const startPos = transformPoint(exportPoints[0]);
  gcode.push(
    "; Move to start position",
    `G1 X${startPos.x} Y${startPos.y} F${params.gcodeTravelSpeed}`,
    `G1 Z${params.gcodePenDownZ} F${params.gcodeFeedRate} ; Pen down`,
    "",
    "; Begin drawing spirograph"
  );
  let totalDistance = 0;
  let lastPos = startPos;
  for (let i = 1; i < exportPoints.length; i++) {
    const pos = transformPoint(exportPoints[i]);
    totalDistance += Math.sqrt(Math.pow(pos.x - lastPos.x, 2) + Math.pow(pos.y - lastPos.y, 2));
    gcode.push(`G1 X${pos.x} Y${pos.y}`);
    lastPos = pos;
  }
  const estimatedTime = (totalDistance / params.gcodeFeedRate) * 60;
  gcode.push(
    "",
    `G1 Z${params.gcodePenUpZ} F${params.gcodeTravelSpeed} ; Pen up`,
    `G1 X0 Y0 F${params.gcodeTravelSpeed} ; Return to origin`,
    "M84 ; Disable steppers (optional)",
    "",
    "; Statistics:",
    `; Drawing distance: ${Math.round(totalDistance)} mm`,
    `; Estimated draw time: ${Math.floor(estimatedTime / 60)}m ${Math.round(estimatedTime % 60)}s`
  );
  return { text: gcode.join("\n"), points: exportPoints.length };
}
