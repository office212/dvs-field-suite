import { addMonthsISO, clientKey, daysBetweenISO, todayISO, totals } from "./calc";
import { toCsv } from "./exporters";
import { jobMetrics } from "./report";
import type { ClientNote, Job } from "./types";

/**
 * Client records derived from the job archive. Nothing here is stored: a
 * client is simply every visit that shares a clientKey (phone digits, else
 * address, else name), plus whatever private note the tech keeps for that key.
 */

export type AirPoint = { jobId: string; date: string; before: number; after: number };

export type Client = {
  key: string;
  name: string;
  phones: string[];
  addresses: string[];
  /** Every saved job for this client, oldest first (estimates included). */
  jobs: Job[];
  /** Completed visits, i.e. jobs that are not estimates. */
  visitCount: number;
  firstVisit: string;
  lastVisit: string;
  latestJobId: string;
  lifetimeValue: number;
  outstanding: number;
  /** Oldest job with an open balance, for the payment reminder. */
  owedJob: Job | null;
  /** Last real service + the reminder interval; null when there are only estimates. */
  nextDue: string | null;
  daysToDue: number | null;
  hazards: string[];
  airflow: AirPoint[];
  tags: string[];
  note: string;
  doNotContact: boolean;
  vip: boolean;
  /* crm round */
  /** Town / borough from the newest address ("Staten Island", "Lakewood"). */
  town: string;
  /** Imported from a vCard / CSV and never visited yet. */
  contactOnly: boolean;
  email: string;
  /** MM-DD, when the tech saved one. */
  birthday: string;
  /** Other client keys folded into this one by a merge. */
  mergedKeys: string[];
};

export type ClientSort = "recent" | "value" | "name" | "due" | "outstanding" | "visits" | "town";
export type ClientFilter = "all" | "due" | "owes" | "vip" | "dnc" | "landlord" | "contacts" | "new";

/** "Due soon" covers the next 30 days and anything already overdue. */
export const DUE_SOON_DAYS = 30;

function pushUnique(list: string[], value: string, norm = (s: string) => s.toLowerCase()) {
  const v = value.trim();
  if (v && !list.some((item) => norm(item) === norm(v))) list.push(v);
}

const phoneDigits = (s: string) => s.replace(/\D/g, "").slice(-10);

export function buildClients(
  jobs: Job[],
  notes: ClientNote[],
  reminderMonths: number,
  today = todayISO(),
  opts: { includeContacts?: boolean } = {},
): Client[] {
  const groups = new Map<string, Job[]>();
  // Merged duplicates: follow mergedInto chains (guarding against loops) to the surviving key.
  const mergeMap = new Map(notes.filter((n) => n.mergedInto && n.mergedInto !== n.key).map((n) => [n.key, n.mergedInto as string]));
  const finalKey = (key: string) => {
    let k = key;
    for (let i = 0; i < 8 && mergeMap.has(k); i++) k = mergeMap.get(k) as string;
    return k;
  };
  const mergedFrom = new Map<string, string[]>();
  for (const job of jobs) {
    const own = clientKey(job);
    if (!own) continue;
    const key = finalKey(own);
    if (key !== own) {
      const list = mergedFrom.get(key) ?? [];
      if (!list.includes(own)) list.push(own);
      mergedFrom.set(key, list);
    }
    const list = groups.get(key);
    if (list) list.push(job);
    else groups.set(key, [job]);
  }
  const noteByKey = new Map(notes.map((note) => [note.key, note]));
  const months = reminderMonths > 0 ? reminderMonths : 12;

  const clients: Client[] = [];
  for (const [key, group] of groups) {
    const sorted = [...group].sort((a, b) =>
      a.serviceDate === b.serviceDate ? a.createdAt.localeCompare(b.createdAt) : a.serviceDate.localeCompare(b.serviceDate),
    );
    const newestFirst = [...sorted].reverse();
    const latest = newestFirst[0];
    const services = sorted.filter((job) => job.payStatus !== "estimate");
    const lastService = services[services.length - 1];

    const name = newestFirst.find((job) => job.clientName.trim())?.clientName.trim() ?? "";
    const phones: string[] = [];
    const addresses: string[] = [];
    const tags: string[] = [];
    const hazards: string[] = [];
    for (const job of newestFirst) {
      pushUnique(phones, job.clientPhone, phoneDigits);
      pushUnique(addresses, job.clientAddress);
      for (const tag of job.tags) pushUnique(tags, tag);
    }
    for (const job of sorted) for (const id of job.hazards) if (!hazards.includes(id)) hazards.push(id);

    let lifetimeValue = 0;
    let outstanding = 0;
    let owedJob: Job | null = null;
    const airflow: AirPoint[] = [];
    for (const job of services) {
      const sum = totals(job);
      lifetimeValue += sum.total;
      if (job.payStatus === "due" && sum.balance > 0) {
        outstanding += sum.balance;
        owedJob ??= job;
      }
      const m = jobMetrics(job);
      if (m.afterCfm > 0) airflow.push({ jobId: job.id, date: job.serviceDate, before: Math.round(m.beforeCfm), after: Math.round(m.afterCfm) });
    }

    const note = noteByKey.get(key);
    for (const tag of note?.tags ?? []) pushUnique(tags, tag);
    for (const other of mergedFrom.get(key) ?? []) for (const tag of noteByKey.get(other)?.tags ?? []) pushUnique(tags, tag);
    const nextDue = lastService ? addMonthsISO(lastService.serviceDate, months) : null;

    clients.push({
      key,
      name: note?.nameOverride?.trim() || name,
      phones,
      addresses,
      jobs: sorted,
      visitCount: services.length,
      firstVisit: sorted[0].serviceDate,
      lastVisit: latest.serviceDate,
      latestJobId: latest.id,
      lifetimeValue: Math.round(lifetimeValue * 100) / 100,
      outstanding: Math.round(outstanding * 100) / 100,
      owedJob,
      nextDue,
      daysToDue: nextDue ? daysBetweenISO(today, nextDue) : null,
      hazards,
      airflow,
      tags,
      note: note?.note ?? "",
      doNotContact: note?.doNotContact ?? false,
      vip: false,
      town: townOf(addresses[0] ?? ""),
      contactOnly: false,
      email: note?.email ?? "",
      birthday: note?.birthday ?? "",
      mergedKeys: mergedFrom.get(key) ?? [],
    });
  }

  // Imported contacts nobody has visited yet.
  if (opts.includeContacts) {
    for (const note of notes) {
      if (!note.contact || groups.has(note.key) || note.mergedInto) continue;
      const c = note.contact;
      clients.push({
        key: note.key,
        name: note.nameOverride?.trim() || c.name,
        phones: c.phone ? [c.phone] : [],
        addresses: c.address ? [c.address] : [],
        jobs: [],
        visitCount: 0,
        firstVisit: "",
        lastVisit: "",
        latestJobId: "",
        lifetimeValue: 0,
        outstanding: 0,
        owedJob: null,
        nextDue: null,
        daysToDue: null,
        hazards: [],
        airflow: [],
        tags: [...note.tags],
        note: note.note,
        doNotContact: note.doNotContact,
        vip: false,
        town: townOf(c.address),
        contactOnly: true,
        email: note.email ?? "",
        birthday: note.birthday ?? "",
        mergedKeys: [],
      });
    }
  }

  // VIP: the top tenth by lifetime value (at least one client once anyone has
  // paid anything), or anyone tagged "vip" by hand.
  const paying = clients.filter((c) => c.lifetimeValue > 0).sort((a, b) => b.lifetimeValue - a.lifetimeValue);
  const cut = Math.ceil(paying.length * 0.1);
  const top = new Set(paying.slice(0, cut).map((c) => c.key));
  for (const c of clients) c.vip = top.has(c.key) || c.tags.some((tag) => tag.toLowerCase() === "vip");

  return clients;
}

export function displayName(client: Client, fallback: string) {
  return client.name || client.phones[0] || client.addresses[0] || fallback;
}

export function isDueSoon(client: Client) {
  return client.daysToDue !== null && client.daysToDue <= DUE_SOON_DAYS;
}

export function matchesClient(client: Client, query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const digits = q.replace(/\D/g, "");
  if (digits.length >= 3 && client.phones.some((phone) => phone.replace(/\D/g, "").includes(digits))) return true;
  const hay = [client.name, ...client.addresses, ...client.tags, client.note, client.email, ...client.jobs.map((job) => job.notes)].join(" ").toLowerCase();
  return q.split(/\s+/).every((word) => hay.includes(word));
}

export function filterClients(clients: Client[], filter: ClientFilter) {
  switch (filter) {
    case "due":
      return clients.filter((c) => isDueSoon(c) && !c.doNotContact);
    case "owes":
      return clients.filter((c) => c.outstanding > 0);
    case "vip":
      return clients.filter((c) => c.vip);
    case "dnc":
      return clients.filter((c) => c.doNotContact);
    case "landlord":
      return clients.filter((c) => c.addresses.length > 1 || c.tags.some((t) => /landlord|building|super|בעל בית/i.test(t)));
    case "contacts":
      return clients.filter((c) => c.contactOnly);
    case "new":
      return clients.filter((c) => c.visitCount === 1 && c.firstVisit >= addMonthsISO(todayISO(), -3));
    default:
      return clients;
  }
}

export function sortClients(clients: Client[], sort: ClientSort, locale: string) {
  const byName = (a: Client, b: Client) => (a.name || "~").localeCompare(b.name || "~", locale, { sensitivity: "base" });
  const list = [...clients];
  switch (sort) {
    case "value":
      return list.sort((a, b) => b.lifetimeValue - a.lifetimeValue || byName(a, b));
    case "name":
      return list.sort(byName);
    case "due":
      // Clients with nothing coming due (estimates only) sink to the bottom.
      return list.sort((a, b) => (a.daysToDue ?? Infinity) - (b.daysToDue ?? Infinity) || byName(a, b));
    case "outstanding":
      return list.sort((a, b) => b.outstanding - a.outstanding || b.lastVisit.localeCompare(a.lastVisit));
    case "visits":
      return list.sort((a, b) => b.visitCount - a.visitCount || b.lifetimeValue - a.lifetimeValue);
    case "town":
      return list.sort((a, b) => (a.town || "~").localeCompare(b.town || "~", locale) || byName(a, b));
    default:
      return list.sort((a, b) => b.lastVisit.localeCompare(a.lastVisit) || byName(a, b));
  }
}

/** First letter for the quick-jump rail; digits and symbols share "#". */
export function initialOf(client: Client) {
  const ch = client.name.trim().charAt(0).toUpperCase();
  return ch && /\p{L}/u.test(ch) ? ch : "#";
}

export function clientSegments(clients: Client[]) {
  const total = clients.length;
  const withVisits = clients.filter((c) => c.visitCount > 0);
  const repeat = withVisits.filter((c) => c.visitCount >= 2).length;
  const value = withVisits.reduce((sum, c) => sum + c.lifetimeValue, 0);
  return {
    total,
    repeatRate: withVisits.length ? Math.round((repeat / withVisits.length) * 100) : 0,
    avgValue: withVisits.length ? value / withVisits.length : 0,
    dueSoon: clients.filter((c) => isDueSoon(c) && !c.doNotContact).length,
    owes: clients.filter((c) => c.outstanding > 0).length,
  };
}

/* ------------------------------------------------------------------ */
/* vCard export                                                        */
/* ------------------------------------------------------------------ */

function vEscape(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([,;])/g, "\\$1");
}

/** vCard 3.0: the version both iOS and Android contacts import without fuss. */
export function clientVcard(client: Client, org?: string) {
  const name = client.name || client.phones[0] || client.addresses[0] || "Client";
  const parts = name.split(/\s+/);
  const family = parts.length > 1 ? parts[parts.length - 1] : "";
  const given = parts.length > 1 ? parts.slice(0, -1).join(" ") : parts[0];
  const lines = ["BEGIN:VCARD", "VERSION:3.0", `N:${vEscape(family)};${vEscape(given)};;;`, `FN:${vEscape(name)}`];
  for (const phone of client.phones) lines.push(`TEL;TYPE=CELL:${phone.replace(/[^\d+]/g, "")}`);
  for (const address of client.addresses) lines.push(`ADR;TYPE=HOME:;;${vEscape(address)};;;;`);
  const noteBits = [
    client.lastVisit ? `Last service ${client.lastVisit}` : "",
    client.nextDue ? `next due ${client.nextDue}` : "",
    client.note,
  ].filter(Boolean);
  if (noteBits.length) lines.push(`NOTE:${vEscape(noteBits.join(" · "))}`);
  const categories = [org ?? "", ...client.tags].filter(Boolean);
  if (categories.length) lines.push(`CATEGORIES:${categories.map(vEscape).join(",")}`);
  lines.push("END:VCARD");
  return lines.join("\r\n");
}

export function vcardFile(clients: Client[], org?: string) {
  return clients.map((c) => clientVcard(c, org)).join("\r\n") + "\r\n";
}


/* ------------------------------------------------------------------ */
/* Towns, duplicates, anniversaries, import / export (crm round)       */
/* ------------------------------------------------------------------ */

const BOROUGHS = ["Staten Island", "Brooklyn", "Queens", "Bronx", "Manhattan"];
const STATE_RE = /^(ny|nj|ct|pa|new york|new jersey)$/i;

/** Best guess at the town in a US address: "12 Oak St, Lakewood, NJ 08701" → "Lakewood". */
export function townOf(address: string) {
  const a = address.trim();
  if (!a) return "";
  const borough = BOROUGHS.find((b) => a.toLowerCase().includes(b.toLowerCase()));
  if (borough) return borough;
  const parts = a
    .split(",")
    .map((p) => p.replace(/\b\d{5}(-\d{4})?\b/g, "").trim())
    .filter(Boolean);
  // Drop a trailing state and anything that still looks like a street or unit.
  while (parts.length > 1 && STATE_RE.test(parts[parts.length - 1].replace(/\./g, ""))) parts.pop();
  const last = parts[parts.length - 1] ?? "";
  if (parts.length < 2 || /^\d/.test(last) || /^(apt|unit|fl|floor|#)/i.test(last)) return "";
  return last.replace(/\s+(ny|nj)$/i, "").replace(/\b\w/g, (ch) => ch.toUpperCase()).slice(0, 30);
}

/** Towns with how many clients live there, biggest first. */
export function townCounts(clients: Client[]) {
  const map = new Map<string, number>();
  for (const c of clients) if (c.town) map.set(c.town, (map.get(c.town) ?? 0) + 1);
  return [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

const normName = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const normAddr = (s: string) => s.toLowerCase().replace(/\b(street|st|avenue|ave|road|rd|apt|unit)\b\.?/g, "").replace(/[^\p{L}\p{N}]+/gu, "");

/** Other clients that are probably the same person: same full name, or same street address. */
export function possibleDuplicates(client: Client, clients: Client[]) {
  const name = normName(client.name);
  const addrs = new Set(client.addresses.map(normAddr).filter((a) => a.length > 5));
  return clients.filter((other) => {
    if (other.key === client.key) return false;
    if (name.split(" ").length >= 2 && normName(other.name) === name) return true;
    return other.addresses.some((a) => addrs.has(normAddr(a)));
  });
}

/** Every pair of likely duplicates, once. */
export function duplicateGroups(clients: Client[]) {
  const seen = new Set<string>();
  const pairs: [Client, Client][] = [];
  for (const c of clients) {
    for (const other of possibleDuplicates(c, clients)) {
      const id = [c.key, other.key].sort().join("|");
      if (seen.has(id)) continue;
      seen.add(id);
      pairs.push([c, other]);
    }
  }
  return pairs;
}

export type Occasion = { client: Client; kind: "birthday" | "anniversary"; date: string; days: number; years: number };

/** Birthdays and first-visit anniversaries in the next `days` days. */
export function upcomingOccasions(clients: Client[], days = 14, today = todayISO()): Occasion[] {
  const out: Occasion[] = [];
  const year = Number(today.slice(0, 4));
  const next = (mmdd: string) => {
    let date = `${year}-${mmdd}`;
    if (date < today) date = `${year + 1}-${mmdd}`;
    return date;
  };
  for (const client of clients) {
    if (client.doNotContact) continue;
    if (/^\d{2}-\d{2}$/.test(client.birthday)) {
      const date = next(client.birthday);
      const d = daysBetweenISO(today, date);
      if (d >= 0 && d <= days) out.push({ client, kind: "birthday", date, days: d, years: 0 });
    }
    if (client.firstVisit && client.visitCount > 0) {
      const date = next(client.firstVisit.slice(5));
      const years = Number(date.slice(0, 4)) - Number(client.firstVisit.slice(0, 4));
      const d = daysBetweenISO(today, date);
      if (years >= 1 && d >= 0 && d <= days) out.push({ client, kind: "anniversary", date, days: d, years });
    }
  }
  return out.sort((a, b) => a.days - b.days);
}

/** Average days between real visits, or null with fewer than two. */
export function visitInterval(client: Client) {
  const dates = client.jobs.filter((j) => j.payStatus !== "estimate").map((j) => j.serviceDate).sort();
  if (dates.length < 2) return null;
  return Math.round(daysBetweenISO(dates[0], dates[dates.length - 1]) / (dates.length - 1));
}

export function clientsCsv(clients: Client[]) {
  const header = ["Name", "Phone", "Other phones", "Email", "Address", "Other addresses", "Town", "Visits", "First visit", "Last visit", "Lifetime value", "Outstanding", "Next due", "Tags", "Do not contact", "Note"];
  const rows = clients.map((c) => [
    c.name,
    c.phones[0] ?? "",
    c.phones.slice(1).join(" | "),
    c.email,
    c.addresses[0] ?? "",
    c.addresses.slice(1).join(" | "),
    c.town,
    c.visitCount,
    c.firstVisit,
    c.lastVisit,
    c.lifetimeValue.toFixed(2),
    c.outstanding.toFixed(2),
    c.nextDue ?? "",
    c.tags.join(" "),
    c.doNotContact ? "yes" : "",
    c.note,
  ]);
  return toCsv(header, rows);
}

export type ImportedContact = { name: string; phone: string; address: string; email: string; note: string };

function vUnescape(value: string) {
  return value.replace(/\\n/gi, "\n").replace(/\\([,;\\])/g, "$1").trim();
}

/** vCard 2.1 / 3.0 / 4.0 → contacts (name, first phone, first address, email, note). */
export function parseVcards(text: string): ImportedContact[] {
  const unfolded = text.replace(/\r\n[ \t]|\n[ \t]/g, "");
  const out: ImportedContact[] = [];
  for (const card of unfolded.split(/BEGIN:VCARD/i).slice(1, 2001)) {
    const c: ImportedContact = { name: "", phone: "", address: "", email: "", note: "" };
    let structured = "";
    for (const line of card.split(/\r?\n/)) {
      const at = line.indexOf(":");
      if (at < 0) continue;
      const prop = line.slice(0, at).split(";")[0].replace(/^item\d+\./i, "").toUpperCase();
      const value = line.slice(at + 1);
      if (prop === "FN" && !c.name) c.name = vUnescape(value);
      else if (prop === "N" && !structured) structured = value.split(";").slice(0, 2).reverse().map(vUnescape).filter(Boolean).join(" ");
      else if (prop === "TEL" && !c.phone) c.phone = vUnescape(value).replace(/^tel:/i, "");
      else if (prop === "EMAIL" && !c.email) c.email = vUnescape(value);
      else if (prop === "ADR" && !c.address) {
        const [, , street, city, region, zip] = value.split(";").map(vUnescape);
        c.address = [street, city, [region, zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
      } else if (prop === "NOTE" && !c.note) c.note = vUnescape(value);
    }
    if (!c.name) c.name = structured;
    if (c.name || c.phone) out.push(c);
  }
  return out;
}

/** Splits one CSV line, honouring quotes. */
function csvCells(line: string, sep: string) {
  const cells: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      cells.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  cells.push(cur.trim());
  return cells;
}

/**
 * CSV from Google Contacts, Outlook, Excel or Housecall-style exports. Columns
 * are found by header name (name / first + last, phone, address or street +
 * city + state + zip, email, notes); comma, semicolon or tab separated.
 */
export function parseContactsCsv(text: string): ImportedContact[] {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return [];
  const sep = [",", ";", "\t"].sort((a, b) => lines[0].split(b).length - lines[0].split(a).length)[0];
  const head = csvCells(lines[0], sep).map((h) => h.toLowerCase());
  const find = (...needles: RegExp[]) => head.findIndex((h) => needles.some((n) => n.test(h)));
  const col = {
    name: find(/^(full )?name$/, /^display name$/, /^client( name)?$/, /^customer( name)?$/, /^שם/),
    first: find(/^first( name)?$/, /^given name$/),
    last: find(/^last( name)?$/, /^family name$/, /^surname$/),
    phone: find(/phone.*value/, /^(mobile|cell)/, /phone/, /^tel/, /טלפון/),
    email: find(/e-?mail.*value/, /e-?mail/),
    address: find(/^address$/, /address.*formatted/, /^(home |service )?address( 1)?$/, /כתובת/),
    street: find(/street/, /address line 1/),
    city: find(/city/, /town/),
    state: find(/^state$/, /region/),
    zip: find(/zip/, /postal/),
    note: find(/^notes?$/, /comment/),
  };
  const out: ImportedContact[] = [];
  for (const line of lines.slice(1, 5001)) {
    const cells = csvCells(line, sep);
    const at = (i: number) => (i >= 0 ? (cells[i] ?? "") : "");
    const name = at(col.name) || [at(col.first), at(col.last)].filter(Boolean).join(" ");
    const address = at(col.address) || [at(col.street), at(col.city), [at(col.state), at(col.zip)].filter(Boolean).join(" ")].filter(Boolean).join(", ");
    const c = { name: name.trim(), phone: at(col.phone).split(/ ::: |;/)[0].trim(), address: address.trim(), email: at(col.email), note: at(col.note) };
    if (c.name || c.phone) out.push(c);
  }
  return out;
}

/** Key an imported contact will live under (same rule as jobs). */
export function contactKey(c: Pick<ImportedContact, "phone" | "address" | "name">) {
  return clientKey({ clientPhone: c.phone, clientAddress: c.address, clientName: c.name });
}
