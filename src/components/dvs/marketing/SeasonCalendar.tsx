import { CalendarDays, Send } from "lucide-react";
import { useMemo } from "react";
import { cn } from "@/lib/cn";
import { SEASON_CALENDAR, segmentLabel } from "@/lib/dvs/campaigns";
import { todayISO } from "@/lib/dvs/calc";
import { useDvs } from "@/lib/dvs/store";
import { localeOf, useTx } from "@/lib/dvs/tx";
import { Badge, Btn, Section } from "../ui";
import { useMarketingUi } from "./state";
import { useAudience } from "./useAudience";

/**
 * Twelve months of campaign ideas for a NY / NJ vent business. This month
 * and next are called out; months that already had a campaign get a check.
 */
export function SeasonCalendar() {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const campaigns = useDvs((s) => s.campaigns);
  const openWizardRaw = useMarketingUi((s) => s.openWizard);
  const audience = useAudience();
  const countOf = (id: string) => audience.segments.find((x) => x.id === id)?.count ?? 0;
  // An empty audience would open a dead end: start at the audience step with the message picked.
  const openWizard = (segment: string, preset: string) => openWizardRaw(countOf(segment) > 0 ? segment : null, preset);
  const today = todayISO();
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const nextMonth = (month % 12) + 1;
  const monthName = (m: number, style: "short" | "long" = "short") => new Date(year, m - 1, 1).toLocaleDateString(localeOf(lang), { month: style });

  /** Months of this year (and the last 12 months) that saw a campaign go out. */
  const covered = useMemo(() => {
    const set = new Set<number>();
    for (const c of campaigns) {
      const when = (c.startedAt ?? c.createdAt).slice(0, 10);
      const days = (Date.parse(today) - Date.parse(when)) / 86_400_000;
      if (days >= 0 && days < 365) set.add(Number(when.slice(5, 7)));
    }
    return set;
  }, [campaigns, today]);

  const now = SEASON_CALENDAR.find((i) => i.month === month)!;
  const next = SEASON_CALENDAR.find((i) => i.month === nextMonth)!;
  // Start the strip at this month so what's coming is what you see first.
  const ordered = [...SEASON_CALENDAR.slice(month - 1), ...SEASON_CALENDAR.slice(0, month - 1)];

  return (
    <Section title={L("Seasonal calendar", "לוח עונתי")} icon={<CalendarDays />}>
      <div className="grid gap-2 sm:grid-cols-2">
        {[now, next].map((idea, i) => (
          <div key={idea.month} className={cn("flex min-w-0 flex-col gap-2 rounded-xl border p-3", i === 0 ? "border-accent/60 bg-accent-soft" : "border-line bg-surface-2")}>
            <div className="flex items-center gap-2">
              <Badge tone={i === 0 ? "accent" : "navy"}>{i === 0 ? L("This month", "החודש") : L("Next month", "בחודש הבא")}</Badge>
              <span className="text-xs font-bold text-muted uppercase">{monthName(idea.month, "long")}</span>
              {covered.has(idea.month) ? <Badge tone="ok">{L("Sent", "נשלח")}</Badge> : null}
            </div>
            <p className="font-bold">{lang === "he" ? idea.he : idea.en}</p>
            <p className="text-sm text-muted">{lang === "he" ? idea.dhe : idea.den}</p>
            <p className="text-xs text-faint">
              {L("Audience: {s}", "קהל: {s}", { s: segmentLabel(idea.segment, lang) })} ·{" "}
              {countOf(idea.segment) > 0 ? L("{n} people", "{n} אנשים", { n: countOf(idea.segment) }) : L("nobody yet, pick another audience", "אין עדיין אף אחד, בחרו קהל אחר")}
            </p>
            <Btn size="sm" tone={i === 0 ? "accent" : "outline"} className="mt-auto self-start" onClick={() => openWizard(idea.segment, idea.preset)}>
              <Send className="size-3.5" />
              {i === 0 ? L("Start now", "התחל עכשיו") : L("Plan it", "תכנן")}
            </Btn>
          </div>
        ))}
      </div>
      <ol className="scroll-x -mx-1 mt-3 flex gap-1.5 px-1 pb-1" aria-label={L("The year ahead", "השנה הקרובה")}>
        {ordered.map((idea) => (
          <li key={idea.month} className="shrink-0">
            <button
              type="button"
              onClick={() => openWizard(idea.segment, idea.preset)}
              title={lang === "he" ? idea.he : idea.en}
              aria-current={idea.month === month ? "date" : undefined}
              className={cn(
                "flex w-28 flex-col items-start gap-0.5 rounded-lg border px-2.5 py-2 text-start transition-colors hover:border-accent",
                idea.month === month ? "border-accent bg-surface" : "border-line bg-surface-2",
              )}
            >
              <span className="flex w-full items-center justify-between text-[10px] font-bold tracking-widest text-faint uppercase">
                {monthName(idea.month)}
                {covered.has(idea.month) ? <span className="size-1.5 rounded-full bg-ok" aria-label={L("sent", "נשלח")} /> : null}
              </span>
              <span className="line-clamp-2 text-xs leading-snug font-semibold">{lang === "he" ? idea.he : idea.en}</span>
            </button>
          </li>
        ))}
      </ol>
    </Section>
  );
}
