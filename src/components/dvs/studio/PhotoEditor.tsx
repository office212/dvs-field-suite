import { useBackLayer } from "@/lib/dvs/backstack";
import { Download, Pencil } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { downloadUrl } from "@/lib/dvs/canvas";
import { useDvs } from "@/lib/dvs/store";
import { useTx } from "@/lib/dvs/tx";
import { MAX_PHOTOS_PER_SIDE, type Job } from "@/lib/dvs/types";
import { Annotate } from "./Annotate";

export type VentSide = "photoBefore" | "photoAfter";
export type MeterSlot = "meterBefore" | "meterAfter";

/** Which stored photo the editor works on. */
export type EditTarget = { kind: "vent"; side: VentSide; index: number } | { kind: "meter"; slot: MeterSlot };

function sourceOf(job: Job, target: EditTarget): string | null {
  return target.kind === "vent" ? (job[target.side][target.index] ?? null) : job[target.slot];
}

/**
 * Full-screen editor bound to a photo in the current job. Saving replaces the
 * photo in place; "Save as copy" appends to the same side while there is room.
 */
export function PhotoEditor({ target, onClose }: { target: EditTarget; onClose: () => void }) {
  const L = useTx();
  useBackLayer(true, onClose);
  const job = useDvs((state) => state.job);
  const src = sourceOf(job, target);
  if (!src) return null;

  const sideLabel =
    target.kind === "vent"
      ? target.side === "photoBefore"
        ? L("Before", "לפני")
        : L("After", "אחרי")
      : target.slot === "meterBefore"
        ? L("Meter before", "מד לפני")
        : L("Meter after", "מד אחרי");
  const title = target.kind === "vent" ? `${sideLabel} ${target.index + 1}` : sideLabel;
  const allowCopy = target.kind === "vent" && job[target.side].length < MAX_PHOTOS_PER_SIDE;

  function save(dataUrl: string, asCopy: boolean) {
    // Read fresh state: the job may have changed while the editor was open.
    const { job: latest, patch } = useDvs.getState();
    if (target.kind === "meter") {
      patch(target.slot === "meterBefore" ? { meterBefore: dataUrl } : { meterAfter: dataUrl });
      toast.success(L("Photo saved", "התמונה נשמרה"));
      onClose();
      return;
    }
    const list = [...latest[target.side]];
    if (asCopy || target.index >= list.length) {
      if (list.length >= MAX_PHOTOS_PER_SIDE) {
        toast.error(L("This side already has {max} photos.", "בצד הזה כבר יש {max} תמונות.", { max: MAX_PHOTOS_PER_SIDE }));
        return;
      }
      list.push(dataUrl);
    } else {
      list[target.index] = dataUrl;
    }
    patch(target.side === "photoBefore" ? { photoBefore: list } : { photoAfter: list });
    toast.success(asCopy ? L("Copy added", "העותק נוסף") : L("Photo saved", "התמונה נשמרה"));
    onClose();
  }

  return <Annotate key={src} src={src} title={title} allowCopy={allowCopy} onCancel={onClose} onSave={save} />;
}

/** Small pencil button laid over a thumbnail. */
export function EditPhotoButton({ onClick, className, large }: { onClick: () => void; className?: string; large?: boolean }) {
  const L = useTx();
  return (
    <button
      type="button"
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onClick();
      }}
      className={cn("grid place-items-center rounded-lg bg-ink/85 text-paper", large ? "size-11" : "size-9", className)}
      aria-label={L("Edit photo", "עריכת תמונה")}
      title={L("Edit photo", "עריכת תמונה")}
    >
      <Pencil className="size-4" />
    </button>
  );
}

/** "Edit" overlay for the photo Lightbox (which sits at z-70 and is not ours to change). */
export function LightboxEditButton({ onClick }: { onClick: () => void }) {
  const L = useTx();
  return (
    <button
      type="button"
      onClick={onClick}
      className="no-print fixed top-4 left-4 z-[71] flex h-11 items-center gap-2 rounded-full bg-white/15 px-4 text-sm font-bold text-white"
      style={{ marginTop: "env(safe-area-inset-top)" }}
    >
      <Pencil className="size-4" />
      {L("Edit", "עריכה")}
    </button>
  );
}

/**
 * Save every vent and meter photo as separate JPEGs. There is no zip in the
 * app, so files go one at a time with a short gap (browsers drop bursts).
 */
export async function downloadAllPhotos(job: Job, lang: { done: string; none: string }) {
  const files: { name: string; url: string }[] = [];
  const stamp = job.serviceDate || "job";
  job.photoBefore.forEach((url, i) => files.push({ name: `dvs-${stamp}-before-${i + 1}.jpg`, url }));
  job.photoAfter.forEach((url, i) => files.push({ name: `dvs-${stamp}-after-${i + 1}.jpg`, url }));
  if (job.meterBefore) files.push({ name: `dvs-${stamp}-meter-before.jpg`, url: job.meterBefore });
  if (job.meterAfter) files.push({ name: `dvs-${stamp}-meter-after.jpg`, url: job.meterAfter });
  if (files.length === 0) {
    toast.message(lang.none);
    return;
  }
  for (const [i, file] of files.entries()) {
    if (i > 0) await new Promise((resolve) => setTimeout(resolve, 400));
    downloadUrl(file.name, file.url);
  }
  toast.success(lang.done);
}

export function DownloadAllButton() {
  const L = useTx();
  return (
    <button
      type="button"
      className="flex h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-muted hover:text-fg"
      onClick={() =>
        void downloadAllPhotos(useDvs.getState().job, {
          done: L("Photos downloaded", "התמונות הורדו"),
          none: L("No photos yet", "אין עדיין תמונות"),
        })
      }
    >
      <Download className="size-4" />
      {L("Download all", "הורד הכל")}
    </button>
  );
}
