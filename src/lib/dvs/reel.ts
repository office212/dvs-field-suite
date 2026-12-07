/**
 * One-tap social video ("reel") of a job: a vertical 1080 x 1920 animation
 * drawn frame by frame on a 2D canvas. Everything here is pure drawing: give
 * it a context, the prepared input and a time in seconds and it paints that
 * frame. The sheet plays it for the preview and MediaRecorder captures it.
 */
import { roundRectPath, wrapLines } from "./canvas";

export const REEL_W = 1080;
export const REEL_H = 1920;
export const REEL_FPS = 30;

export type ReelLang = "en" | "es" | "he";
export type ReelSpeed = "relaxed" | "normal" | "quick";
export type SceneId = "intro" | "before" | "after" | "gauge" | "work" | "outro";
export const SCENE_IDS: SceneId[] = ["intro", "before", "after", "gauge", "work", "outro"];

/** Anything drawImage takes that also knows its size. */
export type ReelImage = HTMLImageElement | HTMLCanvasElement;

export type ReelInput = {
  lang: ReelLang;
  business: string;
  phone: string;
  site: string;
  /** Already formatted for the language. */
  date: string;
  /** Light-on-dark logo artwork. */
  logo: ReelImage | null;
  before: ReelImage | null;
  after: ReelImage | null;
  beforeCfm: number;
  afterCfm: number;
  pct: number | null;
  /** Feet of duct cleaned; 0 when unknown. */
  feet: number;
  /** Hazard names found on the visit, already in the video's language. */
  hazards: string[];
  /** Work done, already in the video's language. */
  actions: string[];
  /** Review QR code, pre-rendered (dark modules on white). */
  qr: HTMLCanvasElement | null;
};

export type ReelOptions = {
  scenes: Record<SceneId, boolean>;
  speed: ReelSpeed;
};

type SceneKind = "intro" | "photo" | "panel" | "gauge" | "work" | "outro";
type Transition = "none" | "swipe" | "wipe" | "push";

export type ReelScene = {
  id: SceneId;
  kind: SceneKind;
  start: number;
  dur: number;
  enter: Transition;
};

export type ReelTimeline = {
  scenes: ReelScene[];
  duration: number;
  /** Seconds of real time per second of the base storyboard. */
  factor: number;
};

/* ------------------------------------------------------------------ */
/* Copy (English, Spanish, Hebrew)                                     */
/* ------------------------------------------------------------------ */

type Tri = { en: string; es: string; he: string };

const COPY = {
  beforeAfter: { en: "Before & after", es: "Antes y después", he: "לפני ואחרי" },
  ventCleaning: { en: "Dryer vent cleaning", es: "Limpieza de ducto de secadora", he: "ניקוי צינור מייבש" },
  before: { en: "Before", es: "Antes", he: "לפני" },
  after: { en: "After", es: "Después", he: "אחרי" },
  beforeCleaning: { en: "Before cleaning", es: "Antes de limpiar", he: "לפני הניקוי" },
  afterCleaning: { en: "After cleaning", es: "Después de limpiar", he: "אחרי הניקוי" },
  whatWeFound: { en: "What we found", es: "Lo que encontramos", he: "מה מצאנו" },
  restricted: { en: "Restricted airflow, extra heat and wasted energy.", es: "Flujo de aire restringido, calor extra y energía desperdiciada.", he: "זרימת אוויר חסומה, חום עודף ובזבוז אנרגיה." },
  cleanSafe: { en: "Clean, clear and venting safely", es: "Limpio, despejado y ventilando con seguridad", he: "נקי, פתוח ומאוורר בבטחה" },
  airflowTest: { en: "Airflow test", es: "Prueba de flujo de aire", he: "בדיקת זרימת אוויר" },
  measured: { en: "Measured, not guessed", es: "Medido, no adivinado", he: "מדדנו, לא ניחשנו" },
  afterOnly: { en: "Airflow after cleaning", es: "Flujo de aire después de limpiar", he: "זרימת אוויר אחרי הניקוי" },
  moreAirflow: { en: "more airflow", es: "más flujo de aire", he: "יותר זרימת אוויר" },
  change: { en: "change in airflow", es: "cambio en el flujo de aire", he: "שינוי בזרימת האוויר" },
  beforeTick: { en: "Before {n}", es: "Antes {n}", he: "לפני {n}" },
  whatWeDid: { en: "What we did", es: "Lo que hicimos", he: "מה עשינו" },
  cleanedFeet: { en: "Cleaned {n} ft of dryer vent", es: "Limpiamos {n} ft de ducto", he: "ניקינו {n} רגל של צינור" },
  fixed: { en: "Took care of: {x}", es: "Resuelto: {x}", he: "טיפלנו ב{x}" },
  cta: { en: "Book your dryer vent check", es: "Reserve la revisión de su ducto", he: "קבעו בדיקת צינור מייבש" },
  callText: { en: "Call or text", es: "Llame o escriba", he: "התקשרו או שלחו הודעה" },
  scanReview: { en: "Happy? Scan to leave a review", es: "¿Satisfecho? Escanee para dejar una reseña", he: "מרוצים? סרקו להשארת ביקורת" },
  tagline: { en: "Cleaning · Repairs · Installations", es: "Limpieza · Reparaciones · Instalaciones", he: "ניקוי · תיקונים · התקנות" },
} satisfies Record<string, Tri>;

type CopyKey = keyof typeof COPY;

export function reelCopy(lang: ReelLang, key: CopyKey, vars?: Record<string, string | number>) {
  let s = COPY[key][lang];
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

const BAND_WORD: Record<string, Tri> = {
  critical: { en: "Critical", es: "Crítico", he: "קריטי" },
  poor: { en: "Poor", es: "Débil", he: "חלש" },
  marginal: { en: "Fair", es: "Regular", he: "סביר" },
  good: { en: "Good", es: "Bueno", he: "טוב" },
  excellent: { en: "Excellent", es: "Excelente", he: "מצוין" },
};

function bandOf(cfm: number) {
  if (cfm >= 160) return "excellent";
  if (cfm >= 120) return "good";
  if (cfm >= 80) return "marginal";
  if (cfm >= 40) return "poor";
  return "critical";
}

/* ------------------------------------------------------------------ */
/* Timeline                                                            */
/* ------------------------------------------------------------------ */

const BASE: Record<SceneId, number> = { intro: 2, before: 2.8, after: 2.8, gauge: 3, work: 2.1, outro: 2.6 };
const SPEED: Record<ReelSpeed, number> = { relaxed: 1.25, normal: 1, quick: 0.78 };
/** Transition length in base seconds. */
const TRANS = 0.55;

/** Scenes that have something to show for this job (regardless of the on/off switches). */
export function availableScenes(input: ReelInput): Record<SceneId, boolean> {
  return {
    intro: true,
    before: !!input.before || input.beforeCfm > 0 || input.hazards.length > 0,
    after: !!input.after || input.afterCfm > 0,
    gauge: input.afterCfm > 0,
    work: workBullets(input).length > 0,
    outro: true,
  };
}

export function buildTimeline(input: ReelInput, options: ReelOptions): ReelTimeline {
  const factor = SPEED[options.speed];
  const avail = availableScenes(input);
  let ids = SCENE_IDS.filter((id) => avail[id] && options.scenes[id]);
  if (ids.length === 0) ids = ["outro"];
  const scenes: ReelScene[] = [];
  let t = 0;
  for (const [i, id] of ids.entries()) {
    const photo = id === "before" ? input.before : id === "after" ? input.after : null;
    const kind: SceneKind =
      id === "before" || id === "after" ? (photo ? "photo" : "panel") : id === "intro" ? "intro" : id === "gauge" ? "gauge" : id === "work" ? "work" : "outro";
    const prev = scenes[i - 1];
    let enter: Transition = "swipe";
    if (i === 0) enter = "none";
    else if (id === "after" && prev?.id === "before") enter = "wipe";
    else if (id === "work") enter = "push";
    const dur = BASE[id] * factor;
    scenes.push({ id, kind, start: t, dur, enter });
    t += dur;
  }
  return { scenes, duration: t, factor };
}

/* ------------------------------------------------------------------ */
/* Easing and small math                                               */
/* ------------------------------------------------------------------ */

const clamp01 = (n: number) => (n < 0 ? 0 : n > 1 ? 1 : n);
const lerp = (a: number, b: number, p: number) => a + (b - a) * p;
/** Progress of `u` through the window [a, b], clamped. */
const win = (u: number, a: number, b: number) => clamp01((u - a) / (b - a));
const easeOutCubic = (p: number) => 1 - Math.pow(1 - p, 3);
const easeInOutCubic = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const easeOutBack = (p: number) => {
  const c1 = 1.55;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
};
const easeOutExpo = (p: number) => (p >= 1 ? 1 : 1 - Math.pow(2, -10 * p));

/** Deterministic 0..1 noise from an integer, so every frame of a streak agrees. */
function hash(n: number) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/* ------------------------------------------------------------------ */
/* Palette and type                                                    */
/* ------------------------------------------------------------------ */

const NAVY = "#1B365D";
const NAVY_DEEP = "#0A1830";
const ORANGE = "#C2570B";
const ORANGE_HOT = "#E8701F";
const CREAM = "#FDF8F0";
const MUTED = "#A9B6CC";
const INK = "#0B1320";
const W = REEL_W;
const H = REEL_H;
const M = 84;

type Ctx = CanvasRenderingContext2D;

export function reelFont(lang: ReelLang) {
  const family = lang === "he" ? `"Heebo", "Barlow", system-ui, sans-serif` : `"Barlow", "Heebo", system-ui, sans-serif`;
  return (size: number, weight = 700) => `${weight} ${size}px ${family}`;
}

/** Fonts the reel uses, for document.fonts.load before drawing. */
export function reelFontSpecs(lang: ReelLang) {
  const f = reelFont(lang);
  return [f(40, 500), f(40, 600), f(40, 700), f(40, 800)];
}

function dirOf(lang: ReelLang): CanvasDirection {
  return lang === "he" ? "rtl" : "ltr";
}

function setSpacing(ctx: Ctx, px: number) {
  if ("letterSpacing" in ctx) ctx.letterSpacing = `${px}px`;
}

function text(ctx: Ctx, s: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = "center", dir: CanvasDirection = "ltr") {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.direction = dir;
  ctx.textBaseline = "alphabetic";
  ctx.fillText(s, x, y);
}

/** Shrink a font until the text fits on one line. */
function fit(ctx: Ctx, s: string, maxW: number, max: number, min: number, font: (size: number) => string) {
  for (let size = max; size > min; size -= 2) {
    ctx.font = font(size);
    if (ctx.measureText(s).width <= maxW) return font(size);
  }
  return font(min);
}

function imgSize(img: ReelImage) {
  return img instanceof HTMLImageElement ? { w: img.naturalWidth, h: img.naturalHeight } : { w: img.width, h: img.height };
}

/** "#rrggbb" plus alpha. */
function rgba(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

/** Red at a choked vent, amber in the middle, green once airflow is healthy. */
export function airColor(cfm: number, light = 52) {
  // Hue follows the airflow bands: critical/poor red, fair amber, good and up green.
  const stops: [number, number][] = [[0, 0], [40, 4], [80, 22], [120, 44], [160, 128], [200, 140]];
  let hue = 140;
  for (let i = 1; i < stops.length; i++) {
    if (cfm <= stops[i][0]) {
      const [c0, h0] = stops[i - 1];
      const [c1, h1] = stops[i];
      hue = lerp(h0, h1, clamp01((cfm - c0) / (c1 - c0)));
      break;
    }
  }
  return `hsl(${hue.toFixed(1)}, 78%, ${light}%)`;
}

/* ------------------------------------------------------------------ */
/* Shared pieces                                                       */
/* ------------------------------------------------------------------ */

function navyBackground(ctx: Ctx, u: number) {
  const g = ctx.createLinearGradient(0, 0, W * 0.35, H);
  g.addColorStop(0, "#22436F");
  g.addColorStop(0.5, NAVY);
  g.addColorStop(1, NAVY_DEEP);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // A warm glow that drifts slowly, so even still frames have depth.
  const gx = W * (0.85 + 0.05 * Math.sin(u * 0.9));
  const gy = H * (0.12 + 0.02 * Math.cos(u * 0.7));
  const glow = ctx.createRadialGradient(gx, gy, 0, gx, gy, 900);
  glow.addColorStop(0, rgba(ORANGE, 0.3));
  glow.addColorStop(1, rgba(ORANGE, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  const low = ctx.createRadialGradient(W * 0.1, H * 0.95, 0, W * 0.1, H * 0.95, 900);
  low.addColorStop(0, "rgba(80, 130, 200, 0.18)");
  low.addColorStop(1, "rgba(80, 130, 200, 0)");
  ctx.fillStyle = low;
  ctx.fillRect(0, 0, W, H);
}

/**
 * Airflow streaks: comet-like strokes gliding along gentle waves, the visual
 * motif of a clean vent. `strength` scales opacity; `rtl` flips the direction.
 */
function streaks(ctx: Ctx, u: number, strength: number, rtl: boolean, count = 16) {
  if (strength <= 0) return;
  ctx.save();
  ctx.lineCap = "round";
  for (let i = 0; i < count; i++) {
    const r1 = hash(i + 1);
    const r2 = hash(i + 17);
    const r3 = hash(i + 41);
    const speed = 0.32 + r1 * 0.45;
    const len = 260 + r2 * 420;
    const y0 = H * (0.06 + 0.88 * ((i + r3 * 0.8) / count));
    const amp = 18 + r2 * 40;
    const freq = 0.004 + r3 * 0.004;
    const phase = r1 * 6.28;
    const span = W + len + 200;
    const head = ((u * speed * 0.9 + r3) % 1) * span - 100;
    const orange = i % 5 === 2;
    const alpha = (orange ? 0.55 : 0.22 + r1 * 0.2) * strength;
    const width = orange ? 5 : 2 + r2 * 3;
    const steps = 14;
    ctx.lineWidth = width;
    // Fade from tail to head by drawing short segments with rising alpha.
    for (let s = 0; s < steps; s++) {
      const a0 = s / steps;
      const a1 = (s + 1) / steps;
      const x0 = head - len + len * a0;
      const x1 = head - len + len * a1;
      const yy0 = y0 + Math.sin(x0 * freq + phase + u * 0.6) * amp;
      const yy1 = y0 + Math.sin(x1 * freq + phase + u * 0.6) * amp;
      ctx.strokeStyle = orange ? rgba(ORANGE_HOT, alpha * a1) : `rgba(253, 248, 240, ${alpha * a1 * a1})`;
      ctx.beginPath();
      ctx.moveTo(rtl ? W - x0 : x0, yy0);
      ctx.lineTo(rtl ? W - x1 : x1, yy1);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawLogo(ctx: Ctx, input: ReelInput, cx: number, cy: number, width: number, alpha = 1) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  if (input.logo) {
    const s = imgSize(input.logo);
    if (s.w > 0 && s.h > 0) {
      const h = (width / s.w) * s.h;
      ctx.drawImage(input.logo, cx - width / 2, cy - h / 2, width, h);
      ctx.restore();
      return;
    }
  }
  const f = reelFont(input.lang);
  const name = input.business.trim() || "Dryer Vent Services";
  ctx.font = fit(ctx, name, width, 96, 40, (s) => f(s, 800));
  ctx.fillStyle = CREAM;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.direction = "inherit";
  ctx.fillText(name, cx, cy);
  ctx.textBaseline = "alphabetic";
  ctx.restore();
}

function logoHeight(input: ReelInput, width: number) {
  if (!input.logo) return 110;
  const s = imgSize(input.logo);
  return s.w > 0 ? (width / s.w) * s.h : 110;
}

/** Pill with text, centered on (cx, cy). Returns its width. */
function pill(ctx: Ctx, s: string, cx: number, cy: number, font: string, fill: string, color: string, dir: CanvasDirection, padX = 36, h = 84) {
  ctx.font = font;
  ctx.direction = dir;
  const w = ctx.measureText(s).width + padX * 2;
  ctx.fillStyle = fill;
  roundRectPath(ctx, { x: cx - w / 2, y: cy - h / 2, w, h }, h / 2);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(s, cx, cy + 3);
  ctx.textBaseline = "alphabetic";
  return w;
}

function checkMark(ctx: Ctx, cx: number, cy: number, size: number, color: string, width: number, p = 1) {
  // Two-stroke tick, drawn progressively when p < 1.
  const a = { x: cx - size * 0.42, y: cy + size * 0.02 };
  const b = { x: cx - size * 0.12, y: cy + size * 0.32 };
  const c = { x: cx + size * 0.46, y: cy - size * 0.34 };
  const l1 = Math.hypot(b.x - a.x, b.y - a.y);
  const l2 = Math.hypot(c.x - b.x, c.y - b.y);
  const d = p * (l1 + l2);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  if (d <= l1) {
    ctx.lineTo(lerp(a.x, b.x, d / l1), lerp(a.y, b.y, d / l1));
  } else {
    ctx.lineTo(b.x, b.y);
    const q = (d - l1) / l2;
    ctx.lineTo(lerp(b.x, c.x, q), lerp(b.y, c.y, q));
  }
  ctx.stroke();
}

/** Big reading: "212 CFM" with the unit smaller, centered on cx. */
function reading(ctx: Ctx, lang: ReelLang, cfm: number, cx: number, baseline: number, color: string, size = 150) {
  const f = reelFont(lang);
  const n = String(Math.round(cfm));
  ctx.direction = "ltr";
  ctx.font = f(size, 800);
  const wn = ctx.measureText(n).width;
  ctx.font = f(size * 0.36, 700);
  const wu = ctx.measureText(" CFM").width;
  const x = cx - (wn + wu) / 2;
  text(ctx, n, x, baseline, f(size, 800), color, "left");
  text(ctx, " CFM", x + wn, baseline, f(size * 0.36, 700), rgba(CREAM, 0.85), "left");
}

function bandChip(ctx: Ctx, lang: ReelLang, cfm: number, cx: number, cy: number) {
  const f = reelFont(lang);
  const word = BAND_WORD[bandOf(cfm)][lang];
  const label = `${lang === "he" ? "זרימה" : lang === "es" ? "Flujo" : "Airflow"}: ${word}`;
  ctx.font = f(40, 700);
  ctx.direction = dirOf(lang);
  const tw = ctx.measureText(label).width;
  const w = tw + 36 * 2 + 34;
  const h = 76;
  ctx.fillStyle = "rgba(11, 19, 32, 0.6)";
  roundRectPath(ctx, { x: cx - w / 2, y: cy - h / 2, w, h }, h / 2);
  ctx.fill();
  ctx.strokeStyle = rgba(CREAM, 0.18);
  ctx.lineWidth = 2;
  ctx.stroke();
  // Status dot on the reading-start side.
  const rtl = lang === "he";
  const dotX = rtl ? cx + w / 2 - 40 : cx - w / 2 + 40;
  ctx.fillStyle = airColor(cfm);
  ctx.beginPath();
  ctx.arc(dotX, cy, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = CREAM;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, cx + (rtl ? -17 : 17), cy + 2);
  ctx.textBaseline = "alphabetic";
}

/* ------------------------------------------------------------------ */
/* Scenes. `u` is local time in base seconds (0 at the scene's start). */
/* ------------------------------------------------------------------ */

function sceneIntro(ctx: Ctx, input: ReelInput, u: number) {
  const rtl = input.lang === "he";
  const f = reelFont(input.lang);
  navyBackground(ctx, u);
  streaks(ctx, u + 0.6, 0.4 + 0.6 * easeOutCubic(win(u, 0, 0.8)), rtl, 18);

  const pLogo = win(u, 0.1, 0.85);
  const scale = lerp(0.82, 1, easeOutBack(pLogo));
  const lw = 780;
  const cy = 820;
  ctx.save();
  ctx.translate(W / 2, cy);
  ctx.scale(scale, scale);
  drawLogo(ctx, input, 0, 0, lw, easeOutCubic(pLogo));
  ctx.restore();

  // Orange rule grows out from the center under the logo.
  const lh = logoHeight(input, lw);
  const pr = easeInOutCubic(win(u, 0.55, 1.15));
  const ruleY = cy + lh / 2 + 70;
  if (pr > 0) {
    ctx.fillStyle = ORANGE;
    roundRectPath(ctx, { x: W / 2 - 170 * pr, y: ruleY, w: 340 * pr, h: 10 }, 5);
    ctx.fill();
  }

  const pt = easeOutCubic(win(u, 0.8, 1.4));
  if (pt > 0) {
    ctx.save();
    ctx.globalAlpha = pt;
    const dy = (1 - pt) * 40;
    const title = input.before || input.after ? reelCopy(input.lang, "beforeAfter") : reelCopy(input.lang, "ventCleaning");
    text(ctx, title, W / 2, ruleY + 140 + dy, fit(ctx, title, W - M * 2, 92, 52, (s) => f(s, 800)), CREAM, "center", dirOf(input.lang));
    if (input.date) text(ctx, input.date, W / 2, ruleY + 216 + dy, f(42, 600), MUTED, "center", dirOf(input.lang));
    ctx.restore();
  }
}

/** Ken Burns: draw an image covering the frame at a scale with a slight pan. */
function kenBurns(ctx: Ctx, img: ReelImage, scale: number, panX: number, panY: number) {
  const s = imgSize(img);
  const cover = Math.max(W / s.w, H / s.h) * scale;
  const dw = s.w * cover;
  const dh = s.h * cover;
  const maxX = (dw - W) / 2;
  const maxY = (dh - H) / 2;
  const x = (W - dw) / 2 + panX * maxX;
  const y = (H - dh) / 2 + panY * maxY;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, x, y, dw, dh);
}

function photoLabel(ctx: Ctx, input: ReelInput, which: "before" | "after", u: number) {
  const f = reelFont(input.lang);
  const rtl = input.lang === "he";
  const p = easeOutBack(win(u, 0.2, 0.75));
  if (p <= 0) return;
  const label = reelCopy(input.lang, which).toLocaleUpperCase(input.lang === "he" ? "he" : input.lang);
  ctx.font = f(54, 800);
  setSpacing(ctx, rtl ? 0 : 6);
  ctx.direction = dirOf(input.lang);
  const tw = ctx.measureText(label).width;
  const dot = 26;
  const w = tw + 48 * 2 + dot + 18;
  const h = 100;
  const enterFrom = rtl ? W + w : -w;
  const restX = rtl ? W - M - w : M;
  const x = lerp(enterFrom, restX, p);
  const y = 300;
  ctx.fillStyle = which === "after" ? ORANGE : "rgba(11, 19, 32, 0.78)";
  roundRectPath(ctx, { x, y, w, h }, h / 2);
  ctx.fill();
  // Status dot: red before, cream check-dot after.
  const dx = rtl ? x + w - 48 - dot / 2 : x + 48 + dot / 2;
  ctx.fillStyle = which === "after" ? CREAM : "#EF4444";
  ctx.beginPath();
  ctx.arc(dx, y + h / 2, dot / 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = CREAM;
  ctx.textAlign = rtl ? "right" : "left";
  ctx.textBaseline = "middle";
  ctx.fillText(label, rtl ? dx - dot / 2 - 18 : dx + dot / 2 + 18, y + h / 2 + 3);
  ctx.textBaseline = "alphabetic";
  setSpacing(ctx, 0);
}

function sceneBottomCopy(ctx: Ctx, input: ReelInput, which: "before" | "after", u: number, baseY: number) {
  const f = reelFont(input.lang);
  const dir = dirOf(input.lang);
  const cfm = which === "before" ? input.beforeCfm : input.afterCfm;
  const p1 = easeOutCubic(win(u, 0.45, 1.0));
  const p2 = easeOutCubic(win(u, 0.65, 1.2));
  const p3 = easeOutCubic(win(u, 0.85, 1.4));
  const head = reelCopy(input.lang, which === "before" ? "beforeCleaning" : "afterCleaning");
  ctx.save();
  ctx.globalAlpha = p1;
  text(ctx, head, W / 2, baseY + (1 - p1) * 40, f(60, 700), rgba(CREAM, 0.92), "center", dir);
  ctx.restore();
  if (cfm > 0) {
    ctx.save();
    ctx.globalAlpha = p2;
    const shown = which === "after" ? lerp(input.beforeCfm > 0 ? input.beforeCfm : 0, cfm, easeOutExpo(win(u, 0.65, 1.6))) : cfm;
    reading(ctx, input.lang, shown, W / 2, baseY + 190 + (1 - p2) * 50, which === "after" ? CREAM : CREAM, 170);
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = p3;
    bandChip(ctx, input.lang, cfm, W / 2, baseY + 300 + (1 - p3) * 30);
    ctx.restore();
  } else {
    const sub = which === "before" ? input.hazards[0] ?? reelCopy(input.lang, "restricted") : reelCopy(input.lang, "cleanSafe");
    ctx.save();
    ctx.globalAlpha = p2;
    ctx.font = f(54, 600);
    ctx.direction = dir;
    let y = baseY + 120 + (1 - p2) * 40;
    for (const line of wrapLines(ctx, sub, W - M * 2, 2)) {
      text(ctx, line, W / 2, y, f(54, 600), CREAM, "center", dir);
      y += 68;
    }
    ctx.restore();
  }
}

function scenePhoto(ctx: Ctx, input: ReelInput, which: "before" | "after", u: number, dur: number) {
  const img = which === "before" ? input.before : input.after;
  if (!img) return;
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, W, H);
  const p = clamp01(u / (dur + TRANS));
  // Before pushes in; after pulls back to reveal the clean result.
  const scale = which === "before" ? lerp(1.04, 1.2, easeInOutCubic(p)) : lerp(1.2, 1.04, easeOutCubic(p));
  const pan = which === "before" ? lerp(-0.6, 0.5, p) : lerp(0.5, -0.3, p);
  kenBurns(ctx, img, scale, pan, lerp(-0.2, 0.2, p));
  if (which === "before") {
    ctx.fillStyle = "rgba(20, 28, 44, 0.18)";
    ctx.fillRect(0, 0, W, H);
  }
  const top = ctx.createLinearGradient(0, 0, 0, 520);
  top.addColorStop(0, "rgba(6, 12, 24, 0.7)");
  top.addColorStop(1, "rgba(6, 12, 24, 0)");
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, W, 520);
  const bottom = ctx.createLinearGradient(0, H - 1000, 0, H);
  bottom.addColorStop(0, "rgba(6, 12, 24, 0)");
  bottom.addColorStop(0.45, "rgba(6, 12, 24, 0.72)");
  bottom.addColorStop(1, "rgba(6, 12, 24, 0.94)");
  ctx.fillStyle = bottom;
  ctx.fillRect(0, H - 1000, W, 1000);

  drawLogo(ctx, input, W / 2, 160, 300, 0.95);
  photoLabel(ctx, input, which, u);
  sceneBottomCopy(ctx, input, which, u, 1260);
}

/** Typographic stand-in when there is no photo for that side. */
function scenePanel(ctx: Ctx, input: ReelInput, which: "before" | "after", u: number) {
  const f = reelFont(input.lang);
  const dir = dirOf(input.lang);
  const rtl = input.lang === "he";
  if (which === "before") {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#2A2F3A");
    g.addColorStop(1, "#11151D");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // Drifting lint flecks.
    for (let i = 0; i < 46; i++) {
      const x = hash(i + 3) * W + Math.sin(u * 0.8 + i) * 30;
      const y = ((hash(i + 9) * H - u * (20 + hash(i) * 40)) % H + H) % H;
      const r = 3 + hash(i + 5) * 9;
      ctx.fillStyle = `rgba(200, 196, 186, ${0.08 + hash(i + 7) * 0.14})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    navyBackground(ctx, u);
    streaks(ctx, u, 0.9, rtl);
  }
  drawLogo(ctx, input, W / 2, 160, 300, 0.95);
  photoLabel(ctx, input, which, u);

  if (which === "before") {
    // Giant outlined word as texture, then the findings.
    const pw = easeOutCubic(win(u, 0.1, 0.8));
    ctx.save();
    ctx.globalAlpha = 0.12 * pw;
    ctx.font = fit(ctx, reelCopy(input.lang, "before").toLocaleUpperCase(), W - 80, 330, 160, (s) => f(s, 800));
    ctx.textAlign = "center";
    ctx.direction = dir;
    ctx.strokeStyle = CREAM;
    ctx.lineWidth = 4;
    ctx.strokeText(reelCopy(input.lang, "before").toLocaleUpperCase(), W / 2, 720 + (1 - pw) * 60);
    ctx.restore();
    const hazards = input.hazards.slice(0, 3);
    let y = 880;
    if (hazards.length > 0) {
      const ph = easeOutCubic(win(u, 0.35, 0.9));
      ctx.save();
      ctx.globalAlpha = ph;
      text(ctx, reelCopy(input.lang, "whatWeFound"), W / 2, y + (1 - ph) * 30, f(76, 800), CREAM, "center", dir);
      ctx.restore();
      y += 110;
      hazards.forEach((hz, i) => {
        const p = easeOutBack(win(u, 0.6 + i * 0.22, 1.05 + i * 0.22));
        if (p <= 0) return;
        ctx.save();
        ctx.globalAlpha = clamp01(p);
        ctx.font = f(48, 600);
        ctx.direction = dir;
        const lines = wrapLines(ctx, hz, W - M * 2 - 100, 2);
        const boxH = 56 + lines.length * 60;
        const box = { x: M, y: y + (1 - p) * 30, w: W - M * 2, h: boxH };
        ctx.fillStyle = "rgba(255, 255, 255, 0.07)";
        roundRectPath(ctx, box, 28);
        ctx.fill();
        const bx = rtl ? box.x + box.w - 50 : box.x + 50;
        ctx.fillStyle = "#EF4444";
        ctx.beginPath();
        ctx.arc(bx, box.y + 28 + 30, 13, 0, Math.PI * 2);
        ctx.fill();
        lines.forEach((line, j) => {
          text(ctx, line, rtl ? bx - 40 : bx + 40, box.y + 28 + 46 + j * 60, f(48, 600), CREAM, rtl ? "right" : "left", dir);
        });
        ctx.restore();
        y += boxH + 26;
      });
    }
    if (input.beforeCfm > 0) {
      const pr = easeOutCubic(win(u, 1.0, 1.6));
      ctx.save();
      ctx.globalAlpha = pr;
      const ry = Math.max(y + 200, 1360);
      reading(ctx, input.lang, input.beforeCfm, W / 2, ry + (1 - pr) * 40, CREAM, 170);
      bandChip(ctx, input.lang, input.beforeCfm, W / 2, ry + 110);
      ctx.restore();
    } else if (hazards.length === 0) {
      const pr = easeOutCubic(win(u, 0.4, 1.0));
      ctx.save();
      ctx.globalAlpha = pr;
      ctx.font = f(58, 600);
      let yy = 1000;
      for (const line of wrapLines(ctx, reelCopy(input.lang, "restricted"), W - M * 2, 3)) {
        text(ctx, line, W / 2, yy, f(58, 600), CREAM, "center", dir);
        yy += 74;
      }
      ctx.restore();
    }
    return;
  }

  // After: a check that draws itself, then the clean reading.
  const cx = W / 2;
  const cy = 760;
  const pc = easeOutBack(win(u, 0.15, 0.7));
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(pc, pc);
  ctx.fillStyle = ORANGE;
  ctx.beginPath();
  ctx.arc(0, 0, 170, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = rgba(ORANGE_HOT, 0.4);
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.arc(0, 0, 200 + 14 * Math.sin(u * 4), 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  checkMark(ctx, cx, cy, 190, CREAM, 30, easeInOutCubic(win(u, 0.5, 1.0)));
  const pt = easeOutCubic(win(u, 0.7, 1.2));
  ctx.save();
  ctx.globalAlpha = pt;
  ctx.font = f(72, 800);
  let y = 1090 + (1 - pt) * 40;
  for (const line of wrapLines(ctx, reelCopy(input.lang, "cleanSafe"), W - M * 2, 2)) {
    text(ctx, line, W / 2, y, f(72, 800), CREAM, "center", dir);
    y += 88;
  }
  ctx.restore();
  if (input.afterCfm > 0) {
    const pr = easeOutCubic(win(u, 0.95, 1.5));
    ctx.save();
    ctx.globalAlpha = pr;
    reading(ctx, input.lang, input.afterCfm, W / 2, y + 170 + (1 - pr) * 40, CREAM, 170);
    bandChip(ctx, input.lang, input.afterCfm, W / 2, y + 280);
    ctx.restore();
  }
}

function sceneGauge(ctx: Ctx, input: ReelInput, u: number) {
  const f = reelFont(input.lang);
  const dir = dirOf(input.lang);
  const rtl = input.lang === "he";
  navyBackground(ctx, u + 3);
  streaks(ctx, u + 2, 0.35, rtl, 12);

  const before = Math.max(0, input.beforeCfm);
  const after = input.afterCfm;
  const peak = Math.max(after, before, 160);
  const max = Math.ceil((peak * 1.2) / 40) * 40;
  const START = (150 * Math.PI) / 180;
  const SWEEP = (240 * Math.PI) / 180;
  const ang = (cfm: number) => START + (clamp01(cfm / max) * SWEEP);

  // Header.
  const ph = easeOutCubic(win(u, 0, 0.5));
  ctx.save();
  ctx.globalAlpha = ph;
  setSpacing(ctx, rtl ? 0 : 8);
  text(ctx, reelCopy(input.lang, "airflowTest").toLocaleUpperCase(), W / 2, 330 + (1 - ph) * 30, f(42, 800), ORANGE_HOT, "center", dir);
  setSpacing(ctx, 0);
  const head = reelCopy(input.lang, before > 0 ? "measured" : "afterOnly");
  text(ctx, head, W / 2, 430 + (1 - ph) * 30, fit(ctx, head, W - M * 2, 84, 50, (s) => f(s, 800)), CREAM, "center", dir);
  ctx.restore();

  // Timeline inside the scene: fill to "before", hold, then sweep to "after".
  const fillBefore = easeOutCubic(win(u, 0.25, 0.8));
  const sweep = easeInOutCubic(win(u, 0.95, 2.35));
  const value = before > 0 ? lerp(0, before, fillBefore) + (after - before) * sweep : after * easeInOutCubic(win(u, 0.35, 2.0));

  const cx = W / 2;
  const cy = 1000;
  const r = 360;
  const lw = 58;
  const pa = easeOutCubic(win(u, 0.05, 0.5));
  ctx.save();
  ctx.globalAlpha = pa;
  ctx.translate(cx, cy);
  ctx.scale(lerp(0.9, 1, pa), lerp(0.9, 1, pa));
  ctx.translate(-cx, -cy);

  // Track and ticks.
  ctx.lineCap = "round";
  ctx.lineWidth = lw;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.09)";
  ctx.beginPath();
  ctx.arc(cx, cy, r, START, START + SWEEP);
  ctx.stroke();
  for (let i = 0; i <= 24; i++) {
    const a = START + (SWEEP * i) / 24;
    const major = i % 6 === 0;
    const r0 = r - lw / 2 - 26;
    const r1 = r0 - (major ? 30 : 14);
    ctx.strokeStyle = major ? rgba(CREAM, 0.55) : rgba(CREAM, 0.22);
    ctx.lineWidth = major ? 5 : 3;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.stroke();
    if (major) {
      const rl = r1 - 38;
      text(ctx, String(Math.round((max * i) / 24)), cx + Math.cos(a) * rl, cy + Math.sin(a) * rl + 12, f(30, 600), rgba(CREAM, 0.5), "center");
    }
  }

  // Value arc: a gradient from red at zero through the current color.
  if (value > 0.5) {
    const col = airColor(value);
    ctx.save();
    ctx.shadowColor = airColor(value, 55);
    ctx.shadowBlur = 40;
    ctx.strokeStyle = col;
    ctx.lineWidth = lw;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(cx, cy, r, START, ang(value));
    ctx.stroke();
    ctx.restore();
  }

  // "Before" marker that stays behind as the needle moves on.
  if (before > 0 && fillBefore >= 1) {
    const a = ang(before);
    ctx.strokeStyle = CREAM;
    ctx.lineWidth = 8;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r + lw / 2 + 8), cy + Math.sin(a) * (r + lw / 2 + 8));
    ctx.lineTo(cx + Math.cos(a) * (r + lw / 2 + 40), cy + Math.sin(a) * (r + lw / 2 + 40));
    ctx.stroke();
    const lr = r + lw / 2 + 92;
    const pb = easeOutCubic(win(u, 0.8, 1.1));
    ctx.save();
    ctx.globalAlpha = pb;
    const label = reelCopy(input.lang, "beforeTick", { n: Math.round(before) });
    ctx.font = f(34, 700);
    const half = ctx.measureText(label).width / 2;
    const lx = Math.min(W - 40 - half, Math.max(40 + half, cx + Math.cos(a) * lr));
    text(ctx, label, lx, cy + Math.sin(a) * lr + 14, f(34, 700), MUTED, "center", dir);
    ctx.restore();
  }

  // Needle.
  const na = ang(value);
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.4)";
  ctx.shadowBlur = 16;
  ctx.strokeStyle = CREAM;
  ctx.lineWidth = 12;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(na) * 40, cy - Math.sin(na) * 40);
  ctx.lineTo(cx + Math.cos(na) * (r - 120), cy + Math.sin(na) * (r - 120));
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = CREAM;
  ctx.beginPath();
  ctx.arc(cx, cy, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = airColor(value);
  ctx.beginPath();
  ctx.arc(cx, cy, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Big live number below the hub.
  ctx.save();
  ctx.globalAlpha = pa;
  reading(ctx, input.lang, value, W / 2, cy + 300, CREAM, 190);
  ctx.restore();

  // Percent gain counts up with the sweep, then pops.
  if (before > 0 && input.pct !== null) {
    const pp = win(u, 0.95, 2.35);
    if (pp > 0) {
      const pct = Math.round(input.pct * easeInOutCubic(pp));
      const label = `${pct > 0 ? "+" : ""}${pct}%`;
      const pop = u > 2.35 ? 1 + 0.12 * Math.sin(win(u, 2.35, 2.75) * Math.PI) : 1;
      const up = input.pct >= 0;
      const y = cy + 460;
      ctx.save();
      ctx.globalAlpha = easeOutCubic(win(u, 1.15, 1.45));
      ctx.translate(W / 2, y);
      ctx.scale(pop, pop);
      pill(ctx, label, 0, 0, f(84, 800), up ? airColor(value) : "#EF4444", INK, "ltr", 50, 126);
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = easeOutCubic(win(u, 1.4, 1.9));
      text(ctx, reelCopy(input.lang, up ? "moreAirflow" : "change"), W / 2, y + 130, f(46, 600), CREAM, "center", dir);
      ctx.restore();
    }
  } else {
    const pb = easeOutCubic(win(u, 1.8, 2.3));
    ctx.save();
    ctx.globalAlpha = pb;
    bandChip(ctx, input.lang, after, W / 2, cy + 440);
    ctx.restore();
  }
}

export function workBullets(input: ReelInput): string[] {
  const out: string[] = [];
  if (input.feet > 0) out.push(reelCopy(input.lang, "cleanedFeet", { n: Math.round(input.feet) }));
  for (const hz of input.hazards.slice(0, 2)) out.push(reelCopy(input.lang, "fixed", { x: shortName(hz) }));
  for (const a of input.actions) {
    if (out.length >= 4) break;
    out.push(shortName(a));
  }
  return out.slice(0, 4);
}

/** Drop a trailing "(...)" aside so a bullet stays short. */
function shortName(s: string) {
  return s.replace(/\s*\([^)]*\)\s*$/, "").trim();
}

function sceneWork(ctx: Ctx, input: ReelInput, u: number) {
  const f = reelFont(input.lang);
  const dir = dirOf(input.lang);
  const rtl = input.lang === "he";
  ctx.fillStyle = CREAM;
  ctx.fillRect(0, 0, W, H);
  // Soft navy band at the top and a faint orange corner glow.
  const glow = ctx.createRadialGradient(rtl ? 0 : W, H, 0, rtl ? 0 : W, H, 900);
  glow.addColorStop(0, rgba(ORANGE, 0.16));
  glow.addColorStop(1, rgba(ORANGE, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  const ph = easeOutCubic(win(u, 0, 0.45));
  ctx.save();
  ctx.globalAlpha = ph;
  setSpacing(ctx, rtl ? 0 : 8);
  text(ctx, reelCopy(input.lang, "ventCleaning").toLocaleUpperCase(), W / 2, 330, f(38, 800), ORANGE, "center", dir);
  setSpacing(ctx, 0);
  text(ctx, reelCopy(input.lang, "whatWeDid"), W / 2, 440 + (1 - ph) * 30, f(100, 800), NAVY, "center", dir);
  ctx.restore();
  const pr = easeInOutCubic(win(u, 0.2, 0.6));
  ctx.fillStyle = ORANGE;
  roundRectPath(ctx, { x: W / 2 - 90 * pr, y: 485, w: 180 * pr, h: 10 }, 5);
  ctx.fill();

  const items = workBullets(input);
  ctx.font = f(52, 700);
  ctx.direction = dir;
  const blocks = items.map((item) => wrapLines(ctx, item, W - M * 2 - 170, 2));
  const heights = blocks.map((lines) => 60 + lines.length * 62);
  const total = heights.reduce((a, b) => a + b, 0) + (items.length - 1) * 28;
  let y = Math.max(590, 1080 - total / 2);
  items.forEach((_, i) => {
    const start = 0.3 + i * 0.2;
    const p = win(u, start, start + 0.45);
    if (p <= 0) {
      y += heights[i] + 28;
      return;
    }
    const s = easeOutBack(p);
    const box = { x: M, y, w: W - M * 2, h: heights[i] };
    ctx.save();
    ctx.globalAlpha = clamp01(p * 2);
    ctx.translate(box.x + box.w / 2, box.y + box.h / 2);
    ctx.scale(lerp(0.85, 1, s), lerp(0.85, 1, s));
    ctx.translate(-(box.x + box.w / 2), -(box.y + box.h / 2));
    ctx.shadowColor = "rgba(27, 54, 93, 0.16)";
    ctx.shadowBlur = 30;
    ctx.shadowOffsetY = 10;
    ctx.fillStyle = "#FFFFFF";
    roundRectPath(ctx, box, 30);
    ctx.fill();
    ctx.shadowColor = "transparent";
    const bx = rtl ? box.x + box.w - 70 : box.x + 70;
    const by = box.y + box.h / 2;
    ctx.fillStyle = ORANGE;
    ctx.beginPath();
    ctx.arc(bx, by, 36, 0, Math.PI * 2);
    ctx.fill();
    checkMark(ctx, bx, by, 44, CREAM, 9, easeOutCubic(win(u, start + 0.15, start + 0.5)));
    const lines = blocks[i];
    const ty = by - ((lines.length - 1) * 62) / 2 + 18;
    lines.forEach((line, j) => text(ctx, line, rtl ? bx - 66 : bx + 66, ty + j * 62, f(52, 700), NAVY, rtl ? "right" : "left", dir));
    ctx.restore();
    y += heights[i] + 28;
  });
}

function sceneOutro(ctx: Ctx, input: ReelInput, u: number) {
  const f = reelFont(input.lang);
  const dir = dirOf(input.lang);
  const rtl = input.lang === "he";
  navyBackground(ctx, u + 6);
  streaks(ctx, u + 5, 0.7, rtl, 16);

  const hasQr = !!input.qr;
  const lw = hasQr ? 560 : 640;
  const logoY = hasQr ? 390 : 560;
  const pl = easeOutBack(win(u, 0, 0.55));
  ctx.save();
  ctx.translate(W / 2, logoY);
  ctx.scale(lerp(0.85, 1, pl), lerp(0.85, 1, pl));
  drawLogo(ctx, input, 0, 0, lw, clamp01(pl));
  ctx.restore();

  let y = logoY + logoHeight(input, lw) / 2 + 150;
  const pc = easeOutCubic(win(u, 0.25, 0.75));
  ctx.save();
  ctx.globalAlpha = pc;
  ctx.font = f(88, 800);
  ctx.direction = dir;
  for (const line of wrapLines(ctx, reelCopy(input.lang, "cta"), W - M * 2, 2)) {
    text(ctx, line, W / 2, y + (1 - pc) * 40, f(88, 800), CREAM, "center", dir);
    y += 104;
  }
  ctx.restore();

  const phone = input.phone.trim();
  if (phone) {
    const pp = easeOutBack(win(u, 0.45, 0.95));
    y += 40;
    ctx.save();
    ctx.globalAlpha = clamp01(pp);
    text(ctx, reelCopy(input.lang, "callText"), W / 2, y, f(40, 600), MUTED, "center", dir);
    const pulse = 1 + 0.025 * Math.sin(Math.max(0, u - 1) * 5);
    ctx.translate(W / 2, y + 100);
    ctx.scale(lerp(0.8, 1, pp) * pulse, lerp(0.8, 1, pp) * pulse);
    ctx.shadowColor = rgba(ORANGE, 0.6);
    ctx.shadowBlur = 40;
    pill(ctx, phone, 0, 0, fit(ctx, phone, W - M * 2 - 120, 80, 48, (s) => f(s, 800)), ORANGE, "#FFFFFF", "ltr", 60, 140);
    ctx.restore();
    y += 100 + 70;
  }
  const site = input.site.trim().replace(/^https?:\/\//, "").replace(/\/$/, "");
  if (site) {
    const ps = easeOutCubic(win(u, 0.6, 1.1));
    ctx.save();
    ctx.globalAlpha = ps;
    text(ctx, site, W / 2, y + 70, fit(ctx, site, W - M * 2, 50, 32, (s) => f(s, 700)), CREAM, "center", "ltr");
    ctx.restore();
    y += 70;
  }
  if (input.qr) {
    const pq = easeOutBack(win(u, 0.8, 1.3));
    const size = 280;
    const qy = Math.max(y + 80, 1290);
    ctx.save();
    ctx.globalAlpha = clamp01(pq);
    ctx.translate(W / 2, qy + size / 2);
    ctx.scale(lerp(0.7, 1, pq), lerp(0.7, 1, pq));
    ctx.fillStyle = "#FFFFFF";
    roundRectPath(ctx, { x: -size / 2 - 22, y: -size / 2 - 22, w: size + 44, h: size + 44 }, 28);
    ctx.fill();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(input.qr, -size / 2, -size / 2, size, size);
    ctx.imageSmoothingEnabled = true;
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = clamp01(pq);
    text(ctx, reelCopy(input.lang, "scanReview"), W / 2, qy + size + 100, fit(ctx, reelCopy(input.lang, "scanReview"), W - M * 2, 42, 30, (s) => f(s, 600)), MUTED, "center", dir);
    ctx.restore();
  }
}

function drawScene(ctx: Ctx, input: ReelInput, scene: ReelScene, u: number) {
  const base = BASE[scene.id];
  switch (scene.kind) {
    case "intro":
      return sceneIntro(ctx, input, u);
    case "photo":
      return scenePhoto(ctx, input, scene.id === "before" ? "before" : "after", u, base);
    case "panel":
      return scenePanel(ctx, input, scene.id === "before" ? "before" : "after", u);
    case "gauge":
      return sceneGauge(ctx, input, u);
    case "work":
      return sceneWork(ctx, input, u);
    case "outro":
      return sceneOutro(ctx, input, u);
  }
}

/* ------------------------------------------------------------------ */
/* Transitions                                                         */
/* ------------------------------------------------------------------ */

function transition(ctx: Ctx, kind: Transition, p: number, rtl: boolean, drawPrev: () => void, drawNext: () => void) {
  if (kind === "none" || p >= 1) {
    drawNext();
    return;
  }
  if (kind === "push") {
    const e = easeInOutCubic(p);
    ctx.save();
    ctx.translate(0, -e * H * 0.35);
    drawPrev();
    ctx.fillStyle = `rgba(6, 12, 24, ${0.6 * e})`;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    ctx.save();
    ctx.translate(0, (1 - e) * H);
    ctx.shadowColor = "rgba(0, 0, 0, 0.5)";
    ctx.shadowBlur = 60;
    ctx.fillStyle = CREAM;
    ctx.fillRect(0, 0, W, H);
    ctx.shadowColor = "transparent";
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.clip();
    drawNext();
    ctx.restore();
    return;
  }
  drawPrev();
  if (kind === "wipe") {
    // A compare-slider wipe: the clean "after" slides over the "before".
    const e = easeInOutCubic(p);
    const edge = rtl ? e * W : W - e * W;
    ctx.save();
    ctx.beginPath();
    if (rtl) ctx.rect(0, 0, edge, H);
    else ctx.rect(edge, 0, W - edge, H);
    ctx.clip();
    drawNext();
    ctx.restore();
    ctx.save();
    ctx.shadowColor = rgba(ORANGE_HOT, 0.9);
    ctx.shadowBlur = 40;
    ctx.fillStyle = CREAM;
    ctx.fillRect(edge - 5, 0, 10, H);
    ctx.restore();
    // Handle on the divider.
    ctx.fillStyle = ORANGE;
    ctx.beginPath();
    ctx.arc(edge, H / 2, 46, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = CREAM;
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(edge - 12, H / 2 - 16);
    ctx.lineTo(edge - 24, H / 2);
    ctx.lineTo(edge - 12, H / 2 + 16);
    ctx.moveTo(edge + 12, H / 2 - 16);
    ctx.lineTo(edge + 24, H / 2);
    ctx.lineTo(edge + 12, H / 2 + 16);
    ctx.stroke();
    return;
  }
  // Swipe: a slanted brand band sweeps across, revealing the next scene behind it.
  const e = easeInOutCubic(p);
  const slant = 420;
  const band = 120;
  const travel = W + slant + band * 2;
  const lead = -band + e * travel; // x of the band's leading edge at the top
  const xAt = (x: number) => (rtl ? W - x : x);
  const poly = (x0: number, x1: number) => {
    ctx.beginPath();
    ctx.moveTo(xAt(x0), 0);
    ctx.lineTo(xAt(x1), 0);
    ctx.lineTo(xAt(x1 - slant), H);
    ctx.lineTo(xAt(x0 - slant), H);
    ctx.closePath();
  };
  ctx.save();
  poly(-slant - 10, lead - band);
  ctx.clip();
  drawNext();
  ctx.restore();
  ctx.fillStyle = NAVY;
  poly(lead - band, lead - band * 0.45);
  ctx.fill();
  ctx.fillStyle = ORANGE;
  poly(lead - band * 0.45, lead);
  ctx.fill();
}

/** Paint the frame at time `t` (seconds) onto a context sized REEL_W x REEL_H (any transform allowed). */
export function drawReel(ctx: Ctx, input: ReelInput, tl: ReelTimeline, t: number) {
  const scenes = tl.scenes;
  if (scenes.length === 0) return;
  const time = Math.max(0, Math.min(t, tl.duration));
  let i = scenes.findIndex((s) => time < s.start + s.dur);
  if (i < 0) i = scenes.length - 1;
  const scene = scenes[i];
  const u = (time - scene.start) / tl.factor;
  const rtl = input.lang === "he";
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, H);
  ctx.clip();
  const prev = scenes[i - 1];
  const p = u / TRANS;
  if (prev && scene.enter !== "none" && p < 1) {
    const prevU = (time - prev.start) / tl.factor;
    transition(
      ctx,
      scene.enter,
      p,
      rtl,
      () => drawScene(ctx, input, prev, prevU),
      () => drawScene(ctx, input, scene, u),
    );
  } else {
    drawScene(ctx, input, scene, u);
  }
  ctx.restore();
  // Each drawer resets the bits it changes, but make sure nothing leaks.
  ctx.globalAlpha = 1;
  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
}
