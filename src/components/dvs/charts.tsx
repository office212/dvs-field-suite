import { useId, useMemo, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { useDvs } from "@/lib/dvs/store";

/*
 * Small hand-rolled SVG charts. They scale with their container through
 * viewBox, take colors from the theme's CSS variables, and keep plot geometry
 * left-to-right (time reads the same way in both languages) while labels and
 * legends around them follow the page direction.
 */

/** Categorical hues, in fixed order; stepped separately for the dark surface. */
const SERIES_LIGHT = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
const SERIES_DARK = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263"];

export function useSeriesColors() {
  const theme = useDvs((state) => state.settings.theme);
  return theme === "dark" ? SERIES_DARK : SERIES_LIGHT;
}

/** Round an axis maximum up to 1, 2, 2.5 or 5 times a power of ten. */
export function niceMax(value: number) {
  if (!(value > 0)) return 1;
  const exp = 10 ** Math.floor(Math.log10(value));
  for (const step of [1, 2, 2.5, 5, 10]) if (value <= step * exp) return step * exp;
  return 10 * exp;
}

export type Series = { name: string; color: string };

export function Legend({ series, className }: { series: (Series & { dashed?: boolean })[]; className?: string }) {
  return (
    <ul className={cn("flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted", className)}>
      {series.map((item) => (
        <li key={item.name} className="flex items-center gap-1.5">
          <svg width="14" height="8" aria-hidden="true">
            {item.dashed ? (
              <line x1="0" y1="4" x2="14" y2="4" stroke={item.color} strokeWidth="2" strokeDasharray="3 2" />
            ) : (
              <rect width="14" height="8" rx="2" fill={item.color} />
            )}
          </svg>
          {item.name}
        </li>
      ))}
    </ul>
  );
}

function ChartFrame({
  readout,
  children,
  legend,
  tip,
  count,
  active,
  onActive,
  label,
}: {
  readout: ReactNode;
  children: ReactNode;
  legend?: ReactNode;
  /** Floating tooltip over the plot: x as a 0..1 share of the width, y as a 0..1 share of the height. */
  tip?: { x: number; y: number; text: ReactNode } | null;
  /** With count/active/onActive the plot takes arrow keys, Home and End. */
  count?: number;
  active?: number | null;
  onActive?: (index: number | null) => void;
  label?: string;
}) {
  function onKey(event: KeyboardEvent<HTMLDivElement>) {
    if (!onActive || !count) return;
    const rtl = document.documentElement.dir === "rtl";
    const current = active ?? -1;
    let next: number | null = null;
    if (event.key === "ArrowRight") next = rtl ? current - 1 : current + 1;
    else if (event.key === "ArrowLeft") next = rtl ? current + 1 : current - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = count - 1;
    else if (event.key === "Escape") {
      onActive(null);
      return;
    }
    if (next === null) return;
    event.preventDefault();
    onActive(Math.max(0, Math.min(count - 1, next < 0 ? count - 1 : next)));
  }
  return (
    <div>
      {legend}
      <p className="tabular mt-1 min-h-5 truncate text-xs font-semibold text-fg" aria-live="polite">
        {readout}
      </p>
      <div
        dir="ltr"
        className="relative mt-1 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-accent"
        tabIndex={onActive && count ? 0 : undefined}
        aria-label={onActive && count ? label : undefined}
        onKeyDown={onKey}
        onBlur={() => onActive?.(null)}
      >
        {children}
        {tip ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-lg border border-line bg-surface px-2 py-1 text-[11px] font-bold whitespace-nowrap text-fg shadow-lift"
            style={{ left: `${Math.max(8, Math.min(92, tip.x * 100))}%`, top: `calc(${Math.max(0, tip.y * 100)}% - 6px)` }}
          >
            {tip.text}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Column chart (single or stacked)                                    */
/* ------------------------------------------------------------------ */

export type ColumnDatum = { key: string; label: string; /** Full label for the hover readout. */ long?: string; values: number[] };

export function ColumnChart({
  title,
  data,
  series,
  format,
  height = 200,
  idleText,
  refLine,
}: {
  title: string;
  data: ColumnDatum[];
  series: Series[];
  format: (n: number) => string;
  height?: number;
  /** Readout shown when nothing is hovered. */
  idleText?: string;
  /** Dashed reference line, e.g. the average or a goal. */
  refLine?: { value: number; label: string };
}) {
  const titleId = useId();
  const [active, setActive] = useState<number | null>(null);
  const width = 600;
  const pad = { top: 8, right: 8, bottom: 24, left: 44 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const max = niceMax(Math.max(0, refLine?.value ?? 0, ...data.map((d) => d.values.reduce((a, b) => a + b, 0))));
  const slot = plotW / Math.max(1, data.length);
  const barW = Math.max(3, Math.min(36, slot - 2));
  // Thin out x labels so they never collide.
  const labelEvery = Math.max(1, Math.ceil(data.length / Math.floor(plotW / 34)));
  const ticks = [0, max / 2, max];

  const hovered = active !== null ? data[active] : undefined;
  const readout = hovered
    ? `${hovered.long ?? hovered.label} · ${series
        .map((s, i) => (series.length > 1 ? `${s.name} ${format(hovered.values[i] ?? 0)}` : format(hovered.values[i] ?? 0)))
        .join(" · ")}`
    : (idleText ?? "");
  const hoveredTotal = hovered ? hovered.values.reduce((a, b) => a + b, 0) : 0;
  const tip =
    hovered && active !== null
      ? {
          x: (pad.left + slot * active + slot / 2) / width,
          y: (pad.top + plotH - (hoveredTotal / max) * plotH) / height,
          text: format(hoveredTotal),
        }
      : null;

  return (
    <ChartFrame
      readout={readout}
      legend={series.length > 1 ? <Legend series={series} /> : undefined}
      tip={tip}
      count={data.length}
      active={active}
      onActive={setActive}
      label={title}
    >
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="block h-auto w-full"
        role="img"
        aria-labelledby={titleId}
        onMouseLeave={() => setActive(null)}
      >
        <title id={titleId}>{title}</title>
        {ticks.map((tick) => {
          const y = pad.top + plotH - (tick / max) * plotH;
          return (
            <g key={tick}>
              <line x1={pad.left} x2={width - pad.right} y1={y} y2={y} stroke="var(--color-line)" strokeWidth="1" strokeDasharray={tick === 0 ? undefined : "2 4"} />
              <text x={pad.left - 6} y={y + 4} textAnchor="end" fontSize="11" fill="var(--color-faint)" className="tabular">
                {format(tick)}
              </text>
            </g>
          );
        })}
        {data.map((datum, index) => {
          const cx = pad.left + slot * index + slot / 2;
          let base = pad.top + plotH;
          const total = datum.values.reduce((a, b) => a + b, 0);
          const segments = datum.values.map((value, segIndex) => {
            const h = (value / max) * plotH;
            if (h <= 0) return null;
            // 2px surface gap between stacked segments.
            const gap = segIndex > 0 ? 2 : 0;
            const y = base - h;
            const isTop = datum.values.slice(segIndex + 1).every((v) => v <= 0);
            const r = isTop ? Math.min(4, barW / 2, h) : 0;
            const x = cx - barW / 2;
            const segH = Math.max(0, h - gap);
            base = y;
            const path =
              r > 0
                ? `M${x},${y + segH + 0}V${y + r}Q${x},${y} ${x + r},${y}H${x + barW - r}Q${x + barW},${y} ${x + barW},${y + r}V${y + segH}Z`
                : `M${x},${y + segH}V${y}H${x + barW}V${y + segH}Z`;
            return (
              <path
                key={segIndex}
                d={path}
                fill={series[segIndex]?.color ?? "var(--color-accent)"}
                className="bar-grow"
                style={{ transformBox: "fill-box", animationDelay: `${Math.min(index, 20) * 18}ms` }}
                opacity={active === null || active === index ? 1 : 0.45}
              />
            );
          });
          return (
            <g key={datum.key}>
              {segments}
              {index % labelEvery === 0 ? (
                <text x={cx} y={height - 6} textAnchor="middle" fontSize="11" fill="var(--color-muted)">
                  {datum.label}
                </text>
              ) : null}
              <rect
                x={pad.left + slot * index}
                y={pad.top}
                width={slot}
                height={plotH + pad.bottom}
                fill="transparent"
                onMouseEnter={() => setActive(index)}
                onClick={() => setActive(index)}
              >
                <title>{`${datum.long ?? datum.label}: ${format(total)}`}</title>
              </rect>
            </g>
          );
        })}
        {refLine && refLine.value > 0 ? (
          <g aria-hidden="true">
            <line
              x1={pad.left}
              x2={width - pad.right}
              y1={pad.top + plotH - (refLine.value / max) * plotH}
              y2={pad.top + plotH - (refLine.value / max) * plotH}
              stroke="var(--color-navy)"
              strokeOpacity="0.55"
              strokeWidth="1.5"
              strokeDasharray="6 4"
            />
            <text x={width - pad.right} y={pad.top + plotH - (refLine.value / max) * plotH - 4} textAnchor="end" fontSize="10" fontWeight="700" fill="var(--color-muted)">
              {refLine.label}
            </text>
          </g>
        ) : null}
      </svg>
    </ChartFrame>
  );
}

/* ------------------------------------------------------------------ */
/* Line chart                                                          */
/* ------------------------------------------------------------------ */

export type LineSeries = Series & { values: (number | null)[]; dashed?: boolean };

export function LineChart({
  title,
  labels,
  longLabels,
  series,
  format,
  height = 200,
  idleText,
}: {
  title: string;
  labels: string[];
  longLabels?: string[];
  series: LineSeries[];
  format: (n: number) => string;
  height?: number;
  idleText?: string;
}) {
  const titleId = useId();
  const [active, setActive] = useState<number | null>(null);
  const width = 600;
  const pad = { top: 10, right: 16, bottom: 24, left: 44 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const all = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  const max = niceMax(Math.max(0, ...all));
  const count = labels.length;
  const xAt = (i: number) => pad.left + (count <= 1 ? plotW / 2 : (plotW * i) / (count - 1));
  const yAt = (v: number) => pad.top + plotH - (v / max) * plotH;
  const labelEvery = Math.max(1, Math.ceil(count / Math.floor(plotW / 40)));
  const ticks = [0, max / 2, max];

  const readout =
    active !== null
      ? `${longLabels?.[active] ?? labels[active]} · ${series
          .map((s) => `${s.name} ${s.values[active] === null || s.values[active] === undefined ? "—" : format(s.values[active] as number)}`)
          .join(" · ")}`
      : (idleText ?? "");

  function onMove(event: PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * width;
    const step = count <= 1 ? plotW : plotW / (count - 1);
    const index = Math.round((x - pad.left) / step);
    setActive(Math.max(0, Math.min(count - 1, index)));
  }

  const tipValues = active !== null ? series.map((s) => s.values[active]).filter((v): v is number => v !== null && v !== undefined) : [];
  const tip =
    active !== null && tipValues.length
      ? {
          x: xAt(active) / width,
          y: yAt(Math.max(...tipValues)) / height,
          text: series
            .filter((s) => s.values[active] !== null && s.values[active] !== undefined)
            .map((s) => format(s.values[active] as number))
            .join(" / "),
        }
      : null;

  return (
    <ChartFrame readout={readout} legend={<Legend series={series} />} tip={tip} count={count} active={active} onActive={setActive} label={title}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="block h-auto w-full touch-pan-y"
        role="img"
        aria-labelledby={titleId}
        onPointerMove={onMove}
        onPointerDown={onMove}
        onPointerLeave={(event) => {
          if (event.pointerType === "mouse") setActive(null);
        }}
      >
        <title id={titleId}>{title}</title>
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={pad.left} x2={width - pad.right} y1={yAt(tick)} y2={yAt(tick)} stroke="var(--color-line)" strokeDasharray={tick === 0 ? undefined : "2 4"} />
            <text x={pad.left - 6} y={yAt(tick) + 4} textAnchor="end" fontSize="11" fill="var(--color-faint)">
              {format(tick)}
            </text>
          </g>
        ))}
        {labels.map((label, i) =>
          i % labelEvery === 0 ? (
            <text key={`${label}-${i}`} x={xAt(i)} y={height - 6} textAnchor="middle" fontSize="11" fill="var(--color-muted)">
              {label}
            </text>
          ) : null,
        )}
        {active !== null ? <line x1={xAt(active)} x2={xAt(active)} y1={pad.top} y2={pad.top + plotH} stroke="var(--color-faint)" strokeWidth="1" /> : null}
        {series.map((s) => {
          // Break the line where a period has no data instead of drawing through it.
          let d = "";
          let pen = false;
          s.values.forEach((v, i) => {
            if (v === null) {
              pen = false;
              return;
            }
            d += `${pen ? "L" : "M"}${xAt(i)},${yAt(v)}`;
            pen = true;
          });
          return (
            <g key={s.name}>
              <path d={d} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" strokeDasharray={s.dashed ? "5 4" : undefined} />
              {s.values.map((v, i) =>
                v === null ? null : (
                  <circle key={i} cx={xAt(i)} cy={yAt(v)} r={active === i ? 5 : 4} fill={s.color} stroke="var(--color-surface)" strokeWidth="2" />
                ),
              )}
            </g>
          );
        })}
      </svg>
    </ChartFrame>
  );
}

/* ------------------------------------------------------------------ */
/* Horizontal bar list (HTML, so it mirrors naturally in RTL)          */
/* ------------------------------------------------------------------ */

export type BarRow = { id: string; label: string; value: number; display: string; hint?: string; color?: string };

export function BarList({ rows, title, max }: { rows: BarRow[]; title: string; max?: number }) {
  const top = max ?? Math.max(0, ...rows.map((row) => row.value));
  return (
    <ul aria-label={title} className="space-y-2.5">
      {rows.map((row, index) => (
        <li key={row.id}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate font-semibold">{row.label}</span>
            <span className="tabular shrink-0 font-mono text-xs font-bold text-fg">
              {row.display}
              {row.hint ? <span className="ms-1.5 font-sans font-medium text-faint">{row.hint}</span> : null}
            </span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-surface-3">
            <div
              className="h-full rounded-full transition-[width] duration-500"
              style={{
                width: `${top > 0 ? Math.max(2, (row.value / top) * 100) : 0}%`,
                background: row.color ?? "var(--color-accent)",
                transitionDelay: `${index * 30}ms`,
              }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------------ */
/* Donut                                                               */
/* ------------------------------------------------------------------ */

export type Slice = { id: string; label: string; value: number; color: string };

export function Donut({
  title,
  slices,
  format,
  centerLabel,
}: {
  title: string;
  slices: Slice[];
  format: (n: number) => string;
  centerLabel: string;
}) {
  const titleId = useId();
  const [active, setActive] = useState<string | null>(null);
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  // A 2px surface gap between slices, expressed in arc length.
  const gap = slices.length > 1 ? 1.4 : 0;

  const arcs = useMemo(() => {
    let offset = 0;
    return slices.map((slice) => {
      const length = total > 0 ? (slice.value / total) * circumference : 0;
      const arc = { ...slice, length: Math.max(0, length - gap), offset };
      offset += length;
      return arc;
    });
  }, [slices, total, circumference, gap]);

  const focus = slices.find((slice) => slice.id === active);

  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
      <svg viewBox="0 0 120 120" className="size-40 shrink-0" role="img" aria-labelledby={titleId} onMouseLeave={() => setActive(null)}>
        <title id={titleId}>{title}</title>
        <circle cx="60" cy="60" r={radius} fill="none" stroke="var(--color-surface-3)" strokeWidth="14" />
        <g transform="rotate(-90 60 60)">
          {arcs.map((arc) => (
            <circle
              key={arc.id}
              cx="60"
              cy="60"
              r={radius}
              fill="none"
              stroke={arc.color}
              strokeWidth={active === arc.id ? 17 : 14}
              strokeDasharray={`${arc.length} ${circumference - arc.length}`}
              strokeDashoffset={-arc.offset}
              onMouseEnter={() => setActive(arc.id)}
              onClick={() => setActive(arc.id)}
            >
              <title>{`${arc.label}: ${format(arc.value)}`}</title>
            </circle>
          ))}
        </g>
        <text x="60" y="58" textAnchor="middle" fontSize="15" fontWeight="700" fill="var(--color-fg)" className="tabular">
          {format(focus ? focus.value : total)}
        </text>
        <text x="60" y="74" textAnchor="middle" fontSize="9" fill="var(--color-muted)">
          {focus ? focus.label : centerLabel}
        </text>
      </svg>
      <ul className="w-full min-w-0 flex-1 space-y-1.5">
        {slices.map((slice) => (
          <li key={slice.id}>
            <button
              type="button"
              onClick={() => setActive(active === slice.id ? null : slice.id)}
              className={cn("flex min-h-9 w-full items-center gap-2 rounded-lg px-2 text-start text-sm", active === slice.id && "bg-surface-2")}
            >
              <span className="size-3 shrink-0 rounded-sm" style={{ background: slice.color }} aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate font-semibold">{slice.label}</span>
              <span className="tabular font-mono text-xs font-bold">{format(slice.value)}</span>
              <span className="tabular w-10 text-end font-mono text-xs text-faint">{total > 0 ? `${Math.round((slice.value / total) * 100)}%` : ""}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Progress ring                                                       */
/* ------------------------------------------------------------------ */

export function ProgressRing({
  value,
  marker,
  title,
  size = 112,
  children,
}: {
  /** 0..1 (values above 1 show a full ring). */
  value: number;
  /** Optional 0..1 tick, e.g. where the straight-line pace should be today. */
  marker?: number;
  title: string;
  size?: number;
  children?: ReactNode;
}) {
  const titleId = useId();
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(1, value));
  const markerAngle = marker !== undefined ? Math.max(0, Math.min(1, marker)) * 2 * Math.PI - Math.PI / 2 : null;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" className="size-full" role="img" aria-labelledby={titleId}>
        <title id={titleId}>{title}</title>
        <circle cx="50" cy="50" r={radius} fill="none" stroke="var(--color-surface-3)" strokeWidth="8" />
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke={value >= 1 ? "var(--color-ok)" : "var(--color-accent)"}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={`${clamped * circumference} ${circumference}`}
          transform="rotate(-90 50 50)"
          style={{ transition: "stroke-dasharray 600ms cubic-bezier(0.2, 0.8, 0.2, 1)" }}
        />
        {markerAngle !== null ? (
          <line
            x1={50 + Math.cos(markerAngle) * 36}
            y1={50 + Math.sin(markerAngle) * 36}
            x2={50 + Math.cos(markerAngle) * 50}
            y2={50 + Math.sin(markerAngle) * 50}
            stroke="var(--color-fg)"
            strokeWidth="2"
            strokeLinecap="round"
          />
        ) : null}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Data table fallback                                                 */
/* ------------------------------------------------------------------ */

/** Collapsible table view of a chart's numbers, for screen readers and exact values. */
export function DataTable({ summary, head, rows }: { summary: string; head: string[]; rows: (string | number)[][] }) {
  return (
    <details className="mt-3 text-xs">
      <summary className="inline-flex min-h-9 cursor-pointer items-center font-semibold text-muted">{summary}</summary>
      <div className="mt-1 overflow-x-auto">
        <table className="tabular w-full text-start">
          <thead>
            <tr className="text-faint">
              {head.map((cell) => (
                <th key={cell} className="py-1 pe-3 text-start font-semibold">
                  {cell}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index} className="border-t border-line">
                {row.map((cell, cellIndex) => (
                  <td key={cellIndex} className={cn("py-1 pe-3", cellIndex > 0 && "font-mono")}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

/* ------------------------------------------------------------------ */
/* Sparkline                                                           */
/* ------------------------------------------------------------------ */

/** Tiny trend line for a stat tile. Gaps (null) break the line. */
export function Sparkline({
  values,
  title,
  color = "var(--color-accent)",
  className,
}: {
  values: (number | null)[];
  title: string;
  color?: string;
  className?: string;
}) {
  const nums = values.filter((v): v is number => v !== null);
  if (nums.length < 2) return null;
  const w = 100;
  const h = 28;
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const span = max - min || 1;
  const x = (i: number) => (values.length <= 1 ? w / 2 : (w * i) / (values.length - 1));
  const y = (v: number) => h - 3 - ((v - min) / span) * (h - 6);
  let d = "";
  let pen = false;
  values.forEach((v, i) => {
    if (v === null) {
      pen = false;
      return;
    }
    d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
    pen = true;
  });
  const lastIndex = values.map((v) => v !== null).lastIndexOf(true);
  const last = values[lastIndex] as number;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className={cn("block h-7 w-full", className)} role="img" aria-label={title}>
      <title>{title}</title>
      <path d={d} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <circle cx={x(lastIndex)} cy={y(last)} r="2.5" fill={color} />
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Change badge                                                        */
/* ------------------------------------------------------------------ */

/** "+12%" / "−8%" against a comparison period. `good` flips the colours for costs. */
export function DeltaBadge({ value, label, good = "up" }: { value: number | null | undefined; label: string; good?: "up" | "down" }) {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  const pct = Math.round(value * 100);
  const up = pct > 0;
  const flat = pct === 0;
  const tone = flat ? "text-muted" : up === (good === "up") ? "text-ok" : "text-danger";
  return (
    <span className={cn("tabular inline-flex items-center gap-0.5 font-mono text-[11px] font-bold", tone)} title={label}>
      <span aria-hidden="true">{flat ? "±" : up ? "▲" : "▼"}</span>
      <span dir="ltr">{`${up ? "+" : flat ? "" : "−"}${Math.abs(pct)}%`}</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Heat list                                                           */
/* ------------------------------------------------------------------ */

export type HeatRow = { id: string; label: string; value: number; display: string; hint?: string };

/** Ranked tiles whose fill deepens with the value: a quick "where's the money" map without a map. */
export function HeatList({ rows, title, limit = 12 }: { rows: HeatRow[]; title: string; limit?: number }) {
  const [all, setAll] = useState(false);
  const top = Math.max(0, ...rows.map((row) => row.value));
  const shown = all ? rows : rows.slice(0, limit);
  return (
    <div>
      <ol aria-label={title} className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
        {shown.map((row, index) => {
          const share = top > 0 ? row.value / top : 0;
          return (
            <li
              key={row.id}
              className="relative min-w-0 overflow-hidden rounded-lg border border-line px-2.5 py-2"
              style={{ background: `color-mix(in oklab, var(--color-accent) ${Math.round(8 + share * 52)}%, var(--color-surface))` }}
            >
              <span className="flex items-baseline justify-between gap-2">
                <span className="min-w-0 truncate text-sm font-bold text-fg">
                  <span className="me-1 font-mono text-[10px] text-fg/60">{index + 1}</span>
                  {row.label}
                </span>
              </span>
              <span className="tabular mt-0.5 flex items-baseline justify-between gap-2 font-mono text-xs">
                <span className="font-bold text-fg">{row.display}</span>
                {row.hint ? <span className="truncate text-fg/70">{row.hint}</span> : null}
              </span>
            </li>
          );
        })}
      </ol>
      {rows.length > limit ? (
        <button type="button" className="mt-2 min-h-9 text-xs font-bold text-accent" onClick={() => setAll((v) => !v)}>
          {all ? "−" : `+${rows.length - limit}`}
        </button>
      ) : null}
    </div>
  );
}
