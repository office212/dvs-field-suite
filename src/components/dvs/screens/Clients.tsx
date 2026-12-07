import { Contact, Search, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import { formatISODate, money, moneyShort } from "@/lib/dvs/calc";
import { latestJobs } from "@/lib/dvs/book";
import { registerCommands, type Command } from "@/lib/dvs/commands";
import {
  buildClients,
  clientSegments,
  displayName,
  filterClients,
  initialOf,
  isDueSoon,
  matchesClient,
  sortClients,
  vcardFile,
  type Client,
  type ClientFilter,
  type ClientSort,
} from "@/lib/dvs/crm";
import { download } from "@/lib/dvs/exporters";
import { useDvs } from "@/lib/dvs/store";
import { localeOf, tx, useTx } from "@/lib/dvs/tx";
import { ClientSheet } from "../clients/ClientSheet";
import { requestClients, useClientsIntent } from "../clients/intent";
import { Badge, Btn, EmptyState, PageTitle, SelectField, StatCard, controlClass } from "../ui";

function currentClients() {
  const s = useDvs.getState();
  return buildClients(latestJobs(s.archive), s.clientNotes, s.settings.reminderMonths);
}

function exportAllContacts() {
  const s = useDvs.getState();
  const clients = sortClients(currentClients(), "name", localeOf(s.settings.uiLang));
  download("dvs-clients.vcf", vcardFile(clients, s.settings.businessName), "text/vcard");
}

registerCommands((lang) => {
  const L = (en: string, he: string) => tx(lang, en, he);
  const group = L("Clients", "לקוחות");
  const go = () => useDvs.getState().setScreen("clients");
  const out: Command[] = [
    {
      id: "clients-due",
      group,
      title: L("Clients: due soon", "לקוחות: מגיע זמן ניקוי"),
      keywords: "annual reminder repeat due clients לקוחות",
      run: () => {
        requestClients({ kind: "filter", filter: "due" });
        go();
      },
    },
    {
      id: "clients-owes",
      group,
      title: L("Clients: owes money", "לקוחות: חייבים כסף"),
      keywords: "unpaid balance debt clients לקוחות",
      run: () => {
        requestClients({ kind: "filter", filter: "owes" });
        go();
      },
    },
    {
      id: "clients-vcf",
      group,
      title: L("Export contacts (.vcf)", "ייצוא אנשי קשר (.vcf)"),
      keywords: "vcard contacts phone address book",
      run: exportAllContacts,
    },
  ];
  for (const client of currentClients()) {
    const name = displayName(client, L("Client", "לקוח"));
    out.push({
      id: `client-${client.key}`,
      group,
      title: `${L("Client", "לקוח")}: ${name}`,
      keywords: [...client.phones, ...client.addresses, ...client.tags].join(" "),
      run: () => {
        requestClients({ kind: "open", key: client.key });
        go();
      },
    });
  }
  return out;
});

const SORTS: { id: ClientSort; en: string; he: string }[] = [
  { id: "recent", en: "Most recent", he: "אחרונים" },
  { id: "value", en: "Highest value", he: "ערך גבוה" },
  { id: "name", en: "Name A–Z", he: "שם א–ת" },
  { id: "due", en: "Due soonest", he: "קרוב לניקוי" },
  { id: "outstanding", en: "Outstanding", he: "יתרה פתוחה" },
];

export function ClientsScreen() {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang);
  const locale = localeOf(lang);
  const archive = useDvs((state) => state.archive);
  const notes = useDvs((state) => state.clientNotes);
  const reminderMonths = useDvs((state) => state.settings.reminderMonths);

  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<ClientSort>("recent");
  const [filter, setFilter] = useState<ClientFilter>("all");
  const [openKey, setOpenKey] = useState<string | null>(null);

  useClientsIntent((intent) => {
    if (intent.kind === "open") setOpenKey(intent.key);
    else {
      setQuery("");
      setFilter(intent.filter);
      setSort(intent.filter === "due" ? "due" : "outstanding");
    }
  });

  const clients = useMemo(() => buildClients(latestJobs(archive), notes, reminderMonths), [archive, notes, reminderMonths]);
  const segments = useMemo(() => clientSegments(clients), [clients]);
  const visible = useMemo(
    () => sortClients(filterClients(clients, filter), sort, locale).filter((c) => matchesClient(c, query)),
    [clients, filter, sort, locale, query],
  );
  const open = openKey ? (clients.find((c) => c.key === openKey) ?? null) : null;

  const letters = useMemo(() => {
    if (sort !== "name") return [];
    const seen: string[] = [];
    for (const c of visible) {
      const letter = initialOf(c);
      if (!seen.includes(letter)) seen.push(letter);
    }
    return seen;
  }, [visible, sort]);

  const filters: { id: ClientFilter; label: string; count?: number }[] = [
    { id: "all", label: L("All", "הכל"), count: clients.length },
    { id: "due", label: L("Due soon", "מגיע זמן"), count: segments.dueSoon },
    { id: "owes", label: L("Owes money", "חייבים"), count: segments.owes },
    { id: "vip", label: "VIP" },
    { id: "dnc", label: L("Do not contact", "לא ליצור קשר") },
  ];

  if (clients.length === 0) {
    return (
      <>
        <PageTitle title={L("Clients", "לקוחות")} />
        <EmptyState
          icon={<Users className="size-8" />}
          title={L("No clients yet", "אין לקוחות עדיין")}
          body={L(
            "Clients appear here as soon as you save a visit with a phone number or address.",
            "לקוחות יופיעו כאן ברגע שתשמור ביקור עם טלפון או כתובת.",
          )}
        />
      </>
    );
  }

  return (
    <>
      <PageTitle
        title={L("Clients", "לקוחות")}
        sub={L("{n} clients from your saved visits", "{n} לקוחות מהביקורים השמורים", { n: clients.length })}
        action={
          <Btn onClick={exportAllContacts} title={L("Export all contacts", "ייצוא כל אנשי הקשר")}>
            <Contact className="size-4" />
            <span className="hidden sm:inline">{L("Contacts (.vcf)", "אנשי קשר (.vcf)")}</span>
          </Btn>
        }
      />

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <StatCard label={L("Clients", "לקוחות")} value={segments.total} />
        <StatCard label={L("Repeat rate", "לקוחות חוזרים")} value={`${segments.repeatRate}%`} hint={L("2+ visits", "2+ ביקורים")} />
        <StatCard label={L("Avg lifetime value", "ערך ממוצע ללקוח")} value={<span dir="ltr">{moneyShort(segments.avgValue)}</span>} tone="accent" />
        <StatCard
          label={L("Due in 30 days", "מגיע ב-30 יום")}
          value={segments.dueSoon}
          tone={segments.dueSoon > 0 ? "warn" : "plain"}
          hint={L("incl. overdue", "כולל באיחור")}
          onClick={() => {
            setFilter("due");
            setSort("due");
          }}
        />
      </div>

      <div className="space-y-3 rounded-xl border border-line bg-surface p-3">
        <div className="grid gap-3 sm:grid-cols-[1fr_14rem] sm:items-end">
          <label className="relative block">
            <span className="sr-only">{L("Search clients", "חיפוש לקוחות")}</span>
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
            <input
              type="search"
              className={cn(controlClass, "ps-9")}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={L("Name, phone, address or tag", "שם, טלפון, כתובת או תגית")}
            />
          </label>
          <SelectField label={L("Sort", "מיון")} value={sort} onChange={(v) => setSort(v as ClientSort)}>
            {SORTS.map((s) => (
              <option key={s.id} value={s.id}>
                {lang === "he" ? s.he : s.en}
              </option>
            ))}
          </SelectField>
        </div>
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {filters.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={cn(
                "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-sm font-semibold",
                filter === f.id ? "border-accent bg-accent text-ink" : "border-line bg-surface-2 text-muted",
              )}
            >
              {f.label}
              {f.count !== undefined ? <span className="font-mono text-xs opacity-75">{f.count}</span> : null}
            </button>
          ))}
        </div>
      </div>

      {letters.length > 1 ? (
        <nav aria-label={L("Jump to letter", "קפיצה לאות")} className="flex flex-wrap gap-1">
          {letters.map((letter) => (
            <button
              key={letter}
              type="button"
              className="grid size-11 place-items-center rounded-lg border border-line bg-surface text-sm font-bold text-muted hover:border-accent hover:text-fg"
              onClick={() => document.getElementById(`client-letter-${letter}`)?.scrollIntoView({ behavior: "smooth", block: "start" })}
            >
              {letter}
            </button>
          ))}
        </nav>
      ) : null}

      {visible.length === 0 ? (
        <EmptyState
          title={L("No matching clients", "אין לקוחות מתאימים")}
          action={
            <Btn
              onClick={() => {
                setQuery("");
                setFilter("all");
              }}
            >
              {L("Clear filters", "נקה סינון")}
            </Btn>
          }
        />
      ) : (
        <ul className="space-y-2">
          {visible.map((client, index) => {
            const letter = sort === "name" ? initialOf(client) : "";
            const firstOfLetter = letter && (index === 0 || initialOf(visible[index - 1]) !== letter);
            return (
              <li key={client.key} id={firstOfLetter ? `client-letter-${letter}` : undefined} className="scroll-mt-24">
                {firstOfLetter ? <p className="mb-1 ps-1 text-xs font-bold text-faint">{letter}</p> : null}
                <ClientRow client={client} locale={locale} onOpen={() => setOpenKey(client.key)} />
              </li>
            );
          })}
        </ul>
      )}

      <ClientSheet client={open} onClose={() => setOpenKey(null)} />
    </>
  );
}

function ClientRow({ client, locale, onOpen }: { client: Client; locale: string; onOpen: () => void }) {
  const L = useTx();
  const due = client.daysToDue;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full items-center gap-3 rounded-xl border border-line bg-surface px-3 py-3 text-start transition-colors hover:border-accent"
    >
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-surface-3 text-base font-extrabold text-muted" aria-hidden="true">
        {initialOf(client)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="truncate font-bold">{displayName(client, L("Client", "לקוח"))}</span>
          {client.vip ? <Badge tone="accent">VIP</Badge> : null}
          {client.doNotContact ? <Badge tone="danger">{L("No contact", "ללא קשר")}</Badge> : null}
          {client.outstanding > 0 ? (
            <Badge tone="warn">
              <span dir="ltr">{money(client.outstanding)}</span>
            </Badge>
          ) : null}
          {isDueSoon(client) && !client.doNotContact && due !== null ? (
            <Badge tone={due < 0 ? "danger" : "warn"}>
              {due < 0 ? L("Overdue", "באיחור") : L("Due in {n}d", "בעוד {n} ימים", { n: due })}
            </Badge>
          ) : null}
        </span>
        <span className="mt-0.5 block truncate text-sm text-muted">
          {client.phones[0] ? (
            <span dir="ltr" className="font-mono">
              {client.phones[0]}
            </span>
          ) : null}
          {client.phones[0] && client.addresses[0] ? " · " : null}
          {client.addresses[0] ?? ""}
        </span>
        <span className="mt-0.5 block text-xs text-faint">
          {L("{n} visits", "{n} ביקורים", { n: client.visitCount })} · {L("last", "אחרון")} {formatISODate(client.lastVisit, locale)}
        </span>
      </span>
      <span dir="ltr" className="shrink-0 font-mono text-sm font-bold">
        {moneyShort(client.lifetimeValue)}
      </span>
    </button>
  );
}
