import { Check, Home, Layers, LocateFixed, Minus, Plus, Scan } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { fitBounds, OSM_COPYRIGHT_URL, project, TILE_SIZE, unproject, type LatLng } from "@/lib/dvs/geo";
import { useDvs } from "@/lib/dvs/store";
import { useTx } from "@/lib/dvs/tx";

/*
 * A small slippy map: OpenStreetMap raster tiles under an SVG route line and
 * HTML pins, all on one Web Mercator projection. When tiles can't load
 * (offline, blocked) it drops to a plain schematic with the same pins and a
 * scale bar, so the day still reads at a glance. No map library needed.
 */

export const BRAND_NAVY = "#1B365D";
export const BRAND_ORANGE = "#C2570B";

const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const MIN_ZOOM = 3;
const MAX_ZOOM = 18;

export type MapPin = {
  id: string;
  point: LatLng;
  label: string;
  tone: "plain" | "next" | "done" | "late";
};

type View = { cx: number; cy: number; z: number };

export type DayMapProps = {
  pins: MapPin[];
  /** Route in driving order (may start/end at the base). */
  path: LatLng[];
  me?: LatLng | null;
  base?: LatLng | null;
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  onLocate?: () => void;
  locating?: boolean;
  /** Static preview: no gestures, no controls. */
  still?: boolean;
  className?: string;
};

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, size] as const;
}

/** Remembers whether OSM tiles load here at all, across maps and re-opens. */
const tileHealth = { loaded: 0, failed: 0 };

function viewFor(points: LatLng[], w: number, h: number, still: boolean): View {
  const { center, zoom } = fitBounds(points, w, h, still ? 28 : 56, points.length <= 1 ? 14 : 15);
  const c = project(center, zoom);
  return { cx: c.x, cy: c.y, z: zoom };
}

/** Pick a round distance whose bar fits in ~90 px. */
function scaleBar(lat: number, z: number) {
  const metersPerPx = (156543.03392 * Math.cos((lat * Math.PI) / 180)) / 2 ** z;
  const milesPerPx = metersPerPx / 1609.344;
  const steps = [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 20, 50, 100];
  const miles = [...steps].reverse().find((m) => m / milesPerPx <= 90) ?? steps[0];
  return { px: Math.round(miles / milesPerPx), label: miles < 1 ? `${miles} mi` : `${miles} mi` };
}

export function DayMap({ pins, path, me, base, selectedId, onSelect, onLocate, locating, still, className }: DayMapProps) {
  const L = useTx();
  const dark = useDvs((s) => s.settings.theme === "dark");
  const [box, size] = useSize<HTMLDivElement>();
  const [view, setView] = useState<View | null>(null);
  const [mode, setMode] = useState<"auto" | "tiles" | "sketch">("auto");
  const [health, setHealth] = useState({ ...tileHealth });
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine !== false));

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  // Fit the view whenever the set of points (not just their order) changes.
  const fitPoints = useMemo(() => [...pins.map((p) => p.point), ...(base ? [base] : [])], [pins, base]);
  const fitKey = fitPoints.map((p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`).sort().join(";");
  const fit = useCallback(() => {
    if (size.w && size.h) setView(viewFor(fitPoints, size.w, size.h, !!still));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey, size.w, size.h, still]);
  useEffect(fit, [fit]);

  // Pan to the selected pin if it's off screen.
  useEffect(() => {
    if (!selectedId || !view || !size.w) return;
    const pin = pins.find((p) => p.id === selectedId);
    if (!pin) return;
    const p = project(pin.point, view.z);
    const x = p.x - view.cx + size.w / 2;
    const y = p.y - view.cy + size.h / 2;
    if (x < 40 || y < 40 || x > size.w - 40 || y > size.h - 40) setView({ ...view, cx: p.x, cy: p.y });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  const tilesBroken = health.failed >= 3 && health.loaded === 0;
  const sketch = mode === "sketch" || (mode === "auto" && (!online || tilesBroken));

  /* ---------------- gestures ---------------- */
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{ x: number; y: number; cx: number; cy: number; moved: boolean } | null>(null);
  const pinch = useRef<{ dist: number } | null>(null);
  const lastTap = useRef(0);

  const zoomAt = useCallback(
    (dir: 1 | -1, fx?: number, fy?: number) => {
      setView((v) => {
        if (!v) return v;
        const z = v.z + dir;
        if (z < MIN_ZOOM || z > MAX_ZOOM) return v;
        // Keep the world point under (fx, fy) in place.
        const ox = (fx ?? size.w / 2) - size.w / 2;
        const oy = (fy ?? size.h / 2) - size.h / 2;
        const f = 2 ** dir;
        const wx = v.cx + ox;
        const wy = v.cy + oy;
        return { z, cx: wx * f - ox, cy: wy * f - oy };
      });
    },
    [size.w, size.h],
  );

  const local = (event: { clientX: number; clientY: number }) => {
    const rect = box.current!.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const onPointerDown = (event: ReactPointerEvent) => {
    if (still || !view) return;
    if ((event.target as HTMLElement).closest("button,a")) return;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    const at = local(event);
    pointers.current.set(event.pointerId, at);
    if (pointers.current.size === 1) {
      drag.current = { x: at.x, y: at.y, cx: view.cx, cy: view.cy, moved: false };
    } else if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y) };
      drag.current = null;
    }
  };

  const onPointerMove = (event: ReactPointerEvent) => {
    if (!pointers.current.has(event.pointerId)) return;
    const at = local(event);
    pointers.current.set(event.pointerId, at);
    if (pinch.current && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const ratio = dist / pinch.current.dist;
      if (ratio > 1.45 || ratio < 0.69) {
        zoomAt(ratio > 1 ? 1 : -1, (a.x + b.x) / 2, (a.y + b.y) / 2);
        pinch.current = { dist };
      }
      return;
    }
    const d = drag.current;
    if (!d) return;
    const dx = at.x - d.x;
    const dy = at.y - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
    setView((v) => (v ? { ...v, cx: d.cx - dx, cy: d.cy - dy } : v));
  };

  const onPointerUp = (event: ReactPointerEvent) => {
    const d = drag.current;
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (pointers.current.size === 0) {
      drag.current = null;
      if (d && !d.moved) {
        const now = Date.now();
        if (now - lastTap.current < 300) {
          const at = local(event);
          zoomAt(1, at.x, at.y);
          lastTap.current = 0;
        } else lastTap.current = now;
      }
    }
  };

  useEffect(() => {
    const el = box.current;
    if (!el || still) return;
    let acc = 0;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      acc += event.deltaY;
      if (Math.abs(acc) < 60) return;
      const rect = el.getBoundingClientRect();
      zoomAt(acc < 0 ? 1 : -1, event.clientX - rect.left, event.clientY - rect.top);
      acc = 0;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [box, still, zoomAt]);

  /* ---------------- drawing ---------------- */
  const ready = view && size.w > 0 && size.h > 0;
  const toScreen = (p: LatLng) => {
    const w = project(p, view!.z);
    return { x: w.x - view!.cx + size.w / 2, y: w.y - view!.cy + size.h / 2 };
  };

  const tiles = useMemo(() => {
    if (!ready || sketch) return [];
    const { cx, cy, z } = view!;
    const n = 2 ** z;
    const x0 = Math.floor((cx - size.w / 2) / TILE_SIZE);
    const x1 = Math.floor((cx + size.w / 2) / TILE_SIZE);
    const y0 = Math.max(0, Math.floor((cy - size.h / 2) / TILE_SIZE));
    const y1 = Math.min(n - 1, Math.floor((cy + size.h / 2) / TILE_SIZE));
    const out: { key: string; src: string; left: number; top: number }[] = [];
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        const wx = ((tx % n) + n) % n;
        out.push({
          key: `${z}/${tx}/${ty}`,
          src: TILE_URL.replace("{z}", String(z)).replace("{x}", String(wx)).replace("{y}", String(ty)),
          left: Math.round(tx * TILE_SIZE - cx + size.w / 2),
          top: Math.round(ty * TILE_SIZE - cy + size.h / 2),
        });
      }
    }
    return out;
  }, [ready, sketch, view, size.w, size.h]);

  const line = ready && path.length > 1 ? path.map((p) => toScreen(p)).map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ") : "";
  const centerLat = ready ? unproject(view!.cx, view!.cy, view!.z).lat : 40.6;
  const scale = ready ? scaleBar(centerLat, view!.z) : null;

  const markTile = (ok: boolean) => {
    if (ok) tileHealth.loaded++;
    else tileHealth.failed++;
    setHealth({ ...tileHealth });
  };

  return (
    <div
      ref={box}
      dir="ltr"
      className={cn(
        "relative isolate overflow-hidden select-none",
        sketch ? "bg-surface-2" : dark ? "bg-[#1a2232]" : "bg-[#e8e4dc]",
        !still && "cursor-grab touch-none active:cursor-grabbing",
        className,
      )}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      aria-label={L("Map of the day's stops", "מפת העצירות של היום")}
      role={still ? "img" : "group"}
    >
      {/* Tiles or the offline schematic grid */}
      {sketch ? (
        <SketchGrid view={view} w={size.w} h={size.h} />
      ) : (
        <div className="absolute inset-0" style={dark ? { filter: "invert(1) hue-rotate(180deg) brightness(0.92) contrast(0.88) saturate(0.7)" } : undefined}>
          {tiles.map((tile) => (
            <img
              key={tile.key}
              src={tile.src}
              alt=""
              draggable={false}
              loading="eager"
              decoding="async"
              referrerPolicy="strict-origin-when-cross-origin"
              className="absolute max-w-none"
              style={{ left: tile.left, top: tile.top, width: TILE_SIZE, height: TILE_SIZE }}
              onLoad={() => markTile(true)}
              onError={(event) => {
                (event.currentTarget as HTMLImageElement).style.visibility = "hidden";
                markTile(false);
              }}
            />
          ))}
        </div>
      )}

      {/* Route line */}
      {line ? (
        <svg className="pointer-events-none absolute inset-0" width={size.w} height={size.h} aria-hidden>
          <polyline points={line} fill="none" stroke="white" strokeOpacity={sketch ? 0.9 : 0.95} strokeWidth={still ? 6 : 8} strokeLinecap="round" strokeLinejoin="round" />
          <polyline points={line} fill="none" stroke={BRAND_NAVY} strokeWidth={still ? 3 : 4} strokeLinecap="round" strokeLinejoin="round" />
          <polyline
            points={line}
            fill="none"
            stroke={BRAND_ORANGE}
            strokeWidth={still ? 1.2 : 1.6}
            strokeDasharray="2 9"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {still ? null : <animate attributeName="stroke-dashoffset" from="22" to="0" dur="1.4s" repeatCount="indefinite" />}
          </polyline>
        </svg>
      ) : null}

      {/* Base */}
      {ready && base ? (
        <div className="pointer-events-none absolute" style={{ left: toScreen(base).x, top: toScreen(base).y, transform: "translate(-50%,-50%)" }}>
          <span className="grid size-7 place-items-center rounded-lg border-2 border-white text-white shadow-md" style={{ background: BRAND_NAVY }}>
            <Home className="size-3.5" />
          </span>
        </div>
      ) : null}

      {/* Pins, later stops underneath earlier ones */}
      {ready
        ? [...pins].reverse().map((pin) => {
            const at = toScreen(pin.point);
            if (at.x < -40 || at.y < -60 || at.x > size.w + 40 || at.y > size.h + 40) return null;
            const selected = pin.id === selectedId;
            const color = pin.tone === "next" ? BRAND_ORANGE : pin.tone === "done" ? "#8494ab" : pin.tone === "late" ? "#e11d48" : BRAND_NAVY;
            const big = selected || pin.tone === "next";
            const px = still ? 22 : big ? 36 : 30;
            const Tag = still ? "span" : "button";
            return (
              <Tag
                key={pin.id}
                {...(still ? { "aria-hidden": true } : { type: "button" as const, onClick: () => onSelect?.(pin.id), "aria-label": pin.label })}
                className={cn("absolute block transition-transform", still && "pointer-events-none", selected && "z-10")}
                style={{ left: at.x, top: at.y, transform: "translate(-50%,-100%)", width: px, height: px * 1.25 }}
              >
                <svg viewBox="0 0 32 40" width={px} height={px * 1.25} className="drop-shadow-[0_2px_3px_rgba(0,0,0,0.35)]" aria-hidden>
                  <path d="M16 39c-1-3.6-3.5-7-6.6-10.3C5.4 24.5 2 21 2 15.5 2 7.5 8.3 1.5 16 1.5S30 7.5 30 15.5c0 5.5-3.4 9-7.4 13.2C19.5 32 17 35.4 16 39Z" fill={color} stroke="white" strokeWidth={selected ? 3 : 2} />
                </svg>
                <span
                  className="absolute inset-x-0 top-0 grid place-items-center font-mono font-extrabold text-white"
                  style={{ height: px * 0.98, fontSize: still ? 10 : big ? 15 : 13 }}
                >
                  {pin.tone === "done" ? <Check className={still ? "size-3" : "size-4"} strokeWidth={3} /> : pin.label.split(" ")[0]}
                </span>
              </Tag>
            );
          })
        : null}

      {/* Current position */}
      {ready && me ? (
        <div className="pointer-events-none absolute" style={{ left: toScreen(me).x, top: toScreen(me).y, transform: "translate(-50%,-50%)" }}>
          <span className="absolute -inset-3 animate-ping rounded-full bg-sky-500/30" />
          <span className="relative block size-4 rounded-full border-[3px] border-white bg-sky-500 shadow-md" />
        </div>
      ) : null}

      {/* Controls */}
      {!still && ready ? (
        <div className="absolute top-3 right-3 flex flex-col gap-2">
          <div className="flex flex-col overflow-hidden rounded-xl border border-line bg-surface/95 shadow-lg backdrop-blur">
            <MapButton label={L("Zoom in", "התקרב")} onClick={() => zoomAt(1)}>
              <Plus className="size-4" />
            </MapButton>
            <span className="h-px bg-line" />
            <MapButton label={L("Zoom out", "התרחק")} onClick={() => zoomAt(-1)}>
              <Minus className="size-4" />
            </MapButton>
          </div>
          <div className="flex flex-col overflow-hidden rounded-xl border border-line bg-surface/95 shadow-lg backdrop-blur">
            <MapButton label={L("Show all stops", "הצג את כל העצירות")} onClick={fit}>
              <Scan className="size-4" />
            </MapButton>
            {onLocate ? (
              <>
                <span className="h-px bg-line" />
                <MapButton label={L("Where am I", "איפה אני")} onClick={onLocate} active={!!me}>
                  <LocateFixed className={cn("size-4", locating && "animate-pulse")} />
                </MapButton>
              </>
            ) : null}
            <span className="h-px bg-line" />
            <MapButton
              label={sketch ? L("Show street map", "הצג מפת רחובות") : L("Show schematic", "הצג סכמה")}
              onClick={() => setMode(sketch ? "tiles" : "sketch")}
              active={sketch}
            >
              <Layers className="size-4" />
            </MapButton>
          </div>
        </div>
      ) : null}

      {/* Scale + offline note */}
      {!still && scale ? (
        <div className="pointer-events-none absolute bottom-2 left-2 flex flex-col items-start gap-1">
          {sketch ? (
            <span className="rounded-md bg-surface/90 px-2 py-1 text-[11px] font-semibold text-muted shadow-sm">
              {online ? L("Schematic view", "תצוגה סכמטית") : L("Offline: schematic view", "אין רשת: תצוגה סכמטית")}
            </span>
          ) : null}
          <span className="flex items-end gap-1.5 rounded-md bg-surface/85 px-1.5 py-1 text-[10px] font-bold text-fg shadow-sm">
            <span className="block h-1.5 border-x-2 border-b-2 border-fg" style={{ width: scale.px }} />
            {scale.label}
          </span>
        </div>
      ) : null}

      {/* Attribution: always, tiles or not (pins come from OSM data too) */}
      {still ? (
        <span className={cn("pointer-events-none absolute right-0 bottom-0 rounded-tl-md px-1.5 py-0.5 text-[9px] leading-tight", dark ? "bg-black/60 text-slate-200" : "bg-white/85 text-slate-700")}>
          © OpenStreetMap contributors
        </span>
      ) : (
        <a
          href={OSM_COPYRIGHT_URL}
          target="_blank"
          rel="noopener noreferrer"
          className={cn("absolute right-0 bottom-0 rounded-tl-md px-1.5 py-0.5 text-[10px] leading-tight", dark ? "bg-black/60 text-slate-200" : "bg-white/85 text-slate-700")}
        >
          © OpenStreetMap contributors
        </a>
      )}
    </div>
  );
}

function MapButton({ label, onClick, children, active }: { label: string; onClick: () => void; children: ReactNode; active?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className={cn("grid size-10 place-items-center text-fg hover:bg-surface-2", active && "text-accent")}
    >
      {children}
    </button>
  );
}

/** Offline background: a quiet grid every ~quarter tile, aligned to the world so it pans with the pins. */
function SketchGrid({ view, w, h }: { view: View | null; w: number; h: number }) {
  if (!view || !w || !h) return null;
  const step = TILE_SIZE / 2;
  const ox = -((view.cx - w / 2) % step);
  const oy = -((view.cy - h / 2) % step);
  return (
    <svg className="absolute inset-0 text-line" width={w} height={h} aria-hidden>
      <defs>
        <pattern id="dvs-sketch-minor" width={step / 4} height={step / 4} patternUnits="userSpaceOnUse" x={ox} y={oy}>
          <path d={`M ${step / 4} 0 L 0 0 0 ${step / 4}`} fill="none" stroke="currentColor" strokeOpacity="0.35" strokeWidth="0.5" />
        </pattern>
        <pattern id="dvs-sketch-major" width={step} height={step} patternUnits="userSpaceOnUse" x={ox} y={oy}>
          <rect width={step} height={step} fill="url(#dvs-sketch-minor)" />
          <path d={`M ${step} 0 L 0 0 0 ${step}`} fill="none" stroke="currentColor" strokeWidth="1" />
        </pattern>
      </defs>
      <rect width={w} height={h} fill="url(#dvs-sketch-major)" />
      {/* North arrow */}
      <g transform={`translate(${w - 28}, ${h - 46})`} className="text-muted">
        <path d="M0 -12 L6 6 L0 2 L-6 6 Z" fill="currentColor" />
        <text y="18" textAnchor="middle" fontSize="10" fontWeight="700" fill="currentColor">
          N
        </text>
      </g>
    </svg>
  );
}
