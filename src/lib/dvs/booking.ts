import { isoFromDate, todayISO } from "./calc";
import { catalogVisible, COMPANY } from "./content";
import {
  addDaysISO,
  blockedWindows,
  ceilTo,
  DEFAULT_DAY_END,
  endMinutes,
  fromMinutes,
  holdsSlot,
  nowMinutes,
  parseISO,
  startMinutes,
  toMinutes,
} from "./scheduling";
import { appBaseUrl, safeHttpUrl } from "./sharelink";
import type { Appointment, LeadSource, ReportLang, Settings } from "./types";

/**
 * Public booking links.
 *
 * Same idea as the certificate link in sharelink.ts: everything the page
 * needs rides in the URL hash, so there is no server and nothing to host. The
 * tech builds a link with a few services and the open arrival windows of the
 * next days; the customer picks, fills in their details, and sends the request
 * back by WhatsApp or SMS. The message ends with a machine line
 * (#DVS-REQ:<base64url json>) the tech pastes into the app to create the lead.
 *
 * Wire format:
 *   #b=z<base64url of deflate-raw(JSON)>   compressed
 *   #b=j<base64url of JSON>                 plain fallback
 */

export const BOOKING_HASH_PREFIX = "#b=";
export const REQUEST_MARKER = "#DVS-REQ:";

export const BOOKING_LANGS: ReportLang[] = ["en", "es", "he"];

/** [en, es, he]; es and he may be empty and fall back to English. */
export type ServiceNames = [string, string, string];

export type BookingService = {
  /** Catalog id, so a request can be matched back to the price book. */
  i: string;
  n: ServiceNames;
  /** "From" price, only when the tech chose to show prices. */
  p?: number;
};

/** One offered day: date and arrival-window starts in minutes after midnight. */
export type BookingDay = [string, number[]];

export type BookingPayload = {
  v: 1;
  /** Default language of the page. */
  l: ReportLang;
  /** Business: name, phone (WhatsApp / SMS), site. */
  b: { n: string; p: string; s?: string };
  /** Services the customer can pick. */
  sv: BookingService[];
  /** Offered days and windows. */
  w: BookingDay[];
  /** Arrival window length in minutes. */
  wl: number;
  /** Optional note from the tech, shown on top of the page. */
  m?: string;
  /** Created and expiry dates (YYYY-MM-DD). The link stops working after `x`. */
  c: string;
  x: string;
};

/* ------------------------------------------------------------------ */
/* Free windows                                                        */
/* ------------------------------------------------------------------ */

export type WindowOptions = {
  dayStart: string;
  dayEnd?: string;
  /** Arrival window length (60, 120, 180). */
  windowMinutes: number;
  /** Visit length that has to fit after arriving. */
  durationMin: number;
  now?: Date;
  /** Time off on that day as [start, end) minutes. */
  blocked?: (readonly [number, number])[];
  /** Travel padding kept around existing bookings. */
  buffer?: number;
};

/**
 * Arrival windows on `date` where a visit of `durationMin` could start
 * somewhere inside the window without touching a live appointment, and still
 * finish before the day ends. Windows are laid on a grid from dayStart.
 */
export function freeWindows(list: Appointment[], date: string, opts: WindowOptions): number[] {
  const open = toMinutes(opts.dayStart || "08:00");
  const close = toMinutes(opts.dayEnd ?? DEFAULT_DAY_END);
  const size = Math.max(30, Math.round(opts.windowMinutes) || 120);
  const duration = Math.max(15, Math.round(opts.durationMin) || 60);
  const now = opts.now ?? new Date();
  const today = isoFromDate(now);
  if (date < today) return [];
  // Same-day windows need an hour of notice.
  const earliest = date === today ? Math.max(open, ceilTo(nowMinutes(now) + 60, 5)) : open;
  const pad = Math.max(0, opts.buffer ?? 0);
  const busy = [
    ...list.filter((appt) => appt.date === date && holdsSlot(appt)).map((appt) => [startMinutes(appt) - pad, endMinutes(appt) + pad] as const),
    ...(opts.blocked ?? []),
  ];

  const out: number[] = [];
  for (let start = open; start + Math.min(size, duration) <= close; start += size) {
    if (firstFitIn(busy, start, start + size, duration, Math.max(start, earliest), close) !== null) out.push(start);
  }
  return out;
}

/** First start in [from, to) on a 5-minute grid (plus booking ends) where the visit fits. */
function firstFitIn(
  busy: (readonly [number, number])[],
  from: number,
  to: number,
  duration: number,
  earliest: number,
  close: number,
): number | null {
  const candidates = new Set<number>();
  for (let t = ceilTo(earliest, 5); t < to; t += 5) candidates.add(t);
  for (const [, end] of busy) if (end >= earliest && end < to) candidates.add(end);
  for (const start of [...candidates].sort((a, b) => a - b)) {
    if (start < from) continue;
    const end = start + duration;
    if (end > close) return null;
    if (busy.every(([s, e]) => end <= s || start >= e)) return start;
  }
  return null;
}

/** Start time ("HH:MM") for a booking inside a chosen window, against today's book. */
export function slotInWindow(
  list: Appointment[],
  date: string,
  windowStart: number,
  windowMinutes: number,
  durationMin: number,
  dayEnd = DEFAULT_DAY_END,
): string {
  const busy = list
    .filter((appt) => appt.date === date && holdsSlot(appt))
    .map((appt) => [startMinutes(appt), endMinutes(appt)] as const);
  const fit = firstFitIn(
    busy,
    windowStart,
    windowStart + windowMinutes,
    durationMin,
    windowStart,
    Math.max(toMinutes(dayEnd), windowStart + durationMin),
  );
  return fromMinutes(fit ?? windowStart);
}

/* ------------------------------------------------------------------ */
/* Building a link                                                     */
/* ------------------------------------------------------------------ */

export type BookingLinkOptions = {
  settings: Pick<Settings, "businessName" | "phone" | "site" | "dayStart" | "slotMinutes"> &
    Partial<Pick<Settings, "dayEnd" | "timeOff" | "travelBufferMin">>;
  appointments: Appointment[];
  lang: ReportLang;
  /** How many days ahead to offer, starting today. */
  daysAhead: number;
  serviceIds: string[];
  showPrices: boolean;
  note?: string;
  windowMinutes?: number;
  durationMin?: number;
  saturdays?: boolean;
  sundays?: boolean;
  now?: Date;
};

export const MAX_DAYS_AHEAD = 21;
export const MAX_SERVICES = 12;

const clip = (value: string, max: number) => value.trim().slice(0, max);

export function buildBookingPayload(options: BookingLinkOptions): BookingPayload {
  const now = options.now ?? new Date();
  const today = isoFromDate(now);
  const days = Math.max(1, Math.min(MAX_DAYS_AHEAD, Math.round(options.daysAhead) || 7));
  const windowMinutes = options.windowMinutes ?? 120;
  const durationMin = options.durationMin ?? 60;
  const catalog = catalogVisible();
  const picked = options.serviceIds.flatMap((id) => catalog.find((item) => item.id === id) ?? []).slice(0, MAX_SERVICES);

  const w: BookingDay[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDaysISO(today, i);
    const weekday = parseISO(date).getDay();
    if (weekday === 6 && options.saturdays === false) continue;
    if (weekday === 0 && !options.sundays) continue;
    const starts = freeWindows(options.appointments, date, {
      dayStart: options.settings.dayStart,
      dayEnd: options.settings.dayEnd || undefined,
      blocked: blockedWindows(options.settings.timeOff, date),
      buffer: options.settings.travelBufferMin ?? 0,
      windowMinutes,
      durationMin,
      now,
    });
    if (starts.length) w.push([date, starts]);
  }

  const payload: BookingPayload = {
    v: 1,
    l: options.lang,
    b: {
      n: clip(options.settings.businessName || COMPANY.name, 80),
      p: clip(options.settings.phone, 30),
    },
    sv: picked.map((item) => {
      const service: BookingService = {
        i: item.id,
        n: [clip(item.name.en, 120), clip(item.name.es ?? "", 120), clip(item.name.he ?? "", 120)],
      };
      if (options.showPrices && item.price > 0) service.p = Math.round(item.price * 100) / 100;
      return service;
    }),
    w,
    wl: windowMinutes,
    c: today,
    x: addDaysISO(today, days),
  };
  const site = safeHttpUrl(options.settings.site);
  if (site) payload.b.s = site.slice(0, 200);
  if (options.note?.trim()) payload.m = clip(options.note, 500);
  return payload;
}

export async function buildBookingLink(options: BookingLinkOptions) {
  return bookingLinkFor(buildBookingPayload(options));
}

export async function bookingLinkFor(payload: BookingPayload) {
  return `${appBaseUrl()}${BOOKING_HASH_PREFIX}${await encodeBookingPayload(payload)}`;
}

export function bookingPayloadFromHash(hash: string) {
  return hash.startsWith(BOOKING_HASH_PREFIX) ? hash.slice(BOOKING_HASH_PREFIX.length) : null;
}

/** A link past its expiry date, or with every offered day already gone. */
export function isExpired(payload: BookingPayload, today = todayISO()) {
  return today > payload.x;
}

/** Offered days from today on (old ones drop off when the link is opened later). */
export function liveDays(payload: BookingPayload, now = new Date()): BookingDay[] {
  const today = isoFromDate(now);
  const minutesNow = nowMinutes(now);
  return payload.w
    .filter(([date]) => date >= today)
    .map(([date, starts]): BookingDay => [date, date === today ? starts.filter((s) => s > minutesNow) : starts])
    .filter(([, starts]) => starts.length > 0);
}

export function serviceName(service: BookingService, lang: ReportLang) {
  const [en, es, he] = service.n;
  if (lang === "es") return es || en;
  if (lang === "he") return he || en;
  return en;
}

/* ------------------------------------------------------------------ */
/* Encoding                                                            */
/* ------------------------------------------------------------------ */

function toBase64Url(bytes: Uint8Array) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string) {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new Error("Bad characters");
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function pipe(bytes: Uint8Array<ArrayBuffer>, transform: CompressionStream | DecompressionStream) {
  const stream = new Blob([bytes]).stream().pipeThrough(transform);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Upper bounds so a hostile link cannot make the page chew on megabytes. */
const MAX_ENCODED = 12_000;
const MAX_JSON = 40_000;

export async function encodeBookingPayload(payload: BookingPayload) {
  const json = new TextEncoder().encode(JSON.stringify(payload));
  if (typeof CompressionStream !== "undefined") {
    try {
      return `z${toBase64Url(await pipe(json, new CompressionStream("deflate-raw")))}`;
    } catch {
      /* plain form below */
    }
  }
  return `j${toBase64Url(json)}`;
}

/** Decodes and validates an untrusted booking payload. Throws when it is not one. */
export async function decodeBookingPayload(encoded: string): Promise<BookingPayload> {
  if (encoded.length > MAX_ENCODED) throw new Error("Link too long");
  const kind = encoded[0];
  let bytes = fromBase64Url(encoded.slice(1));
  if (kind === "z") {
    if (typeof DecompressionStream === "undefined") throw new Error("This browser cannot open compressed links");
    bytes = await pipe(bytes, new DecompressionStream("deflate-raw"));
  } else if (kind !== "j") {
    throw new Error("Unknown link format");
  }
  if (bytes.length > MAX_JSON) throw new Error("Link too large");
  const data: unknown = JSON.parse(new TextDecoder().decode(bytes));
  const payload = validateBookingPayload(data);
  if (!payload) throw new Error("Not a booking link");
  return payload;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const isObj = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const str = (value: unknown, max: number): value is string => typeof value === "string" && value.length <= max;
const optStr = (value: unknown, max: number) => value === undefined || str(value, max);
const int = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
const isLang = (value: unknown): value is ReportLang => value === "en" || value === "es" || value === "he";

/**
 * Rebuilds a clean payload from untrusted data: only known keys survive, every
 * field is type- and length-checked, and the site must be a plain http(s) URL.
 */
export function validateBookingPayload(data: unknown): BookingPayload | null {
  if (!isObj(data) || data.v !== 1 || !isLang(data.l)) return null;
  const b = data.b;
  if (!isObj(b) || !str(b.n, 80) || !b.n.trim() || !str(b.p, 30) || !optStr(b.s, 200)) return null;
  if (!/^[\d\s()+.-]*$/.test(b.p)) return null;
  if (!Array.isArray(data.sv) || data.sv.length > MAX_SERVICES) return null;
  if (!Array.isArray(data.w) || data.w.length > MAX_DAYS_AHEAD + 1) return null;
  if (!int(data.wl, 15, 600) || !str(data.c, 10) || !DATE_RE.test(data.c) || !str(data.x, 10) || !DATE_RE.test(data.x))
    return null;
  if (!optStr(data.m, 500)) return null;

  const services: BookingService[] = [];
  for (const raw of data.sv) {
    if (!isObj(raw) || !str(raw.i, 40) || !Array.isArray(raw.n) || raw.n.length !== 3) return null;
    if (!raw.n.every((name) => str(name, 120)) || !(raw.n[0] as string).trim()) return null;
    if (raw.p !== undefined && !(typeof raw.p === "number" && Number.isFinite(raw.p) && raw.p >= 0 && raw.p <= 100_000))
      return null;
    const service: BookingService = { i: raw.i, n: [raw.n[0], raw.n[1], raw.n[2]] as ServiceNames };
    if (typeof raw.p === "number") service.p = raw.p;
    services.push(service);
  }

  const days: BookingDay[] = [];
  for (const raw of data.w) {
    if (!Array.isArray(raw) || raw.length !== 2 || !str(raw[0], 10) || !DATE_RE.test(raw[0])) return null;
    const starts = raw[1];
    if (!Array.isArray(starts) || starts.length > 48 || !starts.every((s) => int(s, 0, 24 * 60 - 1))) return null;
    days.push([raw[0], [...(starts as number[])].sort((x, y) => x - y)]);
  }

  const payload: BookingPayload = {
    v: 1,
    l: data.l,
    b: { n: b.n, p: b.p },
    sv: services,
    w: days,
    wl: data.wl,
    c: data.c,
    x: data.x,
  };
  const site = safeHttpUrl(b.s as string | undefined);
  if (site) payload.b.s = site;
  if (typeof data.m === "string" && data.m.trim()) payload.m = data.m;
  return payload;
}

/* ------------------------------------------------------------------ */
/* Booking requests (customer → business)                              */
/* ------------------------------------------------------------------ */

export type DryerType = "gas" | "electric" | "";

/** Where the customer heard about the business; maps 1:1 onto LeadSource. */
export const HEARD_OPTIONS: LeadSource[] = ["google", "referral", "facebook", "yelp", "thumbtack", "repeat", "other"];

export type BookingRequest = {
  v: 1;
  /** Name, phone, address, apartment / floor. */
  n: string;
  p: string;
  a: string;
  u?: string;
  /** Picked services as [catalog id, English name]. */
  s: [string, string][];
  /** Chosen window: date and start minute, plus its length. Absent means "any time, call me". */
  w?: { d: string; t: number; l: number };
  g?: DryerType;
  o?: string;
  h?: LeadSource;
  /** Language the customer used. */
  l?: ReportLang;
};

const REQUEST_LIMITS = { n: 80, p: 30, a: 200, u: 60, o: 600, svc: 120 };

export function encodeRequest(request: BookingRequest) {
  return toBase64Url(new TextEncoder().encode(JSON.stringify(request)));
}

export function decodeRequest(code: string): BookingRequest | null {
  if (code.length > 6000) return null;
  try {
    const data: unknown = JSON.parse(new TextDecoder().decode(fromBase64Url(code)));
    return validateRequest(data);
  } catch {
    return null;
  }
}

export function validateRequest(data: unknown): BookingRequest | null {
  if (!isObj(data) || data.v !== 1) return null;
  const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");
  const request: BookingRequest = {
    v: 1,
    n: text(data.n, REQUEST_LIMITS.n),
    p: text(data.p, REQUEST_LIMITS.p),
    a: text(data.a, REQUEST_LIMITS.a),
    s: [],
  };
  if (!request.n && !request.p) return null;
  const unit = text(data.u, REQUEST_LIMITS.u);
  if (unit) request.u = unit;
  if (Array.isArray(data.s)) {
    for (const item of data.s.slice(0, MAX_SERVICES)) {
      if (Array.isArray(item) && typeof item[0] === "string" && typeof item[1] === "string") {
        request.s.push([item[0].slice(0, 40), item[1].trim().slice(0, REQUEST_LIMITS.svc)]);
      }
    }
  }
  const w = data.w;
  if (isObj(w) && typeof w.d === "string" && DATE_RE.test(w.d) && int(w.t, 0, 24 * 60 - 1) && int(w.l, 15, 600)) {
    request.w = { d: w.d, t: w.t, l: w.l };
  }
  if (data.g === "gas" || data.g === "electric") request.g = data.g;
  const notes = text(data.o, REQUEST_LIMITS.o);
  if (notes) request.o = notes;
  if (typeof data.h === "string" && (HEARD_OPTIONS as string[]).includes(data.h)) request.h = data.h as LeadSource;
  if (isLang(data.l)) request.l = data.l;
  return request;
}

/** Labels for the human-readable part of the message, in the customer's language. */
export type RequestLabels = {
  intro: string;
  name: string;
  phone: string;
  address: string;
  unit: string;
  services: string;
  when: string;
  anyTime: string;
  dryer: string;
  gas: string;
  electric: string;
  notes: string;
  heard: string;
  heardName: (source: LeadSource) => string;
  windowText: (date: string, start: number, length: number) => string;
  footer: string;
};

/** The WhatsApp / SMS body: readable lines, then the machine line for the app. */
export function requestMessage(request: BookingRequest, labels: RequestLabels, serviceNames: string[]) {
  const lines = [labels.intro, ""];
  lines.push(`${labels.name}: ${request.n}`);
  lines.push(`${labels.phone}: ${request.p}`);
  lines.push(`${labels.address}: ${request.a}`);
  if (request.u) lines.push(`${labels.unit}: ${request.u}`);
  if (serviceNames.length) lines.push(`${labels.services}: ${serviceNames.join(", ")}`);
  lines.push(`${labels.when}: ${request.w ? labels.windowText(request.w.d, request.w.t, request.w.l) : labels.anyTime}`);
  if (request.g) lines.push(`${labels.dryer}: ${request.g === "gas" ? labels.gas : labels.electric}`);
  if (request.o) lines.push(`${labels.notes}: ${request.o}`);
  if (request.h) lines.push(`${labels.heard}: ${labels.heardName(request.h)}`);
  lines.push("", labels.footer, `${REQUEST_MARKER}${encodeRequest(request)}`);
  return lines.join("\n");
}

export type ParsedRequest = {
  request: BookingRequest;
  /** "code" when the machine line decoded, "guess" for a best-effort read of the text. */
  via: "code" | "guess";
};

const LABELS: Record<"n" | "p" | "a" | "u" | "o" | "s" | "w" | "e", RegExp> = {
  n: /^(name|full name|customer|client|contact|nombre(?: completo)?|שם(?: מלא)?)\s*[:：-]\s*(.+)$/i,
  p: /^(phone|phone number|tel|cell|mobile|number|tel[eé]fono|celular|whatsapp|טלפון|נייד|מספר)\s*[:：-]\s*(.+)$/i,
  a: /^(address|addr|service address|location|direcci[oó]n|ubicaci[oó]n|כתובת)\s*[:：-]\s*(.+)$/i,
  s: /^(services?|service needed|servicios?|שירות(?:ים)?)\s*[:：-]\s*(.+)$/i,
  w: /^(when|preferred time|date|cu[aá]ndo|fecha|מתי|מועד)\s*[:：-]\s*(.+)$/i,
  e: /^(e-?mail|correo|מייל|אימייל)\s*[:：-]\s*(.+)$/i,
  u: /^(apt|apartment|unit|floor|apt\s*\/\s*floor|apartamento|piso|apto\.?\s*\/\s*piso|דירה|קומה|דירה\s*\/\s*קומה)\s*[:：-]\s*(.+)$/i,
  o: /^(notes?|comments?|notas?|comentarios?|הערות)\s*[:：-]\s*(.+)$/i,
};

const PHONE_RE = /(\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}|\+\d{1,3}[\s.-]?\d{1,4}[\s.-]?\d{3}[\s.-]?\d{3,4}|\b05\d[\s-]?\d{3}[\s-]?\d{4}\b/;
const UNIT_IN_ADDR = /[,\s]+((?:apt\.?|apartment|unit|suite|ste\.?|fl(?:oor)?\.?|#)\s*[\w-]+)(?=\s*,|\s*$)/i;
const STREET_INLINE =
  /\b\d{1,6}[a-z]?\s+(?:[A-Z][\w.'-]*\s+){1,4}(?:St|Street|Ave|Avenue|Rd|Road|Blvd|Boulevard|Pl|Place|Ct|Court|Ln|Lane|Dr|Drive|Pkwy|Parkway|Way|Ter|Terrace|Hwy|Highway|Loop)\b\.?[^.\n!?]*/;
const NAME_INTRO = /\b(?:my name is|this is|i'?m|me llamo|soy|שמי|קוראים לי)\s+([A-Za-zÀ-ſ֐-׿'.-]+(?:\s+[A-Za-zÀ-ſ֐-׿'.-]+)?)/i;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** "Dec 9", "12/9", "tomorrow" with "10am" / "2:30 pm" / "morning" → a 2-hour window, best effort. */
export function guessWindow(text: string, today = todayISO()): BookingRequest["w"] | undefined {
  const t = text.toLowerCase();
  let date = "";
  const [ty, tm] = today.split("-").map(Number);
  const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const roll = (m: number, d: number) => {
    const guess = iso(ty, m, d);
    return guess < today ? iso(ty + 1, m, d) : guess;
  };
  const named = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})\b/.exec(t);
  const slash = /\b(\d{1,2})\/(\d{1,2})(?:\/\d{2,4})?\b/.exec(t);
  if (named) date = roll(MONTHS.indexOf(named[1]) + 1, Number(named[2]));
  else if (slash && Number(slash[1]) <= 12 && Number(slash[2]) <= 31) date = roll(Number(slash[1]), Number(slash[2]));
  else if (/\b(tomorrow|mañana|מחר)\b/.test(t)) {
    const d = new Date(ty, tm - 1, Number(today.slice(8)) + 1);
    date = iso(d.getFullYear(), d.getMonth() + 1, d.getDate());
  }
  if (!date || !DATE_RE.test(date)) return undefined;
  let start = -1;
  const clock = /\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)/.exec(t);
  if (clock) {
    let h = Number(clock[1]) % 12;
    if (clock[3].startsWith("p")) h += 12;
    start = h * 60 + Number(clock[2] ?? 0);
  } else if (/morning|mañana temprano|בוקר/.test(t)) start = 9 * 60;
  else if (/afternoon|tarde|צהריים/.test(t)) start = 13 * 60;
  else if (/evening|noche|ערב/.test(t)) start = 16 * 60;
  if (start < 0) start = 9 * 60;
  return { d: date, t: Math.min(start, 22 * 60), l: 120 };
}
const STREET_RE = /^\s*\d+[a-z]?(-\d+)?\s+[a-zA-ZÀ-ſ֐-׿]/;

/**
 * Pulls a request out of whatever the tech pasted. The machine line wins; a
 * message that lost it (forwarded, retyped) gets a best-effort read of the
 * labelled lines, then a bare phone number and a street-looking line.
 */
export function parseBookingRequest(text: string): ParsedRequest | null {
  const input = (text || "").slice(0, 20_000);
  const at = input.indexOf(REQUEST_MARKER);
  if (at >= 0) {
    const rest = input.slice(at + REQUEST_MARKER.length);
    const direct = /^\s*([A-Za-z0-9_-]+)/.exec(rest)?.[1];
    const decoded = (direct && decodeRequest(direct)) || decodeRequest(rest.replace(/[^A-Za-z0-9_-]/g, ""));
    if (decoded) return { request: decoded, via: "code" };
  }

  const fields: Partial<Record<keyof typeof LABELS, string>> = {};
  const lines = input
    .replace(/\r/g, "")
    .split("\n")
    .map((line) => line.replace(/^[\s*_~•>-]+|[\s*_~]+$/g, "").trim())
    .filter(Boolean);
  for (const line of lines) {
    if (line.startsWith(REQUEST_MARKER)) continue;
    for (const key of Object.keys(LABELS) as (keyof typeof LABELS)[]) {
      const match = LABELS[key].exec(line);
      if (match && !fields[key]) fields[key] = match[2].trim();
    }
  }
  if (!fields.p) fields.p = PHONE_RE.exec(input)?.[0];
  if (fields.p) fields.p = PHONE_RE.exec(fields.p)?.[0] ?? fields.p;
  if (!fields.a) fields.a = lines.find((line) => STREET_RE.test(line) && !PHONE_RE.test(line));
  // An address mid-sentence: "I'm at 12 Oak St Apt 3B, Staten Island NY. Call me…"
  if (!fields.a) fields.a = STREET_INLINE.exec(input)?.[0].replace(/[\s,]+$/, "");
  // "12 Oak St Apt 3B" → address + unit, when the unit wasn't given on its own line.
  if (fields.a && !fields.u) {
    const unit = UNIT_IN_ADDR.exec(fields.a);
    if (unit) {
      fields.u = unit[1];
      fields.a = (fields.a.slice(0, unit.index) + fields.a.slice(unit.index + unit[0].length)).replace(/\s+,/g, ",").trim();
    }
  }
  // "Hi, this is Dana Cohen…" when there's no Name: line.
  if (!fields.n) fields.n = NAME_INTRO.exec(input)?.[1]?.replace(/[.,!]+$/, "");
  const lower = input.toLowerCase();
  const services: [string, string][] = (fields.s ?? "")
    .split(/[,;+]|\band\b/)
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, MAX_SERVICES)
    .map((name) => ["", name]);
  const heard = HEARD_OPTIONS.find((h) => h !== "other" && h !== "repeat" && lower.includes(h));
  const dryer = /\bgas\b|\bgas dryer|\bde gas\b|גז/.test(lower) ? "gas" : /\belectric\b|eléctric|חשמל/.test(lower) ? "electric" : undefined;
  const notes = [fields.o, fields.e ? `Email: ${fields.e}` : ""].filter(Boolean).join(" · ") || undefined;
  const request = validateRequest({
    v: 1,
    n: fields.n,
    p: fields.p,
    a: fields.a,
    u: fields.u,
    o: notes,
    s: services,
    g: dryer,
    h: heard,
    w: guessWindow(fields.w ?? input),
  });
  if (!request) return null;
  return { request, via: "guess" };
}

/** "12 Oak St" + "Apt 3" → "12 Oak St, Apt 3". */
export function fullAddress(request: Pick<BookingRequest, "a" | "u">) {
  return [request.a, request.u]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(", ");
}

export function windowLabel(start: number, length: number, locale: string) {
  return `${formatMinutes(start, locale)} – ${formatMinutes(start + length, locale)}`;
}

export function formatMinutes(total: number, locale: string) {
  const n = Math.max(0, Math.min(24 * 60 - 1, total));
  return new Date(2000, 0, 1, Math.floor(n / 60), n % 60).toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });
}
