import { Undo2 } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent } from "react";

type Pt = { x: number; y: number; w: number };

/**
 * Finger / stylus signature on paper. Strokes are smoothed (midpoint curves)
 * and get slightly thinner when drawn fast, like ink. The last strokes can be
 * undone one at a time; a signature loaded from a saved job stays as the base.
 */
export function SignaturePad({ value, onChange }: { value: string | null; onChange: (value: string | null) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  // undefined until the first render ran, so the mount always sets the canvas up.
  const last = useRef<string | null | undefined>(undefined);
  const base = useRef<HTMLImageElement | null>(null);
  const strokes = useRef<Pt[][]>([]);
  const lastMove = useRef<{ t: number; x: number; y: number } | null>(null);
  const [strokeCount, setStrokeCount] = useState(0);
  const he = typeof document !== "undefined" && document.documentElement.lang === "he";

  function setup() {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return null;
    const ratio = Math.max(window.devicePixelRatio || 1, 1);
    const width = canvas.clientWidth || 320;
    const height = canvas.clientHeight || 144;
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const ink = getComputedStyle(document.documentElement).getPropertyValue("--color-paper-ink").trim();
    ctx.strokeStyle = ink || "#1a1f2b";
    ctx.fillStyle = ink || "#1a1f2b";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    return { ctx, width, height };
  }

  function drawStroke(ctx: CanvasRenderingContext2D, pts: Pt[]) {
    if (pts.length === 1) {
      ctx.beginPath();
      ctx.arc(pts[0].x, pts[0].y, pts[0].w / 2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const prevMid = i > 1 ? { x: (pts[i - 2].x + a.x) / 2, y: (pts[i - 2].y + a.y) / 2 } : a;
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      ctx.lineWidth = (a.w + b.w) / 2;
      ctx.beginPath();
      ctx.moveTo(prevMid.x, prevMid.y);
      ctx.quadraticCurveTo(a.x, a.y, mid.x, mid.y);
      ctx.stroke();
    }
  }

  function redraw() {
    const env = setup();
    if (!env) return;
    const { ctx, width, height } = env;
    ctx.clearRect(0, 0, width, height);
    if (base.current) ctx.drawImage(base.current, 0, 0, width, height);
    for (const stroke of strokes.current) drawStroke(ctx, stroke);
  }

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (value === last.current) return;
    last.current = value;
    // A value from outside (load, clear): it becomes the new base.
    strokes.current = [];
    setStrokeCount(0);
    base.current = null;
    if (value) {
      const img = new Image();
      img.onload = () => {
        base.current = img;
        if (!drawing.current) redraw();
      };
      img.src = value;
    }
    redraw();
    const observer = new ResizeObserver(() => {
      if (!drawing.current) redraw();
    });
    observer.observe(canvas);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  function point(event: PointerEvent<HTMLCanvasElement>): Pt {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const now = performance.now();
    let w = 2.6;
    const prev = lastMove.current;
    if (prev) {
      const speed = Math.hypot(x - prev.x, y - prev.y) / Math.max(1, now - prev.t);
      w = Math.max(1.4, Math.min(3.2, 3.2 - speed * 0.9));
    }
    if (event.pointerType === "pen" && event.pressure > 0) w = 1.2 + event.pressure * 2.6;
    lastMove.current = { t: now, x, y };
    return { x, y, w };
  }

  function commit() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = strokes.current.length || base.current ? canvas.toDataURL("image/png") : null;
    last.current = url;
    onChange(url);
  }

  return (
    <div className="relative">
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={he ? "משטח חתימה. חתמו באצבע." : "Signature pad. Sign with your finger."}
        className="h-40 w-full touch-none rounded-lg border border-paper-line bg-paper"
        onPointerDown={(event) => {
          const canvas = canvasRef.current;
          const env = setup();
          if (!canvas || !env) return;
          drawing.current = true;
          canvas.setPointerCapture(event.pointerId);
          lastMove.current = null;
          strokes.current.push([point(event)]);
          drawStroke(env.ctx, strokes.current[strokes.current.length - 1]);
        }}
        onPointerMove={(event) => {
          if (!drawing.current) return;
          const ctx = canvasRef.current?.getContext("2d");
          const stroke = strokes.current[strokes.current.length - 1];
          if (!ctx || !stroke) return;
          const events = typeof event.nativeEvent.getCoalescedEvents === "function" ? event.nativeEvent.getCoalescedEvents() : [];
          if (events.length > 1) {
            const rect = event.currentTarget.getBoundingClientRect();
            for (const e of events) stroke.push({ x: e.clientX - rect.left, y: e.clientY - rect.top, w: stroke[stroke.length - 1]?.w ?? 2.6 });
            stroke[stroke.length - 1] = point(event);
          } else stroke.push(point(event));
          drawStroke(ctx, stroke.slice(-Math.max(3, events.length + 2)));
        }}
        onPointerUp={() => {
          if (!drawing.current) return;
          drawing.current = false;
          setStrokeCount(strokes.current.length);
          commit();
        }}
        onPointerCancel={() => {
          drawing.current = false;
          setStrokeCount(strokes.current.length);
        }}
      />
      {!value && strokeCount === 0 ? (
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-6 bottom-8 flex items-end gap-2 text-paper-muted">
          <span className="text-lg leading-none font-bold">×</span>
          <span className="flex-1 border-b border-dashed border-paper-muted/60" />
          <span className="text-xs">{he ? "חתמו כאן" : "Sign here"}</span>
        </div>
      ) : null}
      {strokeCount > 0 ? (
        <button
          type="button"
          className="absolute end-1.5 top-1.5 grid size-10 place-items-center rounded-lg bg-paper-soft text-paper-ink shadow-card"
          aria-label={he ? "בטל קו אחרון" : "Undo last stroke"}
          onClick={() => {
            strokes.current.pop();
            setStrokeCount(strokes.current.length);
            redraw();
            commit();
          }}
        >
          <Undo2 className="size-4" />
        </button>
      ) : null}
    </div>
  );
}
