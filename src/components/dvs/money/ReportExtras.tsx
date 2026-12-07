import { CalendarClock, FileDown, HandHeart, Landmark, TableProperties } from "lucide-react";
import { useMemo } from "react";
import { cn } from "@/lib/cn";
import { daysBetweenISO, formatISODate, money, moneyShort, todayISO } from "@/lib/dvs/calc";
import { download } from "@/lib/dvs/exporters";
import { estTaxPct, monthlyPnl, monthlyPnlCsv, quarterlyEstimate, SE_RATE, tipsReport, type Period } from "@/lib/dvs/ledger";
import { useDvs } from "@/lib/dvs/store";
import { localeOf, useTx } from "@/lib/dvs/tx";
import type { Job } from "@/lib/dvs/types";
import { ColumnChart } from "../charts";
import { Badge, Btn, NumberInput, Section } from "../ui";

/** Twelve months of the year side by side: sales, expenses, profit and margin. */
export function MonthlyPnlTable({ jobs, year }: { jobs: Job[]; year: number }) {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang);
  const expenses = useDvs((state) => state.expenses);
  const locale = localeOf(lang);
  const rows = useMemo(() => monthlyPnl(jobs, expenses, year), [jobs, expenses, year]);
  const today = todayISO();
  // From the first month with any activity through this month (or the last active one).
  const active = (r: (typeof rows)[number]) => r.pnl.jobCount > 0 || r.pnl.expenseTotal > 0;
  const first = rows.findIndex(active);
  const shown = first < 0 ? [] : rows.slice(first).filter((r) => r.month <= today.slice(0, 7) || active(r));
  const sum = shown.reduce(
    (acc, r) => ({ sales: acc.sales + r.pnl.netSales + r.pnl.tips, exp: acc.exp + r.pnl.expenseTotal, net: acc.net + r.pnl.net, jobs: acc.jobs + r.pnl.jobCount }),
    { sales: 0, exp: 0, net: 0, jobs: 0 },
  );
  const monthName = (key: string) => new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, 1).toLocaleDateString(locale, { month: "short" });
  const best = shown.reduce<(typeof shown)[number] | null>((top, r) => (!top || r.pnl.net > top.pnl.net ? r : top), null);

  return (
    <Section
      title={L("Profit & loss by month · {y}", "רווח והפסד לפי חודש · {y}", { y: year })}
      icon={<TableProperties />}
      action={
        <Btn size="sm" tone="ghost" onClick={() => download(`dvs-pnl-by-month-${year}.csv`, monthlyPnlCsv(rows), "text/csv")}>
          <FileDown className="size-3.5" /> CSV
        </Btn>
      }
    >
      {shown.length === 0 ? (
        <p className="text-sm text-muted">{L("Nothing recorded this year yet.", "עדיין לא נרשם כלום השנה.")}</p>
      ) : (
        <>
          <ColumnChart
            title={L("Net profit per month", "רווח נקי לפי חודש")}
            data={shown.map((r) => ({ key: r.month, label: monthName(r.month), long: monthName(r.month), values: [Math.max(0, r.pnl.net)] }))}
            series={[{ name: L("Net profit", "רווח נקי"), color: "var(--color-ok)" }]}
            format={moneyShort}
            height={150}
            idleText={best ? L("Best month: {m}, {a}", "החודש הטוב ביותר: {m}, {a}", { m: monthName(best.month), a: moneyShort(best.pnl.net) }) : undefined}
          />
          <div className="mt-3 overflow-x-auto">
            <table className="tabular w-full min-w-[28rem] text-sm">
              <thead>
                <tr className="text-xs text-faint">
                  <th className="py-1 text-start font-semibold">{L("Month", "חודש")}</th>
                  <th className="py-1 text-end font-semibold">{L("Jobs", "עבודות")}</th>
                  <th className="py-1 text-end font-semibold">{L("Income", "הכנסה")}</th>
                  <th className="py-1 text-end font-semibold">{L("Expenses", "הוצאות")}</th>
                  <th className="py-1 text-end font-semibold">{L("Net", "נטו")}</th>
                  <th className="py-1 text-end font-semibold">%</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {shown.map((r) => (
                  <tr key={r.month} className={cn(r.month === today.slice(0, 7) && "bg-accent-soft/40")}>
                    <td className="py-1.5 text-start">{monthName(r.month)}</td>
                    <td className="py-1.5 text-end font-mono">{r.pnl.jobCount}</td>
                    <td dir="ltr" className="py-1.5 text-end font-mono">
                      {moneyShort(r.pnl.netSales + r.pnl.tips)}
                    </td>
                    <td dir="ltr" className="py-1.5 text-end font-mono text-muted">
                      {moneyShort(r.pnl.expenseTotal)}
                    </td>
                    <td dir="ltr" className={cn("py-1.5 text-end font-mono font-bold", r.pnl.net < 0 ? "text-danger" : "text-ok")}>
                      {moneyShort(r.pnl.net)}
                    </td>
                    <td className="py-1.5 text-end font-mono text-xs text-faint">{r.pnl.margin ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-line font-bold">
                  <td className="py-2 text-start">{L("Total", "סה״כ")}</td>
                  <td className="py-2 text-end font-mono">{sum.jobs}</td>
                  <td dir="ltr" className="py-2 text-end font-mono">
                    {moneyShort(sum.sales)}
                  </td>
                  <td dir="ltr" className="py-2 text-end font-mono">
                    {moneyShort(sum.exp)}
                  </td>
                  <td dir="ltr" className={cn("py-2 text-end font-mono", sum.net < 0 ? "text-danger" : "text-ok")}>
                    {moneyShort(sum.net)}
                  </td>
                  <td className="py-2 text-end font-mono text-xs">{sum.sales > 0 ? Math.round((sum.net / sum.sales) * 100) : "—"}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}
    </Section>
  );
}

/** Tips in the selected period: how much, how often, and who tips best. */
export function TipsReport({ jobs, period, name }: { jobs: Job[]; period: Period; name: string }) {
  const L = useTx();
  const report = useMemo(() => tipsReport(jobs, period), [jobs, period]);
  return (
    <Section title={L("Tips · {p}", "טיפים · {p}", { p: name })} icon={<HandHeart />}>
      {report.count === 0 ? (
        <p className="text-sm text-muted">{L("No tips recorded in this period.", "לא נרשמו טיפים בתקופה הזו.")}</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Mini label={L("Total", "סה״כ")} value={money(report.total)} />
            <Mini label={L("Tipped jobs", "עבודות עם טיפ")} value={`${report.count}/${report.jobs}`} hint={`${Math.round(report.rate * 100)}%`} />
            <Mini label={L("Average tip", "טיפ ממוצע")} value={money(report.average)} />
            <Mini label={L("Of sales", "מהמכירות")} value={`${(report.pctOfSales * 100).toFixed(1)}%`} />
          </div>
          {report.top.length ? (
            <ul className="mt-3 divide-y divide-line text-sm">
              {report.top.map((row) => (
                <li key={row.name} className="flex justify-between gap-3 py-1.5">
                  <span className="truncate">{row.name}</span>
                  <span dir="ltr" className="font-mono font-bold">
                    {money(row.amount)}
                    {row.count > 1 ? <span className="ms-1 text-xs font-normal text-faint">×{row.count}</span> : null}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          <p className="mt-2 text-xs text-faint">{L("Tips are income: they're in the P&L above.", "טיפים הם הכנסה: הם כלולים ברווח והפסד למעלה.")}</p>
        </>
      )}
    </Section>
  );
}

function Mini({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border border-line bg-bg px-3 py-2">
      <p className="truncate text-[10px] font-bold tracking-widest text-faint uppercase">{label}</p>
      <p dir="ltr" className="text-start font-mono text-base font-bold">
        {value}
        {hint ? <span className="ms-1.5 text-xs font-normal text-muted">{hint}</span> : null}
      </p>
    </div>
  );
}

/**
 * Quarterly estimated tax: what to put aside from each quarter's profit,
 * with the IRS due dates. A planning guide, not tax advice.
 */
export function TaxHelper({ jobs, year }: { jobs: Job[]; year: number }) {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang);
  const settings = useDvs((state) => state.settings);
  const patchSettings = useDvs((state) => state.patchSettings);
  const expenses = useDvs((state) => state.expenses);
  const locale = localeOf(lang);
  const today = todayISO();
  const pct = estTaxPct(settings);
  const est = useMemo(() => quarterlyEstimate(jobs, expenses, year, pct, today), [jobs, expenses, year, pct, today]);
  const next = est.next;

  return (
    <Section title={L("Quarterly estimated tax · {y}", "מקדמות מס רבעוניות · {y}", { y: year })} icon={<Landmark />}>
      {next ? (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-navy px-4 py-3 text-white">
          <div>
            <p className="text-[11px] font-bold tracking-widest uppercase opacity-80">
              {L("Next payment · Q{q}", "התשלום הבא · רבעון {q}", { q: next.q })}
            </p>
            <p className="text-sm">
              <CalendarClock className="me-1 inline size-4 align-[-3px]" />
              {formatISODate(next.due, locale)} ·{" "}
              {L("in {n} days", "בעוד {n} ימים", { n: Math.max(0, daysBetweenISO(today, next.due)) })}
            </p>
          </div>
          <p dir="ltr" className="font-mono text-2xl font-extrabold">
            {money(next.total)}
          </p>
        </div>
      ) : null}
      <div className="overflow-x-auto">
        <table className="tabular w-full min-w-[26rem] text-sm">
          <thead>
            <tr className="text-xs text-faint">
              <th className="py-1 text-start font-semibold">{L("Quarter", "רבעון")}</th>
              <th className="py-1 text-end font-semibold">{L("Profit", "רווח")}</th>
              <th className="py-1 text-end font-semibold">{L("SE tax", "מס עצמאים")}</th>
              <th className="py-1 text-end font-semibold">{L("Income tax", "מס הכנסה")}</th>
              <th className="py-1 text-end font-semibold">{L("Set aside", "להפריש")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {est.quarters.map((q) => (
              <tr key={q.q} className={cn(!q.started && "text-faint")}>
                <td className="py-2 text-start">
                  Q{q.q}{" "}
                  <span className="text-xs text-faint">
                    {L("due", "עד")} {new Date(`${q.due}T12:00:00`).toLocaleDateString(locale, { month: "short", day: "numeric" })}
                  </span>
                  {q.past && q.started ? (
                    <span className="ms-1">
                      <Badge>{L("past", "עבר")}</Badge>
                    </span>
                  ) : null}
                </td>
                <td dir="ltr" className="py-2 text-end font-mono">
                  {moneyShort(q.net)}
                </td>
                <td dir="ltr" className="py-2 text-end font-mono">
                  {moneyShort(q.se)}
                </td>
                <td dir="ltr" className="py-2 text-end font-mono">
                  {moneyShort(q.income)}
                </td>
                <td dir="ltr" className="py-2 text-end font-mono font-bold">
                  {money(q.total)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-line font-bold">
              <td className="py-2 text-start" colSpan={4}>
                {L("Year so far", "השנה עד כה")}
              </td>
              <td dir="ltr" className="py-2 text-end font-mono">
                {money(est.yearTotal)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="mt-3 grid items-end gap-3 sm:grid-cols-[10rem_1fr]">
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium text-muted">{L("Income tax %", "מס הכנסה %")}</span>
          <NumberInput value={pct} step={1} ariaLabel={L("Income tax %", "מס הכנסה %")} onChange={(n) => patchSettings({ estTaxPct: Math.max(0, Math.min(60, n)) })} />
        </label>
        <p className="text-xs text-faint">
          {L(
            "Self-employment tax is {se}% of profit (15.3% on 92.35%). Income tax uses your rate: federal plus NY/NJ. A guide for setting money aside — check the real numbers with your accountant.",
            "מס עצמאים (SE) הוא {se}% מהרווח (15.3% על 92.35%). מס ההכנסה לפי השיעור שלך: פדרלי ועוד NY/NJ. מדריך להפרשה — את המספרים המדויקים בדקו עם רואה החשבון.",
            { se: (SE_RATE * 100).toFixed(1) },
          )}
        </p>
      </div>
    </Section>
  );
}
