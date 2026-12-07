import { FileSignature, Plus, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import { formatISODate, money, moneyShort, todayISO } from "@/lib/dvs/calc";
import { registerCommands, type Command } from "@/lib/dvs/commands";
import {
  KIND_INFO,
  PROPOSAL_KINDS,
  createdOn,
  daysLeft,
  expiresOn,
  isOpen,
  matchesProposal,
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
import { Badge, Btn, EmptyState, PageTitle, Segment, StatCard, controlClass } from "../ui";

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
      id: "proposals-all",
      group,
      title: L("All proposals", "כל ההצעות"),
      keywords: "proposals list history",
      run: show("all"),
    },
  );
  return commands;
});

function newestFirst(list: Proposal[]) {
  return [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function ProposalsScreen() {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const proposals = useDvs((s) => s.proposals);
  const filter = useProposalsUi((s) => s.filter);
  const setFilter = useProposalsUi((s) => s.setFilter);
  const edit = useProposalsUi((s) => s.edit);
  const [query, setQuery] = useState("");
  const [picking, setPicking] = useState(false);

  const today = todayISO();
  const stats = useMemo(() => proposalStats(proposals, today), [proposals, today]);
  const visible = useMemo(
    () =>
      newestFirst(proposals).filter(
        (p) => (filter === "all" || (filter === "open" ? isOpen(p) : p.status === filter)) && matchesProposal(p, query),
      ),
    [proposals, filter, query],
  );

  const sheets = (
    <>
      <ProposalSheet />
      <ProposalPrint />
    </>
  );

  const newButton = (
    <Btn tone="accent" onClick={() => setPicking((v) => !v)}>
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
          onClick={() => setFilter("sent")}
        />
      </div>

      <div className="space-y-3">
        <div className="scroll-x -mx-1 px-1">
          <Segment label={L("Status", "סטטוס")} value={filter} options={filters} onChange={setFilter} />
        </div>
        <label className="relative block">
          <span className="sr-only">{L("Search proposals", "חיפוש הצעות")}</span>
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
          <input
            type="search"
            className={cn(controlClass, "ps-9")}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={L("Client, address, number or title", "לקוח, כתובת, מספר או כותרת")}
          />
        </label>

        {visible.length === 0 ? (
          <EmptyState title={L("Nothing here", "אין כאן כלום")} />
        ) : (
          <ul className="grid gap-2 lg:grid-cols-2">
            {visible.map((p) => (
              <li key={p.id} className="min-w-0">
                <ProposalRow proposal={p} today={today} onOpen={() => edit(p, false)} />
              </li>
            ))}
          </ul>
        )}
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
