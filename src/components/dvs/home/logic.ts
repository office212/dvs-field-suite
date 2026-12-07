import { create } from "zustand";
import { receivables } from "@/lib/dvs/analytics";
import { comingDue, latestJobs, todaysBook } from "@/lib/dvs/book";
import { daysBetweenISO, isoFromDate, money, todayISO, totals } from "@/lib/dvs/calc";
import { daysLeft as proposalDaysLeft, proposalValue } from "@/lib/dvs/proposals";
import type { Appointment, Expense, Job, Lead, Proposal, SavedJob, Settings, UiLang } from "@/lib/dvs/types";
import { tx } from "@/lib/dvs/tx";

/* ------------------------------------------------------------------ */
/* UI intent (palette commands can open these before Home mounts)       */
/* ------------------------------------------------------------------ */

type HomeUi = {
  expense: boolean;
  customize: boolean;
  noteEdit: boolean;
  /** Show the end-of-day card even before the day is over. */
  eod: boolean;
  setExpense: (open: boolean) => void;
  setCustomize: (open: boolean) => void;
  setNoteEdit: (open: boolean) => void;
  setEod: (open: boolean) => void;
};

export const useHomeUi = create<HomeUi>()((set) => ({
  expense: false,
  customize: false,
  noteEdit: false,
  eod: false,
  setExpense: (expense) => set({ expense }),
  setCustomize: (customize) => set({ customize }),
  setNoteEdit: (noteEdit) => set({ noteEdit }),
  setEod: (eod) => set({ eod }),
}));

/* ------------------------------------------------------------------ */
/* Card layout                                                         */
/* ------------------------------------------------------------------ */

export type HomeCardId =
  | "pinned"
  | "next"
  | "appointments"
  | "map"
  | "overdue"
  | "book"
  | "daily"
  | "calls"
  | "ideas"
  | "stock"
  | "month"
  | "records"
  | "receivables"
  | "estimates"
  | "due"
  | "tomorrow"
  | "eod";

export const HOME_CARDS: { id: HomeCardId; en: string; he: string; wide: boolean }[] = [
  { id: "pinned", en: "Pinned note", he: "פתק נעוץ", wide: true },
  { id: "next", en: "Next up", he: "הבא בתור", wide: true },
  { id: "appointments", en: "Today's appointments", he: "התורים של היום", wide: true },
  { id: "map", en: "Day map", he: "מפת היום", wide: true },
  { id: "overdue", en: "Open past appointments", he: "תורים שעברו ופתוחים", wide: true },
  { id: "ideas", en: "Free-day ideas", he: "רעיונות ליום פנוי", wide: true },
  { id: "book", en: "Today's numbers", he: "המספרים של היום", wide: true },
  { id: "daily", en: "Daily goal and streak", he: "יעד יומי ורצף", wide: false },
  { id: "calls", en: "Who to call today", he: "למי להתקשר היום", wide: false },
  { id: "stock", en: "Low stock", he: "מלאי נמוך", wide: true },
  { id: "month", en: "Month so far", he: "החודש עד עכשיו", wide: false },
  { id: "records", en: "Personal records", he: "שיאים אישיים", wide: false },
  { id: "receivables", en: "Waiting on payment", he: "ממתין לתשלום", wide: false },
  { id: "estimates", en: "Estimates awaiting a decision", he: "הצעות שמחכות להחלטה", wide: false },
  { id: "due", en: "Cleanings coming due", he: "ניקויים שמגיע זמנם", wide: false },
  { id: "tomorrow", en: "Tomorrow", he: "מחר", wide: false },
  { id: "eod", en: "End-of-day summary", he: "סיכום סוף יום", wide: true },
];

export const DEFAULT_ORDER = HOME_CARDS.map((c) => c.id);

/** Saved order, with any cards added in later versions slotted in at their default place. */
export function resolveOrder(saved: string[] | undefined): HomeCardId[] {
  const known = new Set<string>(DEFAULT_ORDER);
  const out = (saved ?? []).filter((id): id is HomeCardId => known.has(id));
  DEFAULT_ORDER.forEach((id, index) => {
    if (out.includes(id)) return;
    // Put a missing card after the card that precedes it by default.
    const before = DEFAULT_ORDER.slice(0, index).reverse().find((b) => out.includes(b));
    out.splice(before ? out.indexOf(before) + 1 : 0, 0, id);
  });
  return out;
}

/* ------------------------------------------------------------------ */
/* Streak                                                              */
/* ------------------------------------------------------------------ */

function shift(iso: string, days: number) {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + days);
  return isoFromDate(d);
}

/**
 * Work days in a row with at least one billable visit. Sundays don't break
 * a streak (they only count when worked). Today counts once something is
 * saved; until then the streak runs through yesterday and is "at risk".
 */
export function workStreak(jobs: Job[], today = todayISO()) {
  const days = new Set(jobs.filter((j) => j.payStatus !== "estimate").map((j) => j.serviceDate));
  const isSunday = (iso: string) => new Date(`${iso}T12:00:00`).getDay() === 0;
  const run = (from: string) => {
    let n = 0;
    let day = from;
    for (let guard = 0; guard < 800; guard++) {
      if (days.has(day)) n += 1;
      else if (!isSunday(day)) break;
      day = shift(day, -1);
    }
    return n;
  };
  const workedToday = days.has(today);
  const current = workedToday ? run(today) : run(shift(today, -1));
  // Best ever: walk every worked day that starts a run.
  let best = current;
  for (const d of days) {
    if (days.has(shift(d, 1))) continue;
    best = Math.max(best, run(d));
  }
  return { current, best, workedToday, atRisk: !workedToday && current > 0 };
}

/* ------------------------------------------------------------------ */
/* Who to call today                                                   */
/* ------------------------------------------------------------------ */

export type CallReason = "due" | "owes" | "lead" | "proposal";

export type CallRow = {
  key: string;
  name: string;
  phone: string;
  reason: CallReason;
  detail: string;
  /** Lower is more urgent. */
  rank: number;
  message: string;
};

const last10 = (s: string) => s.replace(/\D/g, "").slice(-10);

export function callList(
  input: { archive: SavedJob[]; leads: Lead[]; proposals: Proposal[]; settings: Settings },
  lang: UiLang,
  today = todayISO(),
): CallRow[] {
  const L = (en: string, he: string, v?: Record<string, string | number>) => tx(lang, en, he, v);
  const { archive, leads, proposals, settings } = input;
  const tech = settings.techName.trim() || settings.businessName;
  const biz = settings.businessName || "Dryer Vent Services";
  const first = (name: string) => name.trim().split(/\s+/)[0] || "there";
  const rows: CallRow[] = [];

  for (const job of receivables(archive)) {
    const age = daysBetweenISO(job.serviceDate, today);
    if (age < 7 || !job.clientPhone.trim()) continue;
    const balance = totals(job).balance;
    rows.push({
      key: last10(job.clientPhone),
      name: job.clientName || job.clientPhone,
      phone: job.clientPhone,
      reason: "owes",
      detail: L("Owes {amount} · {n} days", "חייב {amount} · {n} ימים", { amount: money(balance), n: age }),
      rank: 0 - Math.min(age, 90) / 100,
      message: `Hi ${first(job.clientName)}, it's ${tech} from ${biz}. Just a reminder that ${money(balance)} is still open for job ${job.id}. Thank you!`,
    });
  }

  for (const p of proposals) {
    if (p.status !== "sent" || !p.clientPhone.trim()) continue;
    const left = proposalDaysLeft(p, today);
    const since = p.sentAt ? daysBetweenISO(p.sentAt.slice(0, 10), today) : 0;
    if (!(left >= 0 && left <= 5) && since < 4) continue;
    rows.push({
      key: last10(p.clientPhone),
      name: p.clientName || p.clientPhone,
      phone: p.clientPhone,
      reason: "proposal",
      detail:
        left >= 0 && left <= 5
          ? L("Proposal {amount} expires in {n}d", "הצעה {amount} פגה בעוד {n} ימים", { amount: money(proposalValue(p)), n: left })
          : L("Proposal sent {n}d ago", "הצעה נשלחה לפני {n} ימים", { n: since }),
      rank: 1 + Math.max(0, left) / 100,
      message: `Hi ${first(p.clientName)}, it's ${tech} from ${biz}. Any questions on the proposal I sent (${p.number})? Happy to get you on the schedule.`,
    });
  }

  for (const lead of leads) {
    if (lead.status === "won" || lead.status === "lost" || !lead.phone.trim()) continue;
    const created = lead.createdAt.slice(0, 10);
    const followUp = lead.followUpOn && lead.followUpOn <= today;
    const stale = lead.status === "new" && daysBetweenISO(created, today) >= 2;
    if (!followUp && !stale) continue;
    rows.push({
      key: last10(lead.phone),
      name: lead.name || lead.phone,
      phone: lead.phone,
      reason: "lead",
      detail: followUp
        ? L("Follow-up was due {date}", "מעקב היה ב-{date}", { date: lead.followUpOn ?? "" })
        : L("New lead, {n} days untouched", "ליד חדש, {n} ימים בלי מענה", { n: daysBetweenISO(created, today) }),
      rank: 2,
      message: `Hi ${first(lead.name)}, it's ${tech} from ${biz}, following up on your dryer vent${lead.need ? ` (${lead.need})` : ""}. When is a good time to come by?`,
    });
  }

  for (const { job, days } of comingDue(archive, settings.reminderMonths || 12, 14, 60)) {
    if (!job.clientPhone.trim()) continue;
    rows.push({
      key: last10(job.clientPhone),
      name: job.clientName || job.clientPhone,
      phone: job.clientPhone,
      reason: "due",
      detail: days < 0 ? L("Cleaning overdue {n}d", "ניקוי באיחור {n} ימים", { n: -days }) : L("Cleaning due in {n}d", "ניקוי בעוד {n} ימים", { n: days }),
      rank: 3 + days / 1000,
      message: `Hi ${first(job.clientName)}, it's ${tech} from ${biz}. It's about time for your yearly dryer vent cleaning. Want me to pencil you in this week?`,
    });
  }

  // One row per person: the most urgent reason wins.
  const seen = new Set<string>();
  const unique = rows
    .sort((a, b) => a.rank - b.rank)
    .filter((row) => {
      const k = row.key || row.name.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  // Interleave the reasons so one long list of debtors doesn't bury today's leads.
  const groups = (["owes", "proposal", "lead", "due"] as CallReason[]).map((r) => unique.filter((row) => row.reason === r));
  const mixed: CallRow[] = [];
  for (let i = 0; mixed.length < unique.length; i++) for (const g of groups) if (g[i]) mixed.push(g[i]);
  return mixed;
}

/** Rows ticked off today, kept per day in localStorage so tomorrow starts fresh. */
const CALLED_KEY = "dvs-called";

export function readCalled(today = todayISO()): Set<string> {
  try {
    const raw = JSON.parse(localStorage.getItem(CALLED_KEY) ?? "{}") as { day?: string; keys?: string[] };
    return raw.day === today ? new Set(raw.keys ?? []) : new Set();
  } catch {
    return new Set();
  }
}

export function writeCalled(keys: Set<string>, today = todayISO()) {
  try {
    localStorage.setItem(CALLED_KEY, JSON.stringify({ day: today, keys: [...keys] }));
  } catch {
    /* ignore */
  }
}

/* ------------------------------------------------------------------ */
/* End of day                                                          */
/* ------------------------------------------------------------------ */

export function endOfDay(
  input: { archive: SavedJob[]; appointments: Appointment[]; expenses: Expense[] },
  today = todayISO(),
) {
  const book = todaysBook(input.archive);
  const appts = input.appointments.filter((a) => a.date === today && a.status !== "cancelled");
  const done = appts.filter((a) => a.status === "done").length;
  const noShow = appts.filter((a) => a.status === "noshow").length;
  const open = appts.filter((a) => a.status === "booked" || a.status === "confirmed" || a.status === "enroute").length;
  const spent = input.expenses.filter((e) => e.date === today).reduce((sum, e) => sum + e.amount, 0);
  const tomorrow = shift(today, 1);
  const tomorrowAppts = input.appointments
    .filter((a) => a.date === tomorrow && a.status !== "cancelled" && a.status !== "done")
    .sort((a, b) => a.time.localeCompare(b.time));
  const billed = book.jobs.filter((j) => j.payStatus !== "estimate").reduce((sum, j) => sum + totals(j).total, 0);
  const estimates = book.jobs.filter((j) => j.payStatus === "estimate").length;
  return { book, appts: appts.length, done, noShow, open, spent, billed, net: book.collected - spent, estimates, tomorrow, tomorrowAppts };
}

export function endOfDayText(e: ReturnType<typeof endOfDay>, settings: Settings, lang: UiLang, today = todayISO()) {
  const L = (en: string, he: string, v?: Record<string, string | number>) => tx(lang, en, he, v);
  const date = new Date(`${today}T12:00:00`).toLocaleDateString(lang === "he" ? "he-IL" : "en-US", { weekday: "long", month: "short", day: "numeric" });
  const lines = [
    L("{biz}: end of day, {date}", "{biz}: סיכום יום, {date}", { biz: settings.businessName || "Dryer Vent Services", date }),
    "",
    L("Visits saved: {n}", "ביקורים שנשמרו: {n}", { n: e.book.count }),
    e.appts ? L("Appointments: {d} done of {t}{ns}", "תורים: {d} בוצעו מתוך {t}{ns}", { d: e.done, t: e.appts, ns: e.noShow ? L(", {n} no-show", ", {n} לא הגיעו", { n: e.noShow }) : "" }) : "",
    L("Billed: {v}", "חויב: {v}", { v: money(e.billed) }),
    L("Collected: {v}", "נגבה: {v}", { v: money(e.book.collected) }),
    e.book.outstanding > 0 ? L("Still open: {v}", "עוד פתוח: {v}", { v: money(e.book.outstanding) }) : "",
    e.spent > 0 ? L("Expenses: {v}", "הוצאות: {v}", { v: money(e.spent) }) : "",
    L("Net cash today: {v}", "מזומן נטו היום: {v}", { v: money(e.net) }),
    e.estimates ? L("Estimates written: {n}", "הצעות מחיר: {n}", { n: e.estimates }) : "",
    "",
    e.tomorrowAppts.length
      ? L("Tomorrow: {n} booked, first at {t} ({name})", "מחר: {n} תורים, הראשון ב-{t} ({name})", {
          n: e.tomorrowAppts.length,
          t: (() => {
            const [h, m] = e.tomorrowAppts[0].time.split(":").map(Number);
            const d = new Date();
            d.setHours(h || 0, m || 0, 0, 0);
            return d.toLocaleTimeString(lang === "he" ? "he-IL" : "en-US", { hour: "numeric", minute: "2-digit" });
          })(),
          name: e.tomorrowAppts[0].clientName || "?",
        })
      : L("Tomorrow: nothing booked yet", "מחר: עוד אין תורים"),
  ];
  return lines.filter((line, i, all) => line !== "" || (all[i - 1] !== "" && i > 0)).join("\n").trim();
}

/** Monthly goal spread over ~22 work days, rounded to $25: a sane first daily goal. */
export function suggestedDailyGoal(monthlyGoal: number) {
  if (!monthlyGoal) return 400;
  return Math.max(50, Math.round(monthlyGoal / 22 / 25) * 25);
}

/** Smart second line under the greeting. */
export function daySubtitle(appts: Appointment[], now: Date, lang: UiLang) {
  const L = (en: string, he: string, v?: Record<string, string | number>) => tx(lang, en, he, v);
  const open = appts.filter((a) => a.status !== "noshow" && a.status !== "cancelled");
  const left = open.filter((a) => a.status !== "done");
  const dow = now.getDay();
  if (open.length === 0) {
    if (dow === 0) return L("Sunday. Rest up, or line up the week.", "יום ראשון. לנוח, או לסדר את השבוע.");
    if (dow === 6) return L("Saturday with an open book.", "שבת עם יומן פתוח.");
    return L("Nothing booked yet. A good day to fill the calendar.", "עוד אין תורים. יום טוב למלא את היומן.");
  }
  if (left.length === 0) return L("Every visit is done. Nice work.", "כל הביקורים בוצעו. עבודה יפה.");
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const endOf = (a: Appointment) => {
    const [h, m] = a.time.split(":").map(Number);
    return (h || 0) * 60 + (m || 0) + Math.max(15, a.durationMin);
  };
  if (!left.some((a) => endOf(a) > nowMin))
    return L("{n} visits from earlier still open. Close them out when you can.", "{n} ביקורים מוקדם יותר עדיין פתוחים. כדאי לסגור אותם.", { n: left.length });
  const fmt = (hhmm: string) => {
    const [h, m] = hhmm.split(":").map(Number);
    const d = new Date();
    d.setHours(h || 0, m || 0, 0, 0);
    return d.toLocaleTimeString(lang === "he" ? "he-IL" : "en-US", { hour: "numeric", minute: "2-digit" });
  };
  const lastEnd = (() => {
    const last = open[open.length - 1];
    const [h, m] = last.time.split(":").map(Number);
    const end = (h || 0) * 60 + (m || 0) + Math.max(15, last.durationMin);
    return `${String(Math.floor(end / 60) % 24).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}`;
  })();
  const week = dow === 1 ? L("Fresh week. ", "שבוע חדש. ") : dow === 5 ? L("Last push before the weekend. ", "דחיפה אחרונה לפני סופ\"ש. ") : "";
  return (
    week +
    L("{n} to go, wrapping up around {end}.", "עוד {n}, סיום בסביבות {end}.", {
      n: left.length,
      end: fmt(lastEnd),
    })
  );
}

/** Ideas for a day with nothing booked, with live counts. */
export function freeDayCounts(input: { archive: SavedJob[]; leads: Lead[]; settings: Settings }, today = todayISO()) {
  const due = comingDue(input.archive, input.settings.reminderMonths || 12, 30, 60).filter((r) => r.job.clientPhone.trim()).length;
  const owed = receivables(input.archive).length;
  const leads = input.leads.filter((l) => l.status === "new" || l.status === "contacted").length;
  const noReview = latestJobs(input.archive).filter(
    (j) => j.payStatus !== "estimate" && !j.reviewAskedAt && j.clientPhone.trim() && daysBetweenISO(j.serviceDate, today) <= 60,
  ).length;
  return { due, owed, leads, noReview };
}

