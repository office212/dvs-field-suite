import { Clapperboard, Download, LoaderCircle, Pause, Play, RotateCcw, Share2, Square, Video } from "lucide-react";
import qrcode from "qrcode-generator";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { loadImage as loadBrandImage, logoSrc } from "@/lib/dvs/brand";
import { formatISODate } from "@/lib/dvs/calc";
import { downloadBlob, ensureFonts, loadImage, rasterToCanvas } from "@/lib/dvs/canvas";
import { ACTIONS, HAZARDS } from "@/lib/dvs/content";
import {
  availableScenes,
  buildTimeline,
  drawReel,
  REEL_H,
  REEL_W,
  reelFontSpecs,
  SCENE_IDS,
  type ReelImage,
  type ReelInput,
  type ReelLang,
  type ReelSpeed,
  type SceneId,
} from "@/lib/dvs/reel";
import { jobMetrics } from "@/lib/dvs/report";
import { useDvs } from "@/lib/dvs/store";
import { useTx } from "@/lib/dvs/tx";
import { Btn, Chip, Segment, Sheet } from "../../ui";
import { ShareCardSheet } from "../ShareCard";
import { canRecord, extensionFor, recordReel } from "./record";
import { openReel, useReel } from "./state";

export { openReel } from "./state";

const PREVIEW_W = 540;
const PREVIEW_H = 960;
const ALL_ON: Record<SceneId, boolean> = { intro: true, before: true, after: true, gauge: true, work: true, outro: true };

type Assets = { before: ReelImage | null; after: ReelImage | null; logo: ReelImage | null; failed: boolean };

async function photo(src: string | undefined): Promise<{ img: ReelImage | null; failed: boolean }> {
  if (!src) return { img: null, failed: false };
  try {
    // Pre-scale so every frame draws a modest bitmap, not a 12 MP original.
    return { img: rasterToCanvas(await loadImage(src), 2000), failed: false };
  } catch {
    return { img: null, failed: true };
  }
}

function qrCanvas(text: string): HTMLCanvasElement | null {
  try {
    const qr = qrcode(0, "M");
    qr.addData(text, "Byte");
    qr.make();
    const n = qr.getModuleCount();
    const cell = 8;
    const quiet = 2;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = (n + quiet * 2) * cell;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#0b1320";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) ctx.fillRect((c + quiet) * cell, (r + quiet) * cell, cell, cell);
    return canvas;
  } catch {
    return null;
  }
}

function localeFor(lang: ReelLang) {
  return lang === "he" ? "he-IL" : lang === "es" ? "es-US" : "en-US";
}

function fmtTime(t: number) {
  return `${t.toFixed(1)} s`;
}

/** Before/after social video: options, live preview with scrubber, record, then share. */
export function ReelSheet() {
  const L = useTx();
  const open = useReel((state) => state.open);
  const setOpen = useReel((state) => state.setOpen);
  const job = useDvs((state) => state.job);
  const settings = useDvs((state) => state.settings);
  const reportLang = useDvs((state) => state.reportLang);

  const [lang, setLang] = useState<ReelLang>(reportLang);
  const [speed, setSpeed] = useState<ReelSpeed>("normal");
  const [scenes, setScenes] = useState<Record<SceneId, boolean>>(ALL_ON);
  const [withQr, setWithQr] = useState(true);
  const [assets, setAssets] = useState<Assets | null>(null);
  const [fontsTick, setFontsTick] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [shownT, setShownT] = useState(0);
  const [progress, setProgress] = useState<number | null>(null);
  const [result, setResult] = useState<{ blob: Blob; url: string; mime: string } | null>(null);
  const [cardOpen, setCardOpen] = useState(false);
  const previewRef = useRef<HTMLCanvasElement | null>(null);
  const tRef = useRef(0);
  const playingRef = useRef(true);
  const abortRef = useRef<AbortController | null>(null);
  const supported = useMemo(() => canRecord(), []);

  const firstBefore = job.photoBefore[0];
  const firstAfter = job.photoAfter[0];
  const reviewLink = settings.reviewLink?.trim() ?? "";
  const recording = progress !== null;

  // Fresh defaults each time the sheet opens.
  useEffect(() => {
    if (!open) return;
    setLang(reportLang);
    setSpeed("normal");
    setScenes(ALL_ON);
    setWithQr(true);
    tRef.current = 0;
    playingRef.current = true;
    setPlaying(true);
  }, [open]);

  // Photos and logo.
  useEffect(() => {
    if (!open) return;
    let live = true;
    setAssets(null);
    (async () => {
      const [before, after, logo] = await Promise.all([photo(firstBefore), photo(firstAfter), loadBrandImage(logoSrc(settings, true))]);
      if (!live) return;
      setAssets({ before: before.img, after: after.img, logo, failed: before.failed || after.failed });
      if (before.failed || after.failed) toast.error(L("A photo could not be read; that scene uses a text panel instead.", "לא ניתן לקרוא תמונה; בסצנה הזו יופיע טקסט במקום."));
    })();
    return () => {
      live = false;
    };
  }, [open, firstBefore, firstAfter, settings.logo]);

  // Fonts for the chosen language (Hebrew needs its own face).
  useEffect(() => {
    if (!open) return;
    let live = true;
    void ensureFonts(reelFontSpecs(lang)).then(() => live && setFontsTick((n) => n + 1));
    return () => {
      live = false;
    };
  }, [open, lang]);

  const qr = useMemo(() => (open && reviewLink ? qrCanvas(reviewLink) : null), [open, reviewLink]);

  const m = jobMetrics(job);
  const hazardKey = job.hazards.join(",");
  const actionKey = job.actions.join(",");
  const input = useMemo<ReelInput | null>(() => {
    if (!assets) return null;
    const hazards = job.hazards.map((id) => HAZARDS.find((h) => h.id === id)?.name[lang]).filter((s): s is string => !!s);
    const actions = job.actions.map((id) => ACTIONS.find((a) => a.id === id)?.name[lang]).filter((s): s is string => !!s);
    return {
      lang,
      business: settings.businessName,
      phone: settings.phone,
      site: settings.site,
      date: job.serviceDate ? formatISODate(job.serviceDate, localeFor(lang)) : "",
      logo: assets.logo,
      before: assets.before,
      after: assets.after,
      beforeCfm: m.beforeCfm,
      afterCfm: m.afterCfm,
      pct: m.pct,
      feet: Number(job.ductFeet) || 0,
      hazards,
      actions,
      qr: withQr ? qr : null,
    };
  }, [assets, lang, settings.businessName, settings.phone, settings.site, job.serviceDate, m.beforeCfm, m.afterCfm, m.pct, job.ductFeet, hazardKey, actionKey, withQr, qr]);

  const available = useMemo(() => (input ? availableScenes(input) : null), [input]);
  const timeline = useMemo(() => (input ? buildTimeline(input, { scenes, speed }) : null), [input, scenes, speed]);
  const duration = timeline?.duration ?? 0;

  // Any change to what the video shows makes an old recording stale.
  useEffect(() => {
    setResult((old) => {
      if (old) URL.revokeObjectURL(old.url);
      return null;
    });
  }, [lang, speed, scenes, withQr, open]);

  // Live preview loop.
  useEffect(() => {
    if (!open || !input || !timeline || recording || result) return;
    const canvas = previewRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    let raf = 0;
    let last = performance.now();
    let lastShown = -1;
    const frame = (now: number) => {
      if (playingRef.current) {
        tRef.current += (now - last) / 1000;
        // Hold the last frame a moment, then loop.
        if (tRef.current > timeline.duration + 1.2) tRef.current = 0;
      }
      last = now;
      ctx.setTransform(canvas.width / REEL_W, 0, 0, canvas.height / REEL_H, 0, 0);
      drawReel(ctx, input, timeline, tRef.current);
      const shown = Math.min(tRef.current, timeline.duration);
      if (Math.abs(shown - lastShown) >= 0.08 || (!playingRef.current && shown !== lastShown)) {
        lastShown = shown;
        setShownT(shown);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [open, input, timeline, recording, result, fontsTick]);

  // Stop a recording and free the video when the sheet closes.
  useEffect(() => {
    if (open) return;
    abortRef.current?.abort();
    setProgress(null);
    setCardOpen(false);
  }, [open]);

  function togglePlay() {
    if (!playingRef.current && tRef.current >= duration) tRef.current = 0;
    playingRef.current = !playingRef.current;
    setPlaying(playingRef.current);
  }

  function scrub(value: number) {
    tRef.current = value;
    playingRef.current = false;
    setPlaying(false);
    setShownT(value);
  }

  async function record() {
    if (!input || !timeline || recording) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setProgress(0);
    playingRef.current = false;
    setPlaying(false);
    let lock: { release: () => Promise<void> } | null = null;
    try {
      const wl = (navigator as Navigator & { wakeLock?: { request: (type: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock;
      lock = wl ? await wl.request("screen").catch(() => null) : null;
      await ensureFonts(reelFontSpecs(lang));
      let lastP = -1;
      const out = await recordReel(
        (ctx, t) => {
          drawReel(ctx, input, timeline, t);
          // Mirror the frame being recorded into the preview so the tech sees progress.
          const preview = previewRef.current;
          const pctx = preview?.getContext("2d");
          if (preview && pctx) {
            pctx.setTransform(1, 0, 0, 1, 0, 0);
            pctx.drawImage(ctx.canvas, 0, 0, preview.width, preview.height);
          }
        },
        timeline.duration,
        (p) => {
          if (p - lastP >= 0.01 || p >= 1) {
            lastP = p;
            setProgress(p);
          }
        },
        controller.signal,
      );
      if (!out) return;
      setResult((old) => {
        if (old) URL.revokeObjectURL(old.url);
        return { blob: out.blob, url: URL.createObjectURL(out.blob), mime: out.mime };
      });
    } catch {
      toast.error(L("Recording failed on this device. Try the share card instead.", "ההקלטה נכשלה במכשיר הזה. נסו את כרטיס השיתוף במקום."));
    } finally {
      void lock?.release().catch(() => undefined);
      if (abortRef.current === controller) abortRef.current = null;
      setProgress(null);
    }
  }

  function again() {
    setResult((old) => {
      if (old) URL.revokeObjectURL(old.url);
      return null;
    });
    tRef.current = 0;
    playingRef.current = true;
    setPlaying(true);
  }

  const fileName = `dvs-${job.serviceDate || "job"}-video.${result ? extensionFor(result.mime) : "mp4"}`;

  async function share() {
    if (!result) return;
    const file = new File([result.blob], fileName, { type: result.blob.type || "video/mp4" });
    if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: settings.businessName || "Dryer Vent Services" });
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        toast.error(L("Sharing failed. Try Download instead.", "השיתוף נכשל. נסו להוריד במקום."));
      }
      return;
    }
    downloadBlob(fileName, result.blob);
    toast.message(L("This browser can't share videos, so it was downloaded.", "הדפדפן לא תומך בשיתוף סרטונים, לכן הסרטון הורד."));
  }

  const sceneLabels: Record<SceneId, string> = {
    intro: L("Logo intro", "פתיחה עם לוגו"),
    before: L("Before", "לפני"),
    after: L("After", "אחרי"),
    gauge: L("Airflow gauge", "מד זרימה"),
    work: L("Work done", "מה עשינו"),
    outro: L("Call to action", "קריאה לפעולה"),
  };
  const notes: string[] = [];
  if (assets && available && !assets.before && !assets.after && (available.before || available.after))
    notes.push(L("No photos on this visit, so before and after use text panels.", "אין תמונות בביקור הזה, לכן לפני ואחרי יוצגו כטקסט."));
  if (available && !available.gauge) notes.push(L("No airflow reading after cleaning, so the gauge is skipped.", "אין מדידת זרימה אחרי הניקוי, לכן המד מדולג."));
  if (available && !available.work) notes.push(L("No work items or duct length yet, so the work scene is skipped.", "אין עדיין פעולות או אורך צינור, לכן סצנת העבודה מדולגת."));

  const footer = result ? (
    <div className="grid grid-cols-3 gap-2">
      <Btn tone="accent" size="lg" onClick={() => void share()}>
        <Share2 className="size-4" />
        {L("Share", "שתף")}
      </Btn>
      <Btn size="lg" onClick={() => downloadBlob(fileName, result.blob)}>
        <Download className="size-4" />
        {L("Download", "הורד")}
      </Btn>
      <Btn size="lg" onClick={again}>
        <RotateCcw className="size-4" />
        {L("Edit", "עריכה")}
      </Btn>
    </div>
  ) : recording ? (
    <div className="flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <div className="mb-1 flex justify-between text-xs font-semibold text-muted">
          <span>{L("Recording, keep this screen open", "מקליט, השאירו את המסך פתוח")}</span>
          <span dir="ltr">{Math.round((progress ?? 0) * 100)}%</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-surface-3">
          <div className="h-full rounded-full bg-accent transition-[width] duration-150" style={{ width: `${(progress ?? 0) * 100}%` }} />
        </div>
      </div>
      <Btn size="lg" onClick={() => abortRef.current?.abort()}>
        <Square className="size-4" />
        {L("Cancel", "ביטול")}
      </Btn>
    </div>
  ) : supported ? (
    <Btn tone="accent" size="lg" className="w-full" disabled={!input} onClick={() => void record()}>
      <Video className="size-4" />
      {L("Record video ({s} s)", "הקלט סרטון ({s} ש׳)", { s: Math.round(duration) })}
    </Btn>
  ) : (
    <Btn tone="accent" size="lg" className="w-full" onClick={() => setCardOpen(true)}>
      {L("Use the share card instead", "השתמשו בכרטיס השיתוף במקום")}
    </Btn>
  );

  // Portaled to <body>: an animated ancestor with a transform would otherwise
  // trap the fixed-position sheet inside the page instead of the viewport.
  return createPortal(
    <>
      <Sheet open={open} onClose={() => setOpen(false)} title={L("Before/after video", "סרטון לפני/אחרי")} wide footer={footer}>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div>
            <div className="relative mx-auto aspect-[9/16] w-full max-w-[17rem] overflow-hidden rounded-xl border border-line bg-[#0a1830]">
              {result ? (
                <video src={result.url} controls playsInline autoPlay muted loop className="h-full w-full object-contain" />
              ) : (
                <canvas
                  ref={previewRef}
                  width={PREVIEW_W}
                  height={PREVIEW_H}
                  className="h-full w-full cursor-pointer"
                  onClick={recording ? undefined : togglePlay}
                  aria-label={L("Video preview", "תצוגה מקדימה של הסרטון")}
                />
              )}
              {!input ? (
                <div className="absolute inset-0 grid place-items-center">
                  <LoaderCircle className="size-7 animate-spin text-white/70" />
                </div>
              ) : null}
            </div>
            {!result ? (
              <div className="mx-auto mt-2 flex max-w-[17rem] items-center gap-2" dir="ltr">
                <button
                  type="button"
                  className="grid size-10 shrink-0 place-items-center rounded-lg border border-line bg-surface-2 disabled:opacity-40"
                  onClick={togglePlay}
                  disabled={!input || recording}
                  aria-label={playing ? L("Pause", "השהה") : L("Play", "נגן")}
                >
                  {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={duration || 1}
                  step={1 / 30}
                  value={Math.min(shownT, duration || 1)}
                  disabled={!input || recording}
                  onChange={(event) => scrub(Number(event.target.value))}
                  className="min-w-0 flex-1 accent-[var(--color-accent)]"
                  aria-label={L("Scrub through the video", "גלילה בסרטון")}
                />
                <span className="w-16 shrink-0 text-end font-mono text-xs text-muted">{fmtTime(Math.min(shownT, duration))}</span>
              </div>
            ) : (
              <p className="mt-2 text-center text-xs text-faint">
                {L("{size} MB, {fmt}, 1080 × 1920", "{size} MB, {fmt}, 1080 × 1920", {
                  size: (result.blob.size / 1_048_576).toFixed(1),
                  fmt: extensionFor(result.mime).toUpperCase(),
                })}
              </p>
            )}
          </div>

          <div className={cn("space-y-4", (recording || result) && "pointer-events-none opacity-50")}>
            {!supported ? (
              <div className="rounded-xl border border-line bg-surface-2 p-3 text-sm">
                <p className="font-semibold">{L("This browser can't record video.", "הדפדפן הזה לא יכול להקליט וידאו.")}</p>
                <p className="mt-1 text-muted">
                  {L(
                    "You can still watch the preview here. To post something now, share the picture card instead, or open the app in Chrome or Safari.",
                    "אפשר עדיין לצפות בתצוגה המקדימה. כדי לפרסם עכשיו, שתפו את כרטיס התמונה, או פתחו את האפליקציה ב-Chrome או Safari.",
                  )}
                </p>
              </div>
            ) : null}
            <div>
              <p className="mb-1.5 text-xs font-bold text-muted">{L("Video language", "שפת הסרטון")}</p>
              <Segment
                value={lang}
                onChange={setLang}
                options={[
                  { id: "en" as const, label: "English" },
                  { id: "es" as const, label: "Español" },
                  { id: "he" as const, label: "עברית" },
                ]}
              />
            </div>
            <div>
              <p className="mb-1.5 text-xs font-bold text-muted">{L("Pace", "קצב")}</p>
              <Segment
                value={speed}
                onChange={setSpeed}
                options={[
                  { id: "relaxed" as const, label: L("Relaxed", "רגוע") },
                  { id: "normal" as const, label: L("Normal", "רגיל") },
                  { id: "quick" as const, label: L("Quick", "מהיר") },
                ]}
              />
            </div>
            <div>
              <p className="mb-1.5 text-xs font-bold text-muted">{L("Scenes", "סצנות")}</p>
              <div className="flex flex-wrap gap-1.5">
                {SCENE_IDS.filter((id) => !available || available[id]).map((id) => (
                  <Chip key={id} tone="accent" on={scenes[id]} onClick={() => setScenes((s) => ({ ...s, [id]: !s[id] }))}>
                    {sceneLabels[id]}
                  </Chip>
                ))}
                {reviewLink ? (
                  <Chip tone="accent" on={withQr} onClick={() => setWithQr((v) => !v)}>
                    {L("Review QR", "QR לביקורת")}
                  </Chip>
                ) : null}
              </div>
              {notes.length ? (
                <ul className="mt-2 space-y-1 text-xs text-faint">
                  {notes.map((note) => (
                    <li key={note}>{note}</li>
                  ))}
                </ul>
              ) : null}
            </div>
            <p className="text-xs text-faint">
              {L(
                "Made on this phone, nothing is uploaded. Vertical 1080 × 1920 for Reels, TikTok, Shorts and WhatsApp status.",
                "נוצר בטלפון הזה, שום דבר לא עולה לשרת. אנכי 1080 × 1920 לרילס, טיקטוק, שורטס וסטטוס בוואטסאפ.",
              )}
            </p>
          </div>
        </div>
      </Sheet>
      <ShareCardSheet open={cardOpen} onClose={() => setCardOpen(false)} />
    </>,
    document.body,
  );
}

/** "Make a video" button for the visit's send step; mounts the sheet with it. */
export function ReelButton({ className, block }: { className?: string; block?: boolean }) {
  const L = useTx();
  return (
    <>
      <button
        type="button"
        onClick={openReel}
        className={cn(
          "flex h-12 items-center justify-center gap-2 rounded-xl border border-line bg-surface-2 px-4 text-sm font-bold",
          block && "w-full",
          className,
        )}
      >
        <Clapperboard className="size-4 text-accent" />
        {L("Make a video", "צור סרטון")}
      </button>
      <ReelSheet />
    </>
  );
}
