import { closeLabel } from "./ui";
import { useBackLayer } from "@/lib/dvs/backstack";
import { ChevronLeft, ChevronRight, Mic, MicOff, X } from "lucide-react";
import qrcode from "qrcode-generator";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { useTx } from "@/lib/dvs/tx";
import { useDvs } from "@/lib/dvs/store";

/* ------------------------------------------------------------------ */
/* Voice dictation (Web Speech API). Chrome on Android and Safari both  */
/* ship it; where it's missing the button simply doesn't render.        */
/* ------------------------------------------------------------------ */

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((event: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
};

function recognitionCtor(): (new () => Recognition) | null {
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function DictateButton({ onText, className }: { onText: (text: string) => void; className?: string }) {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang);
  const [listening, setListening] = useState(false);
  const rec = useRef<Recognition | null>(null);
  const Ctor = useMemo(() => (typeof window === "undefined" ? null : recognitionCtor()), []);

  useEffect(() => () => rec.current?.stop(), []);

  if (!Ctor) return null;

  function toggle() {
    if (listening) {
      rec.current?.stop();
      return;
    }
    const r = new Ctor!();
    r.lang = lang === "he" ? "he-IL" : "en-US";
    r.continuous = true;
    r.interimResults = false;
    r.onresult = (event) => {
      let text = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) text += event.results[i][0].transcript;
      }
      if (text.trim()) onText(text.trim());
    };
    r.onerror = (event) => {
      if (event.error !== "aborted" && event.error !== "no-speech") toast.error(L("Microphone unavailable", "המיקרופון לא זמין"));
    };
    r.onend = () => setListening(false);
    rec.current = r;
    try {
      r.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      className={cn(
        "inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold",
        listening ? "border-danger bg-danger-soft text-danger" : "border-line bg-surface-2 text-muted",
        className,
      )}
      aria-pressed={listening}
    >
      {listening ? <MicOff className="size-4" /> : <Mic className="size-4" />}
      {listening ? L("Stop", "עצור") : L("Dictate", "הכתבה")}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* QR code as inline SVG (crisp in print, no canvas).                  */
/* ------------------------------------------------------------------ */

export function QrCode({ text, size = 88, className }: { text: string; size?: number; className?: string }) {
  const path = useMemo(() => {
    if (!text) return null;
    try {
      const qr = qrcode(0, "M");
      qr.addData(text, "Byte");
      qr.make();
      const n = qr.getModuleCount();
      let d = "";
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
      }
      return { d, n };
    } catch {
      return null;
    }
  }, [text]);
  if (!path) return null;
  return (
    <svg
      viewBox={`-2 -2 ${path.n + 4} ${path.n + 4}`}
      width={size}
      height={size}
      className={className}
      role="img"
      aria-label="QR code"
      shapeRendering="crispEdges"
    >
      <rect x="-2" y="-2" width={path.n + 4} height={path.n + 4} fill="#fff" />
      <path d={path.d} fill="#111" />
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Full-screen photo viewer with swipe-free arrows and keyboard.       */
/* ------------------------------------------------------------------ */

export function Lightbox({
  photos,
  index,
  onClose,
  onIndex,
}: {
  photos: string[];
  index: number | null;
  onClose: () => void;
  onIndex: (index: number) => void;
}) {
  useBackLayer(index !== null, onClose);
  useEffect(() => {
    if (index === null) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowRight") onIndex(Math.min(photos.length - 1, (index ?? 0) + 1));
      if (event.key === "ArrowLeft") onIndex(Math.max(0, (index ?? 0) - 1));
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, photos.length, onClose, onIndex]);

  if (index === null || !photos[index]) return null;
  return (
    <div dir="ltr" className="no-print fixed inset-0 z-[70] flex items-center justify-center bg-black/90" onClick={onClose}>
      <img src={photos[index]} alt="" className="max-h-[88dvh] max-w-[94vw] rounded-lg object-contain" onClick={(e) => e.stopPropagation()} />
      <button type="button" className="absolute top-[max(1rem,env(safe-area-inset-top))] right-4 grid size-11 place-items-center rounded-full bg-white/15 text-white" onClick={onClose} aria-label={closeLabel()}>
        <X className="size-5" />
      </button>
      {index > 0 ? (
        <button
          type="button"
          className="absolute left-3 grid size-12 place-items-center rounded-full bg-white/15 text-white"
          onClick={(e) => {
            e.stopPropagation();
            onIndex(index - 1);
          }}
          aria-label={document.documentElement.lang === "he" ? "הקודמת" : "Previous"}
        >
          <ChevronLeft className="size-6" />
        </button>
      ) : null}
      {index < photos.length - 1 ? (
        <button
          type="button"
          className="absolute right-3 grid size-12 place-items-center rounded-full bg-white/15 text-white"
          onClick={(e) => {
            e.stopPropagation();
            onIndex(index + 1);
          }}
          aria-label={document.documentElement.lang === "he" ? "הבאה" : "Next"}
        >
          <ChevronRight className="size-6" />
        </button>
      ) : null}
      <p className="absolute bottom-5 font-mono text-sm text-white/80">
        {index + 1} / {photos.length}
      </p>
    </div>
  );
}

/** Free-text tag editor: type and press Enter / comma; tap a tag to remove it. */
export function TagEditor({
  tags,
  onToggle,
  suggestions = [],
}: {
  tags: string[];
  onToggle: (tag: string) => void;
  suggestions?: string[];
}) {
  const L = useTx();
  const [draft, setDraft] = useState("");
  const offered = suggestions.filter((item) => !tags.includes(item)).slice(0, 8);
  function commit() {
    const value = draft.replace(/[#,]/g, "").trim().toLowerCase();
    if (value) onToggle(value);
    setDraft("");
  }
  return (
    <div>
      <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-line bg-bg p-1.5">
        {tags.map((tag) => (
          <button key={tag} type="button" onClick={() => onToggle(tag)} className="inline-flex h-8 items-center gap-1 rounded-md bg-accent-soft px-2 text-xs font-bold text-accent">
            #{tag}
            <X className="size-3" />
          </button>
        ))}
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === ",") {
              event.preventDefault();
              commit();
            } else if (event.key === "Backspace" && !draft && tags.length) {
              onToggle(tags[tags.length - 1]);
            }
          }}
          onBlur={commit}
          placeholder={tags.length ? "" : L("vip, landlord, dog on site…", "vip, בעל בית, כלב בבית…")}
          className="h-8 min-w-24 flex-1 bg-transparent px-1 text-sm outline-none placeholder:text-faint"
        />
      </div>
      {offered.length ? (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {offered.map((tag) => (
            <button key={tag} type="button" onClick={() => onToggle(tag)} className="h-7 rounded-md border border-line px-2 text-xs text-muted">
              +{tag}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
