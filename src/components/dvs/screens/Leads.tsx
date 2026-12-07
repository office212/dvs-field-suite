import { Archive, BellRing, Download, Flame, Inbox, PhoneIncoming, Search, Timer } from "lucide-react";
import { toast } from "sonner";
import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import { latestJobs } from "@/lib/dvs/book";
import { money, moneyShort, todayISO } from "@/lib/dvs/calc";
import { registerCommands, type Command } from "@/lib/dvs/commands";
import { download } from "@/lib/dvs/exporters";
import {
  LEAD_SOURCES,
  LEAD_STAGES,
  compareLeads,
  funnel,
  leadScore,
  lostReasons,
  moveLead,
  speedToLead,
  staleLeads,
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
import { ReplySheet } from "../leads/Replies";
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
  const [source, setSource] = useState<Lead["source"] | "">("");
  const [order, setOrder] = useState<"pipeline" | "hot">("pipeline");

  const today = todayISO();
  const jobs = useMemo(() => latestJobs(archive), [archive]);
  const index = useMemo(() => phoneIndex(jobs), [jobs]);
  const stats = useMemo(() => leadStats(leads, jobs, today), [leads, jobs, today]);
  const due = useMemo(() => dueFollowUps(leads, today), [leads, today]);

  const columns = useMemo(() => {
    const visible = leads.filter((lead) => matchesLead(lead, query) && (!source || lead.source === source));
    const byStage = new Map<LeadStatus, Lead[]>(LEAD_STAGES.map((s) => [s, []]));
    for (const lead of visible) byStage.get(lead.status)?.push(lead);
    const scoreOf = (lead: Lead) => leadScore(lead, Boolean(knownClientFor(lead.phone, index)), today);
    for (const list of byStage.values()) list.sort(order === "hot" ? (a, b) => scoreOf(b) - scoreOf(a) || compareLeads(a, b) : compareLeads);
    return byStage;
  }, [leads, query, source, order, index, today]);
  const flow = useMemo(() => funnel(leads), [leads]);
  const reasons = useMemo(() => lostReasons(leads), [leads]);
  const speed = useMemo(() => speedToLead(leads), [leads]);
  const stale = useMemo(() => staleLeads(leads, 30, today), [leads, today]);
  const usedSources = LEAD_SOURCES.filter((id) => leads.some((lead) => lead.source === id));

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
      <ReplySheet />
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

      {stale.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface px-4 py-2 text-sm text-muted">
          <Archive className="size-4 text-faint" />
          <span className="flex-1">
            {L("Open leads over a month old with no follow-up: {n}", "לידים פתוחים בני יותר מחודש בלי מעקב: {n}", { n: stale.length })}
          </span>
          <Btn
            size="sm"
            tone="ghost"
            onClick={() => {
              const before = stale.map((lead) => ({ ...lead }));
              for (const lead of stale) useDvs.getState().upsert("leads", moveLead(lead, "lost", "Went cold"));
              toast(L("{n} leads closed as lost", "{n} לידים נסגרו כאבודים", { n: before.length }), {
                action: { label: L("Undo", "בטל"), onClick: () => before.forEach((lead) => useDvs.getState().upsert("leads", lead)) },
              });
            }}
          >
            {L("Close as lost", "סגור כאבודים")}
          </Btn>
        </div>
      ) : null}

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

      <div className="flex flex-wrap items-center gap-1.5">
        {usedSources.length > 1
          ? usedSources.map((id) => (
              <button
                key={id}
                type="button"
                aria-pressed={source === id}
                onClick={() => setSource(source === id ? "" : id)}
                className={cn(
                  "inline-flex min-h-9 shrink-0 items-center rounded-full border px-3 text-xs font-semibold",
                  source === id ? "border-navy bg-navy text-surface" : "border-line bg-surface text-muted hover:text-fg",
                )}
              >
                {sourceLabel(lang, id)}
              </button>
            ))
          : null}
        <span className="flex-1" />
        <button
          type="button"
          aria-pressed={order === "hot"}
          onClick={() => setOrder(order === "hot" ? "pipeline" : "hot")}
          className={cn(
            "inline-flex min-h-9 items-center gap-1 rounded-full border px-3 text-xs font-semibold",
            order === "hot" ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface text-muted",
          )}
        >
          <Flame className="size-3.5" />
          {L("Hottest first", "החמים קודם")}
        </button>
      </div>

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
          hint={
            speed === null
              ? L("average", "ממוצע")
              : L("first reply in ~{h}h (median)", "תגובה ראשונה תוך ~{h} ש׳ (חציון)", { h: speed })
          }
        />
      </div>

      {/* Where leads drop off */}
      <Section title={L("Funnel", "משפך")} icon={<Timer />}>
        <div className="space-y-1.5">
          {(
            [
              ["new", L("Came in", "נכנסו"), flow.new],
              ["contacted", L("Contacted", "נוצר קשר"), flow.contacted],
              ["quoted", L("Quoted", "קיבלו הצעה"), flow.quoted],
              ["won", L("Won", "נסגרו"), flow.won],
            ] as const
          ).map(([id, label, n]) => {
            const pct = flow.new ? Math.round((n / flow.new) * 100) : 0;
            return (
              <div key={id} className="flex items-center gap-2 text-sm">
                <span className="w-24 shrink-0 text-muted">{label}</span>
                <span className="h-6 flex-1 overflow-hidden rounded-md bg-surface-2">
                  <span
                    className={cn("flex h-full items-center rounded-md px-2 font-mono text-xs font-bold", id === "won" ? "bg-ok text-surface" : "bg-navy text-surface")}
                    style={{ width: `${Math.max(pct, 8)}%` }}
                  >
                    {n}
                  </span>
                </span>
                <span className="w-10 text-end font-mono text-xs text-faint">{pct}%</span>
              </div>
            );
          })}
        </div>
      </Section>

      {reasons.length > 0 ? (
        <Section title={L("Why leads are lost", "למה לידים אובדים")}>
          <BarList
            rows={reasons.slice(0, 6).map(([reason, n]) => ({ id: reason, label: reason, value: n, display: String(n) }))}
            title={L("Lost reasons", "סיבות אובדן")}
            max={Math.max(...reasons.map(([, n]) => n))}
          />
        </Section>
      ) : null}

      {sourceRows.length ? (
        <Section title={L("Which source converts", "איזה מקור סוגר")}>
          <BarList rows={sourceRows} title={L("Conversion by source", "המרה לפי מקור")} max={100} />
        </Section>
      ) : null}

      {sheets}
    </>
  );
}
