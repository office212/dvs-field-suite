import { Cake, CalendarCheck, Contact, FileDown, GitMerge, PartyPopper, Search, Upload, Users } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { daysBetweenISO, todayISO } from "@/lib/dvs/calc";
import { hasUpcoming } from "@/lib/dvs/scheduling";
import { cn } from "@/lib/cn";
import { formatISODate, money, moneyShort } from "@/lib/dvs/calc";
import { latestJobs } from "@/lib/dvs/book";
import { registerCommands, type Command } from "@/lib/dvs/commands";
import {
  buildClients,
  clientsCsv,
  clientSegments,
  contactKey,
  duplicateGroups,
  parseContactsCsv,
  parseVcards,
  townCounts,
  upcomingOccasions,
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
  return buildClients(latestJobs(s.archive), s.clientNotes, s.settings.reminderMonths, undefined, { includeContacts: true });
}

function exportClientsCsv(list?: Client[]) {
  const s = useDvs.getState();
  const clients = list ?? sortClients(currentClients(), "name", localeOf(s.settings.uiLang));
  download(`dvs-clients-${todayISO()}.csv`, clientsCsv(clients), "text/csv");
}

/** Contacts from a .vcf or .csv become client records (or fill in email on known ones). */
async function importContacts(file: File) {
  const s = useDvs.getState();
  const lang = s.settings.uiLang;
  const text = await file.text();
  const found = /BEGIN:VCARD/i.test(text) ? parseVcards(text) : parseContactsCsv(text);
  if (found.length === 0) {
    toast.error(tx(lang, "No contacts found in that file.", "לא נמצאו אנשי קשר בקובץ."));
    return;
  }
  const known = new Set(currentClients().map((c) => c.key));
  let added = 0;
  let skipped = 0;
  for (const c of found) {
    const key = contactKey(c);
    if (!key) continue;
    const existing = useDvs.getState().clientNotes.find((n) => n.key === key);
    if (known.has(key)) {
      if (c.email && !existing?.email) s.setClientNote(key, { email: c.email });
      skipped += 1;
      continue;
    }
    s.setClientNote(key, {
      contact: { name: c.name, phone: c.phone, address: c.address },
      email: c.email || existing?.email,
      note: existing?.note || c.note,
      tags: existing?.tags?.length ? existing.tags : ["imported"],
    });
    known.add(key);
    added += 1;
  }
  toast.success(tx(lang, "{a} contacts imported · {k} already known", "{a} אנשי קשר יובאו · {k} כבר קיימים", { a: added, k: skipped }));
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
      id: "clients-csv",
      group,
      title: L("Export clients (CSV)", "ייצוא לקוחות (CSV)"),
      keywords: "csv excel spreadsheet clients export",
      run: () => exportClientsCsv(),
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
  { id: "visits", en: "Most visits", he: "הכי הרבה ביקורים" },
  { id: "town", en: "Town", he: "עיר" },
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
  const [town, setTown] = useState("");
  const [dupesOpen, setDupesOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const appointments = useDvs((state) => state.appointments);
  const setClientNote = useDvs((state) => state.setClientNote);

  useClientsIntent((intent) => {
    if (intent.kind === "open") setOpenKey(intent.key);
    else {
      setQuery("");
      setFilter(intent.filter);
      setSort(intent.filter === "due" ? "due" : "outstanding");
    }
  });

  const clients = useMemo(
    () => buildClients(latestJobs(archive), notes, reminderMonths, undefined, { includeContacts: true }),
    [archive, notes, reminderMonths],
  );
  const segments = useMemo(() => clientSegments(clients), [clients]);
  const towns = useMemo(() => townCounts(clients).slice(0, 12), [clients]);
  const dupes = useMemo(() => duplicateGroups(clients).slice(0, 20), [clients]);
  const occasions = useMemo(() => upcomingOccasions(clients, 14), [clients]);
  const booked = useMemo(
    () => new Set(clients.filter((c) => hasUpcoming(appointments, { clientPhone: c.phones[0] ?? "", clientAddress: c.addresses[0] ?? "", clientName: c.name })).map((c) => c.key)),
    [clients, appointments],
  );
  const visible = useMemo(
    () =>
      sortClients(filterClients(clients, filter), sort, locale).filter((c) => matchesClient(c, query) && (!town || c.town === town)),
    [clients, filter, sort, locale, query, town],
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
    { id: "new", label: L("New (90 days)", "חדשים (90 יום)") },
    { id: "landlord", label: L("Landlords / units", "בעלי בתים / יחידות") },
    ...(clients.some((c) => c.contactOnly) ? [{ id: "contacts" as ClientFilter, label: L("Imported, no visit", "יובאו, ללא ביקור") }] : []),
    { id: "dnc", label: L("Do not contact", "לא ליצור קשר") },
  ];

  const importInput = (
    <input
      ref={fileRef}
      type="file"
      accept=".vcf,.csv,text/vcard,text/csv"
      className="hidden"
      onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (file) void importContacts(file);
      }}
    />
  );
  const importBtn = (
    <Btn onClick={() => fileRef.current?.click()} title={L("Import contacts (.vcf or .csv)", "ייבוא אנשי קשר (.vcf או .csv)")}>
      <Upload className="size-4" />
      <span className="hidden sm:inline">{L("Import", "ייבוא")}</span>
    </Btn>
  );

  if (clients.length === 0) {
    return (
      <>
        <PageTitle title={L("Clients", "לקוחות")} />
        <EmptyState
          icon={<Users className="size-8" />}
          title={L("No clients yet", "אין לקוחות עדיין")}
          body={L(
            "Clients appear here as soon as you save a visit with a phone number or address. Or bring your existing list in from your phone's contacts (.vcf) or a spreadsheet (.csv).",
            "לקוחות יופיעו כאן ברגע שתשמור ביקור עם טלפון או כתובת. אפשר גם לייבא את הרשימה הקיימת מאנשי הקשר (.vcf) או מגיליון (.csv).",
          )}
          action={
            <Btn tone="accent" onClick={() => fileRef.current?.click()}>
              <Upload className="size-4" />
              {L("Import contacts", "ייבוא אנשי קשר")}
            </Btn>
          }
        />
        {importInput}
      </>
    );
  }

  return (
    <>
      <PageTitle
        title={L("Clients", "לקוחות")}
        sub={L("{n} clients from your saved visits", "{n} לקוחות מהביקורים השמורים", { n: clients.length })}
        action={
          <div className="flex gap-2">
            {importBtn}
            <Btn onClick={() => exportClientsCsv(visible)} title={L("Export the list below as CSV", "ייצוא הרשימה ל-CSV")}>
              <FileDown className="size-4" />
              <span className="hidden sm:inline">CSV</span>
            </Btn>
            <Btn onClick={exportAllContacts} title={L("Export all contacts", "ייצוא כל אנשי הקשר")}>
              <Contact className="size-4" />
              <span className="hidden sm:inline">{L("Contacts (.vcf)", "אנשי קשר (.vcf)")}</span>
            </Btn>
          </div>
        }
      />
      {importInput}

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

      {occasions.length > 0 ? (
        <div className="rounded-xl border border-line bg-surface p-3">
          <p className="mb-2 flex items-center gap-2 text-[11px] font-bold tracking-[0.14em] text-muted uppercase">
            <PartyPopper className="size-4 text-accent" />
            {L("Coming up: a nice reason to say hi", "בקרוב: סיבה טובה לפנות")}
          </p>
          <div className="scroll-x flex gap-2">
            {occasions.slice(0, 10).map((o) => (
              <button
                key={o.client.key + o.kind}
                type="button"
                onClick={() => setOpenKey(o.client.key)}
                className="flex min-h-14 shrink-0 items-center gap-2 rounded-lg border border-line bg-surface-2 px-3 text-start hover:border-accent"
              >
                {o.kind === "birthday" ? <Cake className="size-4 text-accent" /> : <CalendarCheck className="size-4 text-navy" />}
                <span>
                  <span className="block text-sm font-bold">{displayName(o.client, L("Client", "לקוח"))}</span>
                  <span className="block text-xs text-muted">
                    {o.kind === "birthday" ? L("Birthday", "יום הולדת") : L("{n} yr with you", "{n} שנים איתך", { n: o.years })} ·{" "}
                    {o.days === 0 ? L("today", "היום") : L("in {n}d", "בעוד {n} ימים", { n: o.days })}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {dupes.length > 0 ? (
        <div className="rounded-xl border border-warn/50 bg-warn-soft p-3">
          <button type="button" className="flex min-h-11 w-full items-center gap-2 text-start text-sm font-bold text-warn" onClick={() => setDupesOpen((v) => !v)}>
            <GitMerge className="size-4" />
            <span className="flex-1">{L("{n} possible duplicates", "{n} כפילויות אפשריות", { n: dupes.length })}</span>
            <span className="text-xs font-semibold">{dupesOpen ? L("Hide", "הסתר") : L("Review", "בדוק")}</span>
          </button>
          {dupesOpen ? (
            <ul className="mt-2 space-y-1.5">
              {dupes.map(([a, b]) => {
                // Keep the one with more history; fold the other into it.
                const [keep, drop] = a.visitCount >= b.visitCount ? [a, b] : [b, a];
                return (
                  <li key={a.key + b.key} className="flex flex-wrap items-center gap-2 rounded-lg bg-surface px-3 py-2 text-sm">
                    <span className="min-w-0 flex-1">
                      <span className="font-bold">{displayName(keep, "—")}</span>
                      <span className="text-muted"> ({keep.phones[0] || keep.addresses[0]})</span>
                      <span className="text-faint"> ⇄ </span>
                      <span className="font-bold">{displayName(drop, "—")}</span>
                      <span className="text-muted"> ({drop.phones[0] || drop.addresses[0]})</span>
                    </span>
                    <Btn
                      size="sm"
                      tone="outline"
                      onClick={() => {
                        setClientNote(drop.key, { mergedInto: keep.key });
                        toast.success(L("Merged into {n}", "אוחד לתוך {n}", { n: displayName(keep, "") }), {
                          action: { label: L("Undo", "בטל"), onClick: () => setClientNote(drop.key, { mergedInto: undefined }) },
                        });
                      }}
                    >
                      <GitMerge className="size-4" />
                      {L("Merge", "אחד")}
                    </Btn>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
      ) : null}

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
        {towns.length > 1 ? (
          <div className="flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label={L("Town", "עיר")}>
            {towns.map(([name, n]) => (
              <button
                key={name}
                type="button"
                aria-pressed={town === name}
                onClick={() => setTown(town === name ? "" : name)}
                className={cn(
                  "inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full border px-3 text-xs font-semibold",
                  town === name ? "border-navy bg-navy text-surface" : "border-line bg-surface text-muted hover:text-fg",
                )}
              >
                {name}
                <span className="font-mono opacity-70">{n}</span>
              </button>
            ))}
          </div>
        ) : null}
        {visible.length !== clients.length ? (
          <p className="text-xs text-muted">{L("Showing {n} of {t}", "מוצגים {n} מתוך {t}", { n: visible.length, t: clients.length })}</p>
        ) : null}
      </div>

      {letters.length > 1 ? (
        <nav aria-label={L("Jump to letter", "קפיצה לאות")} className="sticky top-16 z-10 -mx-1 flex gap-1 overflow-x-auto bg-bg/90 px-1 py-1 backdrop-blur">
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
                setTown("");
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
                <ClientRow client={client} locale={locale} booked={booked.has(client.key)} onOpen={() => setOpenKey(client.key)} />
              </li>
            );
          })}
        </ul>
      )}

      <ClientSheet client={open} all={clients} onClose={() => setOpenKey(null)} />
    </>
  );
}

function ago(L: ReturnType<typeof useTx>, iso: string) {
  const days = daysBetweenISO(iso, todayISO());
  if (days <= 0) return L("today", "היום");
  if (days < 45) return L("{n}d ago", "לפני {n} ימים", { n: days });
  if (days < 365 * 2) return L("{n} mo ago", "לפני {n} ח׳", { n: Math.round(days / 30.4) });
  return L("{n} yr ago", "לפני {n} שנים", { n: Math.floor(days / 365) });
}

function ClientRow({ client, locale, booked, onOpen }: { client: Client; locale: string; booked: boolean; onOpen: () => void }) {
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
          {booked ? (
            <Badge tone="ok">
              <CalendarCheck className="size-3" />
              {L("Booked", "נקבע")}
            </Badge>
          ) : null}
          {client.contactOnly ? <Badge tone="navy">{L("Contact", "איש קשר")}</Badge> : null}
          {client.addresses.length > 1 ? <Badge>{L("{n} addresses", "{n} כתובות", { n: client.addresses.length })}</Badge> : null}
          {!booked && isDueSoon(client) && !client.doNotContact && due !== null ? (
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
          {client.contactOnly ? (
            L("Imported · no visit yet", "יובא · עוד אין ביקור")
          ) : (
            <>
              {L("{n} visits", "{n} ביקורים", { n: client.visitCount })} · {L("last", "אחרון")}{" "}
              <span title={formatISODate(client.lastVisit, locale)}>{ago(L, client.lastVisit)}</span>
              {client.town ? ` · ${client.town}` : ""}
            </>
          )}
        </span>
      </span>
      <span dir="ltr" className="shrink-0 font-mono text-sm font-bold">
        {moneyShort(client.lifetimeValue)}
      </span>
    </button>
  );
}
