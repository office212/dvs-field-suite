import { ChevronLeft, ChevronRight, MessageSquare, Phone, UserCheck } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatISODate, moneyShort } from "@/lib/dvs/calc";
import { followUpState, leadAgeDays, nextStage, prevStage, type KnownClient } from "@/lib/dvs/leads";
import { telUrl } from "@/lib/dvs/scheduling";
import { smsUrl, whatsappUrl } from "@/lib/dvs/share";
import { useDvs } from "@/lib/dvs/store";
import { localeOf, useTx } from "@/lib/dvs/tx";
import type { Lead } from "@/lib/dvs/types";
import { Badge, WhatsAppIcon } from "../ui";
import { leadGreeting, useLeadActions } from "./actions";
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
  const greeting = leadGreeting(lead, settings);

  return (
    <article
      className={cn(
        "rounded-xl border bg-surface p-3",
        due === "overdue" ? "border-danger" : due === "today" ? "border-warn" : "border-line",
      )}
    >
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
            {sourceLabel(lang, lead.source)} · {age === 0 ? L("today", "היום") : L("{n} days old", "לפני {n} ימים", { n: age })}
          </span>
        </div>
      </button>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        {tel ? (
          <a className={iconBtn} href={tel} aria-label={L("Call", "התקשר")} title={L("Call", "התקשר")}>
            <Phone className="size-4" />
          </a>
        ) : null}
        {lead.phone ? (
          <>
            <a
              className={iconBtn}
              href={whatsappUrl(lead.phone, greeting)}
              target="_blank"
              rel="noreferrer"
              aria-label="WhatsApp"
              title="WhatsApp"
            >
              <WhatsAppIcon className="size-4" />
            </a>
            <a className={iconBtn} href={smsUrl(lead.phone, greeting)} aria-label={L("Text", "הודעה")} title={L("Text", "הודעה")}>
              <MessageSquare className="size-4" />
            </a>
          </>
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
