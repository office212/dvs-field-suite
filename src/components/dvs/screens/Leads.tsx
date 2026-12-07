import { BellRing, Download, Inbox, PhoneIncoming, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import { latestJobs } from "@/lib/dvs/book";
import { money, moneyShort, todayISO } from "@/lib/dvs/calc";
import { registerCommands, type Command } from "@/lib/dvs/commands";
import { download } from "@/lib/dvs/exporters";
import {
  LEAD_STAGES,
  compareLeads,
  dueFollowUps,
  knownClientFor,
  leadStats,
  leadsCsv,
  matchesLead,
  newLead,
  phoneIndex,
} from "@/lib/dvs/leads";
import { useDvs } from "@/lib/dvs/store";
import { tx, useTx } from "@/lib/dvs/tx";
import type { Lead, LeadStatus } from "@/lib/dvs/types";
import { BookingButtons, BookingSheets } from "../booking/BookingSheets";
import { BarList } from "../charts";
import { ConfirmSheet } from "../leads/ConfirmSheet";
import { LeadCard } from "../leads/LeadCard";
import { LeadSheet } from "../leads/LeadSheet";
import { useLeadActions } from "../leads/actions";
import { sourceLabel, stageLabel, stageTone } from "../leads/labels";
import { useLeadsUi } from "../leads/state";
import { Badge, Btn, EmptyState, PageTitle, Section, Segment, StatCard, controlClass } from "../ui";

function openIntake() {
  useDvs.getState().setScreen("leads");
  useLeadsUi.getState().edit(newLead(), true);
}

function exportLeads() {
  download(`dvs-leads-${todayISO()}.csv`, leadsCsv(useDvs.getState().leads), "text/csv");
}

registerCommands((lang) => {
  const L = (en: string, he: string) => tx(lang, en, he);
  const group = L("Leads", "לידים");
  const app = useDvs.getState();
  const due = dueFollowUps(app.leads).length;
  const go = (to: "followups" | "pipeline") => () => {
    app.setScreen("leads");
    useLeadsUi.getState().focusOn(to);
  };
  const commands: Command[] = [
    {
      id: "leads-new",
      group,
      title: L("New lead (phone call)", "ליד חדש (שיחת טלפון)"),
      keywords: "lead call intake inquiry new customer phone ליד שיחה פנייה",
      run: openIntake,
    },
    {
      id: "leads-followups",
      group,
      title: L("Leads: follow-ups due", "לידים: מעקבים להיום"),
      keywords: "follow up callback overdue reminder מעקב",
      hint: due ? String(due) : undefined,
      run: go("followups"),
    },
    {
      id: "leads-pipeline",
      group,
      title: L("Leads: pipeline", "לידים: צינור"),
      keywords: "kanban pipeline inbox quotes won lost לידים",
      run: go("pipeline"),
    },
    {
      id: "leads-csv",
      group,
      title: L("Export leads (CSV)", "ייצוא לידים (CSV)"),
      keywords: "csv excel export download",
      run: exportLeads,
    },
  ];
  return commands;
});

export function LeadsScreen() {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const leads = useDvs((s) => s.leads);
  const archive = useDvs((s) => s.archive);
  const stage = useLeadsUi((s) => s.stage);
  const setStage = useLeadsUi((s) => s.setStage);
  const focus = useLeadsUi((s) => s.focus);
  const starting = useLeadsUi((s) => s.starting);
  const askStart = useLeadsUi((s) => s.askStart);
  const { startNow } = useLeadActions();
  const [query, setQuery] = useState("");

  const today = todayISO();
  const jobs = useMemo(() => latestJobs(archive), [archive]);
  const index = useMemo(() => phoneIndex(jobs), [jobs]);
  const stats = useMemo(() => leadStats(leads, jobs, today), [leads, jobs, today]);
  const due = useMemo(() => dueFollowUps(leads, today), [leads, today]);

  const columns = useMemo(() => {
    const visible = leads.filter((lead) => matchesLead(lead, query));
    const byStage = new Map<LeadStatus, Lead[]>(LEAD_STAGES.map((s) => [s, []]));
    for (const lead of visible) byStage.get(lead.status)?.push(lead);
    for (const list of byStage.values()) list.sort(compareLeads);
    return byStage;
  }, [leads, query]);

  useEffect(() => {
    if (!focus) return;
    const id = focus.to === "followups" ? "leads-followups" : "leads-pipeline";
    // Wait a frame so a screen that just mounted has laid out.
    const frame = requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }));
    return () => cancelAnimationFrame(frame);
  }, [focus]);

  const card = (lead: Lead) => <LeadCard key={lead.id} lead={lead} known={knownClientFor(lead.phone, index)} today={today} />;

  const title = (
    <PageTitle
      title={L("Leads", "לידים")}
      sub={
        leads.length
          ? L("{open} open · {value} in the pipeline", "{open} פתוחים · {value} בצינור", { open: stats.open, value: moneyShort(stats.pipelineValue) })
          : undefined
      }
      action={
        <div className="flex gap-2">
          <BookingButtons />
          {leads.length ? (
            <Btn onClick={exportLeads} title={L("Export CSV", "ייצוא CSV")}>
              <Download className="size-4" />
              <span className="hidden sm:inline">CSV</span>
            </Btn>
          ) : null}
          <Btn tone="accent" onClick={openIntake}>
            <PhoneIncoming className="size-4" />
            {L("New lead", "ליד חדש")}
          </Btn>
        </div>
      }
    />
  );

  const sheets = (
    <>
      <LeadSheet />
      <BookingSheets />
      <ConfirmSheet
        open={starting !== null}
        onClose={() => askStart(null)}
        title={L("Start a visit for {name}?", "להתחיל ביקור עבור {name}?", { name: starting?.name || starting?.phone || "" })}
        body={L(
          "The visit on screen will be replaced with a new one for this lead. Save the current visit first if you still need it.",
          "הביקור שעל המסך יוחלף בביקור חדש לליד הזה. שמור קודם את הביקור הנוכחי אם הוא עוד נחוץ.",
        )}
        confirmLabel={L("Start visit", "התחל ביקור")}
        onConfirm={() => {
          if (starting) startNow(starting);
        }}
      />
    </>
  );

  if (leads.length === 0) {
    return (
      <>
        {title}
        <EmptyState
          icon={<Inbox className="size-8" />}
          title={L("No leads yet", "אין לידים עדיין")}
          body={L(
            "When the phone rings, tap New lead and jot down the basics while you talk. Follow-ups and the pipeline build from there.",
            "כשהטלפון מצלצל, לחץ ליד חדש ורשום את העיקר תוך כדי שיחה. המעקבים והצינור ייבנו מזה.",
          )}
          action={
            <Btn tone="accent" onClick={openIntake}>
              <PhoneIncoming className="size-4" />
              {L("New lead", "ליד חדש")}
            </Btn>
          }
        />
        {sheets}
      </>
    );
  }

  const stageList = columns.get(stage) ?? [];
  const sourceRows = stats.bySource.map((row) => ({
    id: row.source,
    label: sourceLabel(lang, row.source),
    value: row.rate ?? 0,
    display: row.rate === null ? "–" : `${row.rate}%`,
    hint: L("{won}/{closed} won · {n} leads", "{won}/{closed} נסגרו · {n} לידים", { won: row.won, closed: row.won + row.lost, n: row.total }),
  }));

  return (
    <>
      {title}

      <div id="leads-followups" className="scroll-mt-24">
        {due.length > 0 ? (
          <Section
            title={L("Follow up now", "מעקב עכשיו")}
            action={<Badge tone={due.some((lead) => (lead.followUpOn ?? "") < today) ? "danger" : "warn"}>{due.length}</Badge>}
          >
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{due.map(card)}</div>
          </Section>
        ) : (
          <div className="flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-3 text-sm text-muted">
            <BellRing className="size-4 text-ok" />
            {L("No follow-ups due today.", "אין מעקבים להיום.")}
          </div>
        )}
      </div>

      <label className="relative block">
        <span className="sr-only">{L("Search leads", "חיפוש לידים")}</span>
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
        <input
          type="search"
          className={cn(controlClass, "ps-9")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={L("Name, phone, address or need", "שם, טלפון, כתובת או צורך")}
        />
      </label>

      <div id="leads-pipeline" className="scroll-mt-24">
        {/* Phones: one stage at a time. */}
        <div className="space-y-3 lg:hidden">
          <Segment
            label={L("Stage", "שלב")}
            value={stage}
            options={LEAD_STAGES.map((id) => ({ id, label: `${stageLabel(lang, id)} ${columns.get(id)?.length ?? 0}` }))}
            onChange={setStage}
          />
          {stageList.length ? (
            <div className="grid gap-2 sm:grid-cols-2">{stageList.map(card)}</div>
          ) : (
            <EmptyState title={query ? L("No matching leads", "אין לידים מתאימים") : L("Nothing in this stage", "אין כלום בשלב הזה")} />
          )}
        </div>

        {/* Wide screens: the whole board. */}
        <div className="hidden gap-3 lg:grid lg:grid-cols-5">
          {LEAD_STAGES.map((id) => {
            const list = columns.get(id) ?? [];
            const value = list.reduce((sum, lead) => sum + (lead.value || 0), 0);
            return (
              <section key={id} aria-label={stageLabel(lang, id)} className="min-w-0 rounded-xl border border-line bg-surface-2 p-2">
                <header className="mb-2 flex items-center justify-between gap-2 px-1">
                  <Badge tone={stageTone(id)}>
                    {stageLabel(lang, id)} · {list.length}
                  </Badge>
                  {value > 0 ? (
                    <span dir="ltr" className="font-mono text-xs font-bold text-muted">
                      {moneyShort(value)}
                    </span>
                  ) : null}
                </header>
                <div className="space-y-2">
                  {list.length ? list.map(card) : <p className="px-1 py-6 text-center text-xs text-faint">{L("Empty", "ריק")}</p>}
                </div>
              </section>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <StatCard label={L("Leads this month", "לידים החודש")} value={stats.thisMonth} />
        <StatCard
          label={L("Conversion", "המרה")}
          value={stats.conversion === null ? "–" : `${stats.conversion}%`}
          hint={L("{won} won · {lost} lost", "{won} נסגרו · {lost} אבדו", { won: stats.won, lost: stats.lost })}
          tone={stats.conversion !== null && stats.conversion >= 50 ? "ok" : "plain"}
        />
        <StatCard label={L("Won value", "ערך שנסגר")} value={<span dir="ltr">{money(stats.wonValue)}</span>} tone="accent" />
        <StatCard
          label={L("Time to close", "זמן לסגירה")}
          value={stats.avgDaysToClose === null ? "–" : L("{n} days", "{n} ימים", { n: stats.avgDaysToClose })}
          hint={L("average", "ממוצע")}
        />
      </div>

      {sourceRows.length ? (
        <Section title={L("Which source converts", "איזה מקור סוגר")}>
          <BarList rows={sourceRows} title={L("Conversion by source", "המרה לפי מקור")} max={100} />
        </Section>
      ) : null}

      {sheets}
    </>
  );
}
