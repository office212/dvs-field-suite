import { addMonthsISO, clientKey, daysBetweenISO, todayISO, totals } from "./calc";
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
};

export type ClientSort = "recent" | "value" | "name" | "due" | "outstanding";
export type ClientFilter = "all" | "due" | "owes" | "vip" | "dnc";

/** "Due soon" covers the next 30 days and anything already overdue. */
export const DUE_SOON_DAYS = 30;

function pushUnique(list: string[], value: string, norm = (s: string) => s.toLowerCase()) {
  const v = value.trim();
  if (v && !list.some((item) => norm(item) === norm(v))) list.push(v);
}

const phoneDigits = (s: string) => s.replace(/\D/g, "").slice(-10);

export function buildClients(jobs: Job[], notes: ClientNote[], reminderMonths: number, today = todayISO()): Client[] {
  const groups = new Map<string, Job[]>();
  for (const job of jobs) {
    const key = clientKey(job);
    if (!key) continue;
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
    const nextDue = lastService ? addMonthsISO(lastService.serviceDate, months) : null;

    clients.push({
      key,
      name,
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
    });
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
  const hay = [client.name, ...client.addresses, ...client.tags, client.note].join(" ").toLowerCase();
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
