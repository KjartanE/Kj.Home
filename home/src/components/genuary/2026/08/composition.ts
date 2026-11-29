import type { Port2DProps, PortSettings, PortSketch } from "@/components/genuary/port/PortCanvas";
import { lerp } from "@/components/genuary/2026/lib/math";
import { createRandom, type Random } from "@/components/genuary/2026/lib/random";

/*
 * Genuary 2026, day 8, "A City": a generative skyline in greys, four layers of buildings from the pale far ones to
 * the black ones in front, with towers, spires and domes, lit windows and antennas. Ported from the January sketch as
 * written. January built a new city every time it drew; here a seed builds one, the same each time it is drawn.
 */

export const WIDTH = 2048;
export const HEIGHT = 1024;

export const SETTINGS: PortSettings = { dimensions: [WIDTH, HEIGHT] };

type Shape = "rectangle" | "tapered" | "pointed" | "rounded";
type WindowStyle = "grid" | "vertical" | "horizontal" | "dots" | "none";

class Building {
  y: number;
  shape: Shape;
  windowStyle: WindowStyle;
  hasAntenna: boolean;
  antennaHeight: number;
  layer = 0;

  constructor(
    private random: Random,
    public x: number,
    public baseY: number,
    public width: number,
    public height: number,
    public shade: number
  ) {
    this.y = baseY - height;
    this.shape = random.pick<Shape>(["rectangle", "rectangle", "rectangle", "tapered", "pointed", "rounded"]);
    this.windowStyle = random.pick<WindowStyle>(["grid", "vertical", "horizontal", "dots", "none"]);
    this.hasAntenna = height > 200 && random.value() > 0.6;
    this.antennaHeight = random.range(20, 80);
  }

  render(ctx: CanvasRenderingContext2D) {
    const gray = Math.floor(this.shade * 200);
    ctx.fillStyle = `rgb(${gray}, ${gray}, ${gray})`;
    if (this.shape === "tapered") this.drawTapered(ctx);
    else if (this.shape === "pointed") this.drawPointed(ctx);
    else if (this.shape === "rounded") this.drawRounded(ctx);
    else this.drawRectangle(ctx);
    if (this.hasAntenna) {
      const g = Math.floor(this.shade * 150);
      ctx.fillStyle = `rgb(${g}, ${g}, ${g})`;
      ctx.fillRect(this.x + this.width / 2 - 1, this.y - this.antennaHeight, 2, this.antennaHeight);
    }
  }

  drawRectangle(ctx: CanvasRenderingContext2D) {
    ctx.fillRect(this.x, this.y, this.width, this.height);
    this.renderWindows(ctx, this.x, this.y, this.width, this.height);
  }

  drawTapered(ctx: CanvasRenderingContext2D) {
    const taperAmount = this.width * this.random.range(0.15, 0.3);
    ctx.beginPath();
    ctx.moveTo(this.x, this.baseY);
    ctx.lineTo(this.x, this.y);
    ctx.lineTo(this.x + taperAmount, this.y);
    ctx.lineTo(this.x + this.width - taperAmount, this.y);
    ctx.lineTo(this.x + this.width, this.y);
    ctx.lineTo(this.x + this.width, this.baseY);
    ctx.closePath();
    ctx.fill();
    const winMargin = taperAmount * 0.5;
    this.renderWindows(ctx, this.x + winMargin, this.y + 10, this.width - winMargin * 2, this.height - 15);
  }

  drawPointed(ctx: CanvasRenderingContext2D) {
    const pointHeight = this.height * this.random.range(0.15, 0.3);
    const bodyHeight = this.height - pointHeight;
    ctx.fillRect(this.x, this.y + pointHeight, this.width, bodyHeight);
    ctx.beginPath();
    ctx.moveTo(this.x, this.y + pointHeight);
    ctx.lineTo(this.x + this.width / 2, this.y);
    ctx.lineTo(this.x + this.width, this.y + pointHeight);
    ctx.closePath();
    ctx.fill();
    this.renderWindows(ctx, this.x, this.y + pointHeight + 5, this.width, bodyHeight - 10);
  }

  drawRounded(ctx: CanvasRenderingContext2D) {
    const radius = Math.min(this.width / 2, 30);
    const bodyHeight = this.height - radius;
    ctx.fillRect(this.x, this.y + radius, this.width, bodyHeight);
    ctx.beginPath();
    ctx.arc(this.x + this.width / 2, this.y + radius, this.width / 2, Math.PI, 0);
    ctx.fill();
    this.renderWindows(ctx, this.x, this.y + radius + 5, this.width, bodyHeight - 10);
  }

  renderWindows(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
    if (this.windowStyle === "none" || w < 15 || h < 20) return;
    const margin = 5;
    const innerX = x + margin;
    const innerY = y + margin;
    const innerW = w - margin * 2;
    const innerH = h - margin * 2;
    const winShade = this.shade < 0.4 ? 255 : 220;
    ctx.fillStyle = `rgb(${winShade}, ${winShade}, ${winShade})`;
    if (this.windowStyle === "grid") {
      const cols = Math.max(1, Math.floor(innerW / 18));
      const rows = Math.max(1, Math.floor(innerH / 22));
      const cellW = innerW / cols;
      const cellH = innerH / rows;
      const pad = Math.min(cellW, cellH) * 0.3;
      for (let row = 0; row < rows; row++)
        for (let col = 0; col < cols; col++)
          if (this.random.value() > 0.25)
            ctx.fillRect(innerX + col * cellW + pad, innerY + row * cellH + pad, cellW - pad * 2, cellH - pad * 2);
    } else if (this.windowStyle === "vertical") {
      const cols = Math.max(2, Math.floor(innerW / 12));
      const stripeW = innerW / cols;
      for (let col = 0; col < cols; col += 2) ctx.fillRect(innerX + col * stripeW + 2, innerY, stripeW - 4, innerH);
    } else if (this.windowStyle === "horizontal") {
      const rows = Math.max(2, Math.floor(innerH / 15));
      const bandH = innerH / rows;
      for (let row = 0; row < rows; row += 2) ctx.fillRect(innerX, innerY + row * bandH + 2, innerW, bandH - 4);
    } else if (this.windowStyle === "dots") {
      const cols = Math.max(2, Math.floor(innerW / 15));
      const rows = Math.max(2, Math.floor(innerH / 15));
      const cellW = innerW / cols;
      const cellH = innerH / rows;
      const radius = Math.min(cellW, cellH) * 0.25;
      for (let row = 0; row < rows; row++)
        for (let col = 0; col < cols; col++)
          if (this.random.value() > 0.3) {
            ctx.beginPath();
            ctx.arc(innerX + col * cellW + cellW / 2, innerY + row * cellH + cellH / 2, radius, 0, Math.PI * 2);
            ctx.fill();
          }
    }
  }
}

/** The skyline's buildings, layer by layer from the back: paler, shorter and narrower the further away. */
function generate(random: Random, width: number, height: number, layers = 4): Building[] {
  const buildings: Building[] = [];
  const streetY = height * 0.9;
  for (let layer = layers - 1; layer >= 0; layer--) {
    const layerRatio = layer / layers;
    const isFront = layer === 0;
    const shade = lerp(0, 0.7, layerRatio);
    const baseY = streetY - layer * 12;
    const minHeight = isFront ? 60 : lerp(80, 40, layerRatio);
    const maxHeight = isFront ? height * 0.85 : lerp(height * 0.6, height * 0.3, layerRatio);
    const minWidth = lerp(25, 15, layerRatio);
    const maxWidth = lerp(100, 50, layerRatio);
    const gap = lerp(1, 6, layerRatio);
    let x = -maxWidth * 0.5;
    while (x < width + maxWidth * 0.5) {
      let buildingHeight: number;
      const heightRoll = random.value();
      if (isFront && heightRoll > 0.85) buildingHeight = random.range(maxHeight * 0.8, maxHeight);
      else if (heightRoll < 0.3) buildingHeight = random.range(minHeight, minHeight + (maxHeight - minHeight) * 0.3);
      else buildingHeight = random.range(minHeight, maxHeight * 0.7);
      const widthFactor = 1 - (buildingHeight / maxHeight) * 0.4;
      const buildingWidth = random.range(minWidth, maxWidth * widthFactor);
      if (isFront || random.value() > 0.08) {
        const building = new Building(random, x, baseY, buildingWidth, buildingHeight, shade);
        building.layer = layer;
        buildings.push(building);
      }
      x += buildingWidth + random.range(gap, gap * 2.5);
    }
  }
  return buildings;
}

/** January's city drawn with `random`: white sky, the layers back to front, the black street. */
export function drawCity(context: CanvasRenderingContext2D, width: number, height: number, random: Random): void {
  context.fillStyle = "#fff";
  context.fillRect(0, 0, width, height);
  const buildings = generate(random, width, height);
  buildings.sort((a, b) => b.layer - a.layer);
  for (const building of buildings) building.render(context);
  context.fillStyle = "#000";
  context.fillRect(0, height * 0.9, width, height - height * 0.9);
}

/** January's sketch with its city built from `seed`, the same each time it is drawn. */
export function sketchFor(seed: number): PortSketch<Port2DProps> {
  return () =>
    ({ context, width, height }) =>
      drawCity(context, width, height, createRandom(seed));
}
