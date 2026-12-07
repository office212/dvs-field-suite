import type { GroupKey, SyncError } from "@/lib/dvs/sync";
import { localeOf, tx } from "@/lib/dvs/tx";
import type { ApptStatus, UiLang } from "@/lib/dvs/types";
import { statusLabel } from "../schedule/common";

const GROUPS: Record<GroupKey, [string, string]> = {
  pricebook: ["Price book", "מחירון"],
  business: ["Business details", "פרטי העסק"],
  templates: ["Message templates", "תבניות הודעה"],
  safety: ["Safety checklist", "רשימת בטיחות"],
  clientNotes: ["Client notes", "הערות על לקוחות"],
  history: ["Last visits", "ביקורים קודמים"],
  appointments: ["Appointments", "תורים"],
  jobs: ["Jobs", "עבודות"],
  expenses: ["Expenses", "הוצאות"],
  stock: ["Stock used", "חלקים שנוצלו"],
  leads: ["Leads", "לידים"],
};

export function groupLabel(lang: UiLang, key: GroupKey) {
  const [en, he] = GROUPS[key];
  return tx(lang, en, he);
}

const FIELDS: Record<string, [string, string]> = {
  status: ["Status", "סטטוס"],
  date: ["Date", "תאריך"],
  time: ["Time", "שעה"],
  durationMin: ["Length", "משך"],
  clientName: ["Name", "שם"],
  clientPhone: ["Phone", "טלפון"],
  clientAddress: ["Address", "כתובת"],
  termination: ["Vent exit", "יציאת תעלה"],
  note: ["Note", "הערה"],
  jobId: ["Job", "עבודה"],
  price: ["Price", "מחיר"],
  group: ["Group", "קבוצה"],
  hidden: ["Hidden", "מוסתר"],
  text: ["Text", "טקסט"],
  removed: ["Removed", "הוסר"],
  name: ["Name", "שם"],
  body: ["Text", "נוסח"],
  tags: ["Tags", "תגיות"],
  doNotContact: ["Do not contact", "לא ליצור קשר"],
  qty: ["On hand", "במלאי"],
  category: ["Category", "קטגוריה"],
  amount: ["Amount", "סכום"],
  vendor: ["Vendor", "ספק"],
  phone: ["Phone", "טלפון"],
  address: ["Address", "כתובת"],
  need: ["Need", "צורך"],
  followUpOn: ["Follow up", "מעקב"],
  value: ["Value", "שווי"],
  businessName: ["Business name", "שם העסק"],
  email: ["Email", "אימייל"],
  site: ["Website", "אתר"],
  reviewLink: ["Review link", "קישור לביקורת"],
  licenseNo: ["License", "רישיון"],
  defaultTax: ["Tax %", "מס %"],
  logo: ["Logo", "לוגו"],
  reminderMonths: ["Reminder months", "חודשים לתזכורת"],
  mileageRate: ["Mileage rate", "תעריף נסיעה"],
  dayStart: ["Day starts", "תחילת היום"],
  slotMinutes: ["Slot minutes", "דקות למשבצת"],
};

export function fieldLabel(lang: UiLang, field: string) {
  const pair = FIELDS[field];
  return pair ? tx(lang, pair[0], pair[1]) : field;
}

const STATUSES = ["booked", "confirmed", "enroute", "done", "cancelled", "noshow"];
const WORDS: Record<string, [string, string]> = {
  yes: ["yes", "כן"],
  no: ["no", "לא"],
  true: ["yes", "כן"],
  false: ["no", "לא"],
  custom: ["custom", "מותאם"],
  "built-in": ["built-in", "מקורי"],
};

/** Value text in a change line: statuses and yes/no get translated. */
export function valueLabel(lang: UiLang, field: string, value: string) {
  if (field === "status" && STATUSES.includes(value)) return statusLabel(lang, value as ApptStatus);
  const word = WORDS[value];
  return word ? tx(lang, word[0], word[1]) : value;
}

export function errorText(lang: UiLang, code: SyncError["code"] | "unknown") {
  switch (code) {
    case "too-big":
      return tx(lang, "That file is too big to be a sync pack.", "הקובץ גדול מדי בשביל חבילת סנכרון.");
    case "empty":
      return tx(lang, "That file is empty.", "הקובץ ריק.");
    case "no-gzip":
      return tx(lang, "This browser can't unpack compressed packs. Update it or open the pack on another device.", "הדפדפן הזה לא יודע לפתוח חבילות דחוסות. עדכנו אותו או פתחו במכשיר אחר.");
    case "wrong-version":
      return tx(lang, "This pack comes from a newer version of the app. Update the app and try again.", "החבילה הגיעה מגרסה חדשה יותר של האפליקציה. עדכנו ונסו שוב.");
    case "not-a-pack":
    case "unreadable":
      return tx(lang, "That file isn't a DVS sync pack.", "הקובץ הזה הוא לא חבילת סנכרון של DVS.");
    default:
      return tx(lang, "Could not open that file.", "לא ניתן לפתוח את הקובץ.");
  }
}

export function stampLabel(lang: UiLang, iso: string) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return iso;
  return new Date(t).toLocaleString(localeOf(lang), { dateStyle: "medium", timeStyle: "short" });
}

export function dayLabel(lang: UiLang, iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString(localeOf(lang), { weekday: "short", month: "short", day: "numeric" });
}

export function rangeLabel(lang: UiLang, range: { from: string; to: string }) {
  return range.from === range.to ? dayLabel(lang, range.from) : `${dayLabel(lang, range.from)} – ${dayLabel(lang, range.to)}`;
}

export function kindLabel(lang: UiLang, kind: "day-pack" | "return-pack") {
  return kind === "day-pack" ? tx(lang, "Day pack", "חבילת יום") : tx(lang, "Return pack", "חבילת חזרה");
}
