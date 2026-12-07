/**
 * Pure helpers behind the on-site visit flow (intake → airflow → work →
 * price → send). No React here, so each rule is easy to read and test.
 */
import { latestJobs } from "@/lib/dvs/book";
import { clientKey, clockMinutes, daysBetweenISO, phoneIssue, toCfm, totals, traverseAverage } from "@/lib/dvs/calc";
import { HAZARDS } from "@/lib/dvs/content";
import type { Appointment, Job, JobStep, SavedJob, Settings, StockItem } from "@/lib/dvs/types";

type Bi = { en: string; he: string };

/* ------------------------------------------------------------------ */
/* Intake                                                              */
/* ------------------------------------------------------------------ */

/**
 * Common dryer brands with the typical max equivalent vent length (ft, 4 in
 * rigid metal) printed in their install manuals. Typical, not gospel: the
 * picker says so and the tech can still type the exact number.
 */
export const DRYER_BRANDS: { id: string; name: string; maxFt: number }[] = [
  { id: "whirlpool", name: "Whirlpool", maxFt: 64 },
  { id: "maytag", name: "Maytag", maxFt: 64 },
  { id: "kenmore", name: "Kenmore", maxFt: 64 },
  { id: "amana", name: "Amana", maxFt: 64 },
  { id: "kitchenaid", name: "KitchenAid", maxFt: 64 },
  { id: "samsung", name: "Samsung", maxFt: 64 },
  { id: "lg", name: "LG", maxFt: 60 },
  { id: "ge", name: "GE", maxFt: 90 },
  { id: "frigidaire", name: "Frigidaire", maxFt: 60 },
  { id: "electrolux", name: "Electrolux", maxFt: 60 },
  { id: "speedqueen", name: "Speed Queen", maxFt: 45 },
  { id: "bosch", name: "Bosch", maxFt: 49 },
  { id: "miele", name: "Miele", maxFt: 49 },
  { id: "blomberg", name: "Blomberg", maxFt: 40 },
];

export function brandByName(name: string | undefined) {
  const needle = (name ?? "").trim().toLowerCase();
  if (!needle) return undefined;
  return DRYER_BRANDS.find((brand) => brand.name.toLowerCase() === needle || brand.id === needle);
}

export const MAX_BRAND = 30;
export const MAX_MODEL = 32;
export const MAX_GATE = 24;
export const MAX_ACCESS = 280;

/** Town for a NYC / NJ ZIP code typed into the address, when the town itself is missing. */
export function townForZip(address: string): string | null {
  const zip = /\b(\d{5})(?:-\d{4})?\b/.exec(address)?.[1];
  if (!zip) return null;
  const n = Number(zip);
  if (n >= 10301 && n <= 10314) return "Staten Island, NY";
  if (n >= 11201 && n <= 11256) return "Brooklyn, NY";
  if (n >= 10451 && n <= 10475) return "Bronx, NY";
  if ((n >= 11004 && n <= 11109) || (n >= 11351 && n <= 11697)) return "Queens, NY";
  if (n >= 10001 && n <= 10292) return "New York, NY";
  if (n >= 7001 && n <= 8999) return "NJ";
  return null;
}

/** Things worth fixing in a service address before driving there. */
export function addressIssues(address: string): ("number" | "town")[] {
  const a = address.trim();
  if (a.length < 4) return [];
  const out: ("number" | "town")[] = [];
  if (!/\d/.test(a.split(",")[0] ?? "")) out.push("number");
  const hasTown = a.includes(",") || /\b\d{5}\b/.test(a) || /\b(NY|NJ|staten|brooklyn|queens|bronx|manhattan|jersey)\b/i.test(a);
  if (!hasTown) out.push("town");
  return out;
}

/** Title-case a typed name ("john o'brien" → "John O'Brien"), leaving mixed case alone. */
export function tidyName(name: string): string {
  const trimmed = name.replace(/\s+/g, " ").trim();
  if (!trimmed || trimmed !== trimmed.toLowerCase()) return trimmed;
  return trimmed.replace(/(^|[\s'-])(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toUpperCase());
}

/** The last few distinct service addresses (archive + upcoming appointments), newest first. */
export function recentAddresses(archive: SavedJob[], appointments: Appointment[], current: string, limit = 5) {
  const seen = new Set<string>([current.trim().toLowerCase()]);
  const out: { address: string; name: string; phone: string }[] = [];
  const push = (address: string, name: string, phone: string) => {
    const key = address.trim().toLowerCase();
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push({ address: address.trim(), name, phone });
  };
  const upcoming = [...appointments].filter((a) => a.status !== "cancelled").sort((a, b) => (a.date + a.time < b.date + b.time ? 1 : -1));
  for (const appt of upcoming.slice(0, 10)) push(appt.clientAddress, appt.clientName, appt.clientPhone);
  for (const job of latestJobs(archive)) push(job.clientAddress, job.clientName, job.clientPhone);
  return out.slice(0, limit);
}

/**
 * Same phone under a different name, or the same name under a different
 * phone: likely a duplicate client record (or a typo).
 */
export function duplicateClient(job: Job, archive: SavedJob[]): { kind: "phone" | "name"; other: Job } | null {
  const digits = job.clientPhone.replace(/\D/g, "").slice(-10);
  const name = job.clientName.trim().toLowerCase();
  for (const other of latestJobs(archive)) {
    if (other.id === job.id) continue;
    const otherDigits = other.clientPhone.replace(/\D/g, "").slice(-10);
    const otherName = other.clientName.trim().toLowerCase();
    if (digits.length === 10 && otherDigits === digits && name && otherName && otherName !== name) return { kind: "phone", other };
  }
  for (const other of latestJobs(archive)) {
    if (other.id === job.id) continue;
    const otherDigits = other.clientPhone.replace(/\D/g, "").slice(-10);
    const otherName = other.clientName.trim().toLowerCase();
    if (name.length > 2 && otherName === name && digits.length === 10 && otherDigits.length === 10 && otherDigits !== digits) {
      return { kind: "name", other };
    }
  }
  return null;
}

/** Earlier visits for the same client, newest first. */
export function previousVisits(job: Job, archive: SavedJob[]) {
  const key = clientKey(job);
  if (!key) return [];
  return latestJobs(archive)
    .filter((item) => item.id !== job.id && clientKey(item) === key)
    .sort((a, b) => (a.serviceDate < b.serviceDate ? 1 : -1));
}

/* ------------------------------------------------------------------ */
/* Airflow                                                             */
/* ------------------------------------------------------------------ */

export type Hint = { tone: "warn" | "danger" | "info"; text: Bi };

/** Meter readings that are probably a typo, a wrong unit, or a misplaced probe. */
export function airHints(job: Job): Hint[] {
  const out: Hint[] = [];
  const before = toCfm(job.airBefore, job.unit);
  const after = toCfm(job.airAfter, job.unit);
  if (job.airBefore > 0 && job.airAfter > 0 && job.airAfter === job.airBefore) {
    out.push({ tone: "info", text: { en: "Before and after are identical. Did the second reading get saved?", he: "לפני ואחרי זהים. האם הקריאה השנייה נשמרה?" } });
  } else if (job.airBefore > 0 && job.airAfter > 0 && after < before) {
    out.push({
      tone: "warn",
      text: { en: "After is lower than before. Re-check the probe position, or a clog may have moved down the line.", he: "אחרי נמוך מלפני. בדוק את מיקום המד, או שסתימה זזה בקו." },
    });
  }
  if (after > 350 || before > 350) {
    out.push({ tone: "warn", text: { en: "Over 350 CFM is unusual for a 4 in dryer duct. Is the right unit selected?", he: "מעל 350 CFM חריג לתעלה 4 אינץ'. האם נבחרה היחידה הנכונה?" } });
  }
  if (job.unit === "CFM" && job.airAfter > 0 && job.airAfter < 35) {
    out.push({ tone: "warn", text: { en: `${job.airAfter} CFM is very low. If the meter shows MPH, switch the unit above.`, he: `${job.airAfter} CFM נמוך מאוד. אם המד מראה MPH, החלף יחידה למעלה.` } });
  }
  if (job.unit === "MPH" && Math.max(job.airAfter, job.airBefore) > 60) {
    out.push({ tone: "warn", text: { en: "Over 60 MPH is rare. Is the meter set to FPM or km/h?", he: "מעל 60 MPH נדיר. האם המד מכוון ל-FPM או קמ״ש?" } });
  }
  if (job.unit === "FPM" && job.airAfter > 0 && job.airAfter < 150) {
    out.push({ tone: "warn", text: { en: "Under 150 FPM looks like an MPH reading. Check the meter's unit.", he: "מתחת ל-150 FPM נראה כמו קריאת MPH. בדוק את יחידת המד." } });
  }
  const points = [job.airAfter, ...job.traverse].filter((n) => n > 0);
  if (points.length > 2) {
    const avg = traverseAverage(job);
    const spread = Math.max(...points) - Math.min(...points);
    if (avg > 0 && spread / avg > 0.35) {
      out.push({ tone: "info", text: { en: "The extra points vary by more than a third. Hold the probe centered and level.", he: "הנקודות הנוספות שונות ביותר משליש. החזק את המד במרכז ובישור." } });
    }
  }
  return out;
}

/** Static pressure (in. w.c.) verdict: most manufacturers cap exhaust at 0.6–0.8. */
export function pressureTone(inWc: number): "ok" | "warn" | "danger" | null {
  if (!(inWc > 0)) return null;
  if (inWc > 1) return "danger";
  if (inWc > 0.6) return "warn";
  return "ok";
}

/** Exhaust temperature verdict (°F at the termination, dryer on high heat). */
export function exhaustTone(tempF: number): "ok" | "warn" | "danger" | null {
  if (!(tempF > 0)) return null;
  if (tempF >= 175) return "danger";
  if (tempF >= 155) return "warn";
  return "ok";
}

/** After-cleaning CFM for this client across visits, oldest first, ending with this visit. */
export function readingHistory(job: Job, archive: SavedJob[]) {
  const past = previousVisits(job, archive)
    .filter((item) => item.airAfter > 0)
    .slice(0, 7)
    .reverse()
    .map((item) => ({ date: item.serviceDate, cfm: Math.round(toCfm(item.airAfter, item.unit)), current: false }));
  if (job.airAfter > 0) past.push({ date: job.serviceDate, cfm: Math.round(toCfm(job.airAfter, job.unit)), current: true });
  return past;
}

/* ------------------------------------------------------------------ */
/* Work                                                                */
/* ------------------------------------------------------------------ */

/** What photo proves each hazard on the report. */
export const HAZARD_PHOTO: Record<string, Bi> = {
  h1: { en: "Lint build-up inside the duct", he: "הצטברות מוך בתוך התעלה" },
  h2: { en: "The crushed or kinked hose", he: "הצינור המעוך או המקופל" },
  h3: { en: "The foil or vinyl hose behind the dryer", he: "הצינור הגמיש מאחורי המייבש" },
  h4: { en: "The stuck damper, outside", he: "המדף התקוע, מבחוץ" },
  h5: { en: "The screen with lint trapped", he: "הרשת עם המוך" },
  h6: { en: "The gap around the wall opening", he: "הרווח סביב פתח הקיר" },
  h7: { en: "Moisture or rust in the duct", he: "לחות או חלודה בתעלה" },
  h8: { en: "The nest before removal", he: "הקן לפני ההוצאה" },
  h9: { en: "Where the duct came apart", he: "המקום שבו התעלה התנתקה" },
};

/** Caption written onto a photo taken for a hazard; also how the prompt knows it is done. */
export function hazardCaption(id: string, lang: "en" | "he") {
  const hazard = HAZARDS.find((item) => item.id === id);
  return hazard ? hazard.name[lang] : id;
}

export function hazardHasPhoto(job: Job, id: string) {
  const hazard = HAZARDS.find((item) => item.id === id);
  if (!hazard) return true;
  const names = [hazard.name.en, hazard.name.he, hazard.name.es];
  return Object.values(job.photoNotes ?? {}).some((caption) => names.includes(caption));
}

/** Overall visit progress for the work step meter: safety, work, photos, signature. */
export function workProgress(job: Job, settings: Settings) {
  const safety = settings.safetyItems.length;
  const parts = [
    { key: "safety", done: safety === 0 ? 1 : job.checklist.filter((id) => settings.safetyItems.some((s) => s.id === id)).length / safety },
    { key: "work", done: job.actions.length > 0 ? 1 : 0 },
    { key: "before", done: job.photoBefore.length > 0 ? 1 : 0 },
    { key: "after", done: job.photoAfter.length > 0 ? 1 : 0 },
    { key: "hazardPhotos", done: job.hazards.length === 0 ? 1 : job.hazards.filter((id) => hazardHasPhoto(job, id)).length / job.hazards.length },
    { key: "signature", done: job.signature ? 1 : 0 },
  ];
  const pct = Math.round((parts.reduce((sum, part) => sum + part.done, 0) / parts.length) * 100);
  return { pct, parts };
}

/* ------------------------------------------------------------------ */
/* Price                                                               */
/* ------------------------------------------------------------------ */

/** The client's previous priced visit, and whether it was about a year ago. */
export function lastPricedVisit(job: Job, archive: SavedJob[]) {
  const prev = previousVisits(job, archive).find((item) => item.catalogOn.length + item.customItems.length > 0);
  if (!prev) return null;
  const days = Math.abs(daysBetweenISO(prev.serviceDate, job.serviceDate));
  return { job: prev, total: totals(prev).total, days, aboutAYear: days >= 300 && days <= 430 };
}

/** Same job, last time: what the price was for this tier across all clients in the past ~13 months. */
export function tierHistory(job: Job, archive: SavedJob[]) {
  const tier = job.catalogOn[0];
  if (!tier) return null;
  const rows = latestJobs(archive).filter((item) => {
    if (item.id === job.id || !item.catalogOn.includes(tier)) return false;
    const days = daysBetweenISO(item.serviceDate, job.serviceDate);
    return days >= 0 && days <= 400;
  });
  if (rows.length < 2) return null;
  const list = rows.map((item) => totals(item).total).sort((a, b) => a - b);
  return { count: list.length, median: list[Math.floor(list.length / 2)] ?? 0, low: list[0] ?? 0, high: list[list.length - 1] ?? 0 };
}

/** Owner's margin: what the job earns after parts and labor (taxes and tips aside). */
export function jobMargin(job: Job, stock: StockItem[], settings: Settings) {
  const sum = totals(job);
  const revenue = Math.max(0, sum.subtotal - sum.discount);
  const usedParts = (job.partsUsed ?? []).reduce((acc, part) => acc + part.qty * part.unitCost, 0);
  const linked = stock.filter((item) => item.catalogId && job.catalogOn.includes(item.catalogId)).reduce((acc, item) => acc + item.unitCost, 0);
  const parts = Math.round((usedParts + linked) * 100) / 100;
  const minutes = clockMinutes(job.clock) || Object.values(job.taskMinutes ?? {}).reduce((a, b) => a + (Number(b) || 0), 0);
  const rate = settings.laborCostHr ?? 35;
  const labor = Math.round((minutes / 60) * rate * 100) / 100;
  const profit = Math.round((revenue - parts - labor) * 100) / 100;
  return { revenue, parts, labor, minutes, rate, profit, pct: revenue > 0 ? Math.round((profit / revenue) * 100) : 0 };
}

/** One-tap discounts techs actually give, with their reason (it shows on the price breakdown). */
export const DISCOUNT_PRESETS: { id: string; mode: "usd" | "pct"; amount: number; label: Bi }[] = [
  { id: "senior", mode: "pct", amount: 10, label: { en: "Senior 10%", he: "גיל הזהב 10%" } },
  { id: "military", mode: "pct", amount: 10, label: { en: "Military 10%", he: "צבא 10%" } },
  { id: "repeat", mode: "usd", amount: 20, label: { en: "Repeat $20", he: "לקוח חוזר $20" } },
  { id: "neighbor", mode: "usd", amount: 15, label: { en: "Neighbor $15", he: "שכן $15" } },
  { id: "bundle", mode: "pct", amount: 15, label: { en: "2+ units 15%", he: "2+ יחידות 15%" } },
];

/* ------------------------------------------------------------------ */
/* Send                                                                */
/* ------------------------------------------------------------------ */

export type PreSendItem = { id: string; ok: boolean; step: JobStep; label: Bi; optional?: boolean };

/** Everything worth a glance before the report goes out, each with the step that fixes it. */
export function preSendChecklist(job: Job, settings: Settings): PreSendItem[] {
  const estimate = job.docKind === "estimate";
  const lines = job.catalogOn.length + job.customItems.length;
  return [
    { id: "name", ok: job.clientName.trim().length > 1, step: "intake", label: { en: "Client name", he: "שם הלקוח" } },
    { id: "phone", ok: job.clientPhone.trim() !== "" && phoneIssue(job.clientPhone) === null, step: "intake", label: { en: "A valid phone number", he: "מספר טלפון תקין" } },
    { id: "address", ok: job.clientAddress.trim().length > 3, step: "intake", label: { en: "Service address", he: "כתובת שירות" } },
    { id: "air", ok: estimate || (job.airAfter > 0 && !job.readingsAreSample), step: "air", label: { en: "Real airflow readings", he: "קריאות זרימה אמיתיות" } },
    { id: "work", ok: estimate || job.actions.length > 0, step: "work", label: { en: "Work performed ticked", he: "העבודה שבוצעה מסומנת" } },
    { id: "photos", ok: job.photoBefore.length > 0 && job.photoAfter.length > 0, step: "work", label: { en: "Before and after photos", he: "תמונות לפני ואחרי" } },
    {
      id: "hazardPhotos",
      ok: job.hazards.every((id) => hazardHasPhoto(job, id)),
      step: "work",
      label: { en: "A photo for every hazard", he: "תמונה לכל מפגע" },
      optional: true,
    },
    { id: "price", ok: lines > 0, step: "quote", label: { en: "At least one price line", he: "לפחות שורת מחיר אחת" } },
    { id: "signature", ok: estimate || Boolean(job.signature), step: "work", label: { en: "Customer signature", he: "חתימת הלקוח" } },
    {
      id: "safety",
      ok: settings.safetyItems.length === 0 || settings.safetyItems.every((item) => job.checklist.includes(item.id)),
      step: "work",
      label: { en: "Safety checklist complete", he: "רשימת הבטיחות הושלמה" },
      optional: true,
    },
    { id: "review", ok: Boolean(settings.reviewLink.trim()), step: "send", label: { en: "Review link set in Setup", he: "קישור ביקורת מוגדר בהגדרות" }, optional: true },
  ];
}

/** Report text without WhatsApp bold markers, for email, notes and other apps. */
export function plainText(text: string) {
  return text
    .split("\n")
    .map((line) => line.replace(/^\*(.*)\*$/, "$1").replace(/\*([^*\n]+)\*/g, "$1"))
    .join("\n");
}

/** SMS segments a message would take (GSM-7 160/153, or UCS-2 70/67 for Hebrew and emoji). */
export function smsSegments(text: string) {
  // eslint-disable-next-line no-control-regex
  const unicode = /[^\u0000-\u007F£¥èéùìòÇØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ¤¡ÄÖÑÜ§¿äöñüà€]/.test(text);
  const single = unicode ? 70 : 160;
  const multi = unicode ? 67 : 153;
  const n = [...text].length;
  return { chars: n, segments: n <= single ? 1 : Math.ceil(n / multi), unicode };
}

/** A one-event calendar file reminding the tech to send the review ask. */
export function reviewReminderIcs(job: Job, when: Date, title: string, body: string) {
  const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const end = new Date(when.getTime() + 15 * 60000);
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/[,;]/g, (m) => `\\${m}`);
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//DVS Field Suite//Review reminder//EN",
    "BEGIN:VEVENT",
    `UID:review-${job.id}-${when.getTime()}@dvs`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(when)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${esc(title)}`,
    `DESCRIPTION:${esc(body)}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${esc(title)}`,
    "TRIGGER:PT0M",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}

/** Jobs whose "send the review ask later" reminder has come due and no ask went out yet. */
export function reviewsDue(archive: SavedJob[], now = Date.now()) {
  return latestJobs(archive).filter((job) => job.reviewRemindAt && !job.reviewAskedAt && Date.parse(job.reviewRemindAt) <= now);
}
