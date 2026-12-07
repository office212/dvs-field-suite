import { latestJobs } from "./book";
import { money, totals } from "./calc";
import type { Job, PayMethod, ReportLang, SavedJob, Settings } from "./types";

/**
 * Getting paid without a server: every method is either a deep link into the
 * client's own payment app (with the amount and a memo filled in where the
 * service allows it) or plain instructions (Zelle, checks). Nothing here
 * touches card data; a hosted card page (Stripe / Square payment link) is
 * just another URL.
 */

export type PayChannel = "card" | "venmo" | "cashapp" | "paypal" | "zelle" | "check";

/** How a payment actually arrived. Wider than Job.payMethod; see toJobMethod. */
export type ReceivedBy = "cash" | "check" | "zelle" | "card" | "venmo" | "cashapp" | "paypal" | "other";

export const RECEIVED_BY: { id: ReceivedBy; en: string; he: string }[] = [
  { id: "cash", en: "Cash", he: "מזומן" },
  { id: "check", en: "Check", he: "צ׳ק" },
  { id: "zelle", en: "Zelle", he: "Zelle" },
  { id: "card", en: "Card", he: "כרטיס" },
  { id: "venmo", en: "Venmo", he: "Venmo" },
  { id: "cashapp", en: "Cash App", he: "Cash App" },
  { id: "paypal", en: "PayPal", he: "PayPal" },
  { id: "other", en: "Other", he: "אחר" },
];

/** Every way of being paid maps straight onto Job.payMethod. */
export function toJobMethod(by: ReceivedBy): PayMethod {
  return by;
}

export function receivedLabel(by: ReceivedBy, lang: "en" | "he") {
  const found = RECEIVED_BY.find((m) => m.id === by);
  return found ? found[lang] : by;
}

/** Which "received by" fits a request channel, for preselecting Mark paid. */
export function receivedFromChannel(channel: PayChannel | null): ReceivedBy {
  if (!channel) return "cash";
  return channel === "check" ? "check" : channel;
}

const cents = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

/** Plain decimal for URLs: 120 → "120", 12.5 → "12.50". */
export function amountParam(amount: number) {
  const n = Math.max(0, cents(amount));
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

/* ------------------------------------------------------------------ */
/* Handle sanitizers: strict, return "" when the value is unusable.     */
/* ------------------------------------------------------------------ */

/** Venmo usernames: 5–30 letters, digits, - or _. Accepts "@name" and venmo.com/u/name links. */
export function sanitizeVenmo(raw: string) {
  let s = (raw ?? "").trim();
  s = s.replace(/^https?:\/\/(www\.)?(account\.)?venmo\.com\/(u\/)?/i, "").replace(/[/?#].*$/, "");
  s = s.replace(/^@+/, "");
  return /^[A-Za-z0-9_-]{5,30}$/.test(s) ? s : "";
}

/** Cash App $cashtags: 1–20 letters, digits or _, at least one letter. Accepts cash.app/$tag links. */
export function sanitizeCashtag(raw: string) {
  let s = (raw ?? "").trim();
  s = s.replace(/^https?:\/\/(www\.)?cash\.app\//i, "").replace(/[/?#].*$/, "");
  s = s.replace(/^\$+/, "");
  return /^[A-Za-z0-9_]{1,20}$/.test(s) && /[A-Za-z]/.test(s) ? s : "";
}

/** PayPal.Me names: 1–20 letters or digits. Accepts paypal.me/name and paypal.com/paypalme/name. */
export function sanitizePaypal(raw: string) {
  let s = (raw ?? "").trim();
  s = s.replace(/^https?:\/\//i, "").replace(/^(www\.)?(paypal\.me|paypal\.com\/paypalme)\//i, "").replace(/[/?#].*$/, "");
  s = s.replace(/^@+/, "");
  return /^[A-Za-z0-9]{1,20}$/.test(s) ? s : "";
}

/** Zelle takes an email or a US mobile number. Returns a display form, or "". */
export function sanitizeZelle(raw: string) {
  const s = (raw ?? "").trim();
  if (!s) return "";
  if (s.includes("@")) return /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/.test(s) ? s.toLowerCase() : "";
  let digits = s.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) digits = digits.slice(1);
  if (digits.length !== 10) return "";
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}

/** Hosted card pages only: https, a real host, no credentials in the URL. */
export function sanitizePayLink(raw: string) {
  let s = (raw ?? "").trim();
  if (!s) return "";
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = `https://${s}`;
  try {
    const url = new URL(s);
    if (url.protocol !== "https:") return "";
    if (url.username || url.password) return "";
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(url.hostname)) return "";
    return url.toString();
  } catch {
    return "";
  }
}

export function sanitizeCheckTo(raw: string) {
  return (raw ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
}

/** Card surcharge clamped to 0–10 %. */
export function cardFeePct(settings: Pick<Settings, "cardFeePct">) {
  const n = Number(settings.cardFeePct);
  return Number.isFinite(n) ? Math.min(10, Math.max(0, n)) : 0;
}

/** What the client pays by card, surcharge included. */
export function cardTotal(amount: number, pct: number) {
  const base = Math.max(0, cents(amount));
  const fee = cents(base * (Math.max(0, pct) / 100));
  return { base, fee, total: cents(base + fee), pct };
}

/* ------------------------------------------------------------------ */
/* Deep links                                                          */
/* ------------------------------------------------------------------ */

export function venmoUrl(handle: string, amount: number, note: string) {
  const h = sanitizeVenmo(handle);
  if (!h) return "";
  // encodeURIComponent, not URLSearchParams: Venmo shows a "+" literally in the note.
  const params = ["txn=pay"];
  if (amount > 0) params.push(`amount=${amountParam(amount)}`);
  if (note.trim()) params.push(`note=${encodeURIComponent(note.trim().slice(0, 140))}`);
  return `https://venmo.com/${encodeURIComponent(h)}?${params.join("&")}`;
}

export function cashAppUrl(tag: string, amount: number) {
  const h = sanitizeCashtag(tag);
  if (!h) return "";
  return amount > 0 ? `https://cash.app/$${h}/${amountParam(amount)}` : `https://cash.app/$${h}`;
}

export function paypalUrl(name: string, amount: number) {
  const h = sanitizePaypal(name);
  if (!h) return "";
  return amount > 0 ? `https://paypal.me/${h}/${amountParam(amount)}USD` : `https://paypal.me/${h}`;
}

/* ------------------------------------------------------------------ */
/* Methods on offer                                                    */
/* ------------------------------------------------------------------ */

export type PayOption = {
  id: PayChannel;
  name: string;
  /** What to show the client: @handle, $tag, email/phone, payee name, host. */
  handle: string;
  /** Deep link with the amount, or null for instruction-only methods. */
  url: string | null;
  /** What the client pays by this method (card adds the surcharge). */
  amount: number;
  fee: number;
};

export const CHANNEL_ORDER: PayChannel[] = ["card", "zelle", "venmo", "cashapp", "paypal", "check"];
export const CHANNEL_NAME: Record<PayChannel, string> = {
  card: "Card",
  zelle: "Zelle",
  venmo: "Venmo",
  cashapp: "Cash App",
  paypal: "PayPal",
  check: "Check",
};

/** Localized channel name (client-facing languages). */
export function channelName(id: PayChannel, lang: ReportLang | "en" | "he") {
  if (id === "card") return lang === "he" ? "כרטיס אשראי" : lang === "es" ? "Tarjeta" : "Card";
  if (id === "check") return lang === "he" ? "צ׳ק" : lang === "es" ? "Cheque" : "Check";
  return CHANNEL_NAME[id];
}

/** The handles the owner has entered, cleaned; an entry is "" when missing or invalid. */
export function cleanHandles(settings: Settings) {
  return {
    card: sanitizePayLink(settings.payLink),
    zelle: sanitizeZelle(settings.payZelle),
    venmo: sanitizeVenmo(settings.payVenmo),
    cashapp: sanitizeCashtag(settings.payCashApp),
    paypal: sanitizePaypal(settings.payPaypal),
    check: sanitizeCheckTo(settings.payCheckTo),
  } satisfies Record<PayChannel, string>;
}

/** Short memo for apps that carry one: "DVS-1042 · Dryer vent cleaning". */
export function payMemo(jobId: string | null | undefined, settings?: Pick<Settings, "businessName">) {
  const what = "Dryer vent service";
  const biz = settings?.businessName?.trim();
  return [jobId?.trim(), biz ? `${biz}` : what].filter(Boolean).join(" · ");
}

/** Every method the owner has set up, in display order, priced for `amount`. */
export function paymentMethodsFor(settings: Settings, amount = 0, memo = ""): PayOption[] {
  const h = cleanHandles(settings);
  const base = Math.max(0, cents(amount));
  const out: PayOption[] = [];
  for (const id of CHANNEL_ORDER) {
    const handle = h[id];
    if (!handle) continue;
    if (id === "card") {
      const card = cardTotal(base, cardFeePct(settings));
      let host = handle;
      try {
        host = new URL(handle).hostname.replace(/^www\./, "");
      } catch {
        /* keep the raw link */
      }
      out.push({ id, name: CHANNEL_NAME[id], handle: host, url: handle, amount: card.total, fee: card.fee });
    } else if (id === "venmo") {
      out.push({ id, name: CHANNEL_NAME[id], handle: `@${handle}`, url: venmoUrl(handle, base, memo), amount: base, fee: 0 });
    } else if (id === "cashapp") {
      out.push({ id, name: CHANNEL_NAME[id], handle: `$${handle}`, url: cashAppUrl(handle, base), amount: base, fee: 0 });
    } else if (id === "paypal") {
      out.push({ id, name: CHANNEL_NAME[id], handle: `paypal.me/${handle}`, url: paypalUrl(handle, base), amount: base, fee: 0 });
    } else {
      out.push({ id, name: CHANNEL_NAME[id], handle, url: null, amount: base, fee: 0 });
    }
  }
  return out;
}

/** Fields that were filled in but could not be used, so Settings can warn. */
export function invalidPayFields(settings: Settings): PayChannel[] {
  const h = cleanHandles(settings);
  const raw: Record<PayChannel, string> = {
    card: settings.payLink,
    zelle: settings.payZelle,
    venmo: settings.payVenmo,
    cashapp: settings.payCashApp,
    paypal: settings.payPaypal,
    check: settings.payCheckTo,
  };
  return CHANNEL_ORDER.filter((id) => (raw[id] ?? "").trim() && !h[id]);
}

const QR_PRIORITY: PayChannel[] = ["card", "venmo", "cashapp", "paypal"];

/** The single best link for a "scan to pay" QR: card page, then Venmo, Cash App, PayPal. */
export function bestQrOption(options: PayOption[]): PayOption | null {
  for (const id of QR_PRIORITY) {
    const found = options.find((o) => o.id === id && o.url);
    if (found) return found;
  }
  return null;
}

export function qrLinkFor(settings: Settings, amount: number, memo = "") {
  const best = bestQrOption(paymentMethodsFor(settings, amount, memo));
  return best ? { method: best.id, url: best.url as string, amount: best.amount } : null;
}

/* ------------------------------------------------------------------ */
/* Balance due                                                         */
/* ------------------------------------------------------------------ */

export type BalanceInfo = {
  total: number;
  /** Already received: the deposit / partial payments, or everything once paid. */
  received: number;
  balance: number;
  paid: boolean;
  estimate: boolean;
};

/** What is still owed on a job (current or archived), from calc.totals. */
export function balanceDue(job: Job): BalanceInfo {
  const sum = totals(job);
  const paid = job.payStatus === "paid";
  return {
    total: sum.total,
    received: paid ? sum.total : sum.deposit,
    balance: paid ? 0 : sum.balance,
    paid,
    estimate: job.payStatus === "estimate",
  };
}

/** The job a request is for: the visit on screen (it may have unsaved edits), else its latest save. */
export function findPayJob(jobId: string | null | undefined, current: Job, archive: SavedJob[]): Job | null {
  if (!jobId || jobId === current.id) return current;
  return latestJobs(archive).find((job) => job.id === jobId) ?? null;
}

/** Amount for a deposit preset (percent of the open balance), rounded to whole dollars below 100 %. */
export function presetAmount(balance: number, pct: number) {
  if (pct >= 100) return cents(balance);
  return Math.max(0, Math.round((balance * pct) / 100));
}

/* ------------------------------------------------------------------ */
/* Payment request message (WhatsApp / SMS / copy)                     */
/* ------------------------------------------------------------------ */

type Copy = Record<
  | "hi"
  | "intro"
  | "deposit"
  | "due"
  | "job"
  | "ways"
  | "card"
  | "cardFee"
  | "zelle"
  | "check"
  | "thanks"
  | "none"
  | "dueBy"
  | "online",
  string
>;

const COPY: Record<ReportLang, Copy> = {
  en: {
    hi: "Hi {name},",
    intro: "thank you for choosing {biz}.",
    deposit: "Deposit to book the work: {amount}",
    due: "Amount due: {amount}",
    job: "Job {job}",
    ways: "Ways to pay:",
    card: "Card (secure link)",
    cardFee: "{total} incl. {pct}% card fee",
    zelle: "Zelle to",
    check: "Check payable to",
    thanks: "Please add {job} to the memo. Thank you!",
    none: "Reply here and I'll send payment details.",
    dueBy: "Please pay by {date}.",
    online: "Your service record and pay page: {url}",
  },
  es: {
    hi: "Hola {name},",
    intro: "gracias por elegir {biz}.",
    deposit: "Depósito para reservar el trabajo: {amount}",
    due: "Monto a pagar: {amount}",
    job: "Trabajo {job}",
    ways: "Formas de pago:",
    card: "Tarjeta (enlace seguro)",
    cardFee: "{total} incl. {pct}% de cargo por tarjeta",
    zelle: "Zelle a",
    check: "Cheque a nombre de",
    thanks: "Por favor incluya {job} en la nota. ¡Gracias!",
    none: "Responda aquí y le envío los datos de pago.",
    dueBy: "Por favor pague antes del {date}.",
    online: "Su registro de servicio y página de pago: {url}",
  },
  he: {
    hi: "שלום {name},",
    intro: "תודה שבחרתם ב-{biz}.",
    deposit: "מקדמה לשריון העבודה: {amount}",
    due: "סכום לתשלום: {amount}",
    job: "עבודה {job}",
    ways: "אפשרויות תשלום:",
    card: "כרטיס אשראי (קישור מאובטח)",
    cardFee: "{total} כולל {pct}% עמלת כרטיס",
    zelle: "Zelle אל",
    check: "צ׳ק לפקודת",
    thanks: "נא לציין {job} בהערה. תודה!",
    none: "אפשר להשיב כאן ואשלח פרטי תשלום.",
    dueBy: "נא לשלם עד {date}.",
    online: "רשומת השירות ודף התשלום: {url}",
  },
};

function fill(s: string, vars: Record<string, string | number>) {
  let out = s;
  for (const [k, v] of Object.entries(vars)) out = out.replaceAll(`{${k}}`, String(v));
  return out;
}

export type RequestInput = {
  lang: ReportLang;
  settings: Settings;
  clientName: string;
  jobId: string | null;
  amount: number;
  /** True when asking for less than the full balance (deposit / partial). */
  deposit?: boolean;
  /** Limit the message to these channels; defaults to every configured one. */
  channels?: PayChannel[];
  /** "Please pay by" date (YYYY-MM-DD), optional. */
  dueBy?: string;
  /** Digital certificate / pay page link, optional. */
  link?: string;
};

export function paymentRequestText(input: RequestInput) {
  const c = COPY[input.lang] ?? COPY.en;
  const biz = input.settings.businessName.trim() || "Dryer Vent Services";
  const first = input.clientName.trim().split(/\s+/)[0] ?? "";
  const memo = payMemo(input.jobId, input.settings);
  const all = paymentMethodsFor(input.settings, input.amount, memo);
  const options = input.channels ? all.filter((o) => input.channels?.includes(o.id)) : all;
  const amount = money(Math.max(0, cents(input.amount)));
  const lines: string[] = [];
  lines.push(`${fill(c.hi, { name: first }).replace(/\s+,/, ",")} ${fill(c.intro, { biz })}`);
  lines.push("");
  lines.push(fill(input.deposit ? c.deposit : c.due, { amount }));
  if (input.jobId) lines.push(fill(c.job, { job: input.jobId }));
  if (input.dueBy && /^\d{4}-\d{2}-\d{2}$/.test(input.dueBy)) {
    const locale = input.lang === "he" ? "he-IL" : input.lang === "es" ? "es-US" : "en-US";
    const date = new Date(`${input.dueBy}T12:00:00`).toLocaleDateString(locale, { weekday: "short", month: "short", day: "numeric" });
    lines.push(fill(c.dueBy, { date }));
  }
  if (input.link) lines.push("", fill(c.online, { url: input.link }));
  lines.push("");
  if (options.length === 0) {
    lines.push(c.none);
  } else {
    lines.push(c.ways);
    for (const o of options) {
      if (o.id === "card") {
        const fee = o.fee > 0 ? ` (${fill(c.cardFee, { total: money(o.amount), pct: cardFeePct(input.settings) })})` : "";
        lines.push(`• ${c.card}${fee}: ${o.url}`);
      } else if (o.id === "zelle") {
        lines.push(`• ${c.zelle} ${o.handle}`);
      } else if (o.id === "check") {
        lines.push(`• ${c.check} ${o.handle}`);
      } else {
        lines.push(`• ${o.name} ${o.handle}: ${o.url}`);
      }
    }
    if (input.jobId) {
      lines.push("");
      lines.push(fill(c.thanks, { job: input.jobId }));
    }
  }
  const phone = input.settings.phone.trim();
  lines.push("");
  lines.push(phone ? `${biz} · ${phone}` : biz);
  return lines.join("\n");
}

/* ------------------------------------------------------------------ */
/* Pay handles that travel inside a customer link (docs area)          */
/* ------------------------------------------------------------------ */

/** Compact pay handles for a link payload: card link, Zelle, Venmo, Cash App, PayPal, check payee, card fee %. */
export type LinkPayHandles = { c?: string; z?: string; v?: string; a?: string; p?: string; k?: string; f?: number };

/** Only the cleaned, valid handles the owner set up, or null when none are. */
export function linkPayHandles(settings: Settings): LinkPayHandles | null {
  const h = cleanHandles(settings);
  const out: LinkPayHandles = {};
  if (h.card) out.c = h.card;
  if (h.zelle) out.z = h.zelle;
  if (h.venmo) out.v = h.venmo;
  if (h.cashapp) out.a = h.cashapp;
  if (h.paypal) out.p = h.paypal;
  if (h.check) out.k = h.check;
  const fee = cardFeePct(settings);
  if (out.c && fee > 0) out.f = fee;
  return Object.keys(out).length ? out : null;
}

/** Pay options rebuilt from link handles; everything is re-sanitized, so a tampered link cannot inject a bad URL. */
export function payOptionsFromHandles(handles: LinkPayHandles, amount: number, memo = ""): PayOption[] {
  const settingsLike = {
    payLink: handles.c ?? "",
    payZelle: handles.z ?? "",
    payVenmo: handles.v ?? "",
    payCashApp: handles.a ?? "",
    payPaypal: handles.p ?? "",
    payCheckTo: handles.k ?? "",
    cardFeePct: typeof handles.f === "number" ? handles.f : 0,
  } as Settings;
  return paymentMethodsFor(settingsLike, amount, memo);
}
