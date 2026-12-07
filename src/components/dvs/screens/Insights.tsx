import { cn } from "@/lib/cn";
import { achievements } from "@/lib/dvs/achievements";
import { Trophy } from "lucide-react";
import { BarChart3, ClipboardCopy, FileDown, Lightbulb, MapPin, Telescope } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { create } from "zustand";
import {
  bandName,
  buildFindings,
  buildInsights,
  clockHours,
  discountStats,
  estimateConversion,
  FLOW_BANDS,
  forecastNextMonth,
  insightsCsvRows,
  repeatStats,
  ticketTrend,
  topClients,
  townHeat,
  upsellStats,
  weekdayRevenue,
  yearOverYear,
  yoyDeltas,
  RANGE_IDS,
  rangeLabel,
  type Insights,
  type RangeId,
} from "@/lib/dvs/analytics";
import { formatDuration, formatISODate, money, moneyShort, todayISO } from "@/lib/dvs/calc";
import { registerCommands } from "@/lib/dvs/commands";
import { download, toCsv } from "@/lib/dvs/exporters";
import { planVisits } from "@/lib/dvs/plans";
import { copyText } from "@/lib/dvs/share";
import { useDvs } from "@/lib/dvs/store";
import { localeOf, tx, useTx } from "@/lib/dvs/tx";
import type { FlowBand, UiLang } from "@/lib/dvs/types";
import { RecapBanner } from "../recap";
import { BarList, ColumnChart, DataTable, DeltaBadge, Donut, HeatList, LineChart, useSeriesColors, type ColumnDatum } from "../charts";
import { tierName } from "@/lib/dvs/achievements";
import { Btn, EmptyState, PageTitle, Section, Segment, StatCard } from "../ui";

/** The selected range lives outside the persisted store so palette commands can set it. */
const useInsightsRange = create<{ range: RangeId; setRange: (range: RangeId) => void }>()((set) => ({
  range: "12m",
  setRange: (range) => set({ range }),
}));

registerCommands((lang) => {
  const { setScreen } = useDvs.getState();
  const group = tx(lang, "Insights", "תובנות");
  return RANGE_IDS.map((range) => ({
    id: `insights-${range}`,
    group,
    title: `${group}: ${rangeLabel(range, lang)}`,
    keywords: "insights analytics report stats revenue chart",
    run: () => {
      useInsightsRange.getState().setRange(range);
      setScreen("insights");
    },
  }));
});

/* ------------------------------------------------------------------ */
/* Label helpers                                                       */
/* ------------------------------------------------------------------ */

function weekdayNames(lang: UiLang, style: "short" | "long") {
  // 4 Jan 2026 is a Sunday.
  return Array.from({ length: 7 }, (_, day) => new Date(2026, 0, 4 + day).toLocaleDateString(localeOf(lang), { weekday: style }));
}

function periodLabels(key: string, lang: UiLang) {
  const locale = localeOf(lang);
  if (key.length === 7) {
    const [y, m] = key.split("-").map(Number);
    const date = new Date(y || 2026, (m || 1) - 1, 1);
    return {
      label: date.toLocaleDateString(locale, { month: "short" }),
      long: date.toLocaleDateString(locale, { month: "long", year: "numeric" }),
    };
  }
  const [y, m, d] = key.split("-").map(Number);
  const date = new Date(y || 2026, (m || 1) - 1, d || 1);
  return {
    label: date.toLocaleDateString(locale, { month: "numeric", day: "numeric" }),
    long: tx(lang, "Week of {date}", "שבוע של {date}", { date: date.toLocaleDateString(locale, { month: "short", day: "numeric" }) }),
  };
}

function hourLabel(hour: number, lang: UiLang) {
  const d = new Date(2026, 0, 1, hour);
  return d.toLocaleTimeString(localeOf(lang), { hour: "numeric" });
}

const pct = (n: number) => `${Math.round(n * 100)}%`;

const BAND_COLOR: Record<FlowBand, string> = {
  critical: "var(--color-danger)",
  poor: "color-mix(in oklab, var(--color-danger) 60%, var(--color-warn))",
  marginal: "var(--color-warn)",
  good: "color-mix(in oklab, var(--color-ok) 70%, var(--color-surface))",
  excellent: "var(--color-ok)",
};

/** Plain-text summary for pasting into notes or sending to an accountant. */
function summaryText(data: Insights, findings: string[], lang: UiLang, range: RangeId, businessName: string, extra: string[] = []) {
  const L = (en: string, he: string) => tx(lang, en, he);
  const { kpis } = data;
  const lines = [
    `${businessName || "Dryer Vent Services"} — ${L("Insights", "תובנות")} (${rangeLabel(range, lang)})`,
    `${L("Revenue", "הכנסות")}: ${money(kpis.revenue)}`,
    `${L("Jobs", "עבודות")}: ${kpis.jobs}`,
    `${L("Average ticket", "ממוצע לעבודה")}: ${money(kpis.avgTicket)}`,
    `${L("Collected", "נגבה")}: ${money(kpis.collected)}${kpis.collectionRate !== null ? ` (${pct(kpis.collectionRate)})` : ""}`,
    `${L("Outstanding", "פתוח")}: ${money(kpis.outstanding)}`,
    `${L("Expenses", "הוצאות")}: ${money(kpis.expenses)}`,
    `${L("Profit", "רווח")}: ${money(kpis.profit)}`,
  ];
  lines.push(...extra);
  if (data.areas.length) {
    lines.push("", L("By area", "לפי אזור"));
    for (const area of data.areas) lines.push(`- ${area.label}: ${money(area.value)} (${area.count})`);
  }
  if (findings.length) {
    lines.push("", L("Findings", "ממצאים"));
    for (const finding of findings) lines.push(`- ${finding}`);
  }
  return lines.join("\n");
}

/* ------------------------------------------------------------------ */
/* Screen                                                              */
/* ------------------------------------------------------------------ */

export function InsightsScreen() {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang);
  const businessName = useDvs((state) => state.settings.businessName);
  const archive = useDvs((state) => state.archive);
  const expenses = useDvs((state) => state.expenses);
  const appointments = useDvs((state) => state.appointments);
  const plans = useDvs((state) => state.plans);
  const reminderMonths = useDvs((state) => state.settings.reminderMonths);
  const [weekdayMode, setWeekdayMode] = useState<"jobs" | "revenue">("jobs");
  const loadSample = useDvs((state) => state.loadSample);
  const setScreen = useDvs((state) => state.setScreen);
  const range = useInsightsRange((state) => state.range);
  const setRange = useInsightsRange((state) => state.setRange);
  const colors = useSeriesColors();
  const today = todayISO();

  const data = useMemo(
    () => buildInsights(archive, expenses, appointments, range, today, lang),
    [archive, expenses, appointments, range, today, lang],
  );
  const shortDays = useMemo(() => weekdayNames(lang, "short"), [lang]);
  const longDays = useMemo(() => weekdayNames(lang, "long"), [lang]);
  const findings = useMemo(() => buildFindings(data, lang, longDays), [data, lang, longDays]);
  const deltas = useMemo(() => yoyDeltas(archive, expenses, range, today, data.kpis), [archive, expenses, range, today, data.kpis]);
  const yoy = useMemo(() => yearOverYear(archive, today), [archive, today]);
  const towns = useMemo(() => townHeat(data.jobs, lang), [data.jobs, lang]);
  const upsell = useMemo(() => upsellStats(data.jobs, lang), [data.jobs, lang]);
  const repeat = useMemo(() => repeatStats(archive, data.jobs), [archive, data.jobs]);
  const conversion = useMemo(() => estimateConversion(archive, data.jobs), [archive, data.jobs]);
  const discounts = useMemo(() => discountStats(data.jobs), [data.jobs]);
  const top = useMemo(() => topClients(data.jobs), [data.jobs]);
  const weekdayMoney = useMemo(() => weekdayRevenue(data.jobs), [data.jobs]);
  const tickets = useMemo(() => ticketTrend(data.months), [data.months]);
  const forecast = useMemo(
    () => forecastNextMonth(archive, appointments, plans, (index, from, to) => (plans[index] ? planVisits(plans[index], from, to) : []), reminderMonths || 12, today),
    [archive, appointments, plans, reminderMonths, today],
  );
  const usingClock = data.hours.every((n) => n === 0);
  const hoursSource = usingClock ? clockHours(data.jobs) : data.hours;
  const extraLines = [
    upsell.rate !== null ? `${L("Upsell rate", "שיעור מכירת תוספות")}: ${pct(upsell.rate)}` : "",
    repeat.repeatRate !== null ? `${L("Repeat clients", "לקוחות חוזרים")}: ${pct(repeat.repeatRate)}` : "",
    `${L("Next month forecast", "תחזית לחודש הבא")}: ${money(forecast.total)}`,
  ].filter(Boolean);

  const revenueColumns: ColumnDatum[] = useMemo(
    () => data.months.map((bucket) => ({ key: bucket.key, ...periodLabels(bucket.key, lang), values: [bucket.paid, bucket.due] })),
    [data.months, lang],
  );

  const hourColumns: ColumnDatum[] = useMemo(() => {
    const used = hoursSource.map((count, hour) => (count > 0 ? hour : -1)).filter((hour) => hour >= 0);
    if (used.length === 0) return [];
    const from = Math.min(7, ...used);
    const to = Math.max(18, ...used);
    return Array.from({ length: to - from + 1 }, (_, i) => {
      const hour = from + i;
      return { key: String(hour), label: hourLabel(hour, lang), values: [hoursSource[hour] ?? 0] };
    });
  }, [hoursSource, lang]);

  const measured = FLOW_BANDS.reduce((sum, band) => sum + data.bands[band], 0);
  const { kpis } = data;
  const rangeSub = data.start
    ? `${formatISODate(data.start, localeOf(lang))} – ${formatISODate(data.end, localeOf(lang))}`
    : L("Everything in the job log", "כל מה שביומן העבודות");

  const header = (
    <>
      <RecapBanner />
      <PageTitle
        title={L("Insights", "תובנות")}
        sub={rangeSub}
        action={
          kpis.jobs > 0 ? (
            <div className="flex gap-2">
            <Btn
              size="sm"
              title={L("Download the numbers per period", "הורדת הנתונים לפי תקופה")}
              onClick={() =>
                download(
                  `dvs-insights-${range}-${today}.csv`,
                  toCsv(["Period", "Jobs", "Billed", "Paid", "Due", "Average ticket"], insightsCsvRows(data)),
                  "text/csv",
                )
              }
            >
              <FileDown className="size-4" />
              <span className="hidden sm:inline">CSV</span>
            </Btn>
            <Btn
              size="sm"
              onClick={async () => {
                const ok = await copyText(summaryText(data, findings, lang, range, businessName, extraLines));
                if (ok) toast.success(L("Summary copied", "הסיכום הועתק"));
                else toast.error(L("Couldn't copy", "ההעתקה נכשלה"));
              }}
            >
              <ClipboardCopy className="size-4" />
              <span className="hidden sm:inline">{L("Copy summary", "העתק סיכום")}</span>
            </Btn>
            </div>
          ) : undefined
        }
      />
      <Segment<RangeId>
        label={L("Date range", "טווח תאריכים")}
        value={range}
        onChange={setRange}
        options={RANGE_IDS.map((id) => ({ id, label: rangeLabel(id, lang) }))}
      />
    </>
  );

  if (archive.length === 0) {
    return (
      <div className="space-y-4">
        {header}
        <EmptyState
          icon={<BarChart3 className="size-8" />}
          title={L("No saved jobs yet", "עדיין אין עבודות שמורות")}
          body={L(
            "Insights are built from the jobs you save: revenue by month and area, what you find in the vents, airflow before and after. Save your first job and the charts start filling in.",
            "התובנות נבנות מהעבודות שאתה שומר: הכנסות לפי חודש ואזור, מה מוצאים בתעלות, זרימת אוויר לפני ואחרי. שמור עבודה ראשונה והגרפים יתחילו להתמלא.",
          )}
          action={
            <Btn
              tone="accent"
              onClick={() => {
                loadSample("");
                setScreen("intake");
              }}
            >
              {L("Open a sample visit", "פתח ביקור לדוגמה")}
            </Btn>
          }
        />
      </div>
    );
  }

  if (data.jobs.length === 0) {
    return (
      <div className="space-y-4">
        {header}
        <EmptyState
          icon={<BarChart3 className="size-8" />}
          title={L("No jobs in this range", "אין עבודות בטווח הזה")}
          body={L("Try a longer range.", "נסה טווח ארוך יותר.")}
          action={<Btn onClick={() => setRange("all")}>{rangeLabel("all", lang)}</Btn>}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {header}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatCard
          label={L("Revenue", "הכנסות")}
          value={moneyShort(kpis.revenue)}
          tone="accent"
          hint={deltas?.revenue != null ? <DeltaBadge value={deltas.revenue} label={L("vs same period last year", "לעומת התקופה המקבילה אשתקד")} /> : money(kpis.revenue)}
        />
        <StatCard
          label={L("Jobs", "עבודות")}
          value={kpis.jobs}
          hint={
            <span className="inline-flex items-center gap-1.5">
              {kpis.estimates ? L("+{n} estimates", "+{n} הצעות מחיר", { n: kpis.estimates }) : null}
              {deltas?.jobs != null ? <DeltaBadge value={deltas.jobs} label={L("vs same period last year", "לעומת התקופה המקבילה אשתקד")} /> : null}
            </span>
          }
        />
        <StatCard
          label={L("Average ticket", "ממוצע לעבודה")}
          value={money(kpis.avgTicket)}
          hint={deltas?.avgTicket != null ? <DeltaBadge value={deltas.avgTicket} label={L("vs same period last year", "לעומת התקופה המקבילה אשתקד")} /> : undefined}
        />
        <StatCard
          label={L("Collection rate", "שיעור גבייה")}
          value={kpis.collectionRate === null ? "—" : pct(kpis.collectionRate)}
          tone={kpis.collectionRate === null ? "plain" : kpis.collectionRate >= 0.9 ? "ok" : "warn"}
          hint={L("{amount} collected", "{amount} נגבה", { amount: moneyShort(kpis.collected) })}
        />
        <StatCard
          label={L("Avg on site", "זמן ממוצע באתר")}
          value={kpis.avgMinutes === null ? "—" : formatDuration(kpis.avgMinutes)}
          hint={kpis.avgMinutes === null ? L("Use the job clock", "השתמש בשעון העבודה") : undefined}
        />
        <StatCard label={L("Revenue / hour", "הכנסה לשעה")} value={kpis.revenuePerHour === null ? "—" : moneyShort(kpis.revenuePerHour)} />
        <StatCard
          label={L("Profit", "רווח")}
          value={moneyShort(kpis.profit)}
          tone={kpis.profit >= 0 ? "ok" : "danger"}
          hint={
            <span className="inline-flex items-center gap-1.5">
              {L("{amount} expenses", "{amount} הוצאות", { amount: moneyShort(kpis.expenses) })}
              {deltas?.profit != null ? <DeltaBadge value={deltas.profit} label={L("vs same period last year", "לעומת התקופה המקבילה אשתקד")} /> : null}
            </span>
          }
        />
        <StatCard label={L("Outstanding", "פתוח לגבייה")} value={moneyShort(kpis.outstanding)} tone={kpis.outstanding > 0 ? "warn" : "plain"} />
      </div>

      {findings.length > 0 ? (
        <section className="rounded-xl border border-accent/40 bg-accent-soft/40 p-4">
          <h2 className="mb-2 flex items-center gap-2 text-xs font-bold tracking-widest text-accent uppercase">
            <Lightbulb className="size-4" />
            {L("What the numbers say", "מה המספרים אומרים")}
          </h2>
          <ul className="space-y-1.5 text-sm">
            {findings.map((finding) => (
              <li key={finding} className="flex gap-2">
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />
                <span>{finding}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatCard
          label={L("Upsell rate", "שיעור תוספות")}
          value={upsell.rate === null ? "—" : pct(upsell.rate)}
          hint={L("{a} add-ons per job", "{a} תוספות לעבודה", { a: money(upsell.perJob) })}
          tone={upsell.rate !== null && upsell.rate >= 0.3 ? "ok" : "plain"}
        />
        <StatCard
          label={L("Repeat clients", "לקוחות חוזרים")}
          value={repeat.repeatRate === null ? "—" : pct(repeat.repeatRate)}
          hint={L("{r} of {c} ever came back", "{r} מתוך {c} חזרו", { r: repeat.repeaters, c: repeat.everClients })}
        />
        <StatCard
          label={L("New vs returning", "חדשים מול חוזרים")}
          value={`${repeat.fresh} / ${repeat.returning}`}
          hint={repeat.returningShare !== null ? L("{p} of revenue from returning", "{p} מההכנסות מחוזרים", { p: pct(repeat.returningShare) }) : undefined}
        />
        <StatCard
          label={conversion ? L("Estimates won", "הצעות שנסגרו") : L("Discounts given", "הנחות שניתנו")}
          value={conversion ? pct(conversion.rate) : moneyShort(discounts.given)}
          hint={
            conversion
              ? L("{w} of {n} estimates", "{w} מתוך {n} הצעות", { w: conversion.won, n: conversion.estimates })
              : L("{p} of list price · {n} jobs", "{p} ממחיר המחירון · {n} עבודות", { p: pct(discounts.share), n: discounts.count })
          }
        />
      </div>

      <Section title={data.period === "week" ? L("Revenue by week", "הכנסות לפי שבוע") : L("Revenue by month", "הכנסות לפי חודש")}>
        <ColumnChart
          title={L("Revenue over time, paid and still due", "הכנסות לאורך זמן, שולם ועדיין פתוח")}
          data={revenueColumns}
          series={[
            { name: L("Paid", "שולם"), color: "var(--color-accent)" },
            { name: L("Due", "פתוח"), color: "var(--color-navy)" },
          ]}
          format={moneyShort}
          idleText={L("Tap a bar for details · arrow keys work too", "הקש על עמודה לפרטים · גם מקשי החצים עובדים")}
          refLine={
            data.months.length > 1
              ? { value: data.months.reduce((sum, b) => sum + b.paid + b.due, 0) / data.months.length, label: L("avg", "ממוצע") }
              : undefined
          }
        />
        <DataTable
          summary={L("Show as table", "הצג כטבלה")}
          head={[L("Period", "תקופה"), L("Paid", "שולם"), L("Due", "פתוח"), L("Jobs", "עבודות")]}
          rows={data.months.map((bucket) => [periodLabels(bucket.key, lang).long, money(bucket.paid), money(bucket.due), bucket.jobs])}
        />
      </Section>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Section title={L("Next month forecast", "תחזית לחודש הבא")} icon={<Telescope />}>
          <ForecastCard forecast={forecast} />
        </Section>

        <Section title={L("Year over year · {y}", "שנה מול שנה · {y}", { y: yoy.year })}>
          {yoy.hasLastYear ? (
            <>
              <LineChart
                title={L("Revenue per month, this year against last year", "הכנסות לפי חודש, השנה מול שנה שעברה")}
                labels={yoy.rows.map((row) => monthShort(row.month, lang))}
                longLabels={yoy.rows.map((row) => monthLong(row.month, lang))}
                series={[
                  { name: String(yoy.year - 1), color: "var(--color-faint)", dashed: true, values: yoy.rows.map((row) => row.lastYear) },
                  { name: String(yoy.year), color: "var(--color-accent)", values: yoy.rows.map((row, i) => (i < yoy.currentMonth ? row.thisYear : null)) },
                ]}
                format={moneyShort}
                height={180}
                idleText={L("Year to date: {a} vs {b}", "מתחילת השנה: {a} מול {b}", { a: moneyShort(yoy.ytdThis), b: moneyShort(yoy.ytdLast) })}
              />
              <DataTable
                summary={L("Show as table", "הצג כטבלה")}
                head={[L("Month", "חודש"), String(yoy.year - 1), String(yoy.year)]}
                rows={yoy.rows.map((row, i) => [monthLong(row.month, lang), money(row.lastYear), i < yoy.currentMonth ? money(row.thisYear) : "—"])}
              />
            </>
          ) : (
            <p className="text-sm text-muted">
              {L("Year-over-year shows up once there are jobs from {y}. This year so far: {a}.", "השוואה שנתית תופיע כשיהיו עבודות מ-{y}. השנה עד כה: {a}.", { y: yoy.year - 1, a: money(yoy.ytdThis) })}
            </p>
          )}
        </Section>

        <Section title={L("Average ticket", "ממוצע לעבודה")}>
          {tickets.filter((v) => v !== null).length >= 2 ? (
            <LineChart
              title={L("Average ticket per period", "ממוצע לעבודה לפי תקופה")}
              labels={data.months.map((bucket) => periodLabels(bucket.key, lang).label)}
              longLabels={data.months.map((bucket) => periodLabels(bucket.key, lang).long)}
              series={[{ name: L("Average ticket", "ממוצע לעבודה"), color: "var(--color-navy)", values: tickets }]}
              format={moneyShort}
              height={170}
              idleText={L("Overall {a}", "בסך הכול {a}", { a: money(kpis.avgTicket) })}
            />
          ) : (
            <p className="text-sm text-muted">{L("Needs jobs in at least two periods.", "צריך עבודות בשתי תקופות לפחות.")}</p>
          )}
        </Section>

        <Section title={L("Revenue by town", "הכנסות לפי שכונה/עיר")} icon={<MapPin />}>
          {towns.length ? (
            <HeatList
              title={L("Revenue by town, highest first", "הכנסות לפי עיר, מהגבוה לנמוך")}
              rows={towns.map((row) => ({ id: row.id, label: row.label, value: row.value, display: moneyShort(row.value), hint: L("{n} jobs · avg {a}", "{n} עבודות · ממוצע {a}", { n: row.count, a: moneyShort(row.avg) }) }))}
            />
          ) : (
            <p className="text-sm text-muted">{L("Add addresses to jobs to see where the money is.", "הוסיפו כתובות לעבודות כדי לראות מאיפה מגיע הכסף.")}</p>
          )}
        </Section>

        <Section title={L("Top clients", "הלקוחות המובילים")}>
          <BarList
            title={L("Top clients by revenue", "לקוחות מובילים לפי הכנסה")}
            rows={top.map((row) => ({ id: row.id, label: row.label, value: row.value, display: moneyShort(row.value), hint: L("{n} visits", "{n} ביקורים", { n: row.count }) }))}
          />
        </Section>

        <Section title={L("Revenue by area", "הכנסות לפי אזור")}>
          <BarList
            title={L("Revenue by area", "הכנסות לפי אזור")}
            rows={data.areas.map((area) => ({
              id: area.id,
              label: area.label,
              value: area.value,
              display: moneyShort(area.value),
              hint: kpis.revenue > 0 ? pct(area.value / kpis.revenue) : undefined,
            }))}
          />
        </Section>

        <Section
          title={weekdayMode === "jobs" ? L("Jobs by weekday", "עבודות לפי יום בשבוע") : L("Revenue by weekday", "הכנסות לפי יום בשבוע")}
          action={
            <Segment<"jobs" | "revenue">
              label={L("Show", "הצג")}
              value={weekdayMode}
              onChange={setWeekdayMode}
              options={[
                { id: "jobs", label: L("Jobs", "עבודות") },
                { id: "revenue", label: "$" },
              ]}
            />
          }
        >
          <ColumnChart
            title={weekdayMode === "jobs" ? L("Number of jobs on each day of the week", "מספר העבודות בכל יום בשבוע") : L("Revenue on each day of the week", "הכנסות בכל יום בשבוע")}
            data={(weekdayMode === "jobs" ? data.weekdays : weekdayMoney).map((value, day) => ({ key: String(day), label: shortDays[day] ?? "", long: longDays[day], values: [value] }))}
            series={[{ name: weekdayMode === "jobs" ? L("Jobs", "עבודות") : L("Revenue", "הכנסות"), color: "var(--color-accent)" }]}
            format={weekdayMode === "jobs" ? (n) => String(Math.round(n)) : moneyShort}
            height={170}
          />
        </Section>

        <Section title={L("What you find in the vents", "מה מוצאים בתעלות")}>
          {data.hazards.length ? (
            <BarList
              title={L("Hazard frequency", "שכיחות סיכונים")}
              max={1}
              rows={data.hazards.map((row) => ({
                id: row.id,
                label: row.label,
                value: row.value,
                display: pct(row.value),
                hint: `${row.count}/${data.hazardBase}`,
                color: "var(--color-danger)",
              }))}
            />
          ) : (
            <p className="text-sm text-muted">{L("No hazards logged in this range.", "לא נרשמו סיכונים בטווח הזה.")}</p>
          )}
        </Section>

        <Section title={L("Airflow before and after", "זרימת אוויר לפני ואחרי")}>
          {data.airflow.length ? (
            <>
              <LineChart
                title={L("Average airflow per month in CFM, before and after cleaning", "זרימת אוויר ממוצעת לחודש ב־CFM, לפני ואחרי ניקוי")}
                labels={data.airflow.map((point) => periodLabels(point.key, lang).label)}
                longLabels={data.airflow.map((point) => periodLabels(point.key, lang).long)}
                series={[
                  { name: L("Before", "לפני"), color: "var(--color-faint)", dashed: true, values: data.airflow.map((point) => Math.round(point.before)) },
                  { name: L("After", "אחרי"), color: "var(--color-accent)", values: data.airflow.map((point) => Math.round(point.after)) },
                ]}
                format={(n) => `${Math.round(n)}`}
                height={180}
                idleText="CFM"
              />
              <DataTable
                summary={L("Show as table", "הצג כטבלה")}
                head={[L("Month", "חודש"), L("Before", "לפני"), L("After", "אחרי"), L("Jobs", "עבודות")]}
                rows={data.airflow.map((point) => [periodLabels(point.key, lang).long, Math.round(point.before), Math.round(point.after), point.n])}
              />
            </>
          ) : (
            <p className="text-sm text-muted">{L("No airflow readings in this range yet.", "עדיין אין מדידות זרימה בטווח הזה.")}</p>
          )}
        </Section>

        <Section title={L("Airflow left behind", "זרימה בסיום העבודה")}>
          {measured ? (
            <BarList
              title={L("Flow band after cleaning", "רמת זרימה אחרי ניקוי")}
              max={measured}
              rows={[...FLOW_BANDS].reverse().map((band) => ({
                id: band,
                label: bandName(band, lang),
                value: data.bands[band],
                display: String(data.bands[band]),
                hint: pct(data.bands[band] / measured),
                color: BAND_COLOR[band],
              }))}
            />
          ) : (
            <p className="text-sm text-muted">{L("No airflow readings in this range yet.", "עדיין אין מדידות זרימה בטווח הזה.")}</p>
          )}
        </Section>

        <Section title={L("How clients pay", "איך לקוחות משלמים")}>
          {data.payMethods.length ? (
            <Donut
              title={L("Paid revenue by payment method", "הכנסות ששולמו לפי אמצעי תשלום")}
              slices={data.payMethods.map((row, index) => ({ id: row.id, label: row.label, value: row.value, color: colors[index % colors.length] ?? "var(--color-accent)" }))}
              format={moneyShort}
              centerLabel={L("paid", "שולם")}
            />
          ) : (
            <p className="text-sm text-muted">{L("No paid jobs in this range.", "אין עבודות ששולמו בטווח הזה.")}</p>
          )}
        </Section>

        <Section title={L("Top add-ons sold", "התוספות הנמכרות ביותר")}>
          {data.addons.length ? (
            <BarList
              title={L("Top add-ons sold", "התוספות הנמכרות ביותר")}
              rows={data.addons.map((row) => ({ id: row.id, label: row.label, value: row.count, display: `×${row.count}`, hint: moneyShort(row.value) }))}
            />
          ) : (
            <p className="text-sm text-muted">{L("No add-ons sold in this range — every job is a chance to offer a transition or hood.", "לא נמכרו תוספות בטווח הזה — כל עבודה היא הזדמנות להציע צינור או מכסה.")}</p>
          )}
        </Section>

        <Section title={L("Busiest booking hours", "שעות העומס")}>
          {hourColumns.length ? (
            <ColumnChart
              idleText={usingClock ? L("From job clock start times", "לפי שעת הפעלת שעון העבודה") : L("From booked appointments", "לפי תורים ביומן")}
              title={L("Appointments by start hour", "תורים לפי שעת התחלה")}
              data={hourColumns}
              series={[{ name: L("Appointments", "תורים"), color: "var(--color-accent)" }]}
              format={(n) => String(Math.round(n))}
              height={170}
            />
          ) : (
            <p className="text-sm text-muted">{L("Book appointments in the schedule, or use the job clock, to see your busy hours.", "קבע תורים ביומן, או השתמש בשעון העבודה, כדי לראות את שעות העומס.")}</p>
          )}
        </Section>
      </div>
      <AchievementsSection />
    </div>
  );
}

function monthShort(month1: number, lang: UiLang) {
  return new Date(2026, month1 - 1, 1).toLocaleDateString(localeOf(lang), { month: "short" });
}

function monthLong(month1: number, lang: UiLang) {
  return new Date(2026, month1 - 1, 1).toLocaleDateString(localeOf(lang), { month: "long" });
}

function ForecastCard({ forecast }: { forecast: ReturnType<typeof forecastNextMonth> }) {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang);
  const [y, m] = forecast.month.split("-").map(Number);
  const name = new Date(y, m - 1, 1).toLocaleDateString(localeOf(lang), { month: "long", year: "numeric" });
  const rows = [
    { id: "booked", label: L("Booked appointments", "תורים שנקבעו"), count: forecast.booked.count, value: forecast.booked.value, color: "var(--color-accent)" },
    { id: "plans", label: L("Plan visits", "ביקורי תוכנית"), count: forecast.plans.count, value: forecast.plans.value, color: "var(--color-navy)" },
    {
      id: "due",
      label: L("Cleanings coming due ({p} rebook)", "ניקויים שמגיע זמנם ({p} חוזרים)", { p: pct(forecast.due.rate) }),
      count: forecast.due.count,
      value: forecast.due.value,
      color: "var(--color-ok)",
    },
  ];
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm text-muted">{name}</p>
        <p dir="ltr" className="font-mono text-2xl font-extrabold text-fg">
          ~{moneyShort(forecast.total)}
        </p>
      </div>
      <div className="mt-2 flex h-3 overflow-hidden rounded-full bg-surface-3" role="img" aria-label={rows.map((r) => `${r.label}: ${moneyShort(r.value)}`).join(", ")}>
        {rows.map((r) =>
          r.value > 0 ? <span key={r.id} className="h-full border-e-2 border-surface last:border-e-0" style={{ width: `${(r.value / Math.max(1, forecast.total)) * 100}%`, background: r.color }} /> : null,
        )}
      </div>
      {forecast.total <= 0 ? (
        <p className="mt-2 text-sm text-muted">
          {L("Nothing on the books for next month yet. Book appointments, sell plans, or send reminders to clients coming due.", "עדיין אין כלום לחודש הבא. קבעו תורים, מכרו תוכניות או שלחו תזכורות ללקוחות שמגיע זמנם.")}
        </p>
      ) : null}
      <ul className="mt-3 space-y-1.5 text-sm">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center gap-2">
            <span aria-hidden="true" className="size-2.5 shrink-0 rounded-sm" style={{ background: r.color }} />
            <span className="min-w-0 flex-1 truncate">{r.label}</span>
            <span className="font-mono text-xs text-faint">×{r.count}</span>
            <span dir="ltr" className="w-16 text-end font-mono font-bold">
              {moneyShort(r.value)}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-faint">
        {L("At your {a} average ticket.", "לפי ממוצע של {a} לעבודה.", { a: moneyShort(forecast.avgTicket) })}
        {forecast.lastYear !== null ? ` ${L("Same month last year: {a}.", "אותו חודש אשתקד: {a}.", { a: moneyShort(forecast.lastYear) })}` : ""}
      </p>
    </div>
  );
}

function AchievementsSection() {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang);
  const archive = useDvs((state) => state.archive);
  const list = useMemo(() => achievements(archive), [archive]);
  const earned = list.filter((item) => item.earned).length;
  const tiers = list.reduce((sum, item) => sum + item.tier, 0);
  const allTiers = list.reduce((sum, item) => sum + item.tiers, 0);
  // Earned badges first (highest tier first), then the closest to unlocking.
  const sorted = [...list].sort((a, b) => Number(b.earned) - Number(a.earned) || b.tier - a.tier || b.progress - a.progress);
  return (
    <Section
      title={L("Achievements · {n} of {m}", "הישגים · {n} מתוך {m}", { n: earned, m: list.length })}
      icon={<Trophy />}
      action={<span className="text-xs text-muted">{L("{t} of {a} tiers", "{t} מתוך {a} דרגות", { t: tiers, a: allTiers })}</span>}
    >
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {sorted.map((item) => (
          <div key={item.id} className={cn("flex items-center gap-3 rounded-xl border p-3", item.maxed ? "border-accent bg-accent-soft" : item.earned ? "border-accent/50 bg-accent-soft/40" : "border-line bg-bg")}>
            <div className={cn("relative grid size-11 shrink-0 place-items-center rounded-full", item.earned ? "bg-accent text-ink" : "bg-surface-3 text-faint")}>
              <Trophy className="size-5" />
              {item.tier > 0 ? (
                <span className="absolute -end-1 -bottom-1 grid h-5 min-w-5 place-items-center rounded-full border-2 border-surface bg-navy px-1 text-[9px] font-extrabold text-white">{tierName(item.tier)}</span>
              ) : null}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">{lang === "he" ? item.he : item.en}</p>
              <p className="truncate text-xs text-muted">
                {item.maxed ? L("Top tier reached", "הדרגה הגבוהה הושגה") : `${L("Next", "הבא")}: ${lang === "he" ? item.hintHe : item.hintEn}`}
              </p>
              <div className="mt-1.5 flex gap-1" aria-label={L("Tier {t} of {n}", "דרגה {t} מתוך {n}", { t: item.tier, n: item.tiers })} role="img">
                {item.goals.map((goal, index) => (
                  <span key={goal} className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3" title={goal.toLocaleString("en-US")}>
                    <span
                      className={cn("block h-full rounded-full", index < item.tier ? "bg-accent" : "bg-muted")}
                      style={{ width: index < item.tier ? "100%" : index === item.tier ? `${Math.round(item.progress * 100)}%` : "0%" }}
                    />
                  </span>
                ))}
              </div>
            </div>
            <p className="shrink-0 font-mono text-xs text-muted" dir="ltr">
              {Math.min(item.current, item.goal).toLocaleString("en-US")}/{item.goal.toLocaleString("en-US")}
            </p>
          </div>
        ))}
      </div>
    </Section>
  );
}
