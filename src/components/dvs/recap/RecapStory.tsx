import { ChevronLeft, ChevronRight, Download, Pause, Play, RotateCcw, Share2, Sparkles, Star, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { useBackLayer } from "@/lib/dvs/backstack";
import { loadImage, logoSrc, markSrc } from "@/lib/dvs/brand";
import { todayISO } from "@/lib/dvs/calc";
import { canvasToBlob, downloadBlob } from "@/lib/dvs/canvas";
import { buildRecap, RECAP_PERIODS, type RecapPeriod } from "@/lib/dvs/recap";
import { useDvs } from "@/lib/dvs/store";
import { tx } from "@/lib/dvs/tx";
import type { UiLang } from "@/lib/dvs/types";
import { RECAP_CSS, SlideBackground, THEME_INK } from "./backgrounds";
import { renderStory } from "./shareCanvas";
import { buildSlides, nf, periodChip, periodLabel, usd, type SlideSpec } from "./slides";
import { openRecap, useRecap } from "./store";

/** How long each slide stays up before the story moves on. */
const SLIDE_MS = 6000;

function useReducedMotion() {
  const query = "(prefers-reduced-motion: reduce)";
  const [reduced, setReduced] = useState(() => typeof window !== "undefined" && window.matchMedia?.(query).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(query);
    if (!mq) return;
    const on = () => setReduced(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return reduced;
}

/** Eased count from 0 to `target`; lands instantly when motion is reduced. */
function useCountUp(target: number, reduced: boolean, delay = 250, duration = 1500) {
  const [value, setValue] = useState(reduced ? target : 0);
  useEffect(() => {
    if (reduced) {
      setValue(target);
      return;
    }
    let raf = 0;
    const t0 = performance.now() + delay;
    const tick = (now: number) => {
      const p = Math.min(1, Math.max(0, (now - t0) / duration));
      const eased = 1 - Math.pow(1 - p, 4);
      setValue(target * eased);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, reduced, delay, duration]);
  return value;
}

/* ------------------------------------------------------------------ */
/* Mount point                                                         */
/* ------------------------------------------------------------------ */

/** Mount once near the root of the app. Renders nothing until openRecap() is called. */
export function RecapOverlay() {
  const open = useRecap((state) => state.open);
  const close = useRecap((state) => state.close);
  useBackLayer(open, close);
  if (!open || typeof document === "undefined") return null;
  // Portaled to <body> so no transformed or clipped ancestor can box it in.
  return createPortal(<RecapStory />, document.body);
}

/* ------------------------------------------------------------------ */
/* The story                                                           */
/* ------------------------------------------------------------------ */

function RecapStory() {
  const lang = useDvs((state) => state.settings.uiLang);
  const settings = useDvs((state) => state.settings);
  const archive = useDvs((state) => state.archive);
  const leads = useDvs((state) => state.leads);
  const plans = useDvs((state) => state.plans);
  const proposals = useDvs((state) => state.proposals);
  const campaigns = useDvs((state) => state.campaigns);
  const period = useRecap((state) => state.period);
  const run = useRecap((state) => state.run);
  const setPeriod = useRecap((state) => state.setPeriod);
  const close = useRecap((state) => state.close);
  const reduced = useReducedMotion();
  const rtl = lang === "he";
  const L = (en: string, he: string, vars?: Record<string, string | number>) => tx(lang, en, he, vars);
  const business = settings.businessName.trim() || "Dryer Vent Services";

  const stats = useMemo(() => buildRecap({ archive, leads, plans, proposals, campaigns }, period, lang, todayISO()), [archive, leads, plans, proposals, campaigns, period, lang]);
  const slides = useMemo(() => buildSlides(stats, lang, business), [stats, lang, business]);

  const [rawIndex, setIndex] = useState(0);
  const index = rawIndex < 0 ? slides.length - 1 : Math.min(rawIndex, slides.length - 1);
  const slide = slides[index];
  const [held, setHeld] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [sharing, setSharing] = useState(false);
  const elapsed = useRef(0);
  const fill = useRef<HTMLDivElement | null>(null);
  const pausedRef = useRef(false);
  pausedRef.current = held || userPaused || sharing || reduced;

  useEffect(() => setIndex(0), [run]);
  useEffect(() => {
    elapsed.current = 0;
  }, [index, period]);

  // Restore focus where it was when the story closes.
  const stage = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    stage.current?.focus();
    return () => before?.focus?.();
  }, []);

  const last = slides.length - 1;
  const next = () => setIndex((i) => Math.min(last, (i < 0 ? last : i) + 1));
  const prev = () => {
    elapsed.current = 0;
    setIndex((i) => Math.max(0, (i < 0 ? last : i) - 1));
  };

  // Progress and auto-advance. Bars are painted through a ref so the slide itself doesn't re-render 60 times a second.
  useEffect(() => {
    let raf = 0;
    let lastT = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(100, now - lastT);
      lastT = now;
      if (!pausedRef.current && !document.hidden) elapsed.current += dt;
      const p = Math.min(1, elapsed.current / SLIDE_MS);
      if (fill.current) fill.current.style.transform = `scaleX(${reduced ? 1 : p})`;
      if (p >= 1 && index < last && !pausedRef.current) {
        setIndex(index + 1);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [index, last, reduced]);

  // Keyboard: arrows follow reading direction, space pauses, Escape closes.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
      else if (event.key === "ArrowRight") (rtl ? prev : next)();
      else if (event.key === "ArrowLeft") (rtl ? next : prev)();
      else if (event.key === " " && !(event.target instanceof HTMLButtonElement)) {
        event.preventDefault();
        setUserPaused((p) => !p);
      } else return;
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Taps, holds and swipes.
  const press = useRef<{ x: number; y: number; t: number; timer: number } | null>(null);
  const onPointerDown = (event: React.PointerEvent) => {
    if (event.button !== 0) return;
    const timer = window.setTimeout(() => setHeld(true), 180);
    press.current = { x: event.clientX, y: event.clientY, t: Date.now(), timer };
  };
  const endPress = (event: React.PointerEvent, cancelled = false) => {
    const start = press.current;
    press.current = null;
    setHeld(false);
    if (!start) return;
    window.clearTimeout(start.timer);
    if (cancelled) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (dy > 90 && Math.abs(dy) > Math.abs(dx) * 1.3) return close();
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
      const forward = rtl ? dx > 0 : dx < 0;
      return forward ? next() : prev();
    }
    if (Date.now() - start.t > 320) return; // that was a hold
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const at = (event.clientX - rect.left) / rect.width;
    const back = rtl ? at > 0.7 : at < 0.3;
    if (back) prev();
    else next();
  };

  async function share(spec: SlideSpec) {
    if (sharing) return;
    setSharing(true);
    try {
      const dark = THEME_INK[spec.theme].dark;
      const logo = await loadImage(logoSrc(settings, dark));
      const canvas = await renderStory({ spec, lang, business, period: periodLabel(stats, lang), site: settings.site.replace(/^https?:\/\//, "").replace(/\/$/, ""), logo });
      const blob = await canvasToBlob(canvas);
      const name = `dvs-season-${stats.period}-${spec.kind}.png`;
      const file = new File([blob], name, { type: "image/png" });
      if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: business });
        } catch (error) {
          if (!(error instanceof DOMException && error.name === "AbortError")) {
            downloadBlob(name, blob);
            toast.message(L("Sharing didn't go through, so the picture was saved instead.", "השיתוף לא עבר, אז התמונה נשמרה במקום."));
          }
        }
      } else {
        downloadBlob(name, blob);
        toast.success(L("Saved the picture. Post it wherever you like.", "התמונה נשמרה. אפשר לפרסם איפה שרוצים."));
      }
    } catch {
      toast.error(L("Couldn't build the picture.", "לא הצלחנו ליצור את התמונה."));
    } finally {
      setSharing(false);
    }
  }

  const ink = THEME_INK[slide.theme];
  const paused = held || userPaused;
  const choosePeriod = (p: RecapPeriod) => {
    setPeriod(p);
    setIndex(slide.kind === "outro" ? -1 : 0);
  };
  const stop = (event: React.PointerEvent) => event.stopPropagation();

  return (
    <div className="no-print fixed inset-0 z-[90] flex items-center justify-center bg-black/90 select-none sm:p-4" role="dialog" aria-modal="true" aria-label={L("Your season", "העונה שלך")}>
      <style>{RECAP_CSS}</style>
      <div
        ref={stage}
        tabIndex={-1}
        dir={rtl ? "rtl" : "ltr"}
        className="relative h-full w-full touch-none overflow-hidden outline-none sm:aspect-[9/16] sm:h-[min(100%,920px)] sm:w-auto sm:rounded-[28px] sm:shadow-2xl"
        style={{ color: ink.ink, WebkitTapHighlightColor: "transparent" }}
        onPointerDown={onPointerDown}
        onPointerUp={(event) => endPress(event)}
        onPointerCancel={(event) => endPress(event, true)}
        onContextMenu={(event) => event.preventDefault()}
      >
        <div key={`${slide.kind}-${period}`} className={cn("absolute inset-0", !reduced && "rc-slide")}>
          <SlideBackground theme={slide.theme} kind={slide.kind} />
        </div>

        {/* progress + header */}
        <div className="absolute inset-x-0 top-0 z-20 px-3 pt-[max(10px,env(safe-area-inset-top))]" style={{ background: ink.dark ? "linear-gradient(180deg, rgba(0,0,0,.35), transparent)" : undefined }}>
          <div className="flex gap-1" aria-hidden="true">
            {slides.map((s, i) => (
              <div key={s.kind} className="h-[3px] flex-1 overflow-hidden rounded-full" style={{ background: ink.dark ? "rgba(253,248,240,.3)" : "rgba(27,54,93,.2)" }}>
                <div
                  ref={i === index ? fill : undefined}
                  className="h-full w-full rounded-full"
                  style={{ background: ink.ink, transformOrigin: rtl ? "right" : "left", transform: `scaleX(${i < index ? 1 : i === index && reduced ? 1 : 0})` }}
                />
              </div>
            ))}
          </div>
          <div className="mt-2.5 flex items-center gap-2.5">
            <img src={markSrc(settings)} alt="" className="size-8 rounded-full object-contain p-0.5" style={{ background: ink.dark ? "rgba(253,248,240,.92)" : "#fff" }} draggable={false} />
            <div className="min-w-0 flex-1 leading-tight">
              <div className="truncate text-[13px] font-bold">{L("Your season", "העונה שלך")}</div>
              <div className="truncate text-[11px] font-semibold" style={{ color: ink.soft }}>
                {periodLabel(stats, lang)} · {index + 1}/{slides.length}
              </div>
            </div>
            {!reduced ? (
              <IconButton label={paused ? L("Play", "המשך") : L("Pause", "השהה")} onPointerDown={stop} onClick={() => setUserPaused((p) => !p)}>
                {paused ? <Play className="size-5" /> : <Pause className="size-5" />}
              </IconButton>
            ) : null}
            <IconButton label={L("Close", "סגור")} onPointerDown={stop} onClick={close}>
              <X className="size-6" />
            </IconButton>
          </div>
        </div>

        {/* slide body */}
        <div key={`${index}-${period}-${slide.kind}`} className="absolute inset-0 z-10 flex flex-col px-7 pt-[calc(max(10px,env(safe-area-inset-top))+76px)] pb-[calc(max(16px,env(safe-area-inset-bottom))+76px)]">
          <SlideBody spec={slide} lang={lang} reduced={reduced} logo={logoSrc(settings, ink.dark)} business={business} />
        </div>

        {/* bottom actions */}
        <div className="absolute inset-x-0 bottom-0 z-20 px-5 pb-[max(16px,env(safe-area-inset-bottom))]" onPointerDown={stop} onPointerUp={(event) => event.stopPropagation()}>
          {slide.kind === "intro" || slide.kind === "outro" ? (
            <div className="mb-3 flex justify-center gap-1" role="radiogroup" aria-label={L("Period", "תקופה")}>
              {RECAP_PERIODS.map((p) => (
                <button
                  key={p}
                  type="button"
                  role="radio"
                  aria-checked={p === period}
                  onClick={() => choosePeriod(p)}
                  className="rounded-full px-3 py-1.5 text-[12px] font-bold whitespace-nowrap transition-colors"
                  style={
                    p === period
                      ? { background: ink.ink, color: ink.dark ? "#1B365D" : "#FDF8F0" }
                      : { background: ink.dark ? "rgba(253,248,240,.14)" : "rgba(27,54,93,.08)", color: ink.ink }
                  }
                >
                  {periodChip(p, lang)}
                </button>
              ))}
            </div>
          ) : null}
          <div className="flex items-center gap-2">
            {slide.kind === "outro" ? (
              <>
                <button
                  type="button"
                  onClick={() => void share(slide)}
                  disabled={sharing}
                  className="flex h-13 flex-1 items-center justify-center gap-2 rounded-full text-base font-extrabold text-white shadow-lg disabled:opacity-60"
                  style={{ background: "#C2570B" }}
                >
                  <Share2 className="size-5" />
                  {sharing ? L("Making the picture…", "מכין את התמונה…") : L("Share my season", "שתף את העונה")}
                </button>
                <button
                  type="button"
                  onClick={() => setIndex(0)}
                  className="grid size-13 place-items-center rounded-full border-2"
                  style={{ borderColor: ink.ink }}
                  aria-label={L("Watch again", "צפה שוב")}
                  title={L("Watch again", "צפה שוב")}
                >
                  <RotateCcw className="size-5" />
                </button>
              </>
            ) : slide.kind === "intro" ? (
              <button type="button" onClick={next} className="mx-auto flex items-center gap-1 rounded-full px-4 py-2 text-sm font-bold" style={{ color: ink.soft }}>
                {L("Tap to start", "הקישו כדי להתחיל")}
                {rtl ? <ChevronLeft className="size-4" /> : <ChevronRight className="size-4" />}
              </button>
            ) : (
              <div className="flex w-full items-center justify-between">
                <span className="text-xs font-semibold" style={{ color: ink.soft }}>
                  {reduced ? L("Tap to continue", "הקישו להמשך") : held ? L("Paused", "מושהה") : L("Hold to pause", "החזיקו להשהיה")}
                </span>
                <button
                  type="button"
                  onClick={() => void share(slide)}
                  disabled={sharing}
                  className="flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-extrabold backdrop-blur disabled:opacity-60"
                  style={{ background: ink.dark ? "rgba(253,248,240,.16)" : "rgba(27,54,93,.1)" }}
                >
                  {sharing ? <Download className="size-4 animate-pulse" /> : <Share2 className="size-4" />}
                  {L("Share", "שתף")}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function IconButton({ label, children, onClick, onPointerDown }: { label: string; children: ReactNode; onClick: () => void; onPointerDown: (e: React.PointerEvent) => void }) {
  return (
    <button type="button" aria-label={label} title={label} onPointerDown={onPointerDown} onPointerUp={(e) => e.stopPropagation()} onClick={onClick} className="grid size-10 place-items-center rounded-full hover:bg-white/10">
      {children}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Slide content                                                       */
/* ------------------------------------------------------------------ */

const delay = (s: number): CSSProperties => ({ animationDelay: `${s}s` });

function Kicker({ text, color, rtl }: { text: string; color: string; rtl: boolean }) {
  return (
    <div className={cn("rc-in mb-3 text-[13px] font-extrabold", !rtl && "tracking-[.22em] uppercase")} style={{ ...delay(0.05), color }}>
      {text}
    </div>
  );
}

function BigNumber({ spec, lang, reduced }: { spec: SlideSpec; lang: UiLang; reduced: boolean }) {
  const value = useCountUp(spec.big ?? 0, reduced);
  const text = spec.bigPrefix === "$" ? usd(value).slice(1) : nf(Math.round(value), lang);
  const final = spec.bigPrefix === "$" ? usd(spec.big ?? 0).slice(1) : nf(spec.big ?? 0, lang);
  // Size from the final width so the number doesn't jump while it counts.
  const chars = final.length + (spec.bigPrefix?.length ?? 0) + (spec.bigSuffix ? spec.bigSuffix.length * 0.45 : 0);
  const size = Math.min(132, Math.max(58, 560 / Math.max(3, chars)));
  return (
    <div className="rc-in" style={delay(0.15)}>
      <span dir="ltr" className="inline-block font-black tabular-nums" style={{ fontSize: size, lineHeight: 0.9, letterSpacing: "-0.025em" }} aria-label={`${spec.bigPrefix ?? ""}${final}${spec.bigSuffix ?? ""}`}>
        {spec.bigPrefix ? <span style={{ fontSize: "0.62em", verticalAlign: "0.38em", marginInlineEnd: "0.03em" }}>{spec.bigPrefix}</span> : null}
        {text}
        {spec.bigSuffix ? <span style={{ fontSize: "0.34em", letterSpacing: 0, marginInlineStart: "0.08em" }}>{spec.bigSuffix.trim()}</span> : null}
      </span>
    </div>
  );
}

function SlideBody({ spec, lang, reduced, logo, business }: { spec: SlideSpec; lang: UiLang; reduced: boolean; logo: string; business: string }) {
  const ink = THEME_INK[spec.theme];
  const rtl = lang === "he";

  if (spec.kind === "intro") {
    return (
      <div className="flex flex-1 flex-col justify-center">
        <img src={logo} alt={business} className="rc-pop mb-10 w-[62%] max-w-[260px] object-contain drop-shadow-xl" style={delay(0.1)} draggable={false} />
        <Kicker text={spec.kicker} color={ink.accent} rtl={rtl} />
        <h2 className="rc-in text-[44px] leading-[1.02] font-black text-balance" style={{ ...delay(0.25), letterSpacing: rtl ? 0 : "-0.02em" }}>
          {spec.title}
        </h2>
        {spec.lines.map((line, i) => (
          <p key={line} className="rc-in mt-5 text-lg font-semibold" style={{ ...delay(0.6 + i * 0.15), color: ink.soft }}>
            {line}
          </p>
        ))}
      </div>
    );
  }

  if (spec.kind === "outro") {
    return (
      <div className="flex flex-1 flex-col justify-center">
        <div className="rc-pop relative overflow-hidden rounded-[28px] bg-white p-5 shadow-[0_30px_60px_-30px_rgba(27,54,93,.55)]" style={{ ...delay(0.05), color: "#1B365D" }}>
          <div className="absolute inset-x-0 top-0 h-1.5" style={{ background: "#C2570B" }} />
          <div className="flex items-center justify-between gap-3">
            <img src={logo} alt={business} className="h-11 w-auto object-contain" draggable={false} />
            <span className="rounded-full px-2.5 py-1 text-[11px] font-extrabold" style={{ background: "rgba(194,87,11,.12)", color: "#C2570B" }}>
              {spec.kicker}
            </span>
          </div>
          <h2 className="rc-in mt-4 mb-4 text-[34px] leading-none font-black" style={{ ...delay(0.2), letterSpacing: rtl ? 0 : "-0.02em" }}>
            {spec.title}
          </h2>
          <div className="grid grid-cols-2 gap-2">
            {(spec.facts ?? []).map((fact, i) => (
              <div
                key={fact.label}
                className="rc-pop rounded-2xl px-3.5 py-3"
                style={{ ...delay(0.3 + i * 0.09), background: i === 0 ? "#1B365D" : "rgba(27,54,93,.06)", color: i === 0 ? "#FDF8F0" : "#1B365D" }}
              >
                <div dir="ltr" className={cn("truncate text-[26px] leading-none font-black tabular-nums", rtl && "text-right")}>
                  {fact.value}
                </div>
                <div className="mt-1 truncate text-[11.5px] font-bold" style={{ opacity: 0.7 }}>
                  {fact.label}
                </div>
              </div>
            ))}
          </div>
          {spec.lines.map((line, i) => (
            <p key={line} className="rc-in mt-4 text-[15px] leading-snug font-semibold" style={{ ...delay(0.9 + i * 0.1), color: "rgba(27,54,93,.72)" }}>
              {line}
            </p>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className={cn("flex flex-1 flex-col", spec.kind === "duct" ? "justify-start pt-6" : "justify-center")}>
      <Kicker text={spec.kicker} color={ink.accent} rtl={rtl} />
      {spec.title ? (
        <h2 className="rc-in mb-5 text-[38px] leading-[1.05] font-black text-balance" style={{ ...delay(0.12), letterSpacing: rtl ? 0 : "-0.02em" }}>
          {spec.title}
        </h2>
      ) : null}
      {spec.big !== undefined ? <BigNumber spec={spec} lang={lang} reduced={reduced} /> : null}
      {spec.label ? (
        <p className="rc-in mt-3 text-xl leading-snug font-bold text-balance" style={delay(0.35)}>
          {spec.label}
        </p>
      ) : null}

      {spec.callout ? <Callout spec={spec} lang={lang} reduced={reduced} /> : null}

      {spec.bars?.length ? <Bars spec={spec} rtl={rtl} /> : null}

      {spec.facts?.length && spec.kind !== "duct" ? (
        <div className="mt-6 space-y-0">
          {spec.facts.map((fact, i) => (
            <div key={fact.label} className="rc-in border-b py-3 last:border-b-0" style={{ ...delay(0.45 + i * 0.12), borderColor: ink.dark ? "rgba(253,248,240,.16)" : "rgba(27,54,93,.14)" }}>
              <div className={cn("text-[11px] font-extrabold", !rtl && "tracking-[.16em] uppercase")} style={{ color: ink.soft }}>
                {fact.label}
              </div>
              <div className="mt-0.5 text-[22px] leading-tight font-extrabold">{fact.value}</div>
            </div>
          ))}
        </div>
      ) : null}

      {spec.badges?.length ? (
        <div className="mt-6 flex flex-col gap-2">
          {spec.badges.map((badge, i) => (
            <div key={badge.name} className="rc-pop flex items-center gap-3 rounded-2xl px-3.5 py-2.5" style={{ ...delay(0.45 + i * 0.12), background: "rgba(253,248,240,.1)", border: "1px solid rgba(255,193,112,.35)" }}>
              <span className="grid size-9 shrink-0 place-items-center rounded-full" style={{ background: "linear-gradient(135deg, #FFC170, #C2570B)" }}>
                <Star className="size-4.5 fill-[#1B365D] text-[#1B365D]" />
              </span>
              <div className="min-w-0">
                <div className="truncate text-[17px] leading-tight font-extrabold">{badge.name}</div>
                <div className="truncate text-xs font-semibold" style={{ color: ink.soft }}>
                  {badge.hint}
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {spec.nextBadge ? (
        <div className="rc-in mt-3 rounded-2xl border border-dashed px-3.5 py-3" style={{ ...delay(0.5 + (spec.badges?.length ?? 0) * 0.12), borderColor: "rgba(253,248,240,.35)" }}>
          <div className="flex items-baseline justify-between gap-3">
            <div className="min-w-0">
              <div className={cn("text-[10.5px] font-extrabold", !rtl && "tracking-[.16em] uppercase")} style={{ color: ink.accent }}>
                {tx(lang, "Next up", "הבא בתור")}
              </div>
              <div className="truncate text-[15px] font-extrabold">{spec.nextBadge.name}</div>
            </div>
            <span dir="ltr" className="shrink-0 text-sm font-black tabular-nums" style={{ color: ink.soft }}>
              {spec.nextBadge.current} / {spec.nextBadge.goal}
            </span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full" style={{ background: "rgba(253,248,240,.14)" }}>
            <div className="rc-grow-x h-full rounded-full" style={{ width: `${spec.nextBadge.progress * 100}%`, background: ink.accent, ["--origin" as string]: rtl ? "right" : "left", animationDelay: "1s" }} />
          </div>
        </div>
      ) : null}

      {spec.lines.length ? (
        <div className="mt-5 space-y-2.5">
          {spec.lines.map((line, i) => (
            <p key={line} className="rc-in text-[17px] leading-snug font-semibold" style={{ ...delay(0.6 + i * 0.18), color: spec.kind === "duct" ? ink.ink : ink.soft }}>
              {spec.kind === "duct" && i === 0 ? <span className="text-[22px] font-black">{line}</span> : line}
            </p>
          ))}
        </div>
      ) : null}

      {spec.kind === "duct" && spec.facts ? (
        <div className="rc-in mt-4 flex gap-5 text-[12px] font-bold" style={{ ...delay(1), color: ink.soft }}>
          {spec.facts.map((fact) => (
            <div key={fact.label}>
              <div>{fact.label}</div>
              <div className="text-base font-black" style={{ color: ink.ink }}>
                {fact.value}
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function Callout({ spec, lang, reduced }: { spec: SlideSpec; lang: UiLang; reduced: boolean }) {
  const c = spec.callout!;
  const ink = THEME_INK[spec.theme];
  const rtl = lang === "he";
  const before = useCountUp(c.before ?? 0, reduced, 900, 900);
  const after = useCountUp(c.after ?? 0, reduced, 1100, 1200);
  const max = Math.max(c.after ?? 0, c.before ?? 0, 1);
  return (
    <div className="rc-in mt-6 rounded-3xl p-4 backdrop-blur-sm" style={{ ...delay(0.6), background: ink.dark ? "rgba(253,248,240,.09)" : "rgba(27,54,93,.06)", border: `1px solid ${ink.dark ? "rgba(253,248,240,.16)" : "rgba(27,54,93,.12)"}` }}>
      <div className={cn("flex items-center gap-1.5 text-[11px] font-extrabold", !rtl && "tracking-[.16em] uppercase")} style={{ color: ink.accent }}>
        <Sparkles className="size-3.5" />
        {c.title}
      </div>
      {c.before !== undefined && c.after !== undefined ? (
        <>
          <div dir="ltr" className={cn("mt-1 flex items-baseline gap-2 font-black tabular-nums", rtl && "justify-end")}>
            <span className="text-[34px] leading-none opacity-70">{nf(Math.round(before), lang)}</span>
            <span className="text-2xl" style={{ color: ink.accent }}>
              →
            </span>
            <span className="text-[44px] leading-none">{nf(Math.round(after), lang)}</span>
            <span className="text-sm font-bold opacity-70">{c.unit}</span>
          </div>
          <div className="mt-3 space-y-1.5">
            {[
              { v: c.before, color: ink.dark ? "rgba(253,248,240,.35)" : "rgba(27,54,93,.3)" },
              { v: c.after, color: ink.accent },
            ].map((row, i) => (
              <div key={i} className="h-2 overflow-hidden rounded-full" style={{ background: ink.dark ? "rgba(253,248,240,.1)" : "rgba(27,54,93,.08)" }}>
                <div className="rc-grow-x h-full rounded-full" style={{ width: `${(row.v / max) * 100}%`, background: row.color, ["--origin" as string]: rtl ? "right" : "left", animationDelay: `${0.9 + i * 0.25}s` }} />
              </div>
            ))}
          </div>
        </>
      ) : null}
      <div className="mt-2 text-[15px] leading-snug font-semibold" style={{ color: ink.soft }}>
        {c.body}
      </div>
    </div>
  );
}

function Bars({ spec, rtl }: { spec: SlideSpec; rtl: boolean }) {
  const ink = THEME_INK[spec.theme];
  const bars = spec.bars ?? [];
  const max = Math.max(1, ...bars.map((bar) => bar.value));
  return (
    <div className="mt-6 space-y-3">
      {spec.barsTitle ? (
        <div className={cn("rc-in text-[11px] font-extrabold", !rtl && "tracking-[.16em] uppercase")} style={{ ...delay(0.45), color: ink.soft }}>
          {spec.barsTitle}
        </div>
      ) : null}
      {bars.map((bar, i) => (
        <div key={bar.label} className="rc-in" style={delay(0.5 + i * 0.12)}>
          <div className="flex items-baseline justify-between gap-3 text-[15px] font-bold">
            <span className="truncate">{bar.label}</span>
            <span dir="ltr" className="font-black tabular-nums">
              {bar.display}
            </span>
          </div>
          <div className="mt-1 h-2.5 overflow-hidden rounded-full" style={{ background: ink.dark ? "rgba(253,248,240,.13)" : "rgba(27,54,93,.1)" }}>
            <div
              className="rc-grow-x h-full rounded-full"
              style={{ width: `${(bar.value / max) * 100}%`, background: i === 0 ? ink.accent : ink.dark ? "rgba(253,248,240,.75)" : "#1B365D", ["--origin" as string]: rtl ? "right" : "left", animationDelay: `${0.7 + i * 0.12}s` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Entry point on Insights                                             */
/* ------------------------------------------------------------------ */

/** The "Your season" banner at the top of Insights. Hidden until there's at least one finished job. */
export function RecapBanner() {
  const lang = useDvs((state) => state.settings.uiLang);
  const hasJobs = useDvs((state) => state.archive.some((entry) => entry.job.payStatus !== "estimate"));
  if (!hasJobs) return null;
  const L = (en: string, he: string, vars?: Record<string, string | number>) => tx(lang, en, he, vars);
  const year = todayISO().slice(0, 4);
  const rtl = lang === "he";
  return (
    <div className="relative overflow-hidden rounded-2xl text-[#FDF8F0] shadow-md" style={{ background: "linear-gradient(120deg, #1B365D 0%, #23497A 55%, #C2570B 140%)" }}>
      <style>{RECAP_CSS}</style>
      <div className="rc-motion pointer-events-none absolute inset-0" aria-hidden="true">
        <div className="absolute -top-16 size-48 rounded-full blur-2xl" style={{ insetInlineEnd: -40, background: "rgba(194,87,11,.55)", animation: "rc-drift 7s ease-in-out infinite" }} />
        <div className="absolute top-1/2 size-56 -translate-y-1/2 rounded-full border-2 border-[#FDF8F0]/25" style={{ insetInlineEnd: -70, animation: "rc-ring 5s ease-out infinite" }} />
        <div className="absolute top-1/2 size-56 -translate-y-1/2 rounded-full border-2 border-[#FDF8F0]/25" style={{ insetInlineEnd: -70, animation: "rc-ring 5s 2.5s ease-out infinite" }} />
      </div>
      <button type="button" onClick={() => openRecap("year")} className="relative flex w-full items-center gap-3 p-4 text-start">
        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-[#C2570B] shadow-lg">
          <Sparkles className="size-6" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] font-extrabold tracking-[.18em] text-[#F7B27A] uppercase">{L("Your season · {y}", "העונה שלך · {y}", { y: year })}</span>
          <span className="block text-lg leading-tight font-black">{L("See your year in one story", "השנה שלך בסיפור אחד")}</span>
          <span className="block text-[13px] font-semibold text-[#FDF8F0]/75">{L("Jobs, airflow, hazards, money. Tap to play.", "עבודות, זרימה, סכנות, כסף. הקישו לצפייה.")}</span>
        </span>
        {rtl ? <ChevronLeft className="size-6 shrink-0 opacity-80" /> : <ChevronRight className="size-6 shrink-0 opacity-80" />}
      </button>
      <div className="relative flex gap-1.5 px-4 pb-3.5">
        <button type="button" onClick={() => openRecap("month")} className="rounded-full bg-[#FDF8F0]/15 px-3 py-1 text-xs font-bold hover:bg-[#FDF8F0]/25">
          {L("This month", "החודש")}
        </button>
        <button type="button" onClick={() => openRecap("quarter")} className="rounded-full bg-[#FDF8F0]/15 px-3 py-1 text-xs font-bold hover:bg-[#FDF8F0]/25">
          {L("This quarter", "הרבעון")}
        </button>
        <button type="button" onClick={() => openRecap("all")} className="rounded-full bg-[#FDF8F0]/15 px-3 py-1 text-xs font-bold hover:bg-[#FDF8F0]/25">
          {L("All time", "הכול")}
        </button>
      </div>
    </div>
  );
}
