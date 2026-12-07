import { AlarmClockOff, ChevronLeft, ChevronRight, Flame, MessageSquareText, Phone, UserCheck } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatISODate, moneyShort } from "@/lib/dvs/calc";
import { ageBand, followUpState, heatOf, leadAgeDays, leadScore, nextStage, prevStage, snoozeLead, type KnownClient } from "@/lib/dvs/leads";
import { townOf } from "@/lib/dvs/crm";
import { telUrl } from "@/lib/dvs/scheduling";
import { useDvs } from "@/lib/dvs/store";
import { localeOf, useTx } from "@/lib/dvs/tx";
import type { Lead } from "@/lib/dvs/types";
import { Badge } from "../ui";
import { useLeadActions } from "./actions";
import { sourceLabel, stageLabel } from "./labels";
import { useLeadsUi } from "./state";

const iconBtn =
  "grid size-11 shrink-0 place-items-center rounded-lg border border-line bg-surface-2 text-muted transition-colors hover:border-accent hover:text-fg";

export function LeadCard({ lead, known, today }: { lead: Lead; known: KnownClient | null; today: string }) {
  const L = useTx();
  const settings = useDvs((s) => s.settings);
  const lang = settings.uiLang;
  const locale = localeOf(lang);
  const edit = useLeadsUi((s) => s.edit);
  const { move } = useLeadActions();

  const age = leadAgeDays(lead, today);
  const due = followUpState(lead, today);
  const next = nextStage(lead.status);
  const prev = prevStage(lead.status);
  const tel = telUrl(lead.phone);
  const score = leadScore(lead, Boolean(known), today);
  const heat = heatOf(score);
  const band = ageBand(lead, today);
  const town = townOf(lead.address);
  const upsert = useDvs((s) => s.upsert);
  const setReplyFor = useLeadsUi((s) => s.setReplyFor);

  return (
    <article
      className={cn(
        "relative overflow-hidden rounded-xl border bg-surface p-3 ps-4",
        due === "overdue" ? "border-danger" : due === "today" ? "border-warn" : "border-line",
      )}
    >
      {/* Age at a glance: green fresh, amber a few days, red a week+ */}
      {band ? (
        <span
          aria-hidden="true"
          className={cn("absolute inset-y-0 start-0 w-1", band === "fresh" ? "bg-ok" : band === "ageing" ? "bg-warn" : "bg-danger")}
        />
      ) : null}
      <button type="button" className="block w-full text-start" onClick={() => edit(lead, false)}>
        <div className="flex items-start justify-between gap-2">
          <span className="min-w-0 truncate font-bold">{lead.name || lead.phone || L("No name", "ללא שם")}</span>
          {lead.value > 0 ? (
            <span dir="ltr" className="shrink-0 font-mono text-sm font-bold">
              {moneyShort(lead.value)}
            </span>
          ) : null}
        </div>
        {lead.need ? <p className="mt-0.5 line-clamp-2 text-sm text-muted">{lead.need}</p> : null}
        <div className="mt-1.5 flex flex-wrap items-center gap-1">
          {score ? (
              <span
                title={L("Lead score {n}/100", "ציון ליד {n}/100", { n: score })}
                className={cn(
                  "inline-flex shrink-0 items-center gap-0.5 rounded-full px-1.5 font-mono text-[11px] font-bold",
                  heat === "hot" ? "bg-accent-soft text-accent" : heat === "warm" ? "bg-warn-soft text-warn" : "bg-surface-3 text-faint",
                )}
              >
                {heat === "hot" ? <Flame className="size-3" /> : null}
                {score}
              </span>
            ) : null}

          {due === "overdue" && lead.followUpOn ? (
            <Badge tone="danger">{L("Overdue {date}", "באיחור {date}", { date: formatISODate(lead.followUpOn, locale) })}</Badge>
          ) : null}
          {due === "today" ? <Badge tone="warn">{L("Follow up today", "מעקב היום")}</Badge> : null}
          {due === "upcoming" && lead.followUpOn ? (
            <Badge>{L("Follow up {date}", "מעקב {date}", { date: formatISODate(lead.followUpOn, locale) })}</Badge>
          ) : null}
          {known ? (
            <Badge tone="accent">
              <UserCheck className="size-3" />
              {L("Client · {n} visits", "לקוח · {n} ביקורים", { n: known.visits })}
            </Badge>
          ) : null}
          <span className="text-xs text-faint">
            {sourceLabel(lang, lead.source)}
            {lead.sourceDetail ? ` (${lead.sourceDetail})` : ""} · {age === 0 ? L("today", "היום") : L("{n} days old", "לפני {n} ימים", { n: age })}
            {town ? ` · ${town}` : ""}
          </span>
          {lead.status === "lost" && lead.lostReason ? <Badge tone="danger">{lead.lostReason}</Badge> : null}
        </div>
      </button>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        {tel ? (
          <a className={iconBtn} href={tel} aria-label={L("Call", "התקשר")} title={L("Call", "התקשר")}>
            <Phone className="size-4" />
          </a>
        ) : null}
        {lead.phone ? (
          <button type="button" className={iconBtn} onClick={() => setReplyFor(lead)} aria-label={L("Quick reply", "תגובה מהירה")} title={L("Quick reply", "תגובה מהירה")}>
            <MessageSquareText className="size-4" />
          </button>
        ) : null}
        {due === "overdue" || due === "today" ? (
          <span className="flex items-center gap-0.5 rounded-lg border border-dashed border-line px-1" title={L("Snooze the follow-up", "דחה את המעקב")}>
            <AlarmClockOff className="size-3.5 text-faint" aria-hidden="true" />
            {[
              [1, L("1d", "יום")],
              [3, L("3d", "3י׳")],
              [7, L("1w", "שבוע")],
            ].map(([days, label]) => (
              <button
                key={days}
                type="button"
                className="min-h-9 rounded-md px-1.5 text-xs font-bold text-muted hover:bg-surface-2 hover:text-fg"
                aria-label={L("Snooze {n} days", "דחה ב־{n} ימים", { n: days })}
                onClick={() => upsert("leads", snoozeLead(lead, Number(days), today))}
              >
                +{label}
              </button>
            ))}
          </span>
        ) : null}
        <span className="flex-1" />
        {prev ? (
          <button
            type="button"
            className={iconBtn}
            onClick={() => move(lead, prev)}
            aria-label={L("Back to {stage}", "חזרה ל{stage}", { stage: stageLabel(lang, prev) })}
            title={stageLabel(lang, prev)}
          >
            <ChevronLeft className="size-4 rtl:rotate-180" />
          </button>
        ) : null}
        {next ? (
          <button
            type="button"
            className="inline-flex h-11 shrink-0 items-center gap-1 rounded-lg bg-accent px-3 text-xs font-bold text-ink"
            onClick={() => move(lead, next)}
            title={L("Move to {stage}", "העבר ל{stage}", { stage: stageLabel(lang, next) })}
          >
            {stageLabel(lang, next)}
            <ChevronRight className="size-4 rtl:rotate-180" />
          </button>
        ) : null}
      </div>
    </article>
  );
}
