import { ArrowLeft, ArrowLeftRight, ArrowRight, Camera, ImagePlus, X } from "lucide-react";
import { useState, type DragEvent } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { t } from "@/lib/dvs/i18n";
import { compressImage, dataUrlKb, photoKey } from "@/lib/dvs/photos";
import { useDvs } from "@/lib/dvs/store";
import { useTx } from "@/lib/dvs/tx";
import { MAX_PHOTOS_PER_SIDE } from "@/lib/dvs/types";
import { Lightbox } from "../extras";
import { SignaturePad } from "../SignaturePad";
import { DownloadAllButton, EditPhotoButton, LightboxEditButton, PhotoEditor, type EditTarget } from "../studio/PhotoEditor";
import { ShareCardButton } from "../studio/ShareCard";
import { Section } from "../ui";
import { useLang } from "./shared";

type VentKey = "photoBefore" | "photoAfter";
type MeterKey = "meterBefore" | "meterAfter";

export function EvidencePanel() {
  const lang = useLang();
  const L = useTx();
  const job = useDvs((state) => state.job);
  const setPhoto = useDvs((state) => state.setPhoto);
  const addPhotos = useDvs((state) => state.addPhotos);
  const removePhoto = useDvs((state) => state.removePhoto);
  const setSignature = useDvs((state) => state.setSignature);
  const movePhoto = useDvs((state) => state.movePhoto);
  const patch = useDvs((state) => state.patch);
  const [viewer, setViewer] = useState<{ side: VentKey; index: number } | null>(null);
  const [editing, setEditing] = useState<EditTarget | null>(null);
  const [busy, setBusy] = useState<VentKey | null>(null);
  const notes = job.photoNotes ?? {};

  async function onFile(file: File | undefined, which: MeterKey) {
    if (!file) return;
    try {
      setPhoto(which, await compressImage(file));
    } catch {
      // Never fail silently: an unreadable pick (e.g. a HEIC the converter
      // also rejected) must tell the tech what happened.
      toast.error(t(lang, "photoError"), { duration: 8000 });
    }
  }

  async function onFiles(files: FileList | File[] | null, which: VentKey) {
    const list = files ? [...files].filter((file) => file.type === "" || file.type.startsWith("image/") || /\.hei[cf]$/i.test(file.name)) : [];
    if (list.length === 0) return;
    const dataUrls: string[] = [];
    let failed = false;
    let skippedForCap = 0;
    setBusy(which);
    // Sequential on purpose: each file runs the full decode/convert pipeline,
    // and the cap is checked against what is already stored plus this batch.
    for (const file of list) {
      if (job[which].length + dataUrls.length >= MAX_PHOTOS_PER_SIDE) {
        skippedForCap++;
        continue;
      }
      try {
        dataUrls.push(await compressImage(file));
      } catch {
        failed = true;
      }
    }
    setBusy(null);
    if (dataUrls.length > 0) addPhotos(which, dataUrls);
    if (skippedForCap > 0) toast.info(t(lang, "photosFull"));
    if (failed) toast.error(t(lang, "photoError"), { duration: 8000 });
  }

  function setCaption(src: string, caption: string) {
    const key = photoKey(src);
    const next = { ...(useDvs.getState().job.photoNotes ?? {}) };
    if (caption.trim()) next[key] = caption.slice(0, 80);
    else delete next[key];
    patch({ photoNotes: next });
  }

  const firstBefore = job.photoBefore[0];
  const firstAfter = job.photoAfter[0];
  const photoTotal = job.photoBefore.length + job.photoAfter.length + (job.meterBefore ? 1 : 0) + (job.meterAfter ? 1 : 0);
  const canShareCard = photoTotal > 0 || job.airAfter > 0;
  const sizeKb = [...job.photoBefore, ...job.photoAfter].reduce((sum, src) => sum + dataUrlKb(src), 0);

  return (
    <Section
      title={t(lang, "photos")}
      action={photoTotal > 0 ? <span className="font-mono text-xs text-faint">{photoTotal} · {sizeKb >= 1024 ? `${(sizeKb / 1024).toFixed(1)} MB` : `${sizeKb} KB`}</span> : undefined}
    >
      {photoTotal > 0 ? (
        <div className="-mt-1 mb-2 flex justify-end">
          <DownloadAllButton />
        </div>
      ) : (
        <p className="-mt-1 mb-3 text-xs text-muted">{L("Before and after photos make the report. Tap a tile or drop files here.", "תמונות לפני ואחרי הן לב הדו״ח. הקש על משבצת או גרור קבצים לכאן.")}</p>
      )}
      <div className="grid grid-cols-2 gap-3">
        {(["photoBefore", "photoAfter"] as const).map((side) => (
          <PhotoGallery
            key={side}
            label={t(lang, side === "photoBefore" ? "beforePhoto" : "afterPhoto")}
            hint={t(lang, side === "photoBefore" ? "photoHintBefore" : "photoHintAfter")}
            photos={job[side]}
            notes={notes}
            busy={busy === side}
            onFiles={(files) => void onFiles(files, side)}
            onRemove={(index) => {
              const src = job[side][index];
              removePhoto(side, index);
              if (src) setCaption(src, "");
            }}
            onOpen={(index) => setViewer({ side, index })}
            onEdit={(index) => setEditing({ kind: "vent", side, index })}
            onMove={(index, dir) => movePhoto(side, index, dir)}
            onCaption={setCaption}
            addLabel={t(lang, "addPhoto")}
            countLabel={t(lang, "photoCount", { count: job[side].length, max: MAX_PHOTOS_PER_SIDE })}
            clearLabel={t(lang, "remove")}
          />
        ))}
      </div>
      {firstBefore && firstAfter ? <Compare before={firstBefore} after={firstAfter} label={t(lang, "compare")} /> : null}
      {canShareCard ? <ShareCardButton block className="mt-3" /> : null}
      <h3 className="mt-5 mb-2 text-sm font-semibold">{t(lang, "meters")}</h3>
      <div className="grid grid-cols-2 gap-3">
        {(["meterBefore", "meterAfter"] as const).map((slot) => (
          <PhotoSlot
            key={slot}
            label={t(lang, slot)}
            hint={t(lang, "meterHint")}
            src={job[slot]}
            onFile={(file) => void onFile(file, slot)}
            onClear={() => setPhoto(slot, null)}
            onEdit={() => setEditing({ kind: "meter", slot })}
            clearLabel={t(lang, "remove")}
          />
        ))}
      </div>
      <div className="mt-4 flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">{t(lang, "signature")}</h3>
          <p className="text-xs text-faint">{job.signature ? L("Signed. Clear to sign again.", "נחתם. נקה כדי לחתום מחדש.") : t(lang, "signHint")}</p>
        </div>
        <button type="button" disabled={!job.signature} className="min-h-11 px-2 text-sm font-semibold text-danger disabled:opacity-30" onClick={() => setSignature(null)}>
          {t(lang, "clearSig")}
        </button>
      </div>
      <div className="mt-2">
        <SignaturePad value={job.signature} onChange={setSignature} />
      </div>
      <Lightbox
        photos={viewer ? job[viewer.side] : []}
        index={viewer?.index ?? null}
        onClose={() => setViewer(null)}
        onIndex={(index) => setViewer((v) => (v ? { ...v, index } : v))}
      />
      {viewer && job[viewer.side][viewer.index] ? (
        <LightboxEditButton
          onClick={() => {
            setEditing({ kind: "vent", side: viewer.side, index: viewer.index });
            setViewer(null);
          }}
        />
      ) : null}
      {editing ? <PhotoEditor target={editing} onClose={() => setEditing(null)} /> : null}
    </Section>
  );
}

function PhotoGallery({
  label,
  hint,
  photos,
  notes,
  busy,
  onFiles,
  onRemove,
  onOpen,
  onEdit,
  onMove,
  onCaption,
  addLabel,
  countLabel,
  clearLabel,
}: {
  label: string;
  hint: string;
  photos: string[];
  notes: Record<string, string>;
  busy: boolean;
  onFiles: (files: FileList | File[] | null) => void;
  onRemove: (index: number) => void;
  onOpen: (index: number) => void;
  onEdit?: (index: number) => void;
  onMove: (index: number, dir: -1 | 1) => void;
  onCaption: (src: string, caption: string) => void;
  addLabel: string;
  countLabel: string;
  clearLabel: string;
}) {
  const L = useTx();
  const [over, setOver] = useState(false);
  const full = photos.length >= MAX_PHOTOS_PER_SIDE;
  const drop = {
    onDragOver: (event: DragEvent) => {
      if (full) return;
      event.preventDefault();
      setOver(true);
    },
    onDragLeave: () => setOver(false),
    onDrop: (event: DragEvent) => {
      event.preventDefault();
      setOver(false);
      onFiles([...event.dataTransfer.files]);
    },
  };
  return (
    <div {...drop} className={cn("rounded-lg transition-[box-shadow]", over && "ring-2 ring-accent ring-offset-2 ring-offset-surface")}>
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <span className="text-sm font-semibold">{label}</span>
        <span className={cn("text-xs", full ? "font-bold text-warn" : "text-faint")}>{countLabel}</span>
      </div>
      <p className="mb-2 text-xs text-faint">{hint}</p>
      <div className="grid grid-cols-2 gap-2">
        {photos.map((src, index) => (
          <div key={photoKey(src) + index} className="group relative">
            <button type="button" className="block w-full" onClick={() => onOpen(index)} aria-label={`${label} ${index + 1}${notes[photoKey(src)] ? `: ${notes[photoKey(src)]}` : ""}`}>
              <img src={src} alt="" className="aspect-square w-full rounded-lg border border-line object-cover" />
            </button>
            {index === 0 && photos.length > 1 ? (
              <span className="pointer-events-none absolute start-1 top-1 rounded bg-accent px-1.5 py-0.5 text-[10px] font-bold text-ink">{L("Cover", "ראשית")}</span>
            ) : null}
            {photos.length > 1 ? (
              <div dir="ltr" className="absolute start-1 bottom-1 flex gap-1">
                <button type="button" disabled={index === 0} onClick={() => onMove(index, -1)} className="grid size-10 place-items-center rounded-md bg-ink/80 text-paper disabled:opacity-30" aria-label={L("Move earlier", "הזז קודם")}>
                  <ArrowLeft className="size-3.5" />
                </button>
                <button type="button" disabled={index === photos.length - 1} onClick={() => onMove(index, 1)} className="grid size-10 place-items-center rounded-md bg-ink/80 text-paper disabled:opacity-30" aria-label={L("Move later", "הזז אחר כך")}>
                  <ArrowRight className="size-3.5" />
                </button>
              </div>
            ) : null}
            <button type="button" className="absolute end-1 top-1 grid size-10 place-items-center rounded-lg bg-ink/85 text-paper" onClick={() => onRemove(index)} aria-label={`${clearLabel} ${index + 1}`}>
              <X className="size-4" />
            </button>
            {onEdit ? <EditPhotoButton className="absolute end-1 bottom-1" onClick={() => onEdit(index)} /> : null}
            <CaptionInput value={notes[photoKey(src)] ?? ""} onCommit={(caption) => onCaption(src, caption)} label={`${label} ${index + 1}`} />
          </div>
        ))}
        {!full ? (
          <label className={cn("flex aspect-square cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-line bg-bg text-center hover:border-accent focus-within:border-accent", busy && "animate-pulse")}>
            <input
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              aria-label={`${label}: ${addLabel}`}
              onChange={(event) => {
                onFiles(event.target.files);
                event.target.value = "";
              }}
            />
            {photos.length === 0 ? <ImagePlus className="mb-1 size-6 text-accent" /> : <Camera className="mb-1 size-5 text-accent" />}
            <span className="px-2 text-sm font-semibold">{busy ? L("Processing…", "מעבד…") : addLabel}</span>
          </label>
        ) : null}
      </div>
    </div>
  );
}

/** Caption under a thumbnail: edits locally, saves on blur or Enter. */
function CaptionInput({ value, onCommit, label }: { value: string; onCommit: (caption: string) => void; label: string }) {
  const L = useTx();
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      value={draft ?? value}
      maxLength={80}
      enterKeyHint="done"
      aria-label={`${L("Caption", "כיתוב")} · ${label}`}
      placeholder={L("Add caption", "הוסף כיתוב")}
      className="mt-1 h-10 w-full truncate rounded-md border border-transparent bg-transparent px-1.5 text-xs text-muted placeholder:text-faint hover:border-line focus:border-accent focus:bg-surface focus:text-fg"
      onFocus={() => setDraft(value)}
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") {
          setDraft(null);
          event.currentTarget.blur();
        }
      }}
      onBlur={() => {
        if (draft !== null && draft !== value) onCommit(draft);
        setDraft(null);
      }}
    />
  );
}

function PhotoSlot({
  label,
  hint,
  src,
  onFile,
  onClear,
  onEdit,
  clearLabel,
}: {
  label: string;
  hint: string;
  src: string | null;
  onFile: (file: File | undefined) => void;
  onClear: () => void;
  onEdit?: () => void;
  clearLabel: string;
}) {
  return (
    <div className="relative">
      <label className="flex h-32 cursor-pointer flex-col items-center justify-center overflow-hidden rounded-lg border border-dashed border-line bg-bg text-center hover:border-accent focus-within:border-accent">
        <input
          type="file"
          accept="image/*"
          className="sr-only"
          aria-label={label}
          onChange={(event) => {
            onFile(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
        {src ? (
          <img src={src} alt={label} className="h-full w-full object-cover" />
        ) : (
          <>
            <Camera className="mb-1 size-5 text-accent" />
            <span className="px-2 text-sm font-semibold">{label}</span>
            <span className="px-2 text-xs text-faint">{hint}</span>
          </>
        )}
      </label>
      {src ? (
        <button type="button" className="absolute end-1 top-1 grid size-11 place-items-center rounded-lg bg-ink text-paper" onClick={onClear} aria-label={`${clearLabel}: ${label}`}>
          <X className="size-4" />
        </button>
      ) : null}
      {src && onEdit ? <EditPhotoButton large className="absolute start-1 top-1" onClick={onEdit} /> : null}
    </div>
  );
}

function Compare({ before, after, label }: { before: string; after: string; label: string }) {
  const L = useTx();
  const [pos, setPos] = useState(56);
  return (
    <div dir="ltr" className="mt-3">
      <p className="mb-1 text-xs text-faint">{label}</p>
      <div
        className="relative h-52 touch-pan-y overflow-hidden rounded-lg border border-line"
        onPointerMove={(event) => {
          if (event.buttons !== 1 && event.pointerType === "mouse") return;
          const rect = event.currentTarget.getBoundingClientRect();
          setPos(Math.round(Math.max(0, Math.min(100, ((event.clientX - rect.left) / rect.width) * 100))));
        }}
      >
        <img src={after} alt="" className="h-full w-full object-cover" />
        <img src={before} alt="" className="absolute inset-0 h-full w-full object-cover" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }} />
        <div className="absolute inset-y-0 w-0.5 bg-paper shadow" style={{ left: `${pos}%` }}>
          <span className="absolute top-1/2 left-1/2 grid size-8 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-paper text-paper-ink shadow-lift">
            <ArrowLeftRight className="size-4" />
          </span>
        </div>
        <span className="absolute start-2 top-2 rounded bg-ink/70 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-paper uppercase">{L("Before", "לפני")}</span>
        <span className="absolute end-2 top-2 rounded bg-ink/70 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-paper uppercase">{L("After", "אחרי")}</span>
      </div>
      <input className="mt-2 w-full accent-[var(--color-accent)]" type="range" min={0} max={100} value={pos} aria-label={label} onChange={(event) => setPos(Number(event.target.value))} />
    </div>
  );
}
