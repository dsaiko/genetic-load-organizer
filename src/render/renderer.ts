/*
 * Canvas renderer: draws the truck bed from above and the boxes of the current
 * best layout. The bed (sizeX × sizeY mm) is fitted into the canvas with a
 * margin, keeping the aspect ratio; x runs left→right (front of the truck on
 * the left), y runs top→bottom. Handles HiDPI.
 */

import { Truck } from "../model/problem";
import { PlacementDTO } from "../worker/messages";

/** Stable fill colour per box, hashed from its SAP id (shared with the UI). */
export function boxColor(sap: string): string {
  let h = 0;
  for (let i = 0; i < sap.length; i++) h = (h * 31 + sap.charCodeAt(i)) | 0;
  const hue = ((h % 360) + 360) % 360;
  return `hsl(${hue} 58% 56%)`;
}

const COLORS = {
  background: "#14222a",
  bed: "#1c2e36",
  bedBorder: "#3a5a68",
  centre: "#2f4a56",
  boxStroke: "#0d171c",
  label: "#0c1418",
  frontLabel: "#7d8a8f",
};

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private truck: Truck = { sizeX: 13450, sizeY: 2450, tonnage: 24000 };
  private placements: PlacementDTO[] = [];

  private scale = 1;
  private offsetX = 0;
  private offsetY = 0;
  private margin = 44;
  private dpr = 1;
  private cssW = 0;
  private cssH = 0;

  constructor(private canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D canvas context unavailable");
    this.ctx = ctx;
  }

  setTruck(truck: Truck): void {
    this.truck = truck;
    this.computeBounds();
  }

  /** Resize the backing store to match the element's CSS size and DPR. */
  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    this.dpr = window.devicePixelRatio || 1;
    this.cssW = rect.width;
    this.cssH = rect.height;
    this.canvas.width = Math.round(rect.width * this.dpr);
    this.canvas.height = Math.round(rect.height * this.dpr);
    this.computeBounds();
  }

  private computeBounds(): void {
    if (this.cssW === 0) return;
    const { sizeX, sizeY } = this.truck;
    this.scale = Math.min(
      (this.cssW - 2 * this.margin) / sizeX,
      (this.cssH - 2 * this.margin) / sizeY,
    );
    this.offsetX = (this.cssW - sizeX * this.scale) / 2;
    this.offsetY = (this.cssH - sizeY * this.scale) / 2;
  }

  private sx(x: number): number {
    return this.offsetX + x * this.scale;
  }

  private sy(y: number): number {
    return this.offsetY + y * this.scale;
  }

  draw(placements: PlacementDTO[]): void {
    this.placements = placements;
    const ctx = this.ctx;
    const { sizeX, sizeY } = this.truck;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, this.cssW, this.cssH);
    ctx.fillStyle = COLORS.background;
    ctx.fillRect(0, 0, this.cssW, this.cssH);

    // truck bed
    const bx = this.sx(0);
    const by = this.sy(0);
    const bw = sizeX * this.scale;
    const bh = sizeY * this.scale;
    ctx.fillStyle = COLORS.bed;
    ctx.fillRect(bx, by, bw, bh);

    // centre lines (the front/back and left/right splits the GA balances)
    ctx.strokeStyle = COLORS.centre;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(this.sx(sizeX / 2), by);
    ctx.lineTo(this.sx(sizeX / 2), by + bh);
    ctx.moveTo(bx, this.sy(sizeY / 2));
    ctx.lineTo(bx + bw, this.sy(sizeY / 2));
    ctx.stroke();
    ctx.setLineDash([]);

    // bed border
    ctx.strokeStyle = COLORS.bedBorder;
    ctx.lineWidth = 2;
    ctx.strokeRect(bx, by, bw, bh);

    // "front of the truck" marker on the left edge
    ctx.fillStyle = COLORS.frontLabel;
    ctx.font = "11px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.save();
    ctx.translate(bx - 16, by + bh / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText("PŘEDEK (kabina)", 0, 0);
    ctx.restore();

    // boxes
    for (const p of this.placements) {
      const x = this.sx(p.x);
      const y = this.sy(p.y);
      const w = p.w * this.scale;
      const h = p.h * this.scale;

      ctx.fillStyle = boxColor(p.sap);
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = COLORS.boxStroke;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

      // rotation marker — small triangle in the top-left corner
      if (p.rotated && Math.min(w, h) > 14) {
        ctx.fillStyle = COLORS.label;
        ctx.beginPath();
        ctx.moveTo(x + 2, y + 2);
        ctx.lineTo(x + 12, y + 2);
        ctx.lineTo(x + 2, y + 12);
        ctx.closePath();
        ctx.fill();
      }

      // label if the box is large enough to read
      if (w > 42 && h > 18) {
        ctx.fillStyle = COLORS.label;
        ctx.font = "10px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const label = this.fit(ctx, p.name || p.sap, w - 8);
        ctx.fillText(label, x + w / 2, y + h / 2);
      }
    }

    ctx.restore();
  }

  /** Trim a label with an ellipsis so it fits within `maxW` pixels. */
  private fit(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
    if (ctx.measureText(text).width <= maxW) return text;
    let t = text;
    while (t.length > 1 && ctx.measureText(t + "…").width > maxW) t = t.slice(0, -1);
    return t + "…";
  }
}
