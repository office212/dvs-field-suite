import { addMonthsISO, clientKey, isoFromDate, todayISO, uid } from "./calc";
import type { Appointment, ApptStatus, Job, Settings, TimeOff } from "./types";

/*
 * Pure helpers behind the Schedule screen: time math, overlaps, free slots,
 * calendar grids, route links and the plain-text day sheet. Dates are local
 * "YYYY-MM-DD" strings and times are 24h "HH:MM", exactly as stored.
 */

export const DURATION_PRESETS = [30, 45, 60, 90, 120] as const;
export const ETA_PRESETS = [10, 15, 20, 30, 45] as const;
export const APPT_STATUSES: ApptStatus[] = ["booked", "confirmed", "enroute", "done", "cancelled", "noshow"];

/** Settings only know when the day starts; suggestions stop at this hour. */
export const DEFAULT_DAY_END = "19:00";

const DAY_MINUTES = 24 * 60;

const pad = (n: number) => String(n).padStart(2, "0");

/* ------------------------------------------------------------------ */
/* Time                                                                */
/* ------------------------------------------------------------------ */

export function toMinutes(hhmm: string) {
  const [h, m] = (hhmm || "").split(":").map(Number);
  if (!Number.isFinite(h)) return 0;
  return Math.min(DAY_MINUTES, Math.max(0, h * 60 + (Number.isFinite(m) ? m : 0)));
}

export function fromMinutes(total: number) {
  const n = Math.max(0, Math.min(DAY_MINUTES - 1, Math.round(total)));
  return `${pad(Math.floor(n / 60))}:${pad(n % 60)}`;
}

export function durationOf(appt: Pick<Appointment, "durationMin">) {
  const n = Number(appt.durationMin);
  return Number.isFinite(n) && n > 0 ? n : 60;
}

export function startMinutes(appt: Pick<Appointment, "time">) {
  return toMinutes(appt.time);
}

export function endMinutes(appt: Pick<Appointment, "time" | "durationMin">) {
  return toMinutes(appt.time) + durationOf(appt);
}

export function endTime(appt: Pick<Appointment, "time" | "durationMin">) {
  return fromMinutes(Math.min(endMinutes(appt), DAY_MINUTES - 1));
}

/** "14:30" → "2:30 PM" (en-US) or "14:30" (he-IL). */
export function formatTime(hhmm: string, locale: string) {
  const minutes = toMinutes(hhmm);
  const d = new Date(2000, 0, 1, Math.floor(minutes / 60), minutes % 60);
  return d.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });
}

/** Round a minute count up to the next multiple of `step`. */
export function ceilTo(minutes: number, step: number) {
  return Math.ceil(minutes / step) * step;
}

export function nowMinutes(now = new Date()) {
  return now.getHours() * 60 + now.getMinutes();
}

/* ------------------------------------------------------------------ */
/* Dates                                                               */
/* ------------------------------------------------------------------ */

export function parseISO(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y || 2026, (m || 1) - 1, d || 1);
}

export function addDaysISO(iso: string, days: number) {
  const d = parseISO(iso);
  d.setDate(d.getDate() + days);
  return isoFromDate(d);
}

export function tomorrowISO() {
  return addDaysISO(todayISO(), 1);
}

/** Weeks start on Sunday, which matches both the US and Israeli calendars. */
export function weekStartISO(iso: string) {
  const d = parseISO(iso);
  d.setDate(d.getDate() - d.getDay());
  return isoFromDate(d);
}

export function weekDays(iso: string) {
  const start = weekStartISO(iso);
  return Array.from({ length: 7 }, (_, i) => addDaysISO(start, i));
}

export function monthStartISO(iso: string) {
  return `${iso.slice(0, 7)}-01`;
}

export function addMonthsClamped(iso: string, months: number) {
  // Month navigation always lands on the 1st, so Jan 31 + 1 never skips February.
  return addMonthsISO(monthStartISO(iso), months);
}

/** Six full weeks covering the month of `iso`, for a stable calendar grid. */
export function monthGrid(iso: string) {
  const start = weekStartISO(monthStartISO(iso));
  return Array.from({ length: 42 }, (_, i) => addDaysISO(start, i));
}

export function sameMonth(a: string, b: string) {
  return a.slice(0, 7) === b.slice(0, 7);
}

/* ------------------------------------------------------------------ */
/* Appointments                                                        */
/* ------------------------------------------------------------------ */

/** Cancelled and no-show visits don't hold the slot. */
export function holdsSlot(appt: Pick<Appointment, "status">) {
  return appt.status !== "cancelled" && appt.status !== "noshow";
}

export function compareAppts(a: Appointment, b: Appointment) {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  return toMinutes(a.time) - toMinutes(b.time);
}

export function apptsOn(list: Appointment[], date: string) {
  return list.filter((appt) => appt.date === date).sort(compareAppts);
}

export function apptsBetween(list: Appointment[], from: string, to: string) {
  return list.filter((appt) => appt.date >= from && appt.date <= to).sort(compareAppts);
}

export function overlaps(a: Appointment, b: Appointment) {
  return a.date === b.date && startMinutes(a) < endMinutes(b) && startMinutes(b) < endMinutes(a);
}

/** Other live appointments that collide with `appt` (empty when `appt` itself is cancelled). */
export function findConflicts(list: Appointment[], appt: Appointment) {
  if (!holdsSlot(appt)) return [];
  return list.filter((other) => other.id !== appt.id && holdsSlot(other) && overlaps(appt, other)).sort(compareAppts);
}

/**
 * Earliest start on `date` where `durationMin` fits between dayStart and the
 * day end without touching a live appointment. Candidates are the slot grid
 * plus the end of every booking, so a 10:45 finish can be followed at 10:45.
 */
export function nextFreeSlot(
  list: Appointment[],
  date: string,
  durationMin: number,
  opts: {
    dayStart: string;
    slotMinutes: number;
    dayEnd?: string;
    ignoreId?: string;
    now?: Date;
    /** Extra busy windows (time off) as [start, end) minutes. */
    blocked?: (readonly [number, number])[];
    /** Minutes to keep clear before and after every booking (travel). */
    buffer?: number;
  },
): string | null {
  const step = Math.max(5, Math.round(opts.slotMinutes) || 30);
  const open = toMinutes(opts.dayStart || "08:00");
  const close = Math.max(open + durationMin, toMinutes(opts.dayEnd ?? DEFAULT_DAY_END));
  const now = opts.now ?? new Date();
  const today = isoFromDate(now);
  if (date < today) return null;
  // Today only offers times that haven't passed, rounded up to 5 minutes.
  const earliest = date === today ? Math.max(open, ceilTo(nowMinutes(now), 5)) : open;

  const pad = Math.max(0, Math.round(opts.buffer ?? 0));
  const busy = [
    ...list
      .filter((appt) => appt.date === date && appt.id !== opts.ignoreId && holdsSlot(appt))
      .map((appt) => [startMinutes(appt) - pad, endMinutes(appt) + pad] as const),
    ...(opts.blocked ?? []),
  ];

  const candidates = new Set<number>([earliest]);
  for (let t = open; t < close; t += step) if (t >= earliest) candidates.add(t);
  for (const [, end] of busy) if (end >= earliest) candidates.add(end);

  for (const start of [...candidates].sort((a, b) => a - b)) {
    const end = start + durationMin;
    if (end > close) break;
    if (busy.every(([s, e]) => end <= s || start >= e)) return fromMinutes(start);
  }
  return null;
}

/** Side-by-side columns for overlapping blocks in the day timeline. */
export function layoutColumns(appts: Appointment[]) {
  const placed = new Map<string, { col: number; cols: number }>();
  const sorted = [...appts].sort(compareAppts);
  let cluster: { id: string; col: number }[] = [];
  let clusterEnd = -1;
  let colEnds: number[] = [];

  const flush = () => {
    const cols = Math.max(1, colEnds.length);
    for (const item of cluster) placed.set(item.id, { col: item.col, cols });
    cluster = [];
    colEnds = [];
  };

  for (const appt of sorted) {
    const start = startMinutes(appt);
    const end = endMinutes(appt);
    if (start >= clusterEnd) {
      flush();
      clusterEnd = end;
    } else {
      clusterEnd = Math.max(clusterEnd, end);
    }
    let col = colEnds.findIndex((colEnd) => colEnd <= start);
    if (col < 0) {
      col = colEnds.length;
      colEnds.push(end);
    } else {
      colEnds[col] = end;
    }
    cluster.push({ id: appt.id, col });
  }
  flush();
  return placed;
}

/** Visible window for the day timeline: from dayStart (or earlier booking) to the last booking, at least until 6 PM. */
export function dayWindow(dayStart: string, appts: Appointment[]) {
  let start = toMinutes(dayStart || "08:00");
  let end = Math.max(start + 8 * 60, 18 * 60);
  for (const appt of appts) {
    start = Math.min(start, Math.floor(startMinutes(appt) / 60) * 60);
    end = Math.max(end, ceilTo(endMinutes(appt), 60));
  }
  return { start, end: Math.min(end, DAY_MINUTES) };
}

export type WeekStats = { count: number; bookedMinutes: number; confirmedPct: number | null; noShows: number };

export function rangeStats(list: Appointment[], from: string, to: string): WeekStats {
  const inRange = apptsBetween(list, from, to).filter((appt) => appt.status !== "cancelled");
  const live = inRange.filter(holdsSlot);
  const confirmed = live.filter((appt) => appt.status !== "booked").length;
  return {
    count: inRange.length,
    bookedMinutes: live.reduce((sum, appt) => sum + durationOf(appt), 0),
    confirmedPct: live.length ? Math.round((confirmed / live.length) * 100) : null,
    noShows: inRange.filter((appt) => appt.status === "noshow").length,
  };
}

export function newAppointment(partial: Partial<Appointment> = {}): Appointment {
  return {
    id: uid("ap"),
    date: todayISO(),
    time: "09:00",
    durationMin: 60,
    clientName: "",
    clientPhone: "",
    clientAddress: "",
    termination: "side1",
    note: "",
    status: "booked",
    jobId: null,
    createdAt: new Date().toISOString(),
    ...partial,
  };
}

/** Same client and setup, `months` later, as a fresh booking. */
export function rebookDraft(appt: Appointment, months: number) {
  return newAppointment({
    date: addMonthsISO(appt.date, months),
    time: appt.time,
    durationMin: appt.durationMin,
    clientName: appt.clientName,
    clientPhone: appt.clientPhone,
    clientAddress: appt.clientAddress,
    termination: appt.termination,
  });
}

/* ------------------------------------------------------------------ */
/* Clients                                                             */
/* ------------------------------------------------------------------ */

export type ClientMatch = {
  key: string;
  name: string;
  phone: string;
  address: string;
  termination: string;
  lastDate: string;
};

/** Past clients whose name or phone matches what's being typed, newest visit per client. */
export function matchClients(jobs: Job[], query: string, limit = 6): ClientMatch[] {
  const q = query.trim().toLowerCase();
  const digits = q.replace(/\D/g, "");
  if (q.length < 2) return [];
  const byClient = new Map<string, ClientMatch>();
  for (const job of jobs) {
    const nameHit = job.clientName.toLowerCase().includes(q);
    const phoneHit = digits.length >= 3 && job.clientPhone.replace(/\D/g, "").includes(digits);
    if (!nameHit && !phoneHit) continue;
    const key = clientKey(job) || job.id;
    const known = byClient.get(key);
    if (known && known.lastDate >= job.serviceDate) continue;
    byClient.set(key, {
      key,
      name: job.clientName,
      phone: job.clientPhone,
      address: job.clientAddress,
      termination: job.termination,
      lastDate: job.serviceDate,
    });
  }
  return [...byClient.values()].sort((a, b) => (a.lastDate < b.lastDate ? 1 : -1)).slice(0, limit);
}

/** Whether this client already has a live booking from today on (matched by phone, else address). */
export function hasUpcoming(list: Appointment[], client: Pick<Job, "clientPhone" | "clientAddress" | "clientName">) {
  const key = clientKey(client);
  if (!key) return false;
  const today = todayISO();
  return list.some(
    (appt) =>
      appt.date >= today &&
      holdsSlot(appt) &&
      appt.status !== "done" &&
      clientKey({ clientPhone: appt.clientPhone, clientAddress: appt.clientAddress, clientName: appt.clientName }) === key,
  );
}

/* ------------------------------------------------------------------ */
/* Links and text                                                      */
/* ------------------------------------------------------------------ */

export function mapsSearchUrl(address: string) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

export function wazeUrl(address: string) {
  return `https://waze.com/ul?q=${encodeURIComponent(address)}&navigate=yes`;
}

/**
 * Google Maps multi-stop directions in the order given. Leaving out `origin`
 * makes Maps start from wherever the phone is, which is usually what a tech
 * pulling out of the driveway wants.
 */
export function routeUrl(addresses: string[], fromCurrentLocation: boolean) {
  const stops = addresses.map((a) => a.trim()).filter(Boolean);
  if (stops.length === 0) return null;
  const params = new URLSearchParams({ api: "1", travelmode: "driving" });
  const destination = stops[stops.length - 1];
  let middle: string[];
  if (fromCurrentLocation || stops.length === 1) {
    middle = stops.slice(0, -1);
  } else {
    params.set("origin", stops[0]);
    middle = stops.slice(1, -1);
  }
  params.set("destination", destination);
  if (middle.length) params.set("waypoints", middle.join("|"));
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

/** Google Maps directions stop being reliable past this many waypoints on mobile. */
export const MAX_ROUTE_WAYPOINTS = 9;

export function telUrl(phone: string) {
  const digits = phone.replace(/[^\d+]/g, "");
  return digits ? `tel:${digits}` : null;
}

/** Plain-text list of one day, for pasting into notes or a text to a helper. */
export function daySheetText(
  heading: string,
  appts: Appointment[],
  fmt: {
    time: (hhmm: string) => string;
    termination: (id: string) => string;
    status: (status: ApptStatus) => string;
    empty: string;
    phone: string;
    note: string;
  },
) {
  const lines = [heading, ""];
  if (appts.length === 0) lines.push(fmt.empty);
  appts.forEach((appt, index) => {
    const span = `${fmt.time(appt.time)} – ${fmt.time(endTime(appt))}`;
    const status = appt.status === "booked" ? "" : ` [${fmt.status(appt.status)}]`;
    lines.push(`${index + 1}. ${span}  ${appt.clientName.trim() || "—"}${status}`);
    if (appt.clientAddress.trim()) lines.push(`   ${appt.clientAddress.trim()}`);
    if (appt.clientPhone.trim()) lines.push(`   ${fmt.phone}: ${appt.clientPhone.trim()}`);
    if (appt.termination) lines.push(`   ${fmt.termination(appt.termination)}`);
    if (appt.note.trim()) lines.push(`   ${fmt.note}: ${appt.note.trim()}`);
  });
  return lines.join("\n");
}


/* ------------------------------------------------------------------ */
/* Travel padding, time off, series, load (crm round)                  */
/* ------------------------------------------------------------------ */

export const BUFFER_PRESETS = [0, 10, 15, 20, 30] as const;

/** Whether a time-off entry covers `date`. */
export function offCovers(block: TimeOff, date: string) {
  return block.from <= date && date <= (block.to || block.from);
}

export function isAllDay(block: TimeOff) {
  return !block.start || !block.end;
}

/** Time off on `date` as [start, end) minutes; an all-day block covers the whole day. */
export function blockedWindows(timeOff: TimeOff[] | undefined, date: string): [number, number][] {
  return (timeOff ?? [])
    .filter((block) => offCovers(block, date))
    .map((block) => (isAllDay(block) ? [0, DAY_MINUTES] : [toMinutes(block.start), toMinutes(block.end)]) as [number, number])
    .filter(([a, b]) => b > a);
}

export function timeOffOn(timeOff: TimeOff[] | undefined, date: string) {
  return (timeOff ?? []).filter((block) => offCovers(block, date));
}

export function isDayOff(timeOff: TimeOff[] | undefined, date: string) {
  return timeOffOn(timeOff, date).some(isAllDay);
}

/** Options for nextFreeSlot that respect the tech's settings: day end, time off and travel padding. */
export function slotOptions(
  settings: Pick<Settings, "dayStart" | "slotMinutes"> & Partial<Pick<Settings, "dayEnd" | "timeOff" | "travelBufferMin">>,
  date: string,
  ignoreId?: string,
) {
  return {
    dayStart: settings.dayStart,
    slotMinutes: settings.slotMinutes,
    dayEnd: settings.dayEnd || undefined,
    ignoreId,
    blocked: blockedWindows(settings.timeOff, date),
    buffer: settings.travelBufferMin ?? 0,
  };
}

/** Time-off windows that collide with an appointment. */
export function timeOffConflicts(timeOff: TimeOff[] | undefined, appt: Appointment) {
  if (!holdsSlot(appt)) return [];
  const s = startMinutes(appt);
  const e = endMinutes(appt);
  return timeOffOn(timeOff, appt.date).filter((block) => {
    if (isAllDay(block)) return true;
    return s < toMinutes(block.end) && toMinutes(block.start) < e;
  });
}

/** Live neighbours on the same day that leave less than `buffer` minutes to drive. */
export function tightNeighbours(list: Appointment[], appt: Appointment, buffer: number) {
  if (buffer <= 0 || !holdsSlot(appt)) return [];
  const s = startMinutes(appt);
  const e = endMinutes(appt);
  return list
    .filter((other) => other.id !== appt.id && other.date === appt.date && holdsSlot(other) && !overlaps(appt, other))
    .filter((other) => {
      const gapAfter = startMinutes(other) - e;
      const gapBefore = s - endMinutes(other);
      return (gapAfter >= 0 && gapAfter < buffer) || (gapBefore >= 0 && gapBefore < buffer);
    })
    .sort(compareAppts);
}

/** Open gaps of at least `min` minutes on a day, between `open` and `close`. */
export function freeGaps(list: Appointment[], date: string, open: number, close: number, blocked: [number, number][] = [], min = 30) {
  const busy = [
    ...list.filter((appt) => appt.date === date && holdsSlot(appt)).map((appt) => [startMinutes(appt), endMinutes(appt)] as [number, number]),
    ...blocked,
  ].sort((a, b) => a[0] - b[0]);
  const gaps: [number, number][] = [];
  let cursor = open;
  for (const [s, e] of busy) {
    if (s - cursor >= min) gaps.push([cursor, Math.min(s, close)]);
    cursor = Math.max(cursor, e);
    if (cursor >= close) break;
  }
  if (close - cursor >= min) gaps.push([cursor, close]);
  return gaps.filter(([a, b]) => b - a >= min);
}

/** Booked minutes on a day against the working day, 0..1+ (for density bars). */
export function dayLoad(list: Appointment[], date: string, dayStart: string, dayEnd = DEFAULT_DAY_END) {
  const minutes = list.filter((appt) => appt.date === date && holdsSlot(appt)).reduce((sum, appt) => sum + durationOf(appt), 0);
  const span = Math.max(60, toMinutes(dayEnd) - toMinutes(dayStart || "08:00"));
  return { minutes, ratio: minutes / span };
}

export type RepeatUnit = "week" | "month";

/** Dates for a repeating booking: `count` visits every `every` weeks or months, first one included. */
export function seriesDates(first: string, every: number, unit: RepeatUnit, count: number) {
  const n = Math.max(1, Math.min(52, Math.round(count)));
  const step = Math.max(1, Math.round(every));
  const [y, m, d] = first.split("-").map(Number);
  // Monthly series stay on the same day, clamped to short months (Jan 31 → Feb 28, not Mar 3).
  const monthly = (k: number) => {
    const last = new Date(y, m - 1 + k + 1, 0).getDate();
    return isoFromDate(new Date(y, m - 1 + k, Math.min(d, last)));
  };
  return Array.from({ length: n }, (_, i) => (unit === "week" ? addDaysISO(first, i * 7 * step) : monthly(i * step)));
}

/** Same appointment moved to another day and/or start. */
export function movedAppt(appt: Appointment, date: string, time: string): Appointment {
  return { ...appt, date, time };
}

/** Snap a minute count to the nearest `step`. */
export function snapTo(minutes: number, step: number) {
  return Math.round(minutes / step) * step;
}

/** No-shows and cancellations per client key, for the warning on a new booking. */
export function attendanceFor(list: Appointment[], client: Pick<Job, "clientPhone" | "clientAddress" | "clientName">) {
  const key = clientKey(client);
  let noShows = 0;
  let cancels = 0;
  let total = 0;
  if (!key) return { noShows, cancels, total };
  for (const appt of list) {
    if (clientKey({ clientPhone: appt.clientPhone, clientAddress: appt.clientAddress, clientName: appt.clientName }) !== key) continue;
    total += 1;
    if (appt.status === "noshow") noShows += 1;
    if (appt.status === "cancelled") cancels += 1;
  }
  return { noShows, cancels, total };
}

/** "(718) 555-0142" for 10-digit US numbers; anything else is left as typed. */
export function prettyPhone(phone: string) {
  const digits = phone.replace(/\D/g, "");
  const ten = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  if (ten.length === 10 && !phone.trim().startsWith("+")) return `(${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6)}`;
  return phone.trim();
}

export const CANCEL_REASONS: { en: string; he: string }[] = [
  { en: "Client rescheduled", he: "הלקוח דחה" },
  { en: "Client cancelled", he: "הלקוח ביטל" },
  { en: "Weather", he: "מזג אוויר" },
  { en: "I had to cancel", he: "אני ביטלתי" },
  { en: "Duplicate booking", he: "תור כפול" },
];

export const NOSHOW_REASONS: { en: string; he: string }[] = [
  { en: "No one home", he: "אף אחד לא בבית" },
  { en: "No answer at the door", he: "לא ענו בדלת" },
  { en: "Couldn't get access", he: "לא הייתה גישה" },
  { en: "Wrong address", he: "כתובת שגויה" },
];
