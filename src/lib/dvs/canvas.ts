/**
 * Small, framework-free canvas helpers shared by the photo studio
 * (annotation editor and share card). Nothing here touches the store.
 */

export type Pt = { x: number; y: number };
export type Rect = { x: number; y: number; w: number; h: number };

/** Load an image (data URL or object URL) and wait until it is fully decoded. */
export async function loadImage(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.decoding = "async";
  img.src = src;
  try {
    await img.decode();
  } catch {
    // Some engines reject decode() for images that still load fine; fall
    // back to the load event before giving up.
    if (!img.complete || img.naturalWidth === 0) {
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("image decode failed"));
      });
    }
  }
  if (!img.naturalWidth || !img.naturalHeight) throw new Error("image has no dimensions");
  return img;
}

export function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

export function context2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas unavailable");
  return ctx;
}

/** Scale (width, height) down so the longer edge is at most maxEdge. Never upscales. */
export function fitWithin(width: number, height: number, maxEdge: number) {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Largest box of the given aspect ratio that fits inside (boxW, boxH). */
export function containSize(width: number, height: number, boxW: number, boxH: number) {
  const scale = Math.min(boxW / width, boxH / height);
  return { width: width * scale, height: height * scale };
}

/** Source rectangle that covers a dstW x dstH box, centered (CSS object-fit: cover). */
export function coverSource(srcW: number, srcH: number, dstW: number, dstH: number): Rect {
  const scale = Math.max(dstW / srcW, dstH / srcH);
  const w = dstW / scale;
  const h = dstH / scale;
  return { x: (srcW - w) / 2, y: (srcH - h) / 2, w, h };
}

/** Draw an image into a box with cover cropping. */
export function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement | HTMLCanvasElement, box: Rect) {
  const width = img instanceof HTMLImageElement ? img.naturalWidth : img.width;
  const height = img instanceof HTMLImageElement ? img.naturalHeight : img.height;
  const src = coverSource(width, height, box.w, box.h);
  ctx.drawImage(img, src.x, src.y, src.w, src.h, box.x, box.y, box.w, box.h);
}

/** Normalize a rectangle given by two corners. */
export function rectFrom(a: Pt, b: Pt): Rect {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
}

export function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

export function roundRectPath(ctx: CanvasRenderingContext2D, r: Rect, radius: number) {
  const rad = Math.min(radius, r.w / 2, r.h / 2);
  ctx.beginPath();
  ctx.moveTo(r.x + rad, r.y);
  ctx.arcTo(r.x + r.w, r.y, r.x + r.w, r.y + r.h, rad);
  ctx.arcTo(r.x + r.w, r.y + r.h, r.x, r.y + r.h, rad);
  ctx.arcTo(r.x, r.y + r.h, r.x, r.y, rad);
  ctx.arcTo(r.x, r.y, r.x + r.w, r.y, rad);
  ctx.closePath();
}

/** Line with a filled arrow head at `to`. Head size follows the stroke width. */
export function drawArrow(ctx: CanvasRenderingContext2D, from: Pt, to: Pt, width: number) {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const head = Math.min(length * 0.6, Math.max(width * 4, 14));
  // Stop the shaft inside the head so the round cap does not poke through the tip.
  const shaftEnd = { x: to.x - Math.cos(angle) * head * 0.6, y: to.y - Math.sin(angle) * head * 0.6 };
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(shaftEnd.x, shaftEnd.y);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(to.x, to.y);
  ctx.lineTo(to.x - head * Math.cos(angle - Math.PI / 7), to.y - head * Math.sin(angle - Math.PI / 7));
  ctx.lineTo(to.x - head * Math.cos(angle + Math.PI / 7), to.y - head * Math.sin(angle + Math.PI / 7));
  ctx.closePath();
  ctx.fill();
}

/**
 * Pixelate a region of whatever is already drawn on ctx's canvas: shrink the
 * region into a tiny buffer, then stretch it back with smoothing off.
 */
export function pixelateRegion(ctx: CanvasRenderingContext2D, region: Rect, block: number) {
  const r = {
    x: Math.round(region.x),
    y: Math.round(region.y),
    w: Math.round(region.w),
    h: Math.round(region.h),
  };
  if (r.w < 2 || r.h < 2) return;
  const cols = Math.max(1, Math.round(r.w / block));
  const rows = Math.max(1, Math.round(r.h / block));
  const tiny = makeCanvas(cols, rows);
  const tctx = context2d(tiny);
  tctx.imageSmoothingEnabled = true;
  ctx.save();
  // Read in device pixels: undo whatever transform the caller has set.
  const m = ctx.getTransform();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const dx = r.x * m.a + m.e;
  const dy = r.y * m.d + m.f;
  const dw = r.w * m.a;
  const dh = r.h * m.d;
  tctx.drawImage(ctx.canvas, dx, dy, dw, dh, 0, 0, cols, rows);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(tiny, 0, 0, cols, rows, dx, dy, dw, dh);
  ctx.restore();
}

/** Rotate a canvas by quarter turns clockwise into a new canvas. */
export function rotateQuarter(source: HTMLCanvasElement, turns = 1): HTMLCanvasElement {
  const q = ((turns % 4) + 4) % 4;
  const swap = q % 2 === 1;
  const out = makeCanvas(swap ? source.height : source.width, swap ? source.width : source.height);
  const ctx = context2d(out);
  ctx.translate(out.width / 2, out.height / 2);
  ctx.rotate((q * Math.PI) / 2);
  ctx.drawImage(source, -source.width / 2, -source.height / 2);
  return out;
}

/** Copy a sub-rectangle of a canvas into a new canvas. */
export function cropCanvas(source: HTMLCanvasElement, r: Rect): HTMLCanvasElement {
  const x = clamp(Math.round(r.x), 0, source.width - 1);
  const y = clamp(Math.round(r.y), 0, source.height - 1);
  const w = clamp(Math.round(r.w), 1, source.width - x);
  const h = clamp(Math.round(r.h), 1, source.height - y);
  const out = makeCanvas(w, h);
  context2d(out).drawImage(source, x, y, w, h, 0, 0, w, h);
  return out;
}

/** Image (or canvas) copied into a canvas no larger than maxEdge. */
export function rasterToCanvas(source: HTMLImageElement | HTMLCanvasElement, maxEdge: number): HTMLCanvasElement {
  const w = source instanceof HTMLImageElement ? source.naturalWidth : source.width;
  const h = source instanceof HTMLImageElement ? source.naturalHeight : source.height;
  const size = fitWithin(w, h, maxEdge);
  const out = makeCanvas(size.width, size.height);
  const ctx = context2d(out);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, size.width, size.height);
  return out;
}

/** JPEG data URL with a white matte (JPEG has no alpha). */
export function toJpegDataUrl(source: HTMLCanvasElement, maxEdge = 1600, quality = 0.82): string {
  const size = fitWithin(source.width, source.height, maxEdge);
  const out = makeCanvas(size.width, size.height);
  const ctx = context2d(out);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, out.width, out.height);
  return out.toDataURL("image/jpeg", quality);
}

export function canvasToBlob(canvas: HTMLCanvasElement, type = "image/png", quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("canvas export failed"))), type, quality);
  });
}

/** Save a blob or data URL as a file through a temporary link. */
export function downloadUrl(filename: string, url: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  downloadUrl(filename, url);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** A CSS custom property from :root, e.g. cssVar("--color-accent", "#e85d00"). */
export function cssVar(name: string, fallback: string) {
  if (typeof document === "undefined") return fallback;
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

/** Break text into lines that fit maxWidth with the context's current font. */
export function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines = Infinity): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= maxWidth || !line) {
      line = next;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    let last = kept[maxLines - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
    kept[maxLines - 1] = `${last}…`;
    return kept;
  }
  return lines;
}

/** Largest font size (<= max) at which `text` fits maxWidth on one line. */
export function fitFontSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  max: number,
  min: number,
  font: (size: number) => string,
) {
  for (let size = max; size > min; size -= 2) {
    ctx.font = font(size);
    if (ctx.measureText(text).width <= maxWidth) return size;
  }
  ctx.font = font(min);
  return min;
}

/** Best-effort wait for web fonts used on a canvas; never throws. */
export async function ensureFonts(fonts: string[]) {
  if (typeof document === "undefined" || !document.fonts) return;
  try {
    await Promise.all(fonts.map((f) => document.fonts.load(f)));
    await document.fonts.ready;
  } catch {
    // System fallbacks are fine.
  }
}
