import { latestJobs } from "./book";
import { addMonthsISO, clientKey, daysBetweenISO, flowBand, formatISODate, todayISO, totals, uid } from "./calc";
import { buildClients, type Client } from "./crm";
import { hasRealReadings } from "./analytics";
import { jobMetrics } from "./report";
import { smsUrl, whatsappUrl } from "./share";
import { baseVars } from "./templates";
import type {
  Campaign,
  CampaignChannel,
  CampaignRecipient,
  ClientNote,
  Job,
  Lead,
  ReportLang,
  SavedJob,
  ServicePlan,
  Settings,
  UiLang,
} from "./types";

/**
 * Marketing campaigns without a server. An audience is computed from the job
 * archive, plans and leads; the message is a template with per-recipient
 * variables; sending is a guided queue that opens WhatsApp / SMS / email one
 * recipient at a time. Results (jobs booked, revenue) are attributed on the
 * fly from jobs saved after each recipient was messaged.
 */

/* ------------------------------------------------------------------ */
/* People                                                              */
/* ------------------------------------------------------------------ */

/** One reachable person, whatever they came from (client, plan, lead). */
export type Person = {
  /** clientKey-style key: "p:digits" when there is a phone. */
  key: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  /** Last real service date, "" for leads / plan-only people. */
  lastVisit: string;
  tags: string[];
  source: "client" | "plan" | "lead";
  client: Client | null;
};

export type AudienceInput = {
  archive: SavedJob[];
  clientNotes: ClientNote[];
  plans: ServicePlan[];
  leads: Lead[];
  settings: Settings;
  today?: string;
};

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const last10 = (s: string) => s.replace(/\D/g, "").slice(-10);

/** Jobs and leads have no email field; pick one out of notes when the tech typed it there. */
export function emailIn(...texts: string[]) {
  for (const text of texts) {
    const match = text?.match(EMAIL_RE);
    if (match) return match[0];
  }
  return "";
}

export function keyOf(phone: string, address = "", name = "") {
  return clientKey({ clientPhone: phone, clientAddress: address, clientName: name });
}

export function firstName(name: string) {
  return name.trim().split(/\s+/)[0] ?? "";
}

/** Keys (and phone digits) the tech marked as do-not-contact. */
export function optOutSet(notes: ClientNote[]) {
  const set = new Set<string>();
  for (const note of notes) {
    if (!note.doNotContact) continue;
    set.add(note.key);
    if (note.key.startsWith("p:")) set.add(note.key.slice(2));
  }
  return set;
}

export function isOptedOut(person: { key: string; phone: string }, optOuts: Set<string>) {
  if (optOuts.has(person.key)) return true;
  const digits = last10(person.phone);
  return digits.length >= 7 && optOuts.has(digits);
}

export function channelReady(person: { phone: string; email: string }, channel: CampaignChannel) {
  return channel === "email" ? EMAIL_RE.test(person.email) : last10(person.phone).length >= 10;
}

/* ------------------------------------------------------------------ */
/* Segments                                                            */
/* ------------------------------------------------------------------ */

export type SegmentId =
  | "due"
  | "lapsed"
  | "plan"
  | "noplan"
  | "landlord"
  | "restricted"
  | "noreview"
  | "coldleads"
  | "everyone";

export const SEGMENT_IDS: SegmentId[] = ["due", "lapsed", "plan", "noplan", "landlord", "restricted", "noreview", "coldleads", "everyone"];

type SegmentCopy = { en: string; he: string; den: string; dhe: string; preset: PresetId };

const SEGMENT_COPY: Record<SegmentId, SegmentCopy> = {
  due: {
    en: "Due for cleaning",
    he: "הגיע זמן לניקוי",
    den: "Last service is older than your reminder interval.",
    dhe: "השירות האחרון ישן יותר ממרווח התזכורת שלך.",
    preset: "due",
  },
  lapsed: {
    en: "Lapsed 18+ months",
    he: "לא חזרו 18+ חודשים",
    den: "Haven't booked in a year and a half. Worth a win-back offer.",
    dhe: "לא הזמינו שנה וחצי. שווה הצעת חזרה.",
    preset: "winback",
  },
  plan: {
    en: "Plan members",
    he: "מנויי תוכנית",
    den: "Active maintenance plans. Good for referral asks.",
    dhe: "תוכניות תחזוקה פעילות. מתאים לבקשת המלצה.",
    preset: "referral",
  },
  noplan: {
    en: "Not on a plan",
    he: "בלי תוכנית",
    den: "Past clients without a plan: the best upsell targets.",
    dhe: "לקוחות עבר בלי תוכנית: היעד הכי טוב להצעת מנוי.",
    preset: "upsell",
  },
  landlord: {
    en: "Landlords / multi-unit",
    he: "בעלי נכסים / רב-דירתי",
    den: "Landlord plans, landlord tags, or several addresses.",
    dhe: "תוכניות בעלי נכס, תגית בעל נכס, או כמה כתובות.",
    preset: "upsell",
  },
  restricted: {
    en: "Restricted airflow last time",
    he: "זרימה חלשה בפעם הקודמת",
    den: "Low reading after cleaning or hazards on the last visit.",
    dhe: "מדידה נמוכה אחרי הניקוי או מפגעים בביקור האחרון.",
    preset: "fall",
  },
  noreview: {
    en: "Never asked for a review",
    he: "לא התבקשו לביקורת",
    den: "Paying clients you never sent a review request to.",
    dhe: "לקוחות משלמים שלא שלחת להם בקשת ביקורת.",
    preset: "review",
  },
  coldleads: {
    en: "Leads that went cold",
    he: "לידים שהתקררו",
    den: "Lost, or contacted 2+ weeks ago, and never booked.",
    dhe: "אבודים, או שדיברת איתם לפני שבועיים ויותר, ולא הזמינו.",
    preset: "coldlead",
  },
  everyone: {
    en: "Everyone",
    he: "כולם",
    den: "Every client and plan member you can reach.",
    dhe: "כל לקוח ומנוי שאפשר להגיע אליו.",
    preset: "fall",
  },
};

export type Segment = {
  id: string;
  label: string;
  description: string;
  /** Reachable, opted-in people (before the channel filter). */
  people: Person[];
  count: number;
  /** Suggested message preset. */
  preset: PresetId;
};

const LANDLORD_RE = /landlord|multi|building|property|management|super|בעל נכס|בניין|landlady|coop|co-op|condo/i;

export type Audience = {
  people: Person[];
  segments: Segment[];
  tags: string[];
  optOuts: Set<string>;
  /** Everyone found, opted-out included (for the opt-out sheet). */
  all: Person[];
};

/** Everything the Marketing screen needs, computed in one pass. */
export function buildAudience(input: AudienceInput, lang: UiLang): Audience {
  const today = input.today ?? todayISO();
  const jobs = latestJobs(input.archive);
  const months = input.settings.reminderMonths > 0 ? input.settings.reminderMonths : 12;
  const clients = buildClients(jobs, input.clientNotes, months, today);
  const optOuts = optOutSet(input.clientNotes);
  const noteByKey = new Map(input.clientNotes.map((n) => [n.key, n]));

  const byDigits = new Map<string, Person>();
  const people: Person[] = [];
  const add = (person: Person) => {
    const digits = last10(person.phone);
    if (digits.length >= 7) {
      const known = byDigits.get(digits);
      if (known) {
        if (!known.email && person.email) known.email = person.email;
        return known;
      }
      byDigits.set(digits, person);
    } else if (people.some((p) => p.key === person.key)) {
      return people.find((p) => p.key === person.key)!;
    }
    people.push(person);
    return person;
  };

  for (const client of clients) {
    const services = client.jobs.filter((j) => j.payStatus !== "estimate");
    const lastService = services[services.length - 1];
    add({
      key: client.key,
      name: client.name,
      phone: client.phones[0] ?? "",
      email: emailIn(client.note, ...client.jobs.map((j) => j.notes)),
      address: client.addresses[0] ?? "",
      lastVisit: lastService?.serviceDate ?? "",
      tags: client.tags,
      source: "client",
      client,
    });
  }

  const activePlans = input.plans.filter((p) => p.status === "active");
  const planDigits = new Set(activePlans.map((p) => last10(p.clientPhone)).filter((d) => d.length >= 7));
  const planPeople: Person[] = [];
  const landlordPlanPeople = new Set<Person>();
  for (const plan of activePlans) {
    const key = keyOf(plan.clientPhone, plan.clientAddress, plan.clientName);
    if (!key) continue;
    const person = add({
      key,
      name: plan.clientName,
      phone: plan.clientPhone,
      email: emailIn(plan.note, noteByKey.get(key)?.note ?? ""),
      address: plan.clientAddress,
      lastVisit: "",
      tags: [],
      source: "plan",
      client: null,
    });
    if (!planPeople.includes(person)) planPeople.push(person);
    if (plan.tier === "landlord") landlordPlanPeople.add(person);
  }

  const knownDigits = new Set(byDigits.keys());
  const coldLeads: Person[] = [];
  for (const lead of input.leads) {
    if (lead.jobId) continue;
    const digits = last10(lead.phone);
    if (digits.length >= 7 && knownDigits.has(digits)) continue;
    const age = daysBetweenISO(lead.createdAt.slice(0, 10), today);
    const cold = lead.status === "lost" || ((lead.status === "contacted" || lead.status === "quoted") && age >= 14);
    if (!cold) continue;
    const key = keyOf(lead.phone, lead.address, lead.name);
    if (!key) continue;
    const person: Person = {
      key,
      name: lead.name,
      phone: lead.phone,
      email: emailIn(lead.note),
      address: lead.address,
      lastVisit: "",
      tags: [],
      source: "lead",
      client: null,
    };
    if (digits.length >= 7) byDigits.set(digits, person);
    coldLeads.push(person);
  }

  const reachable = (list: Person[]) => list.filter((p) => !isOptedOut(p, optOuts));
  const clientPeople = people.filter((p) => p.source === "client");
  const onPlan = (p: Person) => planDigits.has(last10(p.phone));

  const lists: Record<SegmentId, Person[]> = {
    due: clientPeople.filter((p) => p.lastVisit && addMonthsISO(p.lastVisit, months) <= today),
    lapsed: clientPeople.filter((p) => p.lastVisit && addMonthsISO(p.lastVisit, 18) <= today),
    plan: planPeople,
    noplan: clientPeople.filter((p) => p.lastVisit && !onPlan(p)),
    landlord: people.filter(
      (p) =>
        landlordPlanPeople.has(p) ||
        p.tags.some((t) => LANDLORD_RE.test(t)) ||
        (p.client ? p.client.addresses.length >= 2 : false),
    ),
    restricted: clientPeople.filter((p) => {
      const services = p.client?.jobs.filter((j) => j.payStatus !== "estimate") ?? [];
      const last = services[services.length - 1];
      return last ? wasRestricted(last) : false;
    }),
    noreview: clientPeople.filter((p) => {
      const services = p.client?.jobs.filter((j) => j.payStatus !== "estimate") ?? [];
      return services.length > 0 && services.some((j) => j.payStatus === "paid") && services.every((j) => !j.reviewAskedAt);
    }),
    coldleads: coldLeads,
    everyone: people,
  };

  const segments: Segment[] = SEGMENT_IDS.map((id) => {
    const copy = SEGMENT_COPY[id];
    const list = reachable(lists[id]);
    return {
      id,
      label: lang === "he" ? copy.he : copy.en,
      description: lang === "he" ? copy.dhe : copy.den,
      people: list,
      count: list.length,
      preset: copy.preset,
    };
  });

  const tagCount = new Map<string, number>();
  for (const p of people) for (const t of p.tags) tagCount.set(t, (tagCount.get(t) ?? 0) + 1);
  const tags = [...tagCount.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([t]) => t);

  const all = [...people, ...coldLeads];
  return { people: reachable(people), segments, tags, optOuts, all };
}

/** Low airflow after the cleaning, an unresolved restriction, or hazards noted. */
export function wasRestricted(job: Job) {
  if (job.hazards.length > 0) return true;
  if (!hasRealReadings(job)) return false;
  const m = jobMetrics(job);
  const band = flowBand(m.afterCfm);
  return band === "poor" || band === "critical" || m.safety === "restricted";
}

export const TAG_PREFIX = "tag:";

/** A segment by id, including "tag:<name>" custom filters. */
export function segmentById(audience: Audience, id: string, lang: UiLang): Segment | null {
  if (id.startsWith(TAG_PREFIX)) {
    const tag = id.slice(TAG_PREFIX.length).toLowerCase();
    const list = audience.people.filter((p) => p.tags.some((t) => t.toLowerCase() === tag));
    return {
      id,
      label: lang === "he" ? `תגית: ${id.slice(TAG_PREFIX.length)}` : `Tag: ${id.slice(TAG_PREFIX.length)}`,
      description: lang === "he" ? "לקוחות עם התגית הזו." : "Clients with this tag.",
      people: list,
      count: list.length,
      preset: "fall",
    };
  }
  return audience.segments.find((s) => s.id === id) ?? null;
}

export function segmentLabel(id: string, lang: UiLang) {
  if (id.startsWith(TAG_PREFIX)) return (lang === "he" ? "תגית: " : "Tag: ") + id.slice(TAG_PREFIX.length);
  const copy = SEGMENT_COPY[id as SegmentId];
  return copy ? (lang === "he" ? copy.he : copy.en) : id;
}

/** People of a segment that the chosen channel can actually reach. */
export function forChannel(people: Person[], channel: CampaignChannel) {
  const seen = new Set<string>();
  const out: Person[] = [];
  for (const p of people) {
    if (!channelReady(p, channel)) continue;
    const id = channel === "email" ? p.email.toLowerCase() : last10(p.phone);
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(p);
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Message presets and variables                                       */
/* ------------------------------------------------------------------ */

export type PresetId = "fall" | "spring" | "due" | "upsell" | "review" | "winback" | "referral" | "coldlead";

export type Preset = {
  id: PresetId;
  label: { en: string; he: string };
  /** Email subject per language. */
  subject: Record<ReportLang, string>;
  body: Record<ReportLang, string>;
};

export const MESSAGE_VARS = ["firstName", "business", "phone", "lastVisit", "monthsSince", "reviewLink", "site"] as const;

export const PRESETS: Preset[] = [
  {
    id: "fall",
    label: { en: "Heating season fire safety", he: "בטיחות אש בעונת החימום" },
    subject: {
      en: "Before the heating season: is your dryer vent clear?",
      es: "Antes del invierno: ¿su ducto de secadora está limpio?",
      he: "לפני החורף: האם צינור המייבש שלך נקי?",
    },
    body: {
      en: "Hi {firstName}, it's {business}. Dryer fires peak in the colder months, when the dryer runs the most. Your last cleaning was {lastVisit}. Want us to check the vent before winter? Reply here or call {phone}.",
      es: "Hola {firstName}, le escribe {business}. Los incendios de secadoras aumentan en los meses fríos, cuando más se usa la secadora. Su última limpieza fue {lastVisit}. ¿Revisamos el ducto antes del invierno? Responda aquí o llame al {phone}.",
      he: "היי {firstName}, כאן {business}. שריפות מייבשים שכיחות יותר בחורף, כשהמייבש עובד הכי הרבה. הניקוי האחרון שלך היה {lastVisit}. רוצה שנבדוק את הצינור לפני החורף? אפשר לענות כאן או להתקשר ל-{phone}.",
    },
  },
  {
    id: "spring",
    label: { en: "Spring cleaning", he: "ניקוי אביב" },
    subject: {
      en: "Spring cleaning: add the dryer vent to the list",
      es: "Limpieza de primavera: incluya el ducto de la secadora",
      he: "ניקוי אביב: גם צינור המייבש",
    },
    body: {
      en: "Hi {firstName}, spring cleaning time. A clear dryer vent dries loads faster and cuts the electric bill. It's been {monthsSince} months since we were out. Want a spot this month? {business}, {phone}",
      es: "Hola {firstName}, es tiempo de limpieza de primavera. Un ducto limpio seca más rápido y baja la cuenta de luz. Han pasado {monthsSince} meses desde nuestra última visita. ¿Le reservamos un turno este mes? {business}, {phone}",
      he: "היי {firstName}, הגיע ניקוי האביב. צינור מייבש נקי מייבש מהר יותר וחוסך בחשמל. עברו {monthsSince} חודשים מאז שהיינו אצלך. לקבוע תור החודש? {business}, {phone}",
    },
  },
  {
    id: "due",
    label: { en: "Yearly reminder", he: "תזכורת שנתית" },
    subject: {
      en: "Your dryer vent cleaning is due",
      es: "Le toca la limpieza del ducto de secadora",
      he: "הגיע הזמן לניקוי צינור המייבש",
    },
    body: {
      en: "Hi {firstName}, {business} here. Your dryer vent was last cleaned {lastVisit}, so it's due again. Want me to put you on the schedule? Just reply with a day that works.",
      es: "Hola {firstName}, le habla {business}. Su ducto se limpió por última vez {lastVisit}, así que ya le toca. ¿Lo agendamos? Responda con el día que le convenga.",
      he: "היי {firstName}, כאן {business}. הצינור שלך נוקה לאחרונה {lastVisit}, אז הגיע הזמן שוב. לקבוע לך תור? פשוט תענה עם יום שנוח לך.",
    },
  },
  {
    id: "upsell",
    label: { en: "Maintenance plan offer", he: "הצעת תוכנית תחזוקה" },
    subject: {
      en: "Never think about your dryer vent again",
      es: "Olvídese del ducto de la secadora",
      he: "לא לחשוב יותר על צינור המייבש",
    },
    body: {
      en: "Hi {firstName}, {business} here. We now offer a yearly maintenance plan: we book your cleaning for you, check airflow and CO, and plan members get priority scheduling. Want the details? Reply YES.",
      es: "Hola {firstName}, le habla {business}. Ahora ofrecemos un plan anual: nosotros agendamos su limpieza, medimos el flujo de aire y el CO, y los miembros tienen prioridad. ¿Le mando los detalles? Responda SÍ.",
      he: "היי {firstName}, כאן {business}. יש לנו עכשיו תוכנית תחזוקה שנתית: אנחנו קובעים לך את הניקוי, בודקים זרימת אוויר ו-CO, ומנויים מקבלים עדיפות בתורים. לשלוח פרטים? תענה כן.",
    },
  },
  {
    id: "review",
    label: { en: "Review ask", he: "בקשת ביקורת" },
    subject: {
      en: "A quick favor?",
      es: "¿Un pequeño favor?",
      he: "טובה קטנה?",
    },
    body: {
      en: "Hi {firstName}, thanks again for choosing {business}. If you were happy with the cleaning, a short Google review helps a small local business a lot: {reviewLink}",
      es: "Hola {firstName}, gracias otra vez por elegir {business}. Si quedó contento con la limpieza, una breve reseña en Google ayuda mucho a un negocio local: {reviewLink}",
      he: "היי {firstName}, תודה שוב שבחרת ב-{business}. אם היית מרוצה מהניקוי, ביקורת קצרה בגוגל עוזרת מאוד לעסק קטן ומקומי: {reviewLink}",
    },
  },
  {
    id: "winback",
    label: { en: "Win-back with $20 off", he: "החזרת לקוח עם 20$ הנחה" },
    subject: {
      en: "$20 off your next dryer vent cleaning",
      es: "$20 de descuento en su próxima limpieza",
      he: "20$ הנחה על הניקוי הבא",
    },
    body: {
      en: "Hi {firstName}, it's been {monthsSince} months since we cleaned your dryer vent. Lint builds up fast. Book this month and take $20 off. Reply here or call {phone}. {business}",
      es: "Hola {firstName}, han pasado {monthsSince} meses desde que limpiamos su ducto. La pelusa se acumula rápido. Reserve este mes y tiene $20 de descuento. Responda aquí o llame al {phone}. {business}",
      he: "היי {firstName}, עברו {monthsSince} חודשים מאז שניקינו את צינור המייבש שלך. המוך מצטבר מהר. מי שקובע החודש מקבל 20$ הנחה. אפשר לענות כאן או להתקשר ל-{phone}. {business}",
    },
  },
  {
    id: "referral",
    label: { en: "Referral ask", he: "בקשת הפניה" },
    subject: {
      en: "Know someone with a slow dryer?",
      es: "¿Conoce a alguien con una secadora lenta?",
      he: "מכיר מישהו עם מייבש איטי?",
    },
    body: {
      en: "Hi {firstName}, thanks for being a {business} client. Know a neighbor or friend whose dryer takes forever? Send them our way and you both get $15 off the next cleaning. {site}",
      es: "Hola {firstName}, gracias por ser cliente de {business}. ¿Conoce a un vecino o amigo cuya secadora tarda demasiado? Recomiéndenos y los dos reciben $15 de descuento en la próxima limpieza. {site}",
      he: "היי {firstName}, תודה שאתה לקוח של {business}. מכיר שכן או חבר שהמייבש שלו לוקח נצח? תפנה אותו אלינו ושניכם תקבלו 15$ הנחה על הניקוי הבא. {site}",
    },
  },
  {
    id: "coldlead",
    label: { en: "Cold lead follow-up", he: "מעקב ליד קר" },
    subject: {
      en: "Still need your dryer vent cleaned?",
      es: "¿Todavía necesita limpiar el ducto?",
      he: "עדיין צריך ניקוי לצינור המייבש?",
    },
    body: {
      en: "Hi {firstName}, {business} here. We spoke a while back about your dryer vent. Still need it done? We have openings this week. Reply here or call {phone}.",
      es: "Hola {firstName}, le habla {business}. Hablamos hace un tiempo sobre su ducto de secadora. ¿Todavía lo necesita? Tenemos espacios esta semana. Responda aquí o llame al {phone}.",
      he: "היי {firstName}, כאן {business}. דיברנו לפני זמן מה על צינור המייבש שלך. עדיין רלוונטי? יש לנו מקומות השבוע. אפשר לענות כאן או להתקשר ל-{phone}.",
    },
  },
];

export function presetById(id: string | undefined) {
  return PRESETS.find((p) => p.id === id) ?? null;
}

/** The preset that fits the time of year: heating season Sep-Feb, spring Mar-Jun, plan offer in summer. */
export function seasonalPreset(today = todayISO()): PresetId {
  const month = Number(today.slice(5, 7));
  if (month >= 9 || month <= 2) return "fall";
  if (month <= 6) return "spring";
  return "upsell";
}

function monthsBetween(from: string, to: string) {
  return Math.max(0, Math.floor(daysBetweenISO(from, to) / 30.44));
}

const LOCALE: Record<ReportLang, string> = { en: "en-US", es: "es-US", he: "he-IL" };
/** Stand-in when there is no visit on record (plan-only people, leads). */
const SOMETIME: Record<ReportLang, string> = { en: "a while ago", es: "hace un tiempo", he: "לפני די הרבה זמן" };

/** Per-recipient values; business-wide ones come from Settings. */
export function personVars(person: Pick<Person, "name" | "lastVisit">, settings: Settings, lang: ReportLang, today = todayISO()): Record<string, string> {
  const base = baseVars(settings);
  const site = settings.site.trim();
  return {
    ...base,
    name: firstName(person.name),
    firstName: firstName(person.name),
    business: base.biz,
    reviewLink: settings.reviewLink.trim(),
    site: site || settings.reviewLink.trim(),
    lastVisit: person.lastVisit ? formatISODate(person.lastVisit, LOCALE[lang]) : SOMETIME[lang],
    monthsSince: person.lastVisit ? String(monthsBetween(person.lastVisit, today)) : "",
  };
}

/** Values that may be blank for some recipients without the message looking broken. */
const SOFT_VARS = new Set(["firstName", "name", "monthsSince"]);

/**
 * Fill {placeholders}. A blank first name or visit date is dropped and the
 * sentence tidied; a blank business setting (review link, site, phone) stays
 * visible so the tech notices before sending. Same rule as fillTemplate.
 */
export function fillMessage(body: string, vars: Record<string, string>) {
  const out = body.replace(/\{(\w+)\}/g, (whole, key: string) => {
    if (!(key in vars)) return whole;
    if (vars[key] !== "") return vars[key];
    return SOFT_VARS.has(key) ? "" : whole;
  });
  return out
    .replace(/ +([,.!?])/g, "$1")
    .replace(/ {2,}/g, " ")
    .trim();
}

/** Placeholders still showing after filling (missing settings, typos). */
export function unfilled(text: string) {
  return [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))];
}

/** SMS length: GSM-7 gets 160 / 153 per part, anything else (Hebrew, emoji) 70 / 67. */
export function smsInfo(text: string) {
  const gsm = /^[\n\r A-Za-z0-9@£$¥èéùìòÇØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ!"#¤%&'()*+,\-./:;<=>?¡ÄÖÑÜ§¿äöñüà^{}\\[~\]|€]*$/.test(text);
  const chars = [...text].length;
  const single = gsm ? 160 : 70;
  const multi = gsm ? 153 : 67;
  const segments = chars === 0 ? 0 : chars <= single ? 1 : Math.ceil(chars / multi);
  return { chars, segments, unicode: !gsm };
}

/* ------------------------------------------------------------------ */
/* Campaign lifecycle                                                  */
/* ------------------------------------------------------------------ */

export function recipientFrom(person: Person, settings: Settings, lang: ReportLang, today = todayISO()): CampaignRecipient {
  return {
    key: person.key,
    clientKey: person.key,
    name: person.name,
    phone: person.phone,
    email: person.email,
    sentAt: null,
    skipped: false,
    vars: personVars(person, settings, lang, today),
  };
}

export function newCampaign(partial: Partial<Campaign> & Pick<Campaign, "name" | "segment" | "channel" | "message" | "recipients">): Campaign {
  return {
    id: uid("camp"),
    createdAt: new Date().toISOString(),
    bookedJobIds: [],
    status: "draft",
    lang: "en",
    startedAt: null,
    ...partial,
  };
}

/** The message for one recipient; settings fill anything captured blank at creation. */
export function messageFor(campaign: Campaign, recipient: CampaignRecipient, settings: Settings) {
  const lang = campaign.lang ?? "en";
  const live = personVars({ name: recipient.name, lastVisit: "" }, settings, lang);
  const vars = { ...live, ...stripBlank(recipient.vars ?? {}) };
  return fillMessage(bodyFor(campaign, recipient), vars);
}

function stripBlank(vars: Record<string, string>) {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(vars)) if (v !== "" || SOFT_VARS.has(k)) out[k] = v;
  return out;
}

export function openUrl(campaign: Campaign, recipient: CampaignRecipient, settings: Settings) {
  const text = messageFor(campaign, recipient, settings);
  if (campaign.channel === "whatsapp") return whatsappUrl(recipient.phone, text);
  if (campaign.channel === "sms") return smsUrl(recipient.phone, text);
  const subject = campaign.subject?.trim() || campaign.name;
  return `mailto:${encodeURIComponent(recipient.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;
}

export function pendingIndex(campaign: Campaign) {
  return campaign.recipients.findIndex((r) => !r.sentAt && !r.skipped);
}

export function progress(campaign: Campaign) {
  const total = campaign.recipients.length;
  const sent = campaign.recipients.filter((r) => r.sentAt).length;
  const skipped = campaign.recipients.filter((r) => !r.sentAt && r.skipped).length;
  const done = sent + skipped;
  return { total, sent, skipped, done, left: total - done, pct: total ? Math.round((done / total) * 100) : 0 };
}

function withStatus(campaign: Campaign): Campaign {
  const p = progress(campaign);
  const status: Campaign["status"] = p.left === 0 && p.total > 0 ? "done" : p.done > 0 ? "sending" : "draft";
  return { ...campaign, status };
}

/** Mark one recipient sent or skipped; starts the attribution clock on the first send. */
export function markRecipient(campaign: Campaign, index: number, outcome: "sent" | "skipped", now = new Date().toISOString()): Campaign {
  const recipients = campaign.recipients.map((r, i) =>
    i === index ? { ...r, sentAt: outcome === "sent" ? now : null, skipped: outcome === "skipped" } : r,
  );
  const startedAt = campaign.startedAt ?? (outcome === "sent" ? now : null);
  return withStatus({ ...campaign, recipients, startedAt });
}

/** Put a recipient back in the queue (the Back button). */
export function resetRecipient(campaign: Campaign, index: number): Campaign {
  const recipients = campaign.recipients.map((r, i) => (i === index ? { ...r, sentAt: null, skipped: false } : r));
  return withStatus({ ...campaign, recipients });
}

/** Last handled recipient before `index`, for Back. */
export function previousHandled(campaign: Campaign, index: number) {
  const from = index < 0 ? campaign.recipients.length : index;
  for (let i = from - 1; i >= 0; i--) {
    const r = campaign.recipients[i];
    if (r.sentAt || r.skipped) return i;
  }
  return -1;
}

/* ------------------------------------------------------------------ */
/* Attribution                                                         */
/* ------------------------------------------------------------------ */

/** A booking counts for a campaign if it comes within this many days of the message. */
export const ATTRIBUTION_DAYS = 90;

export type CampaignResult = { jobIds: string[]; revenue: number; replied: number };

/**
 * Jobs saved after a recipient was messaged (within the window) whose client
 * matches that recipient, by clientKey or phone digits. Estimates don't count;
 * only the first booking per person is credited.
 */
export function attribute(campaign: Campaign, jobs: Job[]): CampaignResult {
  const sent = campaign.recipients.filter((r) => r.sentAt);
  if (sent.length === 0) return { jobIds: [], revenue: 0, replied: 0 };
  const byKey = new Map<string, string>();
  for (const r of sent) {
    byKey.set(r.clientKey ?? r.key, r.sentAt!);
    const digits = last10(r.phone);
    if (digits.length >= 7) byKey.set(`d:${digits}`, r.sentAt!);
  }
  const jobIds: string[] = [];
  const people = new Set<string>();
  let revenue = 0;
  const windowMs = ATTRIBUTION_DAYS * 86_400_000;
  // First booking per person only: a client who books twice in the window
  // was won back once, and the second visit is just a client.
  const ordered = [...jobs].sort((x, y) => x.createdAt.localeCompare(y.createdAt));
  for (const job of ordered) {
    if (job.payStatus === "estimate") continue;
    const key = clientKey(job);
    const digits = last10(job.clientPhone);
    const sentAt = byKey.get(key) ?? (digits.length >= 7 ? byKey.get(`d:${digits}`) : undefined);
    if (!sentAt) continue;
    const t = Date.parse(job.createdAt);
    const s = Date.parse(sentAt);
    if (!Number.isFinite(t) || t < s || t - s > windowMs) continue;
    const who = digits || key;
    if (people.has(who)) continue;
    jobIds.push(job.id);
    people.add(who);
    revenue += totals(job).total;
  }
  return { jobIds, revenue: Math.round(revenue * 100) / 100, replied: people.size };
}

export function marketingKpis(campaigns: Campaign[], jobs: Job[]) {
  const jobIds = new Set<string>();
  let revenue = 0;
  let messages = 0;
  let sentCampaigns = 0;
  const byId = new Map(jobs.map((j) => [j.id, j]));
  for (const c of campaigns) {
    const p = progress(c);
    messages += p.sent;
    if (p.sent > 0) sentCampaigns++;
    for (const id of attribute(c, jobs).jobIds) {
      if (jobIds.has(id)) continue;
      jobIds.add(id);
      const job = byId.get(id);
      if (job) revenue += totals(job).total;
    }
  }
  return { campaigns: sentCampaigns, messages, jobs: jobIds.size, revenue: Math.round(revenue * 100) / 100 };
}

/* ------------------------------------------------------------------ */
/* Referral card                                                       */
/* ------------------------------------------------------------------ */

export function referralText(settings: Settings, lang: ReportLang, offer: string) {
  const biz = settings.businessName || "Dryer Vent Services";
  const link = settings.site.trim() || settings.reviewLink.trim();
  const lines: Record<ReportLang, string[]> = {
    en: [`${biz}: dryer vent cleaning in NY and NJ.`, offer ? `Mention this card for ${offer}.` : "", settings.phone ? `Call or text ${settings.phone}` : "", link],
    es: [`${biz}: limpieza de ductos de secadora en NY y NJ.`, offer ? `Mencione esta tarjeta para ${offer}.` : "", settings.phone ? `Llame o escriba al ${settings.phone}` : "", link],
    he: [`${biz}: ניקוי צינורות מייבש בניו יורק וניו ג'רזי.`, offer ? `הציגו את הכרטיס וקבלו ${offer}.` : "", settings.phone ? `טלפון / הודעה: ${settings.phone}` : "", link],
  };
  return lines[lang].filter(Boolean).join("\n");
}

/* ------------------------------------------------------------------ */
/* Demo                                                                */
/* ------------------------------------------------------------------ */

/**
 * Two believable past campaigns built from existing (demo) jobs, so the
 * Marketing screen has results to show. Ids start with "demo-" so demo
 * cleanup can remove them. Call after the demo jobs exist.
 */
export function demoCampaigns(archive: SavedJob[], settings: Settings, today = todayISO()): Campaign[] {
  const jobs = latestJobs(archive);
  const clients = buildClients(jobs, [], settings.reminderMonths || 12, today).filter((c) => c.phones[0] && c.visitCount > 0);
  if (clients.length === 0) return [];
  const startIso = (daysBack: number) => new Date(Date.parse(`${today}T15:00:00`) - daysBack * 86_400_000).toISOString();
  const make = (id: string, presetId: PresetId, segment: string, picked: Client[], daysBack: number, sendAll: boolean): Campaign => {
    const preset = presetById(presetId)!;
    const start = startIso(daysBack);
    const recipients = picked.map((c, i) => {
      const person: Person = { key: c.key, name: c.name, phone: c.phones[0], email: "", address: c.addresses[0] ?? "", lastVisit: c.lastVisit, tags: c.tags, source: "client", client: c };
      const r = recipientFrom(person, settings, "en", today);
      const handled = sendAll || i < Math.ceil(picked.length / 2);
      return handled ? { ...r, sentAt: i % 7 === 6 ? null : start, skipped: i % 7 === 6 } : r;
    });
    return withStatus({
      id,
      createdAt: start,
      name: preset.label.en,
      segment,
      channel: "whatsapp",
      message: preset.body.en,
      recipients,
      bookedJobIds: [],
      status: "draft",
      lang: "en",
      presetId,
      startedAt: start,
      subject: preset.subject.en,
    });
  };
  // Clients whose newest job was created well after day 60 back stand a chance of being attributed.
  const older = clients.filter((c) => c.firstVisit < today).slice(0, 14);
  const fall = make("demo-camp-fall", "fall", "everyone", older, 60, true);
  const rest = clients.filter((c) => !older.includes(c)).slice(0, 10);
  const review = make("demo-camp-review", "review", "noreview", rest.length ? rest : older.slice(0, 6), 12, false);
  return [fall, review];
}

/* ------------------------------------------------------------------ */
/* A/B variants                                                        */
/* ------------------------------------------------------------------ */

/** The message body a recipient gets: variant B when the campaign has one and they drew it. */
export function bodyFor(campaign: Pick<Campaign, "message" | "messageB">, recipient: Pick<CampaignRecipient, "variant">) {
  return recipient.variant === "b" && campaign.messageB?.trim() ? campaign.messageB : campaign.message;
}

/** Split recipients A, B, A, B... so both halves get the same mix of people. */
export function assignVariants(recipients: CampaignRecipient[]): CampaignRecipient[] {
  return recipients.map((r, i) => ({ ...r, variant: i % 2 === 0 ? "a" : "b" }));
}

export type VariantResult = { variant: "a" | "b"; sent: number; booked: number; revenue: number; rate: number };

/** Bookings per variant, using the same attribution as the whole campaign. */
export function variantResults(campaign: Campaign, jobs: Job[]): VariantResult[] {
  return (["a", "b"] as const).map((variant) => {
    const part: Campaign = { ...campaign, recipients: campaign.recipients.filter((r) => (r.variant ?? "a") === variant) };
    const result = attribute(part, jobs);
    const sent = part.recipients.filter((r) => r.sentAt).length;
    return { variant, sent, booked: result.jobIds.length, revenue: result.revenue, rate: sent ? Math.round((result.jobIds.length / sent) * 1000) / 10 : 0 };
  });
}

/* ------------------------------------------------------------------ */
/* Campaign results table                                              */
/* ------------------------------------------------------------------ */

export type CampaignRow = {
  id: string;
  name: string;
  sent: number;
  booked: number;
  revenue: number;
  /** Booked out of sent, percent with one decimal. */
  rate: number;
  /** Revenue per message sent. */
  perMessage: number;
};

export function campaignTable(campaigns: Campaign[], jobs: Job[]): CampaignRow[] {
  return campaigns
    .map((c) => {
      const sent = c.recipients.filter((r) => r.sentAt).length;
      const result = attribute(c, jobs);
      return {
        id: c.id,
        name: c.name,
        sent,
        booked: result.jobIds.length,
        revenue: result.revenue,
        rate: sent ? Math.round((result.jobIds.length / sent) * 1000) / 10 : 0,
        perMessage: sent ? Math.round((result.revenue / sent) * 100) / 100 : 0,
      };
    })
    .filter((row) => row.sent > 0)
    .sort((a, b) => b.revenue - a.revenue || b.rate - a.rate);
}

/* ------------------------------------------------------------------ */
/* Seasonal calendar                                                   */
/* ------------------------------------------------------------------ */

export type SeasonIdea = { month: number; en: string; he: string; den: string; dhe: string; segment: SegmentId; preset: PresetId };

/** What to send each month of the year, for a NY / NJ dryer vent business. */
export const SEASON_CALENDAR: SeasonIdea[] = [
  { month: 1, en: "New-year landlord check", he: "בדיקת שנה חדשה לבעלי נכסים", den: "Buildings run dryers hardest in winter.", dhe: "בניינים מפעילים מייבשים הכי הרבה בחורף.", segment: "landlord", preset: "upsell" },
  { month: 2, en: "Winter lint fire warning", he: "אזהרת שריפת מוך בחורף", den: "Peak dryer-fire months. Remind overdue clients.", dhe: "חודשי שיא לשריפות מייבש. תזכורת למאחרים.", segment: "due", preset: "fall" },
  { month: 3, en: "Spring cleaning", he: "ניקיון אביב", den: "People are already cleaning the house.", dhe: "אנשים כבר מנקים את הבית.", segment: "due", preset: "spring" },
  { month: 4, en: "Bird nest season", he: "עונת קיני ציפורים", den: "Birds build in open vent caps in April and May.", dhe: "ציפורים בונות בפתחי יציאה באפריל-מאי.", segment: "restricted", preset: "spring" },
  { month: 5, en: "Win back lapsed clients", he: "החזרת לקוחות רדומים", den: "Quiet month: fill it with old clients.", dhe: "חודש שקט: למלא בלקוחות ותיקים.", segment: "lapsed", preset: "winback" },
  { month: 6, en: "Review drive", he: "מבצע ביקורות", den: "Collect reviews before the busy fall.", dhe: "לאסוף ביקורות לפני הסתיו העמוס.", segment: "noreview", preset: "review" },
  { month: 7, en: "Maintenance plan offer", he: "הצעת תוכנית תחזוקה", den: "Sell next year's visits while it's slow.", dhe: "למכור את ביקורי השנה הבאה כשרגוע.", segment: "noplan", preset: "upsell" },
  { month: 8, en: "Referral push", he: "דחיפת המלצות", den: "Ask plan members to send a neighbor.", dhe: "לבקש ממנויים להפנות שכן.", segment: "plan", preset: "referral" },
  { month: 9, en: "Fire Prevention Month prep", he: "הכנה לחודש מניעת שריפות", den: "Heating season starts. Book the fall rush early.", dhe: "עונת החימום מתחילה. לשריין את עומס הסתיו מוקדם.", segment: "due", preset: "fall" },
  { month: 10, en: "Fire Prevention Month", he: "חודש מניעת שריפות", den: "October is national Fire Prevention Month.", dhe: "אוקטובר הוא חודש מניעת השריפות הלאומי.", segment: "everyone", preset: "fall" },
  { month: 11, en: "Before the holidays", he: "לפני החגים", den: "Guests, laundry, towels: get vents clear now.", dhe: "אורחים, כביסה ומגבות: לנקות עכשיו.", segment: "due", preset: "fall" },
  { month: 12, en: "Cold leads, last call", he: "לידים קרים, הזדמנות אחרונה", den: "Close out the year with leads that never booked.", dhe: "לסגור את השנה עם לידים שלא הזמינו.", segment: "coldleads", preset: "coldlead" },
];

/* ------------------------------------------------------------------ */
/* Referral program                                                    */
/* ------------------------------------------------------------------ */

const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** "SARAH-4K2": first name plus three unambiguous characters, unique in `taken`. */
export function makeReferralCode(name: string, taken: string[], random = Math.random) {
  const base =
    firstName(name)
      .normalize("NFD")
      .replace(/[^A-Za-z]/g, "")
      .toUpperCase()
      .slice(0, 8) || "DVS";
  const used = new Set(taken.map((c) => c.toUpperCase()));
  for (let attempt = 0; attempt < 50; attempt++) {
    let tail = "";
    for (let i = 0; i < 3; i++) tail += CODE_CHARS[Math.floor(random() * CODE_CHARS.length)];
    const code = `${base}-${tail}`;
    if (!used.has(code)) return code;
  }
  return `${base}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
}

/** Jobs and leads whose notes mention the code: the clients this referrer sent. */
export function referralRedemptions(code: string, jobs: Job[], leads: Lead[]) {
  const needle = code.trim().toUpperCase();
  if (!needle) return { jobs: [] as Job[], leads: [] as Lead[] };
  const hit = (text: string) => text.toUpperCase().includes(needle);
  return {
    jobs: jobs.filter((j) => j.payStatus !== "estimate" && hit(`${j.notes} ${j.tags.join(" ")}`)),
    leads: leads.filter((l) => hit(`${l.note} ${l.need}`)),
  };
}

/** The message a client forwards to friends, with their code. */
export function referralShareText(settings: Settings, lang: ReportLang, code: string, offer: string) {
  const biz = settings.businessName || "Dryer Vent Services";
  const link = settings.bookingUrl?.trim() || settings.site.trim();
  const phone = settings.phone.trim();
  const t: Record<ReportLang, string[]> = {
    en: [
      `I had my dryer vent cleaned by ${biz} and they did a great job.`,
      offer ? `Use my code ${code} for ${offer} on your first cleaning.` : `Mention my code ${code} when you book.`,
      phone ? `Call or text ${phone}` : "",
      link,
    ],
    es: [
      `${biz} limpió el ducto de mi secadora y quedaron excelentes.`,
      offer ? `Use mi código ${code} para ${offer} en su primera limpieza.` : `Mencione mi código ${code} al reservar.`,
      phone ? `Llame o escriba al ${phone}` : "",
      link,
    ],
    he: [
      `ניקיתי את צינור המייבש עם ${biz} והם עשו עבודה מצוינת.`,
      offer ? `השתמשו בקוד שלי ${code} וקבלו ${offer} בניקוי הראשון.` : `ציינו את הקוד שלי ${code} כשאתם מזמינים.`,
      phone ? `טלפון / הודעה: ${phone}` : "",
      link,
    ],
  };
  return t[lang].filter(Boolean).join("\n");
}

/* ------------------------------------------------------------------ */
/* Review requests                                                     */
/* ------------------------------------------------------------------ */

/** Paid / closed jobs, newest first, with whether a review was asked for. */
export function reviewCandidates(jobs: Job[], today = todayISO(), withinDays = 120) {
  return jobs
    .filter((j) => j.payStatus !== "estimate" && j.clientPhone.trim() && daysBetweenISO(j.serviceDate, today) <= withinDays && daysBetweenISO(j.serviceDate, today) >= 0)
    .sort((a, b) => b.serviceDate.localeCompare(a.serviceDate));
}

export function reviewStats(jobs: Job[], today = todayISO(), withinDays = 120) {
  const list = reviewCandidates(jobs, today, withinDays);
  const asked = list.filter((j) => j.reviewAskedAt).length;
  return { total: list.length, asked, waiting: list.length - asked, rate: list.length ? Math.round((asked / list.length) * 100) : 0 };
}

export function reviewAskText(job: Job, settings: Settings, lang: ReportLang) {
  const preset = presetById("review")!;
  const vars = personVars({ name: job.clientName, lastVisit: job.serviceDate }, settings, lang);
  return fillMessage(preset.body[lang], vars);
}

/* ------------------------------------------------------------------ */
/* Copy generators: Google Business post, before/after caption         */
/* ------------------------------------------------------------------ */

export type PostTopic = "tip" | "season" | "offer" | "proof" | "plan";

/** Google Business Profile posts top out at 1,500 characters. */
export const GBP_MAX = 1500;

export function googlePost(topic: PostTopic, settings: Settings, lang: ReportLang, opts: { offer?: string; area?: string; recovery?: number } = {}) {
  const biz = settings.businessName || "Dryer Vent Services";
  const area = opts.area?.trim() || (lang === "he" ? "סטטן איילנד, ניו יורק וניו ג'רזי" : "Staten Island, NY and NJ");
  const phone = settings.phone.trim();
  const link = settings.bookingUrl?.trim() || settings.site.trim();
  const cta: Record<ReportLang, string> = {
    en: `Book online${link ? ` at ${link}` : ""}${phone ? ` or call ${phone}` : ""}.`,
    es: `Reserve en línea${link ? ` en ${link}` : ""}${phone ? ` o llame al ${phone}` : ""}.`,
    he: `להזמנה${link ? `: ${link}` : ""}${phone ? ` או בטלפון ${phone}` : ""}.`,
  };
  const recovery = opts.recovery && opts.recovery > 0 ? Math.round(opts.recovery) : 0;
  const bodies: Record<PostTopic, Record<ReportLang, string>> = {
    tip: {
      en: "Quick tip: if your clothes take more than one cycle to dry, or the laundry room gets hot, your dryer vent is probably clogged. Lint builds up in the duct where you can't see it, and it's the leading cause of dryer fires. A cleaning takes about an hour and you'll feel the difference on the first load.",
      es: "Consejo: si la ropa necesita más de un ciclo para secarse o el cuarto de lavado se calienta, el ducto de la secadora probablemente está tapado. La pelusa se acumula donde no se ve y es la causa principal de incendios de secadoras. La limpieza toma cerca de una hora.",
      he: "טיפ: אם הכביסה צריכה יותר מסבב אחד כדי להתייבש, או שחדר הכביסה מתחמם, כנראה שצינור המייבש סתום. המוך מצטבר בצינור במקום שלא רואים, וזו הסיבה המובילה לשריפות מייבש. ניקוי לוקח בערך שעה ומרגישים את ההבדל כבר בכביסה הראשונה.",
    },
    season: {
      en: "Heating season is here, and dryer fires peak in the colder months. Before the holidays bring extra loads of towels and bedding, have your dryer vent checked and cleaned. We measure the airflow before and after so you can see the difference.",
      es: "Llegó la temporada de calefacción, y los incendios de secadoras aumentan en los meses fríos. Antes de las fiestas, revise y limpie el ducto de su secadora. Medimos el flujo de aire antes y después.",
      he: "עונת החימום כאן, ושריפות מייבש מגיעות לשיא בחודשים הקרים. לפני שהחגים מביאים עוד מגבות ומצעים, כדאי לבדוק ולנקות את צינור המייבש. אנחנו מודדים את זרימת האוויר לפני ואחרי כדי שתראו את ההבדל.",
    },
    offer: {
      en: `This month only: ${opts.offer?.trim() || "$20 off"} a full dryer vent cleaning. Includes an airflow test before and after, a lint trap and transition check, and a written report with photos.`,
      es: `Solo este mes: ${opts.offer?.trim() || "$20 de descuento"} en la limpieza completa del ducto de secadora. Incluye prueba de flujo de aire antes y después e informe con fotos.`,
      he: `החודש בלבד: ${opts.offer?.trim() || "20$ הנחה"} על ניקוי צינור מייבש מלא. כולל מדידת זרימה לפני ואחרי, בדיקת מסנן וצינור חיבור, ודוח כתוב עם תמונות.`,
    },
    proof: {
      en: recovery
        ? `From a job this week: airflow went up ${recovery}% after cleaning. Your dryer works less, dries faster, and the fire risk drops. Every visit comes with before and after readings and photos.`
        : "Every cleaning comes with airflow readings before and after, plus photos, so you see exactly what came out of your vent and how much better it breathes.",
      es: recovery
        ? `De un trabajo esta semana: el flujo de aire subió ${recovery}% después de la limpieza. Su secadora trabaja menos y seca más rápido.`
        : "Cada limpieza incluye mediciones de flujo de aire antes y después, con fotos.",
      he: recovery
        ? `מעבודה השבוע: זרימת האוויר עלתה ב-${recovery}% אחרי הניקוי. המייבש עובד פחות, מייבש מהר יותר, וסיכון השריפה יורד.`
        : "כל ניקוי כולל מדידות זרימה לפני ואחרי ותמונות, כדי שתראו בדיוק מה יצא מהצינור.",
    },
    plan: {
      en: "Never think about your dryer vent again: our yearly maintenance plan books your cleaning automatically, with priority scheduling and member pricing on repairs. Great for landlords with several units.",
      es: "Olvídese del ducto de la secadora: nuestro plan anual programa su limpieza automáticamente, con prioridad y precios de socio. Ideal para propietarios con varias unidades.",
      he: "לא צריך לזכור יותר את צינור המייבש: תוכנית התחזוקה השנתית שלנו קובעת לכם ניקוי אוטומטית, עם עדיפות בתיאום ומחירי מנוי לתיקונים. מעולה לבעלי נכסים עם כמה יחידות.",
    },
  };
  const serving: Record<ReportLang, string> = {
    en: `${biz}, serving ${area}.`,
    es: `${biz}, sirviendo ${area}.`,
    he: `${biz}, משרתים את ${area}.`,
  };
  return [bodies[topic][lang], serving[lang], cta[lang]].join("\n\n").slice(0, GBP_MAX);
}

export type CaptionStyle = "instagram" | "facebook" | "short";

/** Caption for a before / after photo post, from a job's readings when they are real. */
export function beforeAfterCaption(job: Job | null, settings: Settings, lang: ReportLang, style: CaptionStyle) {
  const biz = settings.businessName || "Dryer Vent Services";
  const m = job && hasRealReadings(job) ? jobMetrics(job) : null;
  const area = job ? cityOf(job.clientAddress) : "";
  const before = m ? Math.round(m.beforeCfm) : 0;
  const after = m ? Math.round(m.afterCfm) : 0;
  const pct = m && m.pct !== null ? Math.round(m.pct) : 0;
  const lines: Record<ReportLang, string[]> = {
    en: [
      m && pct > 0 ? `Before: ${before} CFM. After: ${after} CFM. That's ${pct}% more airflow.` : "Before and after: this is what was hiding in one dryer vent.",
      area ? `Today's job in ${area}.` : "",
      "Clogged vents make dryers run longer and are the #1 cause of dryer fires.",
      `${biz}${settings.phone.trim() ? ` · ${settings.phone.trim()}` : ""}`,
    ],
    es: [
      m && pct > 0 ? `Antes: ${before} CFM. Después: ${after} CFM. ${pct}% más flujo de aire.` : "Antes y después: esto escondía un ducto de secadora.",
      area ? `Trabajo de hoy en ${area}.` : "",
      "Los ductos tapados hacen que la secadora trabaje más y son la causa #1 de incendios.",
      `${biz}${settings.phone.trim() ? ` · ${settings.phone.trim()}` : ""}`,
    ],
    he: [
      m && pct > 0 ? `לפני: ${before} CFM. אחרי: ${after} CFM. ${pct}% יותר זרימת אוויר.` : "לפני ואחרי: זה מה שהסתתר בצינור מייבש אחד.",
      area ? `העבודה של היום ב${area}.` : "",
      "צינור סתום גורם למייבש לעבוד יותר זמן והוא הגורם מספר 1 לשריפות מייבש.",
      `${biz}${settings.phone.trim() ? ` · ${settings.phone.trim()}` : ""}`,
    ],
  };
  const tags = "#dryerventcleaning #dryerfire #firesafety #statenisland #beforeandafter #homemaintenance";
  const body = lines[lang].filter(Boolean);
  if (style === "short") return body[0];
  if (style === "instagram") return `${body.join("\n")}\n\n${tags}`;
  return body.join("\n");
}

/** "Staten Island" from "12 Oak St, Staten Island, NY 10314" (best effort). */
export function cityOf(address: string) {
  const parts = address.split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 3) return parts[parts.length - 2].replace(/\d+/g, "").trim();
  if (parts.length === 2) return parts[1].replace(/\b[A-Z]{2}\b|\d+/g, "").trim();
  return "";
}

/** "Oak St" from "12 Oak St, Staten Island" (best effort). */
export function streetOf(address: string) {
  const first = address.split(",")[0]?.trim() ?? "";
  return first.replace(/^\d+[A-Za-z]?(-\d+)?\s+/, "").replace(/\s*(apt|unit|#).*$/i, "").trim();
}

/* ------------------------------------------------------------------ */
/* Neighbor marketing                                                  */
/* ------------------------------------------------------------------ */

export function neighborNote(settings: Settings, lang: ReportLang, street: string, offer: string) {
  const biz = settings.businessName || "Dryer Vent Services";
  const phone = settings.phone.trim();
  const t: Record<ReportLang, string[]> = {
    en: [
      `Hi neighbor! ${biz} was on ${street || "your street"} today cleaning a dryer vent.`,
      "Since we're already in the neighborhood, we can do yours this week too.",
      offer ? `Neighbor special: ${offer}.` : "",
      phone ? `Call or text ${phone}.` : "",
    ],
    es: [
      `¡Hola vecino! ${biz} estuvo hoy en ${street || "su calle"} limpiando un ducto de secadora.`,
      "Como ya estamos en el vecindario, podemos hacer el suyo esta semana.",
      offer ? `Especial para vecinos: ${offer}.` : "",
      phone ? `Llame o escriba al ${phone}.` : "",
    ],
    he: [
      `שלום שכנים! ${biz} היו היום ב${street || "רחוב שלכם"} וניקו צינור מייבש.`,
      "מאחר שאנחנו כבר בשכונה, נשמח לעשות גם את שלכם השבוע.",
      offer ? `מבצע שכנים: ${offer}.` : "",
      phone ? `טלפון / הודעה: ${phone}.` : "",
    ],
  };
  return t[lang].filter(Boolean).join("\n");
}
