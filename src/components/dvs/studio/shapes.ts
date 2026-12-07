import {
  context2d,
  drawArrow,
  makeCanvas,
  pixelateRegion,
  rectFrom,
  roundRectPath,
  type Pt,
} from "@/lib/dvs/canvas";

/**
 * Annotation model for the photo editor. Every coordinate and size is in the
 * pixels of the current base image, so a scene renders the same on the
 * small on-screen canvas and on the full-resolution export.
 */
export type Shape =
  | { kind: "arrow" | "ellipse" | "rect"; color: string; width: number; a: Pt; b: Pt }
  | { kind: "pen"; color: string; width: number; points: Pt[] }
  | { kind: "text"; color: string; size: number; at: Pt; text: string }
  | { kind: "blur"; a: Pt; b: Pt; block: number };

export const LABEL_FONT = `"Barlow", "Heebo", system-ui, sans-serif`;

const HEBREW = /[֐-׿]/;

function drawText(ctx: CanvasRenderingContext2D, s: Extract<Shape, { kind: "text" }>) {
  ctx.font = `700 ${s.size}px ${LABEL_FONT}`;
  ctx.direction = HEBREW.test(s.text) ? "rtl" : "ltr";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const pad = s.size * 0.3;
  const width = ctx.measureText(s.text).width;
  ctx.fillStyle = "rgba(0, 0, 0, 0.6)";
  roundRectPath(ctx, { x: s.at.x - pad, y: s.at.y - s.size * 0.68, w: width + pad * 2, h: s.size * 1.36 }, s.size * 0.25);
  ctx.fill();
  ctx.fillStyle = s.color;
  ctx.fillText(s.text, s.at.x, s.at.y);
}

export function drawShape(ctx: CanvasRenderingContext2D, s: Shape) {
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  switch (s.kind) {
    case "arrow":
      ctx.strokeStyle = s.color;
      ctx.fillStyle = s.color;
      drawArrow(ctx, s.a, s.b, s.width);
      break;
    case "rect": {
      const r = rectFrom(s.a, s.b);
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width;
      ctx.strokeRect(r.x, r.y, r.w, r.h);
      break;
    }
    case "ellipse": {
      const r = rectFrom(s.a, s.b);
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width;
      ctx.beginPath();
      ctx.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case "pen": {
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width;
      ctx.beginPath();
      const [first, ...rest] = s.points;
      if (!first) break;
      ctx.moveTo(first.x, first.y);
      if (rest.length === 0) ctx.lineTo(first.x + 0.01, first.y);
      // Midpoint smoothing keeps finger strokes from looking jagged.
      for (let i = 0; i < rest.length; i++) {
        const p = rest[i];
        const next = rest[i + 1];
        if (next) ctx.quadraticCurveTo(p.x, p.y, (p.x + next.x) / 2, (p.y + next.y) / 2);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
      break;
    }
    case "text":
      drawText(ctx, s);
      break;
    case "blur":
      pixelateRegion(ctx, rectFrom(s.a, s.b), s.block);
      break;
  }
  ctx.restore();
}

/** Base image plus annotations, drawn in base-image coordinates. */
export function renderScene(ctx: CanvasRenderingContext2D, base: HTMLCanvasElement, shapes: Shape[]) {
  ctx.drawImage(base, 0, 0);
  for (const s of shapes) drawShape(ctx, s);
}

/** Bake annotations into a new canvas the size of the base. */
export function flatten(base: HTMLCanvasElement, shapes: Shape[]): HTMLCanvasElement {
  if (shapes.length === 0) return base;
  const out = makeCanvas(base.width, base.height);
  renderScene(context2d(out), base, shapes);
  return out;
}
