import { moneyShort } from "@/lib/dvs/calc";
import { cn } from "@/lib/cn";

/**
 * Small hand-drawn charts for the Money screen. Kept deliberately plain:
 * one accent series, one neutral series, labels in the margin.
 */

export function MonthBars({
  data,
  locale,
  revenueLabel,
  expenseLabel,
}: {
  data: { month: string; revenue: number; expenses: number }[];
  locale: string;
  revenueLabel: string;
  expenseLabel: string;
}) {
  const W = 320;
  const H = 140;
  const top = 16;
  const bottom = 22;
  const max = Math.max(1, ...data.map((d) => Math.max(d.revenue, d.expenses)));
  const slot = W / data.length;
  const bar = Math.min(18, slot / 3);
  const h = (v: number) => (Math.max(0, v) / max) * (H - top - bottom);
  const monthName = (key: string) => {
    const [y, m] = key.split("-").map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString(locale, { month: "short" });
  };
  return (
    <div>
      <div dir="ltr">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-40 w-full"
          role="img"
          aria-label={data.map((d) => `${d.month}: ${moneyShort(d.revenue)} / ${moneyShort(d.expenses)}`).join(", ")}
        >
          <line x1={0} x2={W} y1={H - bottom} y2={H - bottom} className="stroke-line" />
          {data.map((d, i) => {
            const cx = slot * i + slot / 2;
            const rh = h(d.revenue);
            const eh = h(d.expenses);
            return (
              <g key={d.month}>
                <rect x={cx - bar - 1} y={H - bottom - rh} width={bar} height={rh} rx={3} className="fill-accent">
                  <title>{`${revenueLabel}: ${moneyShort(d.revenue)}`}</title>
                </rect>
                <rect x={cx + 1} y={H - bottom - eh} width={bar} height={eh} rx={3} className="fill-surface-3 stroke-line">
                  <title>{`${expenseLabel}: ${moneyShort(d.expenses)}`}</title>
                </rect>
                {d.revenue > 0 ? (
                  <text x={cx - bar / 2 - 1} y={H - bottom - rh - 4} textAnchor="middle" className="fill-muted text-[9px] font-bold">
                    {moneyShort(d.revenue)}
                  </text>
                ) : null}
                <text x={cx} y={H - 6} textAnchor="middle" className="fill-faint text-[10px] font-semibold">
                  {monthName(d.month)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <div className="mt-1 flex gap-4 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-accent" /> {revenueLabel}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm border border-line bg-surface-3" /> {expenseLabel}
        </span>
      </div>
    </div>
  );
}

/** Horizontal share bars: label, bar, amount. */
export function ShareBars({ rows, tone = "accent" }: { rows: { id: string; label: string; amount: number }[]; tone?: "accent" | "muted" }) {
  const max = Math.max(1, ...rows.map((r) => r.amount));
  const total = rows.reduce((sum, r) => sum + r.amount, 0);
  return (
    <ul className="space-y-2">
      {rows.map((row) => (
        <li key={row.id} className="grid grid-cols-[minmax(5rem,8rem)_1fr_auto] items-center gap-2 text-sm">
          <span className="truncate text-muted">{row.label}</span>
          <span className="h-2.5 overflow-hidden rounded-full bg-surface-3">
            <span
              className={cn("block h-full rounded-full", tone === "accent" ? "bg-accent" : "bg-muted")}
              style={{ width: `${Math.max(2, (row.amount / max) * 100)}%` }}
            />
          </span>
          <span dir="ltr" className="font-mono text-xs font-bold">
            {moneyShort(row.amount)}
            {total > 0 ? <span className="ms-1 font-normal text-faint">{Math.round((row.amount / total) * 100)}%</span> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function ProgressBar({ value, max, marker }: { value: number; max: number; marker?: number }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  const mark = marker !== undefined && max > 0 ? Math.min(100, (marker / max) * 100) : null;
  return (
    <div className="relative h-3 overflow-hidden rounded-full bg-surface-3">
      <div className={cn("h-full rounded-full", pct >= 100 ? "bg-ok" : "bg-accent")} style={{ width: `${pct}%` }} />
      {mark !== null ? <div className="absolute inset-y-0 w-0.5 bg-fg/60" style={{ insetInlineStart: `${mark}%` }} /> : null}
    </div>
  );
}
