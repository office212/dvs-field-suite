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
  return [lead.name, lead.address, lead.need, lead.note].some((field) => field.toLowerCase().includes(q));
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
  if (status === "won" || status === "lost") {
    return { ...lead, status, followUpOn: null, note: withCloseLine(lead.note, status, reason, today) };
  }
  return { ...lead, status, note: withoutCloseLine(lead.note) };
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
  const header = ["Created", "Name", "Phone", "Address", "Source", "Need", "Status", "Follow up", "Value", "Job", "Note"];
  const rows = leads.map((lead) => [
    isoFromDate(new Date(lead.createdAt)),
    lead.name,
    lead.phone,
    lead.address,
    lead.source,
    lead.need,
    lead.status,
    lead.followUpOn ?? "",
    (lead.value || 0).toFixed(2),
    lead.jobId ?? "",
    lead.note,
  ]);
  return toCsv(header, rows);
}

