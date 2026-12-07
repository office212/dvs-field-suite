import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { clampReading } from "@/lib/dvs/calc";
import { useDvs } from "@/lib/dvs/store";
import { controlClass, prefersReducedMotion, useNumberDraft } from "../ui";

export function useLang() {
  return useDvs((state) => state.settings.uiLang);
}

/** A plain numeric field that keeps what you type (see useNumberDraft). */
export function DraftInput({
  value,
  onChange,
  className,
  numeric,
  ariaLabel,
  placeholder,
  blankZero,
}: {
  value: number;
  onChange: (value: number) => void;
  className?: string;
  numeric?: boolean;
  ariaLabel?: string;
  placeholder?: string;
  /** Show an empty field (and its placeholder) instead of "0" for optional measurements. */
  blankZero?: boolean;
}) {
  const raw = useNumberDraft(value, onChange);
  const draft = blankZero && raw.value === "0" ? { ...raw, value: "" } : raw;
  return (
    <input
      dir="ltr"
      inputMode={numeric ? "numeric" : "decimal"}
      enterKeyHint="done"
      aria-label={ariaLabel}
      placeholder={placeholder}
      className={className}
      {...draft}
    />
  );
}

export function MiniCount({
  label,
  hint,
  value,
  onChange,
  step = 1,
}: {
  label: string;
  hint: string;
  value: number;
  onChange: (value: number) => void;
  step?: number;
}) {
  return (
    <label className="block">
      <span className="block text-xs font-medium text-muted">{label}</span>
      <span className="block text-xs text-faint">{hint}</span>
      <DraftInput
        numeric={step >= 1}
        className={cn(controlClass, "mt-1 px-2 text-center font-mono")}
        value={value}
        onChange={(n) => onChange(clampReading(n, step))}
      />
    </label>
  );
}

export function Tile({ label, value, tone }: { label: string; value: string; tone?: "ok" | "warn" | "danger" }) {
  return (
    <div className="rounded-lg border border-line bg-bg px-2 py-2 text-center">
      <div className={cn("tabular font-mono text-lg font-bold", tone === "ok" ? "text-ok" : tone === "warn" ? "text-warn" : tone === "danger" ? "text-danger" : "text-fg")}>{value}</div>
      <div className="text-xs text-faint">{label}</div>
    </div>
  );
}

export function LinePrice({ value, onChange, label }: { value: number; onChange: (value: number) => void; label: string }) {
  const draft = useNumberDraft(value, onChange);
  return (
    <input
      dir="ltr"
      inputMode="decimal"
      enterKeyHint="done"
      aria-label={label}
      className="h-11 w-24 rounded-lg border border-line bg-surface px-2 text-end font-mono text-base text-accent"
      {...draft}
    />
  );
}

/** Small coloured note under a field: warnings, hints, confirmations. */
export function Note({ tone, children, className }: { tone: "ok" | "warn" | "danger" | "info"; children: ReactNode; className?: string }) {
  return (
    <p
      role={tone === "danger" || tone === "warn" ? "alert" : undefined}
      className={cn(
        "mt-1.5 rounded-lg px-2.5 py-1.5 text-xs leading-snug",
        tone === "ok" && "bg-ok-soft text-ok",
        tone === "warn" && "bg-warn-soft text-warn",
        tone === "danger" && "bg-danger-soft text-danger",
        tone === "info" && "bg-surface-2 text-muted",
        className,
      )}
    >
      {children}
    </p>
  );
}

/** Characters used / allowed, shown once a field gets close to its limit. */
export function CharCount({ value, max }: { value: string; max: number }) {
  if (value.length < max * 0.75) return null;
  return (
    <span className={cn("font-mono text-[11px]", value.length >= max ? "text-danger" : "text-faint")} dir="ltr" aria-live="polite">
      {value.length}/{max}
    </span>
  );
}

/** Tiny inline trend line (no axes) for a handful of points; the last point is highlighted. */
export function Sparkline({ points, label, className }: { points: number[]; label: string; className?: string }) {
  if (points.length < 2) return null;
  const w = 120;
  const h = 32;
  const max = Math.max(...points);
  const min = Math.min(...points);
  const span = max - min || 1;
  const xy = points.map((p, i) => [4 + (i / (points.length - 1)) * (w - 8), h - 4 - ((p - min) / span) * (h - 8)] as const);
  const d = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const last = xy[xy.length - 1];
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={cn("h-8 w-30", className)} role="img" aria-label={label}>
      <path d={d} fill="none" stroke="var(--color-navy)" strokeOpacity="0.55" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      {xy.slice(0, -1).map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="2" fill="var(--color-navy)" fillOpacity="0.55" />
      ))}
      {last ? <circle cx={last[0]} cy={last[1]} r="3.5" fill="var(--color-accent)" /> : null}
    </svg>
  );
}

/** A thin labelled progress bar. */
export function Meter({ pct, tone = "accent", label }: { pct: number; tone?: "accent" | "ok" | "warn"; label: string }) {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={clamped} className="h-2 overflow-hidden rounded-full bg-surface-3">
      <div
        className={cn("h-full rounded-full transition-[width] duration-500 ease-[var(--ease-out-soft)]", tone === "ok" ? "bg-ok" : tone === "warn" ? "bg-warn" : "bg-accent")}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

/**
 * A short burst of brand-coloured confetti from the middle of the screen.
 * Renders nothing under reduced motion. Removes itself after ~1.6 s.
 */
export function Confetti({ fire }: { fire: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [active, setActive] = useState(0);
  const [prev, setPrev] = useState(fire);
  if (fire !== prev) {
    setPrev(fire);
    if (fire > 0 && !prefersReducedMotion()) setActive(fire);
  }
  useEffect(() => {
    if (!active) return;
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = window.innerWidth * ratio;
    canvas.height = window.innerHeight * ratio;
    ctx.scale(ratio, ratio);
    const css = getComputedStyle(document.documentElement);
    const colors = ["--color-accent", "--color-navy", "--color-ok", "--color-warn"].map((name) => css.getPropertyValue(name).trim() || "#e85d00");
    const cx = window.innerWidth / 2;
    const cy = window.innerHeight * 0.42;
    const bits = Array.from({ length: 90 }, (_, i) => {
      const angle = Math.random() * Math.PI * 2;
      const speed = 4 + Math.random() * 7;
      return { x: cx, y: cy, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 4, r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.4, c: colors[i % colors.length], s: 5 + Math.random() * 5 };
    });
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const age = now - t0;
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      ctx.globalAlpha = Math.max(0, 1 - age / 1600);
      for (const b of bits) {
        b.vy += 0.28;
        b.vx *= 0.985;
        b.x += b.vx;
        b.y += b.vy;
        b.r += b.vr;
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.r);
        ctx.fillStyle = b.c;
        ctx.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2);
        ctx.restore();
      }
      if (age < 1600) raf = requestAnimationFrame(tick);
      else setActive(0);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active]);
  if (!active) return null;
  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none fixed inset-0 z-[60] size-full" />;
}
