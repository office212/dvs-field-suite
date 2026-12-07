import {
  Check,
  Circle,
  CopyPlus,
  Crop,
  Eraser,
  Grid3x3,
  LoaderCircle,
  MoveUpRight,
  PenLine,
  Redo2,
  RotateCw,
  Square,
  Type,
  Undo2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import {
  clamp,
  containSize,
  context2d,
  cropCanvas,
  cssVar,
  loadImage,
  rasterToCanvas,
  rotateQuarter,
  toJpegDataUrl,
  type Pt,
  type Rect,
} from "@/lib/dvs/canvas";
import { useTx } from "@/lib/dvs/tx";
import { flatten, LABEL_FONT, renderScene, type Shape } from "./shapes";

type Tool = "arrow" | "ellipse" | "rect" | "pen" | "text" | "blur" | "crop";
type ColorId = "red" | "yellow" | "white" | "accent";
type SizeId = "S" | "M" | "L";

/** One undo step: the raster (changes on crop / rotate) plus the annotations on it. */
type Snap = { base: HTMLCanvasElement; shapes: Shape[] };

type CropDrag =
  | { mode: "move"; start: Pt; origin: Rect }
  | { mode: "resize"; anchor: Pt }
  | { mode: "new"; anchor: Pt };

type TextDraft = { at: Pt; value: string };

const MAX_EDGE = 1600;
const MAX_HISTORY = 40;

const FIXED_COLORS: Record<Exclude<ColorId, "accent">, string> = {
  red: "#ef4444",
  yellow: "#facc15",
  white: "#ffffff",
};

/** Sizes are fractions of the image's long edge, so S/M/L look alike on any photo. */
const STROKE: Record<SizeId, number> = { S: 0.004, M: 0.0075, L: 0.012 };
const TEXT: Record<SizeId, number> = { S: 0.032, M: 0.048, L: 0.068 };
const BLOCK: Record<SizeId, number> = { S: 0.012, M: 0.02, L: 0.032 };

const ASPECTS: { id: string; label: string; ratio: number | null }[] = [
  { id: "free", label: "Free", ratio: null },
  { id: "1:1", label: "1:1", ratio: 1 },
  { id: "4:3", label: "4:3", ratio: 4 / 3 },
  { id: "3:4", label: "3:4", ratio: 3 / 4 },
  { id: "16:9", label: "16:9", ratio: 16 / 9 },
];

/** Corner-handle grab radius, in CSS pixels. */
const HANDLE_HIT = 28;

function fullRect(base: HTMLCanvasElement): Rect {
  return { x: 0, y: 0, w: base.width, h: base.height };
}

function isFull(r: Rect, base: HTMLCanvasElement) {
  return r.x <= 0.5 && r.y <= 0.5 && r.w >= base.width - 1 && r.h >= base.height - 1;
}

/** Largest centered rect of the ratio inside the base. */
function centeredAspect(base: HTMLCanvasElement, ratio: number): Rect {
  let w = base.width;
  let h = w / ratio;
  if (h > base.height) {
    h = base.height;
    w = h * ratio;
  }
  return { x: (base.width - w) / 2, y: (base.height - h) / 2, w, h };
}

function drawCropOverlay(ctx: CanvasRenderingContext2D, crop: Rect, base: HTMLCanvasElement, k: number) {
  ctx.save();
  ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
  ctx.beginPath();
  ctx.rect(0, 0, base.width, base.height);
  ctx.rect(crop.x, crop.y, crop.w, crop.h);
  ctx.fill("evenodd");
  ctx.strokeStyle = "rgba(255, 255, 255, 0.45)";
  ctx.lineWidth = 1 / k;
  ctx.beginPath();
  for (const f of [1 / 3, 2 / 3]) {
    ctx.moveTo(crop.x + crop.w * f, crop.y);
    ctx.lineTo(crop.x + crop.w * f, crop.y + crop.h);
    ctx.moveTo(crop.x, crop.y + crop.h * f);
    ctx.lineTo(crop.x + crop.w, crop.y + crop.h * f);
  }
  ctx.stroke();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2 / k;
  ctx.strokeRect(crop.x, crop.y, crop.w, crop.h);
  const arm = 22 / k;
  ctx.lineWidth = 5 / k;
  ctx.lineCap = "square";
  ctx.beginPath();
  for (const [cx, cy, sx, sy] of [
    [crop.x, crop.y, 1, 1],
    [crop.x + crop.w, crop.y, -1, 1],
    [crop.x, crop.y + crop.h, 1, -1],
    [crop.x + crop.w, crop.y + crop.h, -1, -1],
  ] as const) {
    ctx.moveTo(cx, cy + sy * arm);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + sx * arm, cy);
  }
  ctx.stroke();
  ctx.restore();
}

export function Annotate({
  src,
  title,
  allowCopy,
  onCancel,
  onSave,
}: {
  src: string;
  title: string;
  /** Show "Save as copy" (the side still has room for another photo). */
  allowCopy: boolean;
  onCancel: () => void;
  onSave: (dataUrl: string, asCopy: boolean) => void;
}) {
  const L = useTx();
  const [history, setHistory] = useState<{ stack: Snap[]; at: number } | null>(null);
  const [tool, setTool] = useState<Tool>("arrow");
  const [colorId, setColorId] = useState<ColorId>("red");
  const [sizeId, setSizeId] = useState<SizeId>("M");
  const [aspect, setAspect] = useState<string>("free");
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [textDraft, setTextDraft] = useState<TextDraft | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [saving, setSaving] = useState(false);

  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const draftRef = useRef<Shape | null>(null);
  const cropRef = useRef<Rect | null>(null);
  const cropDragRef = useRef<CropDrag | null>(null);
  const pointerRef = useRef<number | null>(null);
  const textRef = useRef<TextDraft | null>(null);
  textRef.current = textDraft;

  const current = history ? history.stack[history.at] : null;
  // Latest snapshot for deferred work (save runs after a paint).
  const currentRef = useRef(current);
  currentRef.current = current;
  const canUndo = !!history && history.at > 0;
  const canRedo = !!history && history.at < history.stack.length - 1;
  const dirty = canUndo;
  const [accent] = useState(() => cssVar("--color-accent", "#e85d00"));
  const color = colorId === "accent" ? accent : FIXED_COLORS[colorId];

  /* ---------- load ---------- */
  useEffect(() => {
    let alive = true;
    loadImage(src)
      .then((img) => {
        if (!alive) return;
        const base = rasterToCanvas(img, MAX_EDGE);
        setHistory({ stack: [{ base, shapes: [] }], at: 0 });
      })
      .catch(() => {
        if (!alive) return;
        toast.error(L("Could not open this photo for editing.", "לא ניתן לפתוח את התמונה לעריכה."));
        onCancel();
      });
    return () => {
      alive = false;
    };
    // Load once per source; L / onCancel identity changes must not reload.
  }, [src]);

  /* ---------- lock page scroll while open ---------- */
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  /* ---------- fit the canvas to the available space ---------- */
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const view = current && box.w > 0 && box.h > 0 ? containSize(current.base.width, current.base.height, box.w - 16, box.h - 16) : null;

  /* ---------- drawing ---------- */
  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !current) return;
    const ctx = context2d(canvas);
    const k = canvas.width / current.base.width;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.imageSmoothingQuality = "high";
    const draft = draftRef.current;
    renderScene(ctx, current.base, draft ? [...current.shapes, draft] : current.shapes);
    if (tool === "crop" && cropRef.current) drawCropOverlay(ctx, cropRef.current, current.base, k);
  }, [current, tool]);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !view) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const w = Math.max(1, Math.round(view.width * dpr));
    const h = Math.max(1, Math.round(view.height * dpr));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    draw();
  }, [view?.width, view?.height, draw]);

  // A new base (crop, rotate, undo) resets the crop box to the whole image.
  useEffect(() => {
    if (current) cropRef.current = fullRect(current.base);
    setAspect("free");
    draw();
  }, [current?.base]);

  /* ---------- history ---------- */
  const push = useCallback((snap: Snap) => {
    setHistory((h) => {
      if (!h) return h;
      const stack = [...h.stack.slice(0, h.at + 1), snap];
      // Drop the oldest steps (never the original) so big rasters do not pile up.
      while (stack.length > MAX_HISTORY) stack.splice(1, 1);
      return { stack, at: stack.length - 1 };
    });
  }, []);

  const undo = useCallback(() => setHistory((h) => (h && h.at > 0 ? { ...h, at: h.at - 1 } : h)), []);
  const redo = useCallback(() => setHistory((h) => (h && h.at < h.stack.length - 1 ? { ...h, at: h.at + 1 } : h)), []);

  function commitText(draft: TextDraft | null = textRef.current) {
    textRef.current = null;
    setTextDraft(null);
    if (!draft || !current) return;
    const text = draft.value.trim();
    if (!text) return;
    const long = Math.max(current.base.width, current.base.height);
    push({
      base: current.base,
      shapes: [...current.shapes, { kind: "text", color, size: Math.round(long * TEXT[sizeId]), at: draft.at, text }],
    });
  }

  function rotate() {
    if (!current) return;
    commitText();
    try {
      push({ base: rotateQuarter(flatten(current.base, current.shapes), 1), shapes: [] });
    } catch {
      toast.error(L("Could not rotate the photo.", "לא ניתן לסובב את התמונה."));
    }
  }

  function applyCrop(): Snap | null {
    if (!current || !cropRef.current) return null;
    const r = cropRef.current;
    if (isFull(r, current.base) || r.w < 8 || r.h < 8) return null;
    const snap = { base: cropCanvas(flatten(current.base, current.shapes), r), shapes: [] };
    push(snap);
    setTool("arrow");
    return snap;
  }

  function clearAll() {
    if (!history || !current) return;
    commitText(null);
    const original = history.stack[0];
    if (current.base === original.base && current.shapes.length === 0) return;
    push({ base: original.base, shapes: [] });
  }

  function chooseAspect(id: string) {
    if (!current) return;
    setAspect(id);
    const ratio = ASPECTS.find((a) => a.id === id)?.ratio ?? null;
    cropRef.current = ratio ? centeredAspect(current.base, ratio) : fullRect(current.base);
    draw();
  }

  function save(asCopy: boolean) {
    if (!current || saving) return;
    setSaving(true);
    // Let the spinner paint before the synchronous encode.
    window.setTimeout(() => {
      try {
        let snap: Snap | null = currentRef.current;
        if (!snap) return;
        const pendingText = textRef.current;
        if (pendingText?.value.trim()) {
          const long = Math.max(snap.base.width, snap.base.height);
          snap = {
            base: snap.base,
            shapes: [
              ...snap.shapes,
              { kind: "text", color, size: Math.round(long * TEXT[sizeId]), at: pendingText.at, text: pendingText.value.trim() },
            ],
          };
        }
        let raster = flatten(snap.base, snap.shapes);
        const crop = cropRef.current;
        if (tool === "crop" && crop && !isFull(crop, snap.base) && crop.w >= 8 && crop.h >= 8) raster = cropCanvas(raster, crop);
        onSave(toJpegDataUrl(raster, MAX_EDGE, 0.82), asCopy);
      } catch {
        toast.error(L("Could not save the edited photo.", "לא ניתן לשמור את התמונה הערוכה."));
        setSaving(false);
      }
    }, 30);
  }

  function cancel() {
    if (dirty && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    onCancel();
  }

  useEffect(() => {
    if (!confirmDiscard) return;
    const id = window.setTimeout(() => setConfirmDiscard(false), 3000);
    return () => window.clearTimeout(id);
  }, [confirmDiscard]);

  /* ---------- keyboard ---------- */
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (textRef.current) return; // the text input handles its own keys
      const mod = event.ctrlKey || event.metaKey;
      if (event.key === "Escape") {
        event.preventDefault();
        cancel();
      } else if (mod && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      } else if (mod && event.key.toLowerCase() === "y") {
        event.preventDefault();
        redo();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  /* ---------- pointer input ---------- */
  function toBase(event: ReactPointerEvent<HTMLCanvasElement>): Pt {
    const canvas = event.currentTarget;
    const rect = canvas.getBoundingClientRect();
    const base = current!.base;
    return {
      x: clamp(((event.clientX - rect.left) / rect.width) * base.width, 0, base.width),
      y: clamp(((event.clientY - rect.top) / rect.height) * base.height, 0, base.height),
    };
  }

  /** Base pixels per CSS pixel on screen. */
  function unitsPerCss(canvas: HTMLCanvasElement) {
    return current ? current.base.width / canvas.getBoundingClientRect().width : 1;
  }

  function onPointerDown(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (!current || pointerRef.current !== null) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (textRef.current) {
      // A tap while typing finishes the label instead of starting something new.
      event.preventDefault();
      commitText();
      return;
    }
    const p = toBase(event);
    const long = Math.max(current.base.width, current.base.height);
    const width = Math.max(2, long * STROKE[sizeId]);

    if (tool === "text") {
      event.preventDefault();
      setTextDraft({ at: p, value: "" });
      return;
    }

    event.currentTarget.setPointerCapture(event.pointerId);
    pointerRef.current = event.pointerId;

    if (tool === "crop") {
      const crop = cropRef.current ?? fullRect(current.base);
      const hit = HANDLE_HIT * unitsPerCss(event.currentTarget);
      const corners: [Pt, Pt][] = [
        [{ x: crop.x, y: crop.y }, { x: crop.x + crop.w, y: crop.y + crop.h }],
        [{ x: crop.x + crop.w, y: crop.y }, { x: crop.x, y: crop.y + crop.h }],
        [{ x: crop.x, y: crop.y + crop.h }, { x: crop.x + crop.w, y: crop.y }],
        [{ x: crop.x + crop.w, y: crop.y + crop.h }, { x: crop.x, y: crop.y }],
      ];
      const grabbed = corners.find(([corner]) => Math.hypot(corner.x - p.x, corner.y - p.y) <= hit);
      if (grabbed) cropDragRef.current = { mode: "resize", anchor: grabbed[1] };
      else if (p.x > crop.x && p.x < crop.x + crop.w && p.y > crop.y && p.y < crop.y + crop.h)
        cropDragRef.current = { mode: "move", start: p, origin: crop };
      else cropDragRef.current = { mode: "new", anchor: p };
      return;
    }

    if (tool === "pen") draftRef.current = { kind: "pen", color, width, points: [p] };
    else if (tool === "blur") draftRef.current = { kind: "blur", a: p, b: p, block: Math.max(6, long * BLOCK[sizeId]) };
    else draftRef.current = { kind: tool, color, width, a: p, b: p };
    draw();
  }

  function resizeCrop(anchor: Pt, p: Pt): Rect {
    const base = current!.base;
    const ratio = ASPECTS.find((a) => a.id === aspect)?.ratio ?? null;
    let w = p.x - anchor.x;
    let h = p.y - anchor.y;
    if (ratio) {
      const sx = Math.sign(w) || 1;
      const sy = Math.sign(h) || 1;
      // Follow whichever axis the finger moved further along, then fit to bounds.
      let aw = Math.max(Math.abs(w), Math.abs(h) * ratio);
      const maxW = sx > 0 ? base.width - anchor.x : anchor.x;
      const maxH = sy > 0 ? base.height - anchor.y : anchor.y;
      aw = Math.min(aw, maxW, maxH * ratio);
      w = sx * aw;
      h = (sy * aw) / ratio;
    }
    return {
      x: Math.min(anchor.x, anchor.x + w),
      y: Math.min(anchor.y, anchor.y + h),
      w: Math.abs(w),
      h: Math.abs(h),
    };
  }

  function onPointerMove(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (pointerRef.current !== event.pointerId || !current) return;
    const p = toBase(event);
    if (tool === "crop") {
      const drag = cropDragRef.current;
      if (!drag) return;
      if (drag.mode === "move") {
        const { origin } = drag;
        cropRef.current = {
          ...origin,
          x: clamp(origin.x + p.x - drag.start.x, 0, current.base.width - origin.w),
          y: clamp(origin.y + p.y - drag.start.y, 0, current.base.height - origin.h),
        };
      } else {
        cropRef.current = resizeCrop(drag.anchor, p);
      }
      draw();
      return;
    }
    const draft = draftRef.current;
    if (!draft) return;
    if (draft.kind === "pen") {
      const last = draft.points[draft.points.length - 1];
      // Skip sub-pixel jitter; it only bloats the stroke.
      if (Math.hypot(last.x - p.x, last.y - p.y) < unitsPerCss(event.currentTarget) * 1.5) return;
      draft.points.push(p);
    } else if (draft.kind !== "text") {
      draft.b = p;
    }
    draw();
  }

  function onPointerUp(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (pointerRef.current !== event.pointerId || !current) return;
    pointerRef.current = null;
    if (tool === "crop") {
      const crop = cropRef.current;
      // A stray tap outside the box should not collapse it to nothing.
      if (!crop || crop.w < 8 || crop.h < 8) cropRef.current = fullRect(current.base);
      cropDragRef.current = null;
      draw();
      return;
    }
    const draft = draftRef.current;
    draftRef.current = null;
    if (!draft) return;
    const min = unitsPerCss(event.currentTarget) * 4;
    const big =
      draft.kind === "pen" ||
      (draft.kind !== "text" && Math.hypot(draft.b.x - draft.a.x, draft.b.y - draft.a.y) >= min);
    if (big) push({ base: current.base, shapes: [...current.shapes, draft] });
    else draw();
  }

  function onPointerCancel(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (pointerRef.current !== event.pointerId) return;
    pointerRef.current = null;
    draftRef.current = null;
    cropDragRef.current = null;
    draw();
  }

  /* ---------- text input placement ---------- */
  const k = view && current ? view.width / current.base.width : 1;
  const textCss = current ? Math.max(current.base.width, current.base.height) * TEXT[sizeId] * k : 16;

  const tools: { id: Tool; icon: ReactNode; label: string }[] = [
    { id: "arrow", icon: <MoveUpRight className="size-5" />, label: L("Arrow", "חץ") },
    { id: "ellipse", icon: <Circle className="size-5" />, label: L("Circle", "עיגול") },
    { id: "rect", icon: <Square className="size-5" />, label: L("Box", "מלבן") },
    { id: "pen", icon: <PenLine className="size-5" />, label: L("Pen", "עט") },
    { id: "text", icon: <Type className="size-5" />, label: L("Text", "טקסט") },
    { id: "blur", icon: <Grid3x3 className="size-5" />, label: L("Blur", "טשטוש") },
    { id: "crop", icon: <Crop className="size-5" />, label: L("Crop", "חיתוך") },
  ];
  const colors: { id: ColorId; value: string; label: string }[] = [
    { id: "red", value: FIXED_COLORS.red, label: L("Red", "אדום") },
    { id: "yellow", value: FIXED_COLORS.yellow, label: L("Yellow", "צהוב") },
    { id: "white", value: FIXED_COLORS.white, label: L("White", "לבן") },
    { id: "accent", value: accent, label: L("Brand color", "צבע המותג") },
  ];
  const usesColor = tool !== "blur" && tool !== "crop";

  return (
    <div
      dir="ltr"
      className="no-print fixed inset-0 z-[80] flex flex-col bg-black text-white select-none"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      {/* Top bar */}
      <div className="flex items-center gap-1 px-2 pb-2" style={{ paddingTop: "max(0.5rem, env(safe-area-inset-top))" }}>
        <button
          type="button"
          onClick={cancel}
          className={cn(
            "flex h-11 min-w-11 items-center justify-center gap-1 rounded-lg px-2 text-sm font-bold",
            confirmDiscard ? "bg-danger text-white" : "bg-white/10",
          )}
          aria-label={L("Cancel", "ביטול")}
        >
          <X className="size-5" />
          {confirmDiscard ? L("Discard?", "לבטל שינויים?") : null}
        </button>
        <IconBtn label={L("Undo", "בטל")} disabled={!canUndo} onClick={undo}>
          <Undo2 className="size-5" />
        </IconBtn>
        <IconBtn label={L("Redo", "בצע שוב")} disabled={!canRedo} onClick={redo}>
          <Redo2 className="size-5" />
        </IconBtn>
        <p className="min-w-0 flex-1 truncate px-1 text-center text-sm font-semibold text-white/80">{title}</p>
        {allowCopy ? (
          <button
            type="button"
            disabled={!current || saving}
            onClick={() => save(true)}
            className="flex h-11 items-center gap-1.5 rounded-lg bg-white/10 px-3 text-sm font-bold disabled:opacity-40"
          >
            <CopyPlus className="size-4" />
            <span className="hidden min-[400px]:inline">{L("Save copy", "שמור עותק")}</span>
          </button>
        ) : null}
        <button
          type="button"
          disabled={!current || saving}
          onClick={() => save(false)}
          className="flex h-11 items-center gap-1.5 rounded-lg bg-accent px-4 text-sm font-bold text-ink disabled:opacity-40"
        >
          {saving ? <LoaderCircle className="size-4 animate-spin" /> : <Check className="size-4" />}
          {L("Save", "שמור")}
        </button>
      </div>

      {/* Canvas */}
      <div ref={wrapRef} className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden">
        {!current ? (
          <LoaderCircle className="size-8 animate-spin text-white/60" aria-label={L("Loading", "טוען")} />
        ) : (
          <div className="relative" style={view ? { width: view.width, height: view.height } : undefined}>
            <canvas
              ref={canvasRef}
              className="block h-full w-full"
              style={{ touchAction: "none", cursor: tool === "text" ? "text" : "crosshair" }}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerCancel}
            />
            {textDraft ? (
              <input
                autoFocus
                dir="auto"
                value={textDraft.value}
                enterKeyHint="done"
                placeholder={L("Label", "תווית")}
                aria-label={L("Label text", "טקסט התווית")}
                onChange={(event) => setTextDraft({ ...textDraft, value: event.target.value })}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    commitText();
                  } else if (event.key === "Escape") {
                    event.preventDefault();
                    textRef.current = null;
                    setTextDraft(null);
                  }
                }}
                onBlur={() => commitText()}
                className="absolute rounded-md border border-white/40 bg-black/60 px-1 font-bold outline-none select-text"
                style={{
                  left: textDraft.at.x * k - textCss * 0.3,
                  top: textDraft.at.y * k - textCss * 0.7,
                  fontSize: Math.max(14, textCss),
                  lineHeight: 1.3,
                  fontFamily: LABEL_FONT,
                  color,
                  maxWidth: view ? view.width - textDraft.at.x * k : undefined,
                  minWidth: 96,
                }}
              />
            ) : null}
          </div>
        )}
      </div>

      {/* Crop options */}
      {tool === "crop" && current ? (
        <div className="flex items-center gap-2 overflow-x-auto px-2 pt-2">
          {ASPECTS.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => chooseAspect(a.id)}
              className={cn(
                "h-11 shrink-0 rounded-full px-4 text-sm font-semibold",
                aspect === a.id ? "bg-white text-black" : "bg-white/10",
              )}
            >
              {a.id === "free" ? L("Free", "חופשי") : a.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              if (!applyCrop()) toast.message(L("Drag the corners to choose an area first.", "גררו את הפינות כדי לבחור אזור."));
            }}
            className="ms-auto flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-accent px-4 text-sm font-bold text-ink"
          >
            <Check className="size-4" />
            {L("Apply crop", "החל חיתוך")}
          </button>
        </div>
      ) : null}

      {/* Tools */}
      <div className="flex items-stretch gap-1 overflow-x-auto px-2 pt-2">
        {tools.map((item) => (
          <ToolBtn
            key={item.id}
            active={tool === item.id}
            label={item.label}
            onClick={() => {
              commitText();
              setTool(item.id);
            }}
          >
            {item.icon}
          </ToolBtn>
        ))}
        <span className="mx-1 w-px shrink-0 self-stretch bg-white/15" />
        <ToolBtn label={L("Rotate", "סיבוב")} onClick={rotate} disabled={!current}>
          <RotateCw className="size-5" />
        </ToolBtn>
        <ToolBtn label={L("Clear", "נקה")} onClick={clearAll} disabled={!dirty}>
          <Eraser className="size-5" />
        </ToolBtn>
      </div>

      {/* Color and size */}
      <div
        className="flex items-center gap-2 overflow-x-auto px-3 pt-2"
        style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}
      >
        <div className={cn("flex items-center gap-1", !usesColor && "opacity-35")}>
          {colors.map((c) => (
            <button
              key={c.id}
              type="button"
              disabled={!usesColor}
              onClick={() => setColorId(c.id)}
              aria-label={c.label}
              aria-pressed={colorId === c.id}
              className="grid size-11 shrink-0 place-items-center rounded-full"
            >
              <span
                className={cn("block size-7 rounded-full border-2", colorId === c.id ? "border-white ring-2 ring-white/40" : "border-white/30")}
                style={{ background: c.value }}
              />
            </button>
          ))}
        </div>
        <span className="mx-1 h-8 w-px shrink-0 bg-white/15" />
        <div className={cn("flex items-center gap-1", tool === "crop" && "opacity-35")} role="group" aria-label={L("Size", "גודל")}>
          {(["S", "M", "L"] as const).map((s) => (
            <button
              key={s}
              type="button"
              disabled={tool === "crop"}
              onClick={() => setSizeId(s)}
              aria-pressed={sizeId === s}
              className={cn(
                "grid size-11 shrink-0 place-items-center rounded-lg text-sm font-bold",
                sizeId === s ? "bg-white text-black" : "bg-white/10",
              )}
            >
              {s}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function IconBtn({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-11 shrink-0 place-items-center rounded-lg bg-white/10 disabled:opacity-30"
    >
      {children}
    </button>
  );
}

function ToolBtn({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "flex h-14 min-w-14 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl px-1.5 text-[11px] font-semibold disabled:opacity-30",
        active ? "bg-accent text-ink" : "bg-white/10 text-white",
      )}
    >
      {children}
      <span className="leading-none">{label}</span>
    </button>
  );
}
