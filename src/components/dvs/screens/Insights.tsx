import { cn } from "@/lib/cn";
import { achievements } from "@/lib/dvs/achievements";
import { Trophy } from "lucide-react";
import { BarChart3, ClipboardCopy, Lightbulb } from "lucide-react";
import { useMemo } from "react";
import { toast } from "sonner";
import { create } from "zustand";
import {
  bandName,
  buildFindings,
  buildInsights,
  FLOW_BANDS,
  RANGE_IDS,
  rangeLabel,
  type Insights,
  type RangeId,
} from "@/lib/dvs/analytics";
import { formatDuration, formatISODate, money, moneyShort, todayISO } from "@/lib/dvs/calc";
import { registerCommands } from "@/lib/dvs/commands";
import { copyText } from "@/lib/dvs/share";
import { useDvs } from "@/lib/dvs/store";
import { localeOf, tx, useTx } from "@/lib/dvs/tx";
import type { FlowBand, UiLang } from "@/lib/dvs/types";
import { RecapBanner } from "../recap";
import { BarList, ColumnChart, DataTable, Donut, LineChart, useSeriesColors, type ColumnDatum } from "../charts";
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
function summaryText(data: Insights, findings: string[], lang: UiLang, range: RangeId, businessName: string) {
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

  const revenueColumns: ColumnDatum[] = useMemo(
    () => data.months.map((bucket) => ({ key: bucket.key, ...periodLabels(bucket.key, lang), values: [bucket.paid, bucket.due] })),
    [data.months, lang],
  );

  const hourColumns: ColumnDatum[] = useMemo(() => {
    const used = data.hours.map((count, hour) => (count > 0 ? hour : -1)).filter((hour) => hour >= 0);
    if (used.length === 0) return [];
    const from = Math.min(7, ...used);
    const to = Math.max(18, ...used);
    return Array.from({ length: to - from + 1 }, (_, i) => {
      const hour = from + i;
      return { key: String(hour), label: hourLabel(hour, lang), values: [data.hours[hour] ?? 0] };
    });
  }, [data.hours, lang]);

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
            <Btn
              size="sm"
              onClick={async () => {
                const ok = await copyText(summaryText(data, findings, lang, range, businessName));
                if (ok) toast.success(L("Summary copied", "הסיכום הועתק"));
                else toast.error(L("Couldn't copy", "ההעתקה נכשלה"));
              }}
            >
              <ClipboardCopy className="size-4" />
              <span className="hidden sm:inline">{L("Copy summary", "העתק סיכום")}</span>
            </Btn>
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
        <StatCard label={L("Revenue", "הכנסות")} value={moneyShort(kpis.revenue)} tone="accent" hint={money(kpis.revenue)} />
        <StatCard
          label={L("Jobs", "עבודות")}
          value={kpis.jobs}
          hint={kpis.estimates ? L("+{n} estimates", "+{n} הצעות מחיר", { n: kpis.estimates }) : undefined}
        />
        <StatCard label={L("Average ticket", "ממוצע לעבודה")} value={money(kpis.avgTicket)} />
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
          hint={L("{amount} expenses", "{amount} הוצאות", { amount: moneyShort(kpis.expenses) })}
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

      <Section title={data.period === "week" ? L("Revenue by week", "הכנסות לפי שבוע") : L("Revenue by month", "הכנסות לפי חודש")}>
        <ColumnChart
          title={L("Revenue over time, paid and still due", "הכנסות לאורך זמן, שולם ועדיין פתוח")}
          data={revenueColumns}
          series={[
            { name: L("Paid", "שולם"), color: "var(--color-accent)" },
            { name: L("Due", "פתוח"), color: "var(--color-warn)" },
          ]}
          format={moneyShort}
          idleText={L("Tap a bar for details", "הקש על עמודה לפרטים")}
        />
        <DataTable
          summary={L("Show as table", "הצג כטבלה")}
          head={[L("Period", "תקופה"), L("Paid", "שולם"), L("Due", "פתוח"), L("Jobs", "עבודות")]}
          rows={data.months.map((bucket) => [periodLabels(bucket.key, lang).long, money(bucket.paid), money(bucket.due), bucket.jobs])}
        />
      </Section>

      <div className="grid items-start gap-4 lg:grid-cols-2">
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

        <Section title={L("Jobs by weekday", "עבודות לפי יום בשבוע")}>
          <ColumnChart
            title={L("Number of jobs on each day of the week", "מספר העבודות בכל יום בשבוע")}
            data={data.weekdays.map((count, day) => ({ key: String(day), label: shortDays[day] ?? "", long: longDays[day], values: [count] }))}
            series={[{ name: L("Jobs", "עבודות"), color: "var(--color-accent)" }]}
            format={(n) => String(Math.round(n))}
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
              title={L("Appointments by start hour", "תורים לפי שעת התחלה")}
              data={hourColumns}
              series={[{ name: L("Appointments", "תורים"), color: "var(--color-accent)" }]}
              format={(n) => String(Math.round(n))}
              height={170}
            />
          ) : (
            <p className="text-sm text-muted">{L("Book appointments in the schedule to see your busy hours.", "קבע תורים ביומן כדי לראות את שעות העומס.")}</p>
          )}
        </Section>
      </div>
      <AchievementsSection />
    </div>
  );
}

function AchievementsSection() {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang);
  const archive = useDvs((state) => state.archive);
  const list = useMemo(() => achievements(archive), [archive]);
  const earned = list.filter((item) => item.earned).length;
  return (
    <Section title={L("Achievements · {n} of {m}", "הישגים · {n} מתוך {m}", { n: earned, m: list.length })}>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((item) => (
          <div key={item.id} className={cn("flex items-center gap-3 rounded-xl border p-3", item.earned ? "border-accent bg-accent-soft" : "border-line bg-bg")}>
            <div className={cn("grid size-11 shrink-0 place-items-center rounded-full", item.earned ? "bg-accent text-ink" : "bg-surface-3 text-faint")}>
              <Trophy className="size-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">{lang === "he" ? item.he : item.en}</p>
              <p className="truncate text-xs text-muted">{lang === "he" ? item.hintHe : item.hintEn}</p>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-3">
                <div className={cn("h-full rounded-full", item.earned ? "bg-accent" : "bg-muted")} style={{ width: `${Math.round(item.progress * 100)}%` }} />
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
