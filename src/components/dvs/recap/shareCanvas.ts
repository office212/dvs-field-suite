import { context2d, ensureFonts, fitFontSize, makeCanvas, roundRectPath, wrapLines } from "@/lib/dvs/canvas";
import type { UiLang } from "@/lib/dvs/types";
import { THEME_FILL, THEME_INK } from "./backgrounds";
import { nf, usd, type SlideSpec } from "./slides";

/** Story size: what Instagram, WhatsApp and Facebook stories take edge to edge. */
export const STORY_W = 1080;
export const STORY_H = 1920;
const M = 96;
const NAVY = "#1B365D";
const ORANGE = "#C2570B";
const CREAM = "#FDF8F0";

type Ctx = CanvasRenderingContext2D;

function fonts(lang: UiLang) {
  const family = lang === "he" ? `"Heebo", "Barlow", system-ui, sans-serif` : `"Barlow", "Heebo", system-ui, sans-serif`;
  return (size: number, weight = 700) => `${weight} ${size}px ${family}`;
}

export type ShareInput = {
  spec: SlideSpec;
  lang: UiLang;
  business: string;
  period: string;
  site: string;
  logo: HTMLImageElement | null;
};

export function bigText(spec: SlideSpec, lang: UiLang) {
  if (spec.big === undefined) return "";
  const core = spec.bigPrefix === "$" ? usd(spec.big).slice(1) : nf(spec.big, lang);
  return `${spec.bigPrefix ?? ""}${core}${spec.bigSuffix ?? ""}`;
}

function rgba(hex: string, alpha: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

function backdrop(ctx: Ctx, spec: SlideSpec) {
  const [top, bottom] = THEME_FILL[spec.theme];
  const g = ctx.createLinearGradient(0, 0, STORY_W * 0.4, STORY_H);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, STORY_W, STORY_H);
  const dark = THEME_INK[spec.theme].dark;

  // Warm glow, top end.
  const glow = ctx.createRadialGradient(STORY_W * 0.95, STORY_H * 0.08, 0, STORY_W * 0.95, STORY_H * 0.08, 900);
  glow.addColorStop(0, rgba(spec.theme === "orange" ? NAVY : ORANGE, dark ? 0.45 : 0.22));
  glow.addColorStop(1, rgba(ORANGE, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, STORY_W, STORY_H);

  // Concentric rings, like the fan, bottom start.
  ctx.save();
  ctx.strokeStyle = dark ? "rgba(253,248,240,.07)" : "rgba(27,54,93,.07)";
  ctx.lineWidth = 3;
  for (let r = 160; r < 1500; r += 120) {
    ctx.beginPath();
    ctx.arc(STORY_W * 0.1, STORY_H * 0.98, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  if (spec.theme === "cream") {
    ctx.fillStyle = "rgba(27,54,93,.08)";
    for (let y = 30; y < STORY_H; y += 44) for (let x = 30; x < STORY_W; x += 44) ctx.fillRect(x, y, 3, 3);
  }
  // Brand rule along the top.
  ctx.fillStyle = spec.theme === "orange" ? NAVY : ORANGE;
  ctx.fillRect(0, 0, STORY_W, 16);
}

function startX(rtl: boolean) {
  return rtl ? STORY_W - M : M;
}

function textAt(ctx: Ctx, rtl: boolean, text: string, y: number, x = startX(rtl)) {
  ctx.direction = rtl ? "rtl" : "ltr";
  ctx.textAlign = "start";
  ctx.fillText(text, x, y);
}

function endText(ctx: Ctx, rtl: boolean, text: string, y: number) {
  ctx.direction = rtl ? "rtl" : "ltr";
  ctx.textAlign = "end";
  ctx.fillText(text, rtl ? M : STORY_W - M, y);
}

function paragraph(ctx: Ctx, rtl: boolean, text: string, y: number, size: number, lineHeight: number, maxLines = 4) {
  const lines = wrapLines(ctx, text, STORY_W - M * 2, maxLines);
  for (const line of lines) {
    textAt(ctx, rtl, line, y + size);
    y += lineHeight;
  }
  return y;
}

export async function renderStory(input: ShareInput): Promise<HTMLCanvasElement> {
  const { spec, lang } = input;
  const f = fonts(lang);
  await ensureFonts([f(40, 400), f(40, 600), f(40, 800), f(40, 900)]);
  const canvas = makeCanvas(STORY_W, STORY_H);
  const ctx = context2d(canvas);
  const rtl = lang === "he";
  const ink = THEME_INK[spec.theme];
  backdrop(ctx, spec);
  if (spec.kind === "duct") {
    drawBridge(ctx);
    const span = spec.facts?.[0];
    if (span) {
      ctx.fillStyle = "rgba(27,54,93,.6)";
      ctx.font = f(34, 700);
      ctx.direction = rtl ? "rtl" : "ltr";
      ctx.textAlign = "center";
      ctx.fillText(`${span.label}: ${span.value}`, STORY_W / 2, STORY_H - 250);
    }
  }
  ctx.textBaseline = "alphabetic";

  // Logo, top start.
  if (input.logo && input.logo.naturalWidth > 0) {
    const h = 150;
    const w = (input.logo.naturalWidth / input.logo.naturalHeight) * h;
    ctx.drawImage(input.logo, rtl ? STORY_W - M - w : M, 110, w, h);
  } else {
    ctx.fillStyle = ink.ink;
    ctx.font = f(56, 800);
    textAt(ctx, rtl, input.business, 190);
  }

  const heavy = Boolean(spec.bars?.length && (spec.callout || (spec.facts?.length ?? 0) > 1));
  let y = spec.kind === "outro" ? 520 : heavy ? 400 : 470;

  // Kicker.
  ctx.fillStyle = ink.accent;
  ctx.font = f(42, 800);
  textAt(ctx, rtl, rtl ? spec.kicker : spec.kicker.toUpperCase(), y + 42);
  y += 90;

  if (spec.title) {
    ctx.fillStyle = ink.ink;
    ctx.font = f(spec.kind === "intro" ? 112 : 92, 800);
    y = paragraph(ctx, rtl, spec.title, y, spec.kind === "intro" ? 112 : 92, spec.kind === "intro" ? 124 : 104, 4) + 30;
  }

  const big = bigText(spec, lang);
  if (big) {
    ctx.fillStyle = ink.ink;
    const size = fitFontSize(ctx, big, STORY_W - M * 2, heavy ? 220 : 300, 120, (s) => f(s, 900));
    ctx.font = f(size, 900);
    ctx.direction = "ltr";
    ctx.textAlign = rtl ? "right" : "left";
    ctx.fillText(big, startX(rtl), y + size * 0.82);
    y += size * 0.95 + 20;
  }

  if (spec.label) {
    ctx.fillStyle = ink.ink;
    ctx.font = f(54, 700);
    y = paragraph(ctx, rtl, spec.label, y, 54, 66, 3) + 36;
  }

  if (spec.callout) {
    const c = spec.callout;
    const h = c.before !== undefined ? 300 : 210;
    ctx.save();
    roundRectPath(ctx, { x: M, y, w: STORY_W - M * 2, h }, 40);
    ctx.fillStyle = ink.dark ? "rgba(253,248,240,.1)" : "rgba(27,54,93,.07)";
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = ink.accent;
    ctx.font = f(36, 800);
    textAt(ctx, rtl, rtl ? c.title : c.title.toUpperCase(), y + 70, rtl ? STORY_W - M - 48 : M + 48);
    let inner = y + 100;
    if (c.before !== undefined && c.after !== undefined) {
      ctx.fillStyle = ink.ink;
      ctx.font = f(104, 900);
      ctx.direction = "ltr";
      ctx.textAlign = rtl ? "right" : "left";
      const pair = `${nf(c.before, lang)} → ${nf(c.after, lang)}${c.unit ? ` ${c.unit}` : ""}`;
      ctx.font = f(fitFontSize(ctx, pair, STORY_W - M * 2 - 96, 104, 56, (s) => f(s, 900)), 900);
      ctx.fillText(pair, rtl ? STORY_W - M - 48 : M + 48, inner + 90);
      ctx.font = f(40, 700);
      ctx.fillStyle = ink.soft;
      inner += 110;
    }
    ctx.fillStyle = ink.soft;
    ctx.font = f(40, 600);
    const lines = wrapLines(ctx, c.body, STORY_W - M * 2 - 96, 2);
    for (const line of lines) {
      textAt(ctx, rtl, line, inner + 50, rtl ? STORY_W - M - 48 : M + 48);
      inner += 52;
    }
    y += h + 40;
  }

  if (spec.bars?.length) {
    const max = Math.max(...spec.bars.map((bar) => bar.value), 1);
    if (spec.barsTitle) {
      ctx.fillStyle = ink.soft;
      ctx.font = f(34, 800);
      textAt(ctx, rtl, rtl ? spec.barsTitle : spec.barsTitle.toUpperCase(), y + 34);
      y += 70;
    }
    for (const bar of spec.bars) {
      if (y > STORY_H - 330) break;
      ctx.fillStyle = ink.ink;
      ctx.font = f(40, 700);
      textAt(ctx, rtl, bar.label, y + 40);
      ctx.font = f(40, 800);
      endText(ctx, rtl, bar.display, y + 40);
      const w = (STORY_W - M * 2) * (bar.value / max);
      ctx.fillStyle = ink.dark ? "rgba(253,248,240,.14)" : "rgba(27,54,93,.1)";
      roundRectPath(ctx, { x: M, y: y + 62, w: STORY_W - M * 2, h: 18 }, 9);
      ctx.fill();
      ctx.fillStyle = ink.accent;
      roundRectPath(ctx, { x: rtl ? STORY_W - M - w : M, y: y + 62, w: Math.max(18, w), h: 18 }, 9);
      ctx.fill();
      y += 108;
    }
    y += 10;
  }

  const drawLines = () => {
    if (!spec.lines.length) return;
    ctx.fillStyle = spec.kind === "intro" || spec.kind === "outro" ? ink.soft : ink.ink;
    spec.lines.forEach((line, i) => {
      if (y > STORY_H - 360) return;
      const size = spec.kind === "duct" && i === 0 ? 64 : 48;
      ctx.font = f(size, spec.kind === "duct" && i === 0 ? 900 : 600);
      y = paragraph(ctx, rtl, line, y, size, size * 1.28, 3) + 18;
    });
    y += 20;
  };
  if (spec.kind === "duct") drawLines();

  if (spec.facts?.length && spec.kind !== "duct") {
    if (spec.kind === "outro") {
      // Two-column stat grid.
      const cols = 2;
      const gap = 28;
      const cw = (STORY_W - M * 2 - gap) / cols;
      const ch = 210;
      spec.facts.forEach((fact, i) => {
        const col = rtl ? cols - 1 - (i % cols) : i % cols;
        const x = M + col * (cw + gap);
        const top = y + Math.floor(i / cols) * (ch + gap);
        roundRectPath(ctx, { x, y: top, w: cw, h: ch }, 36);
        ctx.fillStyle = i === 0 ? NAVY : "rgba(27,54,93,.07)";
        ctx.fill();
        ctx.fillStyle = i === 0 ? CREAM : NAVY;
        const vs = fitFontSize(ctx, fact.value, cw - 72, 96, 48, (s) => f(s, 900));
        ctx.font = f(vs, 900);
        ctx.direction = "ltr";
        ctx.textAlign = rtl ? "right" : "left";
        ctx.fillText(fact.value, rtl ? x + cw - 36 : x + 36, top + 112);
        ctx.fillStyle = i === 0 ? "rgba(253,248,240,.75)" : "rgba(27,54,93,.7)";
        ctx.font = f(36, 700);
        textAt(ctx, rtl, fact.label, top + 170, rtl ? x + cw - 36 : x + 36);
      });
      y += Math.ceil(spec.facts.length / cols) * (ch + gap) + 20;
    } else {
      for (const fact of spec.facts) {
        if (y + 140 > STORY_H - 230) break;
        ctx.fillStyle = ink.soft;
        ctx.font = f(36, 700);
        textAt(ctx, rtl, rtl ? fact.label : fact.label.toUpperCase(), y + 36);
        ctx.fillStyle = ink.ink;
        const vs = fitFontSize(ctx, fact.value, STORY_W - M * 2, 66, 40, (s) => f(s, 800));
        ctx.font = f(vs, 800);
        textAt(ctx, rtl, fact.value, y + 36 + 18 + vs);
        ctx.fillStyle = ink.dark ? "rgba(253,248,240,.16)" : "rgba(27,54,93,.12)";
        ctx.fillRect(M, y + 138, STORY_W - M * 2, 2);
        y += 156;
      }
    }
  }

  if (spec.badges?.length) {
    for (const badge of spec.badges) {
      ctx.fillStyle = ink.accent;
      ctx.beginPath();
      const cx = rtl ? STORY_W - M - 28 : M + 28;
      ctx.arc(cx, y + 40, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = NAVY;
      ctx.font = f(32, 900);
      ctx.textAlign = "center";
      ctx.direction = "ltr";
      ctx.fillText("★", cx, y + 52);
      ctx.fillStyle = ink.ink;
      ctx.font = f(50, 800);
      textAt(ctx, rtl, badge.name, y + 58, rtl ? STORY_W - M - 84 : M + 84);
      y += 100;
    }
  }

  if (spec.kind !== "duct") drawLines();

  // Footer.
  ctx.fillStyle = ink.dark ? "rgba(253,248,240,.2)" : "rgba(27,54,93,.16)";
  ctx.fillRect(M, STORY_H - 210, STORY_W - M * 2, 2);
  ctx.fillStyle = ink.ink;
  ctx.font = f(42, 800);
  textAt(ctx, rtl, input.business, STORY_H - 130);
  ctx.fillStyle = ink.soft;
  ctx.font = f(36, 600);
  textAt(ctx, rtl, [input.period, input.site].filter(Boolean).join("  ·  "), STORY_H - 80);
  return canvas;
}

/** The Verrazzano in line work along the bottom of the duct card. */
function drawBridge(ctx: Ctx) {
  const base = STORY_H - 260;
  const left = 230;
  const right = STORY_W - 230;
  const top = base - 330;
  ctx.save();
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(27,54,93,.16)";
  ctx.lineWidth = 1.5;
  for (let x = left + 22; x < right - 10; x += 22) {
    const t = (x - left) / (right - left);
    const cy = (1 - t) * (1 - t) * top + 2 * (1 - t) * t * (base - 20) + t * t * top;
    ctx.beginPath();
    ctx.moveTo(x, cy);
    ctx.lineTo(x, base - 60);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(194,87,11,.55)";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(-10, base - 70);
  ctx.quadraticCurveTo(left / 2, top + 140, left, top);
  ctx.quadraticCurveTo(STORY_W / 2, base + 20, right, top);
  ctx.quadraticCurveTo(STORY_W - left / 2, top + 140, STORY_W + 10, base - 70);
  ctx.stroke();
  ctx.strokeStyle = "rgba(27,54,93,.35)";
  ctx.lineWidth = 7;
  for (const x of [left, right]) {
    ctx.beginPath();
    ctx.moveTo(x - 12, base + 10);
    ctx.lineTo(x - 12, top);
    ctx.moveTo(x + 12, base + 10);
    ctx.lineTo(x + 12, top);
    ctx.stroke();
  }
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(0, base - 60);
  ctx.lineTo(STORY_W, base - 60);
  ctx.stroke();
  ctx.restore();
}
