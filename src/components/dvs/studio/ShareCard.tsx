import { loadImage as loadBrandImage, logoSrc } from "@/lib/dvs/brand";
import { ClipboardCopy, Download, ImageDown, LoaderCircle, Share2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { formatISODate } from "@/lib/dvs/calc";
import { canvasToBlob, cssVar, downloadBlob, ensureFonts, loadImage } from "@/lib/dvs/canvas";
import { jobMetrics } from "@/lib/dvs/report";
import { useDvs } from "@/lib/dvs/store";
import { localeOf, useTx } from "@/lib/dvs/tx";
import { Btn, Segment, Sheet } from "../ui";
import { cardFontSpecs, renderCard, type CardVariant } from "./card";

async function tryLoad(src: string | undefined) {
  if (!src) return { img: null, failed: false };
  try {
    return { img: await loadImage(src), failed: false };
  } catch {
    return { img: null, failed: true };
  }
}

function canCopyImage() {
  return typeof ClipboardItem !== "undefined" && typeof navigator !== "undefined" && !!navigator.clipboard?.write;
}

/** Branded 1080 x 1350 PNG for WhatsApp / Instagram, previewed in a sheet. */
export function ShareCardSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const L = useTx();
  const job = useDvs((state) => state.job);
  const settings = useDvs((state) => state.settings);
  const hasPhotos = job.photoBefore.length > 0 || job.photoAfter.length > 0;
  const [variant, setVariant] = useState<CardVariant>(hasPhotos ? "beforeAfter" : "airflow");
  const [blob, setBlob] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const runRef = useRef(0);

  // Pick a sensible variant each time the sheet opens; while it stays open,
  // photo changes keep the tech's choice, so hasPhotos is not a dependency.
  useEffect(() => {
    if (open) setVariant(hasPhotos ? "beforeAfter" : "airflow");
  }, [open]);

  const m = jobMetrics(job);
  const firstBefore = job.photoBefore[0];
  const firstAfter = job.photoAfter[0];
  const lang = settings.uiLang;
  const firstName = job.clientName.trim().split(/\s+/)[0] ?? "";

  useEffect(() => {
    if (!open) return;
    const run = ++runRef.current;
    setBusy(true);
    (async () => {
      const [before, after] = await Promise.all([
        variant === "beforeAfter" ? tryLoad(firstBefore) : Promise.resolve({ img: null, failed: false }),
        variant === "beforeAfter" ? tryLoad(firstAfter) : Promise.resolve({ img: null, failed: false }),
      ]);
      if (before.failed || after.failed) toast.error(L("A photo could not be read; the card shows a blank box.", "לא ניתן לקרוא תמונה; בכרטיס תופיע מסגרת ריקה."));
      await ensureFonts(cardFontSpecs(lang));
      const logo = await loadBrandImage(logoSrc(settings, true));
      const canvas = renderCard({
        variant,
        lang,
        accent: cssVar("--color-accent", "#e85d00"),
        business: settings.businessName,
        phone: settings.phone,
        site: settings.site,
        date: formatISODate(job.serviceDate, localeOf(lang)),
        clientFirstName: firstName,
        before: before.img,
        after: after.img,
        beforeCfm: m.beforeCfm,
        afterCfm: m.afterCfm,
        pct: m.pct,
        band: m.band,
        tasks: job.actions.length,
        logo,
      });
      const png = await canvasToBlob(canvas, "image/png");
      if (run !== runRef.current) return;
      setBlob(png);
      setPreview((old) => {
        if (old) URL.revokeObjectURL(old);
        return URL.createObjectURL(png);
      });
    })()
      .catch(() => {
        if (run === runRef.current) toast.error(L("Could not build the share card.", "לא ניתן ליצור את כרטיס השיתוף."));
      })
      .finally(() => {
        if (run === runRef.current) setBusy(false);
      });
  }, [
    open,
    variant,
    lang,
    firstBefore,
    firstAfter,
    m.beforeCfm,
    m.afterCfm,
    settings.businessName,
    settings.phone,
    settings.site,
    settings.accent,
    settings.logo,
    job.serviceDate,
    job.actions.length,
    firstName,
  ]);

  // Free the preview when the sheet closes or the component goes away.
  useEffect(() => {
    if (open) return;
    setBlob(null);
    setPreview((old) => {
      if (old) URL.revokeObjectURL(old);
      return null;
    });
  }, [open]);

  const fileName = `dvs-${job.serviceDate || "card"}-${variant === "beforeAfter" ? "before-after" : variant}.png`;

  async function share() {
    if (!blob) return;
    const file = new File([blob], fileName, { type: "image/png" });
    if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: settings.businessName || "Dryer Vent Services" });
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        toast.error(L("Sharing failed. Try Download instead.", "השיתוף נכשל. נסו להוריד במקום."));
      }
      return;
    }
    downloadBlob(fileName, blob);
    toast.message(L("This browser can't share images, so the card was downloaded.", "הדפדפן לא תומך בשיתוף תמונות, לכן הכרטיס הורד."));
  }

  async function copyImage() {
    if (!blob) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      toast.success(L("Image copied", "התמונה הועתקה"));
    } catch {
      toast.error(L("Could not copy the image here. Use Download.", "לא ניתן להעתיק את התמונה כאן. השתמשו בהורדה."));
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={L("Share card", "כרטיס שיתוף")}
      wide
      footer={
        <div className={cn("grid gap-2", canCopyImage() ? "grid-cols-3" : "grid-cols-2")}>
          <Btn tone="accent" size="lg" disabled={!blob || busy} onClick={() => void share()}>
            <Share2 className="size-4" />
            {L("Share", "שתף")}
          </Btn>
          <Btn size="lg" disabled={!blob || busy} onClick={() => blob && downloadBlob(fileName, blob)}>
            <Download className="size-4" />
            {L("Download", "הורד")}
          </Btn>
          {canCopyImage() ? (
            <Btn size="lg" disabled={!blob || busy} onClick={() => void copyImage()}>
              <ClipboardCopy className="size-4" />
              {L("Copy", "העתק")}
            </Btn>
          ) : null}
        </div>
      }
    >
      <Segment
        value={variant}
        onChange={setVariant}
        options={[
          { id: "beforeAfter" as const, label: L("Before / After", "לפני / אחרי") },
          { id: "airflow" as const, label: L("Airflow", "זרימה") },
          { id: "review" as const, label: L("Thank you", "תודה") },
        ]}
      />
      {variant === "beforeAfter" && !hasPhotos ? (
        <p className="mt-2 text-xs text-faint">{L("Add before and after photos to fill this card.", "הוסיפו תמונות לפני ואחרי כדי למלא את הכרטיס.")}</p>
      ) : null}
      <div className="relative mx-auto mt-3 aspect-[4/5] w-full max-w-sm overflow-hidden rounded-xl border border-line bg-surface-2">
        {preview ? <img src={preview} alt={L("Share card preview", "תצוגה מקדימה של הכרטיס")} className="h-full w-full object-contain" /> : null}
        {busy ? (
          <div className="absolute inset-0 grid place-items-center bg-surface-2/60">
            <LoaderCircle className="size-7 animate-spin text-muted" />
          </div>
        ) : null}
      </div>
      <p className="mt-2 text-center text-xs text-faint">1080 × 1350 PNG</p>
    </Sheet>
  );
}

/** Button that opens the share card sheet; drop it anywhere in the visit flow. */
export function ShareCardButton({ className, block }: { className?: string; block?: boolean }) {
  const L = useTx();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "flex h-12 items-center justify-center gap-2 rounded-xl border border-line bg-surface-2 px-4 text-sm font-bold",
          block && "w-full",
          className,
        )}
      >
        <ImageDown className="size-4 text-accent" />
        {L("Share card", "כרטיס שיתוף")}
      </button>
      <ShareCardSheet open={open} onClose={() => setOpen(false)} />
    </>
  );
}
