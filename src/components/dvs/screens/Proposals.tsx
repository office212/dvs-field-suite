import { ArrowDownUp, BellRing, Download, FileSignature, Plus, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { download } from "@/lib/dvs/exporters";
import { whatsappUrl } from "@/lib/dvs/share";
import { cn } from "@/lib/cn";
import { formatISODate, money, moneyShort, todayISO } from "@/lib/dvs/calc";
import { registerCommands, type Command } from "@/lib/dvs/commands";
import {
  KIND_INFO,
  PROPOSAL_KINDS,
  createdOn,
  daysLeft,
  daysSinceSent,
  decisionStats,
  expiresOn,
  followUps,
  isOpen,
  matchesProposalDeep,
  nudgeMessage,
  pipeline,
  proposalsCsv,
  sortProposals,
  winRateByKind,
  type ProposalSort,
  proposalRange,
  proposalStats,
  proposalValue,
  type ProposalKind,
} from "@/lib/dvs/proposals";
import { useDvs } from "@/lib/dvs/store";
import { localeOf, tx, useTx } from "@/lib/dvs/tx";
import type { Proposal } from "@/lib/dvs/types";
import { ProposalPrint } from "../proposals/ProposalDoc";
import { ProposalSheet } from "../proposals/ProposalSheet";
import { kindBlurb, kindLabel, statusLabel, statusTone } from "../proposals/labels";
import { startProposal, useProposalsUi, type ProposalFilter } from "../proposals/state";
import { Badge, Btn, EmptyState, PageTitle, Section, Segment, StatCard, WhatsAppIcon, controlClass } from "../ui";

registerCommands((lang) => {
  const L = (en: string, he: string) => tx(lang, en, he);
  const group = L("Proposals", "הצעות עבודה");
  const app = useDvs.getState();
  const stats = proposalStats(app.proposals);
  const show = (filter: ProposalFilter) => () => {
    app.setScreen("proposals");
    useProposalsUi.getState().setFilter(filter);
  };
  const commands: Command[] = PROPOSAL_KINDS.map((kind) => ({
    id: `proposal-new-${kind}`,
    group,
    title: L(`New proposal: ${KIND_INFO[kind].name.en.toLowerCase()}`, `הצעה חדשה: ${KIND_INFO[kind].name.he}`),
    keywords: `proposal quote estimate bid ${KIND_INFO[kind].title} ${KIND_INFO[kind].name.es} הצעת מחיר`,
    run: () => startProposal(kind),
  }));
  commands.push(
    {
      id: "proposals-open",
      group,
      title: L("Open proposals", "הצעות פתוחות"),
      keywords: "proposals pipeline open sent quotes הצעות פתוחות",
      hint: stats.open ? String(stats.open) : undefined,
      run: show("open"),
    },
    {
      id: "proposals-accepted",
      group,
      title: L("Accepted proposals", "הצעות שהתקבלו"),
      keywords: "won accepted approved proposals",
      run: show("accepted"),
    },
    {
      id: "proposals-followup",
      group,
      title: L("Proposals to follow up", "הצעות למעקב"),
      keywords: "nudge follow up chase expiring waiting proposals מעקב תזכורת",
      hint: (() => {
        const n = followUps(app.proposals).length;
        return n ? String(n) : undefined;
      })(),
      run: show("sent"),
    },
    {
      id: "proposals-export",
      group,
      title: L("Export proposals to CSV", "ייצוא הצעות ל-CSV"),
      keywords: "export csv spreadsheet proposals ייצוא",
      run: () => download(`proposals-${todayISO()}.csv`, proposalsCsv(app.proposals), "text/csv"),
    },
    {
      id: "proposals-all",
      group,
      title: L("All proposals", "כל ההצעות"),
      keywords: "proposals list history",
      run: show("all"),
    },
  );
  return commands;
});


export function ProposalsScreen() {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const proposals = useDvs((s) => s.proposals);
  const filter = useProposalsUi((s) => s.filter);
  const setFilter = useProposalsUi((s) => s.setFilter);
  const edit = useProposalsUi((s) => s.edit);
  const [query, setQuery] = useState("");
  const [picking, setPicking] = useState(false);
  const [sort, setSort] = useState<ProposalSort>("newest");
  const [kind, setKind] = useState<string>("all");
  const [expiringOnly, setExpiringOnly] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  const today = todayISO();
  const stats = useMemo(() => proposalStats(proposals, today), [proposals, today]);
  const kindsUsed = useMemo(() => [...new Set(proposals.map((p) => p.kind))], [proposals]);
  const visible = useMemo(
    () =>
      sortProposals(
        proposals.filter(
          (p) =>
            (filter === "all" || (filter === "open" ? isOpen(p) : p.status === filter)) &&
            (kind === "all" || p.kind === kind) &&
            (!expiringOnly || (isOpen(p) && daysLeft(p, today) <= 7)) &&
            matchesProposalDeep(p, query),
        ),
        sort,
        today,
      ),
    [proposals, filter, query, sort, kind, expiringOnly, today],
  );
  const visibleValue = visible.reduce((sum, p) => sum + proposalValue(p), 0);

  // "/" jumps to search, like most list screens on the web.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.closest("input, textarea, select, [contenteditable]") || document.querySelector("[role=dialog]"))) return;
      event.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const sheets = (
    <>
      <ProposalSheet />
      <ProposalPrint />
    </>
  );

  const newButton = (
    <Btn tone="accent" className="shrink-0 whitespace-nowrap" onClick={() => setPicking((v) => !v)}>
      <Plus className="size-4" />
      {L("New proposal", "הצעה חדשה")}
    </Btn>
  );

  const picker = picking ? (
    <TemplateGrid
      onPick={(kind) => {
        setPicking(false);
        startProposal(kind);
      }}
    />
  ) : null;

  const title = (
    <PageTitle
      title={L("Proposals", "הצעות עבודה")}
      sub={L("Re-routes, booster fans, new vents, whole buildings", "הסטות, מאווררי בוסטר, יציאות חדשות, בניינים שלמים")}
      action={newButton}
    />
  );

  if (proposals.length === 0) {
    return (
      <>
        {title}
        {picker}
        <EmptyState
          icon={<FileSignature className="size-8" />}
          title={L("No proposals yet", "אין הצעות עדיין")}
          body={L(
            "When a cleaning turns up a crushed run, a vent past the code limit or a bird nest in the cap, write it up here with three options and send it before you leave the driveway.",
            "כשבניקוי מתגלה צינור מעוך, צנרת ארוכה מהתקן או קן בכיסוי, כתבו כאן הצעה עם שלוש אפשרויות ושלחו אותה עוד לפני שיוצאים מהחנייה.",
          )}
          action={
            picking ? undefined : (
              <Btn tone="accent" onClick={() => setPicking(true)}>
                <Plus className="size-4" />
                {L("Write the first one", "כתבו את הראשונה")}
              </Btn>
            )
          }
        />
        {sheets}
      </>
    );
  }

  const count = (f: ProposalFilter) =>
    f === "all" ? proposals.length : f === "open" ? stats.open : proposals.filter((p) => p.status === f).length;
  const filters: { id: ProposalFilter; label: string }[] = (
    [
      ["open", L("Open", "פתוחות")],
      ["draft", statusLabel(lang, "draft")],
      ["sent", statusLabel(lang, "sent")],
      ["accepted", statusLabel(lang, "accepted")],
      ["declined", statusLabel(lang, "declined")],
      ["all", L("All", "הכל")],
    ] as [ProposalFilter, string][]
  ).map(([id, label]) => ({ id, label: `${label} ${count(id)}` }));

  return (
    <>
      {title}
      {picker}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatCard
          label={L("Open value", "שווי פתוח")}
          value={<span dir="ltr">{moneyShort(stats.openValue)}</span>}
          tone="accent"
          hint={L("{n} open", "{n} פתוחות", { n: stats.open })}
          onClick={() => setFilter("open")}
        />
        <StatCard
          label={L("Win rate", "אחוז סגירה")}
          value={stats.winRate === null ? "—" : <span dir="ltr">{stats.winRate}%</span>}
          hint={L("{a} won · {d} lost", "{a} נסגרו · {d} נדחו", { a: stats.accepted, d: stats.declined })}
          tone={stats.winRate !== null && stats.winRate >= 50 ? "ok" : "plain"}
        />
        <StatCard
          label={L("Accepted this month", "התקבלו החודש")}
          value={stats.acceptedThisMonth}
          hint={<span dir="ltr">{money(stats.acceptedThisMonthValue)}</span>}
          tone={stats.acceptedThisMonth ? "ok" : "plain"}
          onClick={() => setFilter("accepted")}
        />
        <StatCard
          label={L("Expiring", "פג תוקף בקרוב")}
          value={stats.expiringSoon}
          hint={stats.expired ? L("{n} already expired", "{n} כבר פגו", { n: stats.expired }) : L("next 7 days", "7 ימים קרובים")}
          tone={stats.expiringSoon || stats.expired ? "warn" : "plain"}
          onClick={() => {
            setFilter("open");
            setExpiringOnly(true);
            setSort("expiring");
          }}
        />
      </div>

      <Pipeline proposals={proposals} active={filter} onPick={(f) => { setFilter(f); setExpiringOnly(false); }} />

      <FollowUpList proposals={proposals} today={today} onOpen={(p) => edit(p, false)} />

      <div className="space-y-3">
        <div className="scroll-x -mx-1 px-1">
          <Segment
            label={L("Status", "סטטוס")}
            value={filter}
            options={filters}
            onChange={(f) => {
              setFilter(f);
              setExpiringOnly(false);
            }}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-48 flex-1">
            <span className="sr-only">{L("Search proposals", "חיפוש הצעות")}</span>
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
            <input
              ref={searchRef}
              type="search"
              className={cn(controlClass, "ps-9 pe-10")}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape" && query) {
                  event.stopPropagation();
                  setQuery("");
                }
              }}
              placeholder={L("Client, address, number, part", "לקוח, כתובת, מספר, חלק")}
              aria-keyshortcuts="/"
            />
            {query ? (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  searchRef.current?.focus();
                }}
                className="absolute end-1 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-md text-faint hover:text-fg"
                aria-label={L("Clear search", "נקה חיפוש")}
              >
                <X className="size-4" />
              </button>
            ) : null}
          </label>
          <label className="relative">
            <span className="sr-only">{L("Sort", "מיון")}</span>
            <ArrowDownUp className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
            <select className={cn(controlClass, "w-auto ps-9 pe-3 text-sm")} value={sort} onChange={(e) => setSort(e.target.value as ProposalSort)}>
              <option value="newest">{L("Newest", "החדשות")}</option>
              <option value="value">{L("Highest value", "הכי שוות")}</option>
              <option value="expiring">{L("Expiring first", "פגות בקרוב")}</option>
              <option value="name">{L("Client name", "שם לקוח")}</option>
            </select>
          </label>
        </div>
        {kindsUsed.length > 1 || expiringOnly ? (
          <div className="scroll-x -mx-1 flex gap-1.5 px-1">
            {expiringOnly ? (
              <button
                type="button"
                onClick={() => setExpiringOnly(false)}
                className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full border border-warn bg-warn-soft px-3 text-xs font-bold text-warn"
              >
                {L("Expiring within 7 days", "פגות תוך 7 ימים")}
                <X className="size-3.5" />
              </button>
            ) : null}
            {kindsUsed.length > 1
              ? ["all", ...kindsUsed].map((k) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={kind === k}
                    onClick={() => setKind(k)}
                    className={cn(
                      "min-h-9 shrink-0 rounded-full border px-3 text-xs font-semibold",
                      kind === k ? "border-navy bg-navy text-white" : "border-line bg-surface-2 text-muted hover:text-fg",
                    )}
                  >
                    {k === "all" ? L("Every kind", "כל הסוגים") : kindLabel(lang, k)}
                  </button>
                ))
              : null}
          </div>
        ) : null}

        {visible.length === 0 ? (
          <EmptyState
            title={L("Nothing here", "אין כאן כלום")}
            body={query || kind !== "all" || expiringOnly ? L("Try clearing the search or filters.", "נסו לנקות את החיפוש או הסינון.") : undefined}
            action={
              query || kind !== "all" || expiringOnly ? (
                <Btn
                  size="sm"
                  onClick={() => {
                    setQuery("");
                    setKind("all");
                    setExpiringOnly(false);
                  }}
                >
                  {L("Clear filters", "נקה סינון")}
                </Btn>
              ) : undefined
            }
          />
        ) : (
          <ul className="grid gap-2 lg:grid-cols-2">
            {visible.map((p) => (
              <li key={p.id} className="min-w-0">
                <ProposalRow proposal={p} today={today} onOpen={() => edit(p, false)} />
              </li>
            ))}
          </ul>
        )}
        {visible.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
            <span>
              {L("{n} shown · {v} total", "{n} מוצגות · {v} סה\"כ", { n: visible.length, v: money(visibleValue) })}
            </span>
            <Btn
              size="sm"
              tone="ghost"
              onClick={() => {
                download(`proposals-${today}.csv`, proposalsCsv(visible), "text/csv");
                toast.success(L("Exported {n} proposals", "יוצאו {n} הצעות", { n: visible.length }));
              }}
            >
              <Download className="size-3.5" />
              {L("Export CSV", "ייצוא CSV")}
            </Btn>
          </div>
        ) : null}
        <WinInsights proposals={proposals} />
      </div>

      {sheets}
    </>
  );
}

function TemplateGrid({ onPick }: { onPick: (kind: ProposalKind) => void }) {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  return (
    <div className="rounded-xl border border-line bg-surface p-3">
      <p className="mb-2 text-sm font-bold">{L("What's the job?", "מה העבודה?")}</p>
      <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 lg:grid-cols-4">
        {PROPOSAL_KINDS.map((kind) => (
          <button
            key={kind}
            type="button"
            onClick={() => onPick(kind)}
            className="min-h-14 min-w-0 rounded-lg border border-line bg-surface-2 px-3 py-2 text-start transition-colors hover:border-accent"
          >
            <span className="block truncate font-bold">{kindLabel(lang, kind)}</span>
            <span className="block text-xs text-muted">{kindBlurb(lang, kind)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function ProposalRow({ proposal, today, onOpen }: { proposal: Proposal; today: string; onOpen: () => void }) {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const locale = localeOf(lang);
  const open = isOpen(proposal);
  const left = daysLeft(proposal, today);
  const sentDays = daysSinceSent(proposal, today);
  const range = proposalRange(proposal);
  const chosen = proposal.options.find((o) => o.id === proposal.chosenOptionId);
  const amount =
    proposal.status === "accepted" || range.low === range.high ? money(proposalValue(proposal)) : `${moneyShort(range.low)}–${moneyShort(range.high)}`;

  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full min-w-0 items-start gap-3 rounded-xl border border-line bg-surface px-3 py-3 text-start transition-colors hover:border-accent"
    >
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span className="min-w-0 truncate font-bold">{proposal.clientName || proposal.clientPhone || L("No name", "ללא שם")}</span>
          <Badge tone={statusTone(proposal.status)}>{statusLabel(lang, proposal.status)}</Badge>
          {proposal.jobId ? <Badge tone="ok">{L("job opened", "נפתחה עבודה")}</Badge> : null}
        </span>
        <span className="mt-0.5 block truncate text-sm text-muted">
          {kindLabel(lang, proposal.kind)}
          {proposal.clientAddress ? ` · ${proposal.clientAddress}` : ""}
        </span>
        <span className="mt-1 block text-xs text-faint">
          <span dir="ltr" className="font-mono">
            {proposal.number}
          </span>
          {" · "}
          {formatISODate(createdOn(proposal), locale)}
          {chosen ? ` · ${chosen.name}` : ""}
          {proposal.status === "sent" && sentDays !== null ? ` · ${sentDays === 0 ? L("sent today", "נשלחה היום") : L("sent {n}d ago", "נשלחה לפני {n} ימים", { n: sentDays })}` : ""}
          {open ? (
            <>
              {" · "}
              <span className={left < 0 ? "font-bold text-danger" : left <= 7 ? "font-bold text-warn" : ""}>
                {left < 0
                  ? L("expired", "פג תוקף")
                  : left === 0
                    ? L("expires today", "פג היום")
                    : L("valid until {date}", "בתוקף עד {date}", { date: formatISODate(expiresOn(proposal), locale) })}
              </span>
            </>
          ) : null}
        </span>
      </span>
      <span className="shrink-0 text-end">
        <span dir="ltr" className="block font-mono text-sm font-bold">
          {amount}
        </span>
        <span className="block text-xs text-faint">
          {proposal.options.length > 1 && proposal.status !== "accepted" ? L("{n} options", "{n} אפשרויות", { n: proposal.options.length }) : ""}
        </span>
      </span>
    </button>
  );
}

/** Draft → sent → accepted / declined as one bar, sized by count. */
function Pipeline({ proposals, active, onPick }: { proposals: Proposal[]; active: ProposalFilter; onPick: (f: ProposalFilter) => void }) {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const stages = useMemo(() => pipeline(proposals), [proposals]);
  const total = stages.reduce((s, st) => s + st.count, 0);
  if (total === 0) return null;
  const color: Record<string, string> = { draft: "bg-surface-3", sent: "bg-accent", accepted: "bg-ok", declined: "bg-danger/70" };
  return (
    <section className="rounded-xl border border-line bg-surface p-3" aria-label={L("Pipeline", "צינור מכירות")}>
      <div className="flex h-2.5 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
        {stages.map((st) => (st.count ? <span key={st.status} className={cn("h-full", color[st.status])} style={{ width: `${(st.count / total) * 100}%` }} /> : null))}
      </div>
      <div className="mt-2 grid grid-cols-4 gap-1">
        {stages.map((st, i) => (
          <button
            key={st.status}
            type="button"
            onClick={() => onPick(st.status)}
            aria-pressed={active === st.status}
            className={cn("min-w-0 rounded-lg px-1.5 py-1.5 text-start transition-colors hover:bg-surface-2", active === st.status && "bg-surface-2 ring-1 ring-line")}
          >
            <span className="flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-faint uppercase">
              <span className={cn("size-2 shrink-0 rounded-full", color[st.status])} />
              <span className="truncate">{statusLabel(lang, st.status)}</span>
              {i < 2 ? <span className="hidden text-faint sm:inline" aria-hidden="true">→</span> : null}
            </span>
            <span className="mt-0.5 block font-mono text-base font-bold">{st.count}</span>
            <span className="block truncate font-mono text-xs text-muted" dir="ltr">
              {moneyShort(st.value)}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

/** Sent proposals that need a nudge, with a one-tap WhatsApp that records it. */
function FollowUpList({ proposals, today, onOpen }: { proposals: Proposal[]; today: string; onOpen: (p: Proposal) => void }) {
  const L = useTx();
  const settings = useDvs((s) => s.settings);
  const upsert = useDvs((s) => s.upsert);
  const reportLang = useDvs((s) => s.reportLang);
  const list = useMemo(() => followUps(proposals, today), [proposals, today]);
  const [showAll, setShowAll] = useState(false);
  if (list.length === 0) return null;
  const shown = showAll ? list : list.slice(0, 4);
  return (
    <Section title={L("Follow up", "מעקב")} icon={<BellRing />} action={<Badge tone="warn">{list.length}</Badge>}>
      <ul className="divide-y divide-line">
        {shown.map(({ proposal: p, reason, days }) => (
          <li key={p.id} className="flex items-center gap-2 py-2">
            <button type="button" onClick={() => onOpen(p)} className="min-h-11 min-w-0 flex-1 text-start">
              <span className="block truncate text-sm font-bold">{p.clientName || p.clientPhone || p.number}</span>
              <span className="block truncate text-xs">
                <span className={reason === "waiting" ? "text-muted" : reason === "expired" ? "font-semibold text-danger" : "font-semibold text-warn"}>
                  {reason === "expiring"
                    ? days === 0
                      ? L("Expires today", "פגה היום")
                      : L("Expires in {n}d", "פגה בעוד {n} ימים", { n: days })
                    : reason === "expired"
                      ? L("Expired {n}d ago", "פגה לפני {n} ימים", { n: days })
                      : L("No answer for {n} days", "אין תשובה {n} ימים", { n: days })}
                </span>
                <span className="text-muted">
                  {" · "}
                  <span dir="ltr">{money(proposalValue(p))}</span>
                  {p.nudgedAt ? ` · ${L("nudged before", "כבר הוזכר")}` : ""}
                </span>
              </span>
            </button>
            {p.clientPhone.trim() ? (
              <a
                href={whatsappUrl(p.clientPhone, nudgeMessage(p, settings, reportLang, today))}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => upsert("proposals", { ...p, nudgedAt: new Date().toISOString() })}
                className="press inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-ok/40 bg-ok-soft px-3 text-xs font-bold text-ok"
              >
                <WhatsAppIcon className="size-4" />
                {L("Nudge", "תזכורת")}
              </a>
            ) : null}
          </li>
        ))}
      </ul>
      {list.length > 4 ? (
        <Btn size="sm" tone="ghost" onClick={() => setShowAll(!showAll)}>
          {showAll ? L("Show less", "הצג פחות") : L("Show all {n}", "הצג את כל ה־{n}", { n: list.length })}
        </Btn>
      ) : null}
    </Section>
  );
}

/** Win rate per kind and how long clients take to decide. */
function WinInsights({ proposals }: { proposals: Proposal[] }) {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const rows = useMemo(() => winRateByKind(proposals), [proposals]);
  const d = useMemo(() => decisionStats(proposals), [proposals]);
  if (rows.length === 0) return null;
  return (
    <Section title={L("What wins", "מה נסגר")}>
      <div className="mb-3 grid grid-cols-2 gap-2">
        <StatCard label={L("Days to decide", "ימים להחלטה")} value={d.avgDaysToDecide ?? "—"} hint={L("average, sent to answer", "ממוצע, משליחה לתשובה")} />
        <StatCard label={L("Average win", "עסקה ממוצעת")} value={d.avgWon === null ? "—" : <span dir="ltr">{money(d.avgWon)}</span>} tone="ok" />
      </div>
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.kind} className="text-sm">
            <div className="flex items-baseline justify-between gap-2">
              <span className="min-w-0 truncate font-semibold">{kindLabel(lang, r.kind)}</span>
              <span className="shrink-0 font-mono text-xs text-muted" dir="ltr">
                {r.won}/{r.won + r.lost} · {r.rate}%
              </span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-3">
              <div className={cn("h-full rounded-full", r.rate >= 50 ? "bg-ok" : "bg-warn")} style={{ width: `${r.rate}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}
