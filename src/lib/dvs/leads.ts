import { daysBetweenISO, isoFromDate, todayISO, uid } from "./calc";
import { toCsv } from "./exporters";
import { nextFreeSlot, newAppointment } from "./scheduling";
import type { Appointment, Job, Lead, LeadSource, LeadStatus, Settings } from "./types";

/**
 * Pure helpers behind the Leads screen: the pipeline order, follow-up dates,
 * the numbers on the stats strip and the duplicate check against past jobs.
 */

export const LEAD_STAGES: LeadStatus[] = ["new", "contacted", "quoted", "won", "lost"];

/** The stages a lead walks through with the next / back buttons (lost is set on purpose). */
const FORWARD: LeadStatus[] = ["new", "contacted", "quoted", "won"];

export const LEAD_SOURCES: LeadSource[] = ["call", "google", "referral", "yelp", "thumbtack", "facebook", "repeat", "other"];

export function isOpenLead(lead: Pick<Lead, "status">) {
  return lead.status !== "won" && lead.status !== "lost";
}

export function nextStage(status: LeadStatus): LeadStatus | null {
  if (status === "lost") return null;
  const i = FORWARD.indexOf(status);
  return i >= 0 && i < FORWARD.length - 1 ? FORWARD[i + 1] : null;
}

export function prevStage(status: LeadStatus): LeadStatus | null {
  // A lost lead goes back to where most of them were dropped: quoted.
  if (status === "lost") return "quoted";
  const i = FORWARD.indexOf(status);
  return i > 0 ? FORWARD[i - 1] : null;
}

/* ------------------------------------------------------------------ */
/* Follow-ups and ageing                                               */
/* ------------------------------------------------------------------ */

export type FollowUpPreset = "today" | "tomorrow" | "3d" | "week" | "none";

export function followUpFor(preset: FollowUpPreset, today = todayISO()): string | null {
  switch (preset) {
    case "today":
      return today;
    case "tomorrow":
      return addDays(today, 1);
    case "3d":
      return addDays(today, 3);
    case "week":
      return addDays(today, 7);
    case "none":
      return null;
  }
}

/** Which preset a stored date matches, so the editor can light the right button. */
export function presetOf(date: string | null, today = todayISO()): FollowUpPreset | null {
  if (!date) return "none";
  const presets: FollowUpPreset[] = ["today", "tomorrow", "3d", "week"];
  return presets.find((p) => followUpFor(p, today) === date) ?? null;
}

export function addDays(iso: string, days: number) {
  const [y, m, d] = iso.split("-").map(Number);
  return isoFromDate(new Date(y, m - 1, d + days));
}

/** Whole days since the lead came in. */
export function leadAgeDays(lead: Pick<Lead, "createdAt">, today = todayISO()) {
  const created = isoFromDate(new Date(lead.createdAt));
  return Math.max(0, daysBetweenISO(created, today));
}

export type FollowUpState = "overdue" | "today" | "upcoming" | null;

export function followUpState(lead: Pick<Lead, "status" | "followUpOn">, today = todayISO()): FollowUpState {
  if (!isOpenLead(lead) || !lead.followUpOn) return null;
  if (lead.followUpOn < today) return "overdue";
  if (lead.followUpOn === today) return "today";
  return "upcoming";
}

/** Open leads whose follow-up is today or already late, most overdue first. */
export function dueFollowUps(leads: Lead[], today = todayISO()) {
  return leads
    .filter((lead) => {
      const state = followUpState(lead, today);
      return state === "overdue" || state === "today";
    })
    .sort((a, b) => (a.followUpOn ?? "").localeCompare(b.followUpOn ?? ""));
}

/** Pipeline order inside a column: due follow-ups first, then newest. */
export function compareLeads(a: Lead, b: Lead) {
  const fa = a.followUpOn ?? "9999";
  const fb = b.followUpOn ?? "9999";
  if (isOpenLead(a) && fa !== fb) return fa.localeCompare(fb);
  return b.createdAt.localeCompare(a.createdAt);
}

export function matchesLead(lead: Lead, query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const digits = q.replace(/\D/g, "");
  if (digits.length >= 3 && lead.phone.replace(/\D/g, "").includes(digits)) return true;
  return [lead.name, lead.address, lead.need, lead.note, lead.sourceDetail ?? ""].some((field) => field.toLowerCase().includes(q));
}

/* ------------------------------------------------------------------ */
/* Closing                                                             */
/* ------------------------------------------------------------------ */

/**
 * Leads have no "closed on" field, so closing writes a readable line into the
 * note ("Won 2026-12-07", "Lost 2026-12-07: price"). The stats read it back.
 */
const CLOSE_LINE = /^(Won|Lost) (\d{4}-\d{2}-\d{2})/m;

export function withCloseLine(note: string, status: "won" | "lost", reason = "", today = todayISO()) {
  const line = `${status === "won" ? "Won" : "Lost"} ${today}${reason.trim() ? `: ${reason.trim()}` : ""}`;
  const kept = note
    .split("\n")
    .filter((row) => !CLOSE_LINE.test(row))
    .join("\n")
    .trim();
  return kept ? `${kept}\n${line}` : line;
}

/** Remove the closing line when a lead is moved back into the pipeline. */
export function withoutCloseLine(note: string) {
  return note
    .split("\n")
    .filter((row) => !CLOSE_LINE.test(row))
    .join("\n")
    .trim();
}

export function closedOn(lead: Lead, jobsById?: Map<string, Job>): string | null {
  const match = CLOSE_LINE.exec(lead.note);
  if (match) return match[2];
  if (lead.status === "won" && lead.jobId) return jobsById?.get(lead.jobId)?.serviceDate ?? null;
  return null;
}

/** Status change with the bookkeeping that goes with it. */
export function moveLead(lead: Lead, status: LeadStatus, reason = "", today = todayISO()): Lead {
  // The first move out of "new" is the first contact, for speed-to-lead.
  const contactedAt = lead.contactedAt ?? (lead.status === "new" && status !== "new" ? new Date().toISOString() : null);
  if (status === "won" || status === "lost") {
    return {
      ...lead,
      status,
      contactedAt,
      followUpOn: null,
      lostReason: status === "lost" ? reason.trim() || undefined : undefined,
      note: withCloseLine(lead.note, status, reason, today),
    };
  }
  return { ...lead, status, contactedAt, lostReason: undefined, note: withoutCloseLine(lead.note) };
}

/* ------------------------------------------------------------------ */
/* Stats                                                               */
/* ------------------------------------------------------------------ */

export type SourceRow = { source: LeadSource; total: number; won: number; lost: number; rate: number | null; value: number };

export type LeadStats = {
  thisMonth: number;
  open: number;
  pipelineValue: number;
  won: number;
  lost: number;
  /** won / (won + lost), as a whole percent; null until something has closed. */
  conversion: number | null;
  wonValue: number;
  avgDaysToClose: number | null;
  bySource: SourceRow[];
};

export function leadStats(leads: Lead[], jobs: Job[], today = todayISO()): LeadStats {
  const month = today.slice(0, 7);
  const jobsById = new Map(jobs.map((job) => [job.id, job]));
  let thisMonth = 0;
  let open = 0;
  let pipelineValue = 0;
  let won = 0;
  let lost = 0;
  let wonValue = 0;
  let closeDays = 0;
  let closeCount = 0;
  const sources = new Map<LeadSource, SourceRow>();

  for (const lead of leads) {
    if (isoFromDate(new Date(lead.createdAt)).slice(0, 7) === month) thisMonth += 1;
    const row = sources.get(lead.source) ?? { source: lead.source, total: 0, won: 0, lost: 0, rate: null, value: 0 };
    row.total += 1;
    if (isOpenLead(lead)) {
      open += 1;
      pipelineValue += lead.value || 0;
    } else {
      if (lead.status === "won") {
        won += 1;
        row.won += 1;
        wonValue += lead.value || 0;
        row.value += lead.value || 0;
      } else {
        lost += 1;
        row.lost += 1;
      }
      const closed = closedOn(lead, jobsById);
      if (closed) {
        closeDays += Math.max(0, daysBetweenISO(isoFromDate(new Date(lead.createdAt)), closed));
        closeCount += 1;
      }
    }
    sources.set(lead.source, row);
  }

  const bySource = [...sources.values()]
    .map((row) => ({ ...row, rate: row.won + row.lost > 0 ? Math.round((row.won / (row.won + row.lost)) * 100) : null }))
    .sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1) || b.total - a.total);

  return {
    thisMonth,
    open,
    pipelineValue,
    won,
    lost,
    conversion: won + lost > 0 ? Math.round((won / (won + lost)) * 100) : null,
    wonValue,
    avgDaysToClose: closeCount > 0 ? Math.round((closeDays / closeCount) * 10) / 10 : null,
    bySource,
  };
}

/* ------------------------------------------------------------------ */
/* Duplicate check                                                     */
/* ------------------------------------------------------------------ */

export type KnownClient = { name: string; visits: number; lastDate: string; address: string };

const last10 = (phone: string) => phone.replace(/\D/g, "").slice(-10);

/** Past clients keyed by the last 10 phone digits, built once per archive. */
export function phoneIndex(jobs: Job[]) {
  const index = new Map<string, KnownClient>();
  for (const job of jobs) {
    const key = last10(job.clientPhone);
    if (key.length < 7) continue;
    const known = index.get(key);
    const visit = job.payStatus === "estimate" ? 0 : 1;
    if (!known) {
      index.set(key, { name: job.clientName.trim(), visits: visit, lastDate: job.serviceDate, address: job.clientAddress.trim() });
      continue;
    }
    known.visits += visit;
    if (job.serviceDate > known.lastDate) {
      known.lastDate = job.serviceDate;
      known.name = job.clientName.trim() || known.name;
      known.address = job.clientAddress.trim() || known.address;
    }
  }
  return index;
}

export function knownClientFor(phone: string, index: Map<string, KnownClient>) {
  const key = last10(phone);
  return key.length >= 7 ? (index.get(key) ?? null) : null;
}

/** Another open lead with the same phone, so the same caller isn't entered twice. */
export function duplicateLead(phone: string, leads: Lead[], exceptId?: string) {
  const key = last10(phone);
  if (key.length < 7) return null;
  return leads.find((lead) => lead.id !== exceptId && isOpenLead(lead) && last10(lead.phone) === key) ?? null;
}

/* ------------------------------------------------------------------ */
/* Records                                                             */
/* ------------------------------------------------------------------ */

export function newLead(partial: Partial<Lead> = {}): Lead {
  return {
    id: uid("ld"),
    createdAt: new Date().toISOString(),
    name: "",
    phone: "",
    address: "",
    source: "call",
    need: "",
    status: "new",
    followUpOn: followUpFor("tomorrow"),
    value: 0,
    note: "",
    jobId: null,
    ...partial,
  };
}

/** An appointment for the lead on its follow-up day (or tomorrow), at the first open slot. */
export function bookingFromLead(lead: Lead, appointments: Appointment[], settings: Settings, today = todayISO()): Appointment {
  const date = lead.followUpOn && lead.followUpOn > today ? lead.followUpOn : addDays(today, 1);
  const time =
    nextFreeSlot(appointments, date, 60, { dayStart: settings.dayStart, slotMinutes: settings.slotMinutes }) ??
    settings.dayStart ??
    "08:00";
  return newAppointment({
    id: uid("ap"),
    date,
    time,
    durationMin: 60,
    clientName: lead.name,
    clientPhone: lead.phone,
    clientAddress: lead.address,
    termination: "side1",
    note: lead.need,
    status: "booked",
    jobId: null,
    createdAt: new Date().toISOString(),
  });
}

export function leadsCsv(leads: Lead[]) {
  const header = ["Created", "Name", "Phone", "Address", "Source", "Source detail", "Need", "Status", "Follow up", "Value", "Score", "Lost reason", "First contact", "Job", "Note"];
  const rows = leads.map((lead) => [
    isoFromDate(new Date(lead.createdAt)),
    lead.name,
    lead.phone,
    lead.address,
    lead.source,
    lead.sourceDetail ?? "",
    lead.need,
    lead.status,
    lead.followUpOn ?? "",
    (lead.value || 0).toFixed(2),
    leadScore(lead),
    lead.lostReason ?? "",
    lead.contactedAt ?? "",
    lead.jobId ?? "",
    lead.note,
  ]);
  return toCsv(header, rows);
}



/* ------------------------------------------------------------------ */
/* Score, ageing, snooze, funnel, loss reasons (crm round)             */
/* ------------------------------------------------------------------ */

/** How much a source tends to be worth: referrals and repeats close, directories shop around. */
const SOURCE_WEIGHT: Record<LeadSource, number> = { referral: 20, repeat: 22, call: 14, google: 12, facebook: 8, yelp: 8, thumbtack: 5, other: 6 };

/**
 * 0–100 "how likely and how soon": contact details, a known address, value,
 * source, how far along it is, minus age. Closed leads score 0.
 */
export function leadScore(lead: Lead, known = false, today = todayISO()) {
  if (!isOpenLead(lead)) return 0;
  let score = 10;
  if (lead.phone.replace(/\D/g, "").length >= 10) score += 15;
  if (lead.address.trim().length > 6) score += 12;
  if (lead.need.trim()) score += 6;
  score += SOURCE_WEIGHT[lead.source] ?? 6;
  if (lead.value >= 400) score += 12;
  else if (lead.value >= 150) score += 8;
  else if (lead.value > 0) score += 4;
  if (lead.status === "contacted") score += 8;
  if (lead.status === "quoted") score += 14;
  if (known) score += 10;
  const age = leadAgeDays(lead, today);
  score -= Math.min(30, Math.max(0, age - 2) * 2);
  score -= Math.min(10, (lead.snoozes ?? 0) * 3);
  return Math.max(1, Math.min(100, Math.round(score)));
}

export type Heat = "hot" | "warm" | "cold";
export function heatOf(score: number): Heat {
  return score >= 65 ? "hot" : score >= 40 ? "warm" : "cold";
}

/** Age band for the colour on an open lead's card: fresh, ageing, stale. */
export function ageBand(lead: Lead, today = todayISO()): "fresh" | "ageing" | "stale" | null {
  if (!isOpenLead(lead)) return null;
  const age = leadAgeDays(lead, today);
  return age <= 2 ? "fresh" : age <= 7 ? "ageing" : "stale";
}

/** Push the follow-up back by `days` from today (or from the current date if it's later). */
export function snoozeLead(lead: Lead, days: number, today = todayISO()): Lead {
  const base = lead.followUpOn && lead.followUpOn > today ? lead.followUpOn : today;
  return { ...lead, followUpOn: addDays(base, days), snoozes: (lead.snoozes ?? 0) + 1 };
}

/** How many leads reached each stage (a won lead passed through new, contacted and quoted). */
export function funnel(leads: Lead[]) {
  const reached = { new: leads.length, contacted: 0, quoted: 0, won: 0 };
  for (const lead of leads) {
    const s = lead.status;
    if (s === "contacted" || s === "quoted" || s === "won" || (s === "lost" && lead.contactedAt)) reached.contacted += 1;
    if (s === "quoted" || s === "won" || (s === "lost" && /quot|price|מחיר/i.test(lead.lostReason ?? ""))) reached.quoted += 1;
    if (s === "won") reached.won += 1;
  }
  return reached;
}

/** Why lost leads were lost, most common first (reason from the field, else from the closing note). */
export function lostReasons(leads: Lead[]) {
  const map = new Map<string, number>();
  for (const lead of leads) {
    if (lead.status !== "lost") continue;
    const fromNote = /^Lost \d{4}-\d{2}-\d{2}: (.+)$/m.exec(lead.note)?.[1];
    const reason = (lead.lostReason || fromNote || "No reason given").trim();
    map.set(reason, (map.get(reason) ?? 0) + 1);
  }
  return [...map.entries()].sort((a, b) => b[1] - a[1]);
}

/** Median hours from a lead coming in to the first contact, for leads that recorded one. */
export function speedToLead(leads: Lead[]) {
  const hours = leads
    .filter((lead) => lead.contactedAt)
    .map((lead) => (Date.parse(lead.contactedAt as string) - Date.parse(lead.createdAt)) / 3_600_000)
    .filter((h) => Number.isFinite(h) && h >= 0)
    .sort((a, b) => a - b);
  if (hours.length === 0) return null;
  return Math.round(hours[Math.floor(hours.length / 2)] * 10) / 10;
}

/** Open leads with no follow-up set that have sat for `days`+ days. */
export function staleLeads(leads: Lead[], days = 30, today = todayISO()) {
  return leads.filter((lead) => isOpenLead(lead) && leadAgeDays(lead, today) >= days && (!lead.followUpOn || lead.followUpOn < addDays(today, -7)));
}
