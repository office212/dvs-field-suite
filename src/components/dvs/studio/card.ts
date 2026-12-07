import {
  context2d,
  drawCover,
  fitFontSize,
  makeCanvas,
  roundRectPath,
  wrapLines,
  type Rect,
} from "@/lib/dvs/canvas";
import type { FlowBand, UiLang } from "@/lib/dvs/types";

/** Portrait 4:5, the size WhatsApp status and Instagram feed both take without cropping. */
export const CARD_W = 1080;
export const CARD_H = 1350;

export type CardVariant = "beforeAfter" | "airflow" | "review";

export type CardInput = {
  variant: CardVariant;
  lang: UiLang;
  accent: string;
  business: string;
  phone: string;
  site: string;
  /** Already formatted for the language. */
  date: string;
  clientFirstName: string;
  before: HTMLImageElement | null;
  after: HTMLImageElement | null;
  beforeCfm: number;
  afterCfm: number;
  pct: number | null;
  band: FlowBand;
  tasks: number;
  /** Light-on-dark logo artwork; when present it replaces the typed business name. */
  logo?: HTMLImageElement | null;
};

const BG_TOP = "#1b365d";
const BG_BOTTOM = "#081120";
const PANEL = "#131f36";
const TRACK = "#22314d";
const WHITE = "#f4f7fb";
const MUTED = "#93a0b8";
const INK = "#0b1320";
const STAR = "#facc15";
const M = 64; // outer margin

export function cardFonts(lang: UiLang) {
  const family = lang === "he" ? `"Heebo", "Barlow", system-ui, sans-serif` : `"Barlow", "Heebo", system-ui, sans-serif`;
  return (size: number, weight = 700) => `${weight} ${size}px ${family}`;
}

/** Fonts the card uses, for document.fonts.load before drawing. */
export function cardFontSpecs(lang: UiLang) {
  const f = cardFonts(lang);
  return [f(40, 400), f(40, 600), f(40, 700), f(40, 800)];
}

function copy(lang: UiLang, en: string, he: string, vars?: Record<string, string | number>) {
  let s = lang === "he" ? he : en;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

const BAND_COPY: Record<FlowBand, { en: string; he: string }> = {
  critical: { en: "Critical", he: "קריטי" },
  poor: { en: "Poor", he: "חלש" },
  marginal: { en: "Fair", he: "סביר" },
  good: { en: "Good", he: "טוב" },
  excellent: { en: "Excellent", he: "מצוין" },
};

type Ctx = CanvasRenderingContext2D;

/** Text aligned to the reading start (left in English, right in Hebrew). */
function startText(ctx: Ctx, rtl: boolean, text: string, y: number) {
  ctx.direction = rtl ? "rtl" : "ltr";
  ctx.textAlign = "start";
  ctx.fillText(text, rtl ? CARD_W - M : M, y);
}

function centerText(ctx: Ctx, text: string, y: number, direction: CanvasDirection = "inherit") {
  ctx.direction = direction;
  ctx.textAlign = "center";
  ctx.fillText(text, CARD_W / 2, y);
}

function background(ctx: Ctx, accent: string) {
  const g = ctx.createLinearGradient(0, 0, 0, CARD_H);
  g.addColorStop(0, BG_TOP);
  g.addColorStop(1, BG_BOTTOM);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  // A soft accent glow in the top corner keeps the card on-brand without shouting.
  const glow = ctx.createRadialGradient(CARD_W, 0, 0, CARD_W, 0, 720);
  glow.addColorStop(0, withAlpha(accent, 0.28));
  glow.addColorStop(1, withAlpha(accent, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, CARD_W, 14);
}

/** "#rrggbb" or "rgb()" plus an alpha, for gradients. Falls back to the color itself. */
function withAlpha(color: string, alpha: number) {
  const hex = color.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    let h = hex[1];
    if (h.length === 3) h = h.split("").map((c) => c + c).join("");
    const n = parseInt(h, 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
  }
  const rgb = color.match(/^rgba?\(([^)]+)\)$/i);
  if (rgb) {
    const [r, g, b] = rgb[1].split(/[\s,/]+/).filter(Boolean);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  return color;
}

function header(ctx: Ctx, input: CardInput, rtl: boolean) {
  const f = cardFonts(input.lang);
  ctx.fillStyle = WHITE;
  ctx.textBaseline = "alphabetic";
  const name = input.business.trim() || "Dryer Vent Services";
  const subtitle = `${copy(input.lang, "Dryer vent cleaning", "ניקוי צינור מייבש")}  ·  ${input.date}`;
  if (input.logo && input.logo.naturalWidth > 0) {
    // Logo on the start side, the date on the end side.
    const h = 132;
    const w = Math.min(420, (input.logo.naturalWidth / input.logo.naturalHeight) * h);
    const lh = (w / input.logo.naturalWidth) * input.logo.naturalHeight;
    ctx.drawImage(input.logo, rtl ? CARD_W - M - w : M, 34 + (h - lh) / 2, w, lh);
    ctx.fillStyle = MUTED;
    ctx.font = f(30, 600);
    ctx.textAlign = rtl ? "left" : "right";
    ctx.direction = rtl ? "rtl" : "ltr";
    ctx.fillText(input.date, rtl ? M : CARD_W - M, 118);
    ctx.textAlign = "left";
    ctx.direction = "inherit";
    return;
  }
  fitFontSize(ctx, name, CARD_W - M * 2, 68, 40, (s) => f(s, 800));
  startText(ctx, rtl, name, 118);
  ctx.fillStyle = MUTED;
  ctx.font = f(32, 500);
  startText(ctx, rtl, subtitle, 168);
}

function footer(ctx: Ctx, input: CardInput) {
  const f = cardFonts(input.lang);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(M, CARD_H - 120);
  ctx.lineTo(CARD_W - M, CARD_H - 120);
  ctx.stroke();
  const parts = [input.site.trim().replace(/^https?:\/\//, "").replace(/\/$/, ""), input.phone.trim()].filter(Boolean);
  if (parts.length === 0) return;
  ctx.fillStyle = WHITE;
  ctx.textBaseline = "alphabetic";
  fitFontSize(ctx, parts.join("   ·   "), CARD_W - M * 2, 36, 24, (s) => f(s, 600));
  // Web addresses and phone numbers read left to right in both languages.
  centerText(ctx, parts.join("   ·   "), CARD_H - 58, "ltr");
}

function pill(ctx: Ctx, input: CardInput, text: string, x: number, y: number, fill: string, color: string, align: "left" | "right") {
  const f = cardFonts(input.lang);
  ctx.font = f(30, 800);
  ctx.direction = input.lang === "he" ? "rtl" : "ltr";
  const w = ctx.measureText(text).width + 40;
  const left = align === "left" ? x : x - w;
  ctx.fillStyle = fill;
  roundRectPath(ctx, { x: left, y, w, h: 54 }, 27);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, left + w / 2, y + 28);
  ctx.textBaseline = "alphabetic";
}

function photoBox(ctx: Ctx, input: CardInput, img: HTMLImageElement | null, box: Rect, label: string, highlight: boolean) {
  ctx.save();
  roundRectPath(ctx, box, 28);
  ctx.clip();
  if (img) {
    drawCover(ctx, img, box);
  } else {
    ctx.fillStyle = PANEL;
    ctx.fillRect(box.x, box.y, box.w, box.h);
    ctx.fillStyle = MUTED;
    ctx.font = cardFonts(input.lang)(30, 500);
    ctx.textAlign = "center";
    ctx.direction = input.lang === "he" ? "rtl" : "ltr";
    ctx.fillText(copy(input.lang, "No photo", "אין תמונה"), box.x + box.w / 2, box.y + box.h / 2);
  }
  // Darken the top edge so the label reads on bright photos.
  const shade = ctx.createLinearGradient(0, box.y, 0, box.y + 140);
  shade.addColorStop(0, "rgba(0, 0, 0, 0.45)");
  shade.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = shade;
  ctx.fillRect(box.x, box.y, box.w, 140);
  ctx.restore();
  if (highlight) {
    ctx.strokeStyle = input.accent;
    ctx.lineWidth = 6;
    roundRectPath(ctx, { x: box.x + 3, y: box.y + 3, w: box.w - 6, h: box.h - 6 }, 26);
    ctx.stroke();
  }
  const rtl = input.lang === "he";
  pill(
    ctx,
    input,
    label,
    rtl ? box.x + box.w - 20 : box.x + 20,
    box.y + 20,
    highlight ? input.accent : "rgba(11, 19, 32, 0.85)",
    highlight ? INK : WHITE,
    rtl ? "right" : "left",
  );
}

function hasAir(input: CardInput) {
  return input.afterCfm > 0;
}

function pctText(pct: number | null) {
  if (pct === null) return null;
  return `${pct > 0 ? "+" : ""}${pct}%`;
}

/** Big "before → after CFM" block centered in `top..top+height`. */
function airflowBlock(ctx: Ctx, input: CardInput, top: number) {
  const f = cardFonts(input.lang);
  const panel = { x: M, y: top, w: CARD_W - M * 2, h: 250 };
  ctx.fillStyle = PANEL;
  roundRectPath(ctx, panel, 32);
  ctx.fill();

  ctx.fillStyle = MUTED;
  ctx.font = f(30, 600);
  ctx.textBaseline = "alphabetic";
  centerText(ctx, copy(input.lang, "Airflow (CFM)", "זרימת אוויר (CFM)"), top + 58, input.lang === "he" ? "rtl" : "ltr");

  const before = input.beforeCfm > 0 ? String(Math.round(input.beforeCfm)) : "–";
  const after = String(Math.round(input.afterCfm));
  const arrow = "  →  ";
  ctx.direction = "ltr";
  ctx.font = f(104, 800);
  const wBefore = ctx.measureText(before).width;
  ctx.font = f(64, 600);
  const wArrow = ctx.measureText(arrow).width;
  ctx.font = f(104, 800);
  const wAfter = ctx.measureText(after).width;
  const pct = pctText(input.pct);
  ctx.font = f(44, 800);
  const wPct = pct ? ctx.measureText(pct).width + 48 : 0;
  const gap = pct ? 36 : 0;
  let x = CARD_W / 2 - (wBefore + wArrow + wAfter + gap + wPct) / 2;
  const base = top + 180;
  ctx.textAlign = "left";
  ctx.font = f(104, 800);
  ctx.fillStyle = MUTED;
  ctx.fillText(before, x, base);
  x += wBefore;
  ctx.font = f(64, 600);
  ctx.fillText(arrow, x, base - 14);
  x += wArrow;
  ctx.font = f(104, 800);
  ctx.fillStyle = WHITE;
  ctx.fillText(after, x, base);
  x += wAfter + gap;
  if (pct) {
    const up = (input.pct ?? 0) >= 0;
    ctx.fillStyle = up ? input.accent : "#fb7185";
    roundRectPath(ctx, { x, y: base - 66, w: wPct, h: 70 }, 35);
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.font = f(44, 800);
    ctx.textAlign = "center";
    ctx.fillText(pct, x + wPct / 2, base - 16);
  }
}

function tasksLine(ctx: Ctx, input: CardInput, y: number) {
  if (input.tasks <= 0) return;
  ctx.fillStyle = MUTED;
  ctx.font = cardFonts(input.lang)(32, 500);
  const text =
    input.tasks === 1
      ? copy(input.lang, "1 service item completed", "פעולת שירות אחת בוצעה")
      : copy(input.lang, "{n} service items completed", "{n} פעולות שירות בוצעו", { n: input.tasks });
  centerText(ctx, text, y, input.lang === "he" ? "rtl" : "ltr");
}

function drawBeforeAfter(ctx: Ctx, input: CardInput) {
  const rtl = input.lang === "he";
  const air = hasAir(input);
  const top = 220;
  const height = air ? 600 : 860;
  const gap = 24;
  const labelBefore = copy(input.lang, "Before", "לפני");
  const labelAfter = copy(input.lang, "After", "אחרי");
  const single = !input.before !== !input.after;
  if (single) {
    const img = input.after ?? input.before;
    photoBox(ctx, input, img, { x: M, y: top, w: CARD_W - M * 2, h: height }, input.after ? labelAfter : labelBefore, !!input.after);
  } else {
    const w = (CARD_W - M * 2 - gap) / 2;
    // Reading order: "before" comes first, which is the right side in Hebrew.
    const first = { x: rtl ? M + w + gap : M, y: top, w, h: height };
    const second = { x: rtl ? M : M + w + gap, y: top, w, h: height };
    photoBox(ctx, input, input.before, first, labelBefore, false);
    photoBox(ctx, input, input.after, second, labelAfter, true);
  }
  let y = top + height + 36;
  if (air) {
    airflowBlock(ctx, input, y);
    y += 250 + 20;
  }
  tasksLine(ctx, input, Math.min(y + 50, CARD_H - 150));
}

function drawGauge(ctx: Ctx, input: CardInput) {
  const f = cardFonts(input.lang);
  const rtl = input.lang === "he";
  const cx = CARD_W / 2;
  const cy = 640;
  const r = 340;
  const lineW = 60;
  const peak = Math.max(input.afterCfm, input.beforeCfm, 160);
  const max = Math.ceil((peak * 1.2) / 50) * 50;
  const angleOf = (cfm: number) => Math.PI + (Math.min(cfm, max) / max) * Math.PI;

  ctx.lineCap = "round";
  ctx.lineWidth = lineW;
  ctx.strokeStyle = TRACK;
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI, Math.PI * 2);
  ctx.stroke();

  if (!hasAir(input)) {
    ctx.fillStyle = MUTED;
    ctx.font = f(40, 600);
    ctx.textBaseline = "alphabetic";
    centerText(ctx, copy(input.lang, "No airflow reading yet", "אין עדיין מדידת זרימה"), cy - 40, rtl ? "rtl" : "ltr");
    return;
  }

  // Before: a muted band to its value; after: the accent arc on top.
  if (input.beforeCfm > 0) {
    ctx.strokeStyle = "#51637e";
    ctx.beginPath();
    ctx.arc(cx, cy, r, Math.PI, angleOf(input.beforeCfm));
    ctx.stroke();
  }
  // The accent arc shows the gain: it starts where "before" ended when airflow went up.
  const gained = input.beforeCfm > 0 && input.afterCfm > input.beforeCfm;
  ctx.strokeStyle = input.accent;
  ctx.beginPath();
  ctx.arc(cx, cy, r, gained ? angleOf(input.beforeCfm) : Math.PI, angleOf(input.afterCfm));
  ctx.stroke();

  // Tick for the "before" reading, labeled outside the arc.
  if (input.beforeCfm > 0) {
    const a = angleOf(input.beforeCfm);
    ctx.strokeStyle = WHITE;
    ctx.lineWidth = 6;
    ctx.lineCap = "butt";
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - lineW / 2 - 6), cy + Math.sin(a) * (r - lineW / 2 - 6));
    ctx.lineTo(cx + Math.cos(a) * (r + lineW / 2 + 6), cy + Math.sin(a) * (r + lineW / 2 + 6));
    ctx.stroke();
  }

  // Needle to the "after" reading.
  const na = angleOf(input.afterCfm);
  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 10;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(na) * (r - 90), cy + Math.sin(na) * (r - 90));
  ctx.stroke();
  ctx.fillStyle = WHITE;
  ctx.beginPath();
  ctx.arc(cx, cy, 22, 0, Math.PI * 2);
  ctx.fill();

  // Scale ends.
  ctx.fillStyle = MUTED;
  ctx.font = f(28, 600);
  ctx.direction = "ltr";
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillText("0", cx - r, cy + 64);
  ctx.fillText(String(max), cx + r, cy + 64);

  // Numbers under the dial.
  ctx.fillStyle = WHITE;
  ctx.font = f(150, 800);
  centerText(ctx, String(Math.round(input.afterCfm)), cy + 200, "ltr");
  ctx.fillStyle = MUTED;
  ctx.font = f(34, 600);
  centerText(ctx, copy(input.lang, "CFM after cleaning", "CFM אחרי הניקוי"), cy + 254, rtl ? "rtl" : "ltr");

  const bits: string[] = [];
  if (input.beforeCfm > 0) bits.push(copy(input.lang, "Before: {n} CFM", "לפני: {n} CFM", { n: Math.round(input.beforeCfm) }));
  bits.push(copy(input.lang, "Airflow: {band}", "זרימה: {band}", { band: BAND_COPY[input.band][input.lang] }));
  ctx.fillStyle = WHITE;
  ctx.font = f(36, 600);
  centerText(ctx, bits.join("   ·   "), cy + 330, rtl ? "rtl" : "ltr");

  const pct = pctText(input.pct);
  if (pct && input.beforeCfm > 0) {
    const up = (input.pct ?? 0) >= 0;
    ctx.font = f(52, 800);
    ctx.direction = "ltr";
    const w = ctx.measureText(pct).width + 64;
    const y = cy + 370;
    ctx.fillStyle = up ? input.accent : "#fb7185";
    roundRectPath(ctx, { x: cx - w / 2, y, w, h: 80 }, 40);
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.textAlign = "center";
    ctx.fillText(pct, cx, y + 58);
    ctx.fillStyle = MUTED;
    ctx.font = f(30, 500);
    centerText(
      ctx,
      up ? copy(input.lang, "airflow recovered", "שיפור בזרימת האוויר") : copy(input.lang, "change in airflow", "שינוי בזרימת האוויר"),
      y + 124,
      rtl ? "rtl" : "ltr",
    );
  }
  tasksLine(ctx, input, cy + 546);
}

function star(ctx: Ctx, cx: number, cy: number, outer: number) {
  const inner = outer * 0.45;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
}

function drawReview(ctx: Ctx, input: CardInput) {
  const f = cardFonts(input.lang);
  const rtl = input.lang === "he";
  const dir: CanvasDirection = rtl ? "rtl" : "ltr";
  const cx = CARD_W / 2;

  // Check badge.
  ctx.fillStyle = input.accent;
  ctx.beginPath();
  ctx.arc(cx, 380, 110, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 22;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(cx - 48, 384);
  ctx.lineTo(cx - 12, 420);
  ctx.lineTo(cx + 54, 346);
  ctx.stroke();

  const name = input.clientFirstName.trim();
  const thanks = name ? copy(input.lang, "Thank you, {name}!", "תודה, {name}!", { name }) : copy(input.lang, "Thank you!", "תודה רבה!");
  ctx.fillStyle = WHITE;
  ctx.textBaseline = "alphabetic";
  fitFontSize(ctx, thanks, CARD_W - M * 2, 92, 52, (s) => f(s, 800));
  centerText(ctx, thanks, 620, dir);

  ctx.font = f(40, 500);
  ctx.fillStyle = WHITE;
  ctx.direction = dir;
  const lead = copy(input.lang, "Your dryer vent is clean and venting safely again.", "צינור המייבש שלכם נקי ומאוורר שוב בבטחה.");
  let y = 700;
  for (const line of wrapLines(ctx, lead, CARD_W - M * 2 - 40, 2)) {
    centerText(ctx, line, y, dir);
    y += 56;
  }

  ctx.fillStyle = STAR;
  const spacing = 104;
  for (let i = 0; i < 5; i++) star(ctx, cx + (i - 2) * spacing, y + 80, 42);
  y += 200;

  ctx.fillStyle = MUTED;
  ctx.font = f(36, 500);
  ctx.direction = dir;
  const ask = copy(
    input.lang,
    "Happy with the job? A quick Google review means a lot to a small local business.",
    "מרוצים מהעבודה? ביקורת קצרה בגוגל עוזרת מאוד לעסק מקומי קטן.",
  );
  for (const line of wrapLines(ctx, ask, CARD_W - M * 2 - 80, 3)) {
    centerText(ctx, line, y, dir);
    y += 52;
  }

  if (hasAir(input) && input.pct !== null && input.pct > 0 && input.beforeCfm > 0) {
    ctx.fillStyle = input.accent;
    ctx.font = f(34, 700);
    const note = copy(input.lang, "Airflow up {pct}% today", "זרימת האוויר השתפרה היום ב-{pct}%", { pct: input.pct });
    centerText(ctx, note, Math.min(y + 50, CARD_H - 160), dir);
  }
}

/** Draw the full card. Throws only if the browser has no 2D canvas. */
export function renderCard(input: CardInput): HTMLCanvasElement {
  const canvas = makeCanvas(CARD_W, CARD_H);
  const ctx = context2d(canvas);
  const rtl = input.lang === "he";
  background(ctx, input.accent);
  header(ctx, input, rtl);
  if (input.variant === "beforeAfter") drawBeforeAfter(ctx, input);
  else if (input.variant === "airflow") drawGauge(ctx, input);
  else drawReview(ctx, input);
  footer(ctx, input);
  return canvas;
}
