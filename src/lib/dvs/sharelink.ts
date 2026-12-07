import { ACTIONS, byId, COMPANY, DRYERS, HAZARDS, TERMINATIONS } from "./content";
import { addMonthsISO, pricedLines, totals } from "./calc";
import { linkPayHandles, type LinkPayHandles } from "./payments";
import { jobMetrics } from "./report";
import type { Job, ReportLang, Settings, Unit } from "./types";

/**
 * Digital certificate links.
 *
 * Everything the customer page needs travels inside the URL hash, so the link
 * works without a server and the hash never reaches GitHub Pages' logs. The
 * payload is compact JSON, deflate-compressed when the browser can, then
 * base64url. Photos and the signature image never go in; the customer's house
 * number and street are dropped so a forwarded link does not expose an address.
 *
 * Wire format (short keys keep the link short; see CertPayload below):
 *   #c=z<base64url of deflate-raw(JSON)>   compressed
 *   #c=j<base64url of JSON>                 plain fallback
 */

export const HASH_PREFIX = "#c=";
const PUBLIC_BASE = "https://office212.github.io/dvs-field-suite/";

export type Safety = "resolved" | "maintained" | "restricted";
const SAFETY_CODES: Record<Safety, string> = { resolved: "r", maintained: "m", restricted: "x" };

export type CertPayload = {
  /** Format version. */
  v: 1;
  /** Language the names below were written in. */
  l: ReportLang;
  /** "c" certificate, "e" estimate. */
  k: "c" | "e";
  /** Business: name, phone, site, review link, license, technician. */
  b: { n: string; p: string; s?: string; r?: string; c?: string; t?: string };
  /** Job id and service date (YYYY-MM-DD). */
  i: string;
  d: string;
  /** Client first name and town ("Staten Island, NY"). */
  c?: string;
  w?: string;
  /** Termination and dryer names, already in the payload language. */
  tm?: string;
  dr?: string;
  /** Readings in the job's unit, then both converted to CFM. */
  u: Unit;
  a: [number, number];
  f: [number, number];
  /** Percent gain; null when airflow went from nothing to something. */
  g: number | null;
  /** Safety verdict: r resolved, m maintained, x restricted. */
  s: string;
  /** Hazard and action names. */
  h: string[];
  x: string[];
  /** Technician notes, only when the tech chose to include them. */
  n?: string;
  /** Money, only when the job shows pricing. */
  m?: {
    /** [name, price] per line. */
    l: [string, number][];
    /** Discount, tax, tax rate, tip, total, deposit, balance. */
    dc?: number;
    tx?: number;
    tr?: number;
    tp?: number;
    t: number;
    dp?: number;
    b: number;
  };
  /** Pay status: p paid, d due, e estimate. */
  p: "p" | "d" | "e";
  /** Next cleaning due, YYYY-MM. */
  nx: string;
  /** 1 when the customer signed on site. */
  sg?: 1;
  /** Ways to pay, only while a balance is open (see payments.linkPayHandles). */
  py?: LinkPayHandles;
};

export function safetyOf(code: string): Safety {
  if (code === "r") return "resolved";
  if (code === "m") return "maintained";
  return "restricted";
}

/** First word of the client's name; enough for a greeting. */
export function firstName(full: string) {
  return full.trim().split(/\s+/)[0] ?? "";
}

const STREET_LINE = /^\s*\d+[a-z]?(-\d+)?\s+\S/i;
const UNIT_LINE = /^\s*(apt|apartment|unit|suite|ste|fl|floor|#)\b/i;
const STREET_SUFFIX =
  /\b(st|street|ave|avenue|av|rd|road|blvd|boulevard|pl|place|ln|lane|dr|drive|ct|court|way|ter|terrace|pkwy|parkway|hwy|highway)\.?$/i;
const ZIP = /\b\d{5}(-\d{4})?\b/g;

/**
 * "12 Oak St, Apt 3, Staten Island, NY 10301" becomes "Staten Island, NY".
 * Without commas, fall back to a known service area named in the address,
 * and give up (empty) rather than leak a street.
 */
export function townOnly(address: string) {
  const parts = address
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length > 1) {
    const kept = parts
      .filter((part) => !STREET_LINE.test(part) && !UNIT_LINE.test(part))
      .map((part) => part.replace(ZIP, "").replace(/\s+/g, " ").trim())
      .filter(Boolean);
    // A numberless street ("Oak Street, Brooklyn, NY") still goes.
    if (kept[0] === parts[0] && STREET_SUFFIX.test(parts[0])) kept.shift();
    return kept.join(", ");
  }
  const lower = address.toLowerCase();
  for (const town of ["Staten Island", "Brooklyn", "Queens", "Bronx", "Manhattan", "New Jersey"]) {
    if (lower.includes(town.toLowerCase())) return town;
  }
  return "";
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function buildCertPayload(
  job: Job,
  settings: Settings,
  lang: ReportLang,
  options: { includeNotes?: boolean } = {},
): CertPayload {
  const metrics = jobMetrics(job);
  const optional = (value: string) => value.trim() || undefined;
  const payload: CertPayload = {
    v: 1,
    l: lang,
    k: job.docKind === "estimate" ? "e" : "c",
    b: {
      n: settings.businessName.trim() || COMPANY.name,
      p: settings.phone.trim(),
      s: optional(settings.site),
      r: optional(settings.reviewLink),
      c: optional(settings.licenseNo ?? ""),
      t: optional(settings.techName),
    },
    i: job.id,
    d: job.serviceDate,
    c: optional(firstName(job.clientName)),
    w: optional(townOnly(job.clientAddress)),
    tm: byId(TERMINATIONS, job.termination)?.name[lang],
    dr: byId(DRYERS, job.dryer)?.name[lang],
    u: job.unit,
    a: [job.airBefore, job.airAfter],
    f: [Math.round(metrics.beforeCfm), Math.round(metrics.afterCfm)],
    g: metrics.pct,
    s: SAFETY_CODES[metrics.safety],
    h: job.hazards.flatMap((id) => byId(HAZARDS, id)?.name[lang] ?? []),
    x: job.actions.flatMap((id) => byId(ACTIONS, id)?.name[lang] ?? []),
    p: job.payStatus === "paid" ? "p" : job.payStatus === "due" ? "d" : "e",
    nx: addMonthsISO(job.serviceDate, settings.reminderMonths > 0 ? settings.reminderMonths : 12).slice(0, 7),
  };
  if (options.includeNotes && job.notes.trim()) payload.n = job.notes.trim();
  if (job.signature) payload.sg = 1;
  if (job.showPricing) {
    const sum = totals(job);
    payload.m = {
      l: pricedLines(job, lang).map((line) => [line.name, round2(Number(line.price) || 0)]),
      t: sum.total,
      b: job.payStatus === "paid" ? 0 : sum.balance,
    };
    if (sum.discount > 0) payload.m.dc = sum.discount;
    if (sum.tax > 0) {
      payload.m.tx = sum.tax;
      payload.m.tr = sum.taxRate;
    }
    if (sum.tip > 0) payload.m.tp = sum.tip;
    if (sum.deposit > 0) payload.m.dp = sum.deposit;
    // The customer can pay the open balance straight from the link.
    if (payload.p === "d" && payload.m.b > 0) {
      const handles = linkPayHandles(settings);
      if (handles) payload.py = handles;
    }
  }
  return payload;
}

/* ------------------------------------------------------------------ */
/* Encoding                                                            */
/* ------------------------------------------------------------------ */

function toBase64Url(bytes: Uint8Array) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string) {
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

export async function encodePayload(payload: CertPayload) {
  const json = new TextEncoder().encode(JSON.stringify(payload));
  if (typeof CompressionStream !== "undefined") {
    try {
      return `z${toBase64Url(await pipe(json, new CompressionStream("deflate-raw")))}`;
    } catch {
      /* fall through to the plain form */
    }
  }
  return `j${toBase64Url(json)}`;
}

/** Decodes and checks a payload. Throws on anything that is not a certificate. */
export async function decodePayload(encoded: string): Promise<CertPayload> {
  const kind = encoded[0];
  let bytes = fromBase64Url(encoded.slice(1));
  if (kind === "z") {
    if (typeof DecompressionStream === "undefined") throw new Error("This browser cannot open compressed links");
    bytes = await pipe(bytes, new DecompressionStream("deflate-raw"));
  } else if (kind !== "j") {
    throw new Error("Unknown link format");
  }
  const data: unknown = JSON.parse(new TextDecoder().decode(bytes));
  if (!isPayload(data)) throw new Error("Not a certificate");
  return data;
}

function isPayload(data: unknown): data is CertPayload {
  if (!data || typeof data !== "object") return false;
  const p = data as Record<string, unknown>;
  const num = (value: unknown) => typeof value === "number" && Number.isFinite(value);
  const optNum = (value: unknown) => value === undefined || num(value);
  const optStr = (value: unknown) => value === undefined || typeof value === "string";
  const pair = (value: unknown) => Array.isArray(value) && value.length === 2 && value.every(num);
  const strings = (value: unknown) => Array.isArray(value) && value.every((s) => typeof s === "string");
  const business = (value: unknown) => {
    if (!value || typeof value !== "object") return false;
    const b = value as Record<string, unknown>;
    return typeof b.n === "string" && typeof b.p === "string" && optStr(b.s) && optStr(b.r) && optStr(b.c) && optStr(b.t);
  };
  const moneyBlock = (value: unknown) => {
    if (value === undefined) return true;
    if (!value || typeof value !== "object") return false;
    const m = value as Record<string, unknown>;
    const lines =
      Array.isArray(m.l) &&
      m.l.every((line) => Array.isArray(line) && line.length === 2 && typeof line[0] === "string" && num(line[1]));
    return lines && num(m.t) && num(m.b) && [m.dc, m.tx, m.tr, m.tp, m.dp].every(optNum);
  };
  const payBlock = (value: unknown) => {
    if (value === undefined) return true;
    if (!value || typeof value !== "object") return false;
    const h = value as Record<string, unknown>;
    return [h.c, h.z, h.v, h.a, h.p, h.k].every(optStr) && optNum(h.f);
  };
  return (
    p.v === 1 &&
    (p.l === "en" || p.l === "es" || p.l === "he") &&
    (p.k === "c" || p.k === "e") &&
    business(p.b) &&
    typeof p.i === "string" &&
    typeof p.d === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(p.d) &&
    optStr(p.c) &&
    optStr(p.w) &&
    optStr(p.tm) &&
    optStr(p.dr) &&
    optStr(p.n) &&
    typeof p.u === "string" &&
    pair(p.a) &&
    pair(p.f) &&
    (p.g === null || num(p.g)) &&
    typeof p.s === "string" &&
    strings(p.h) &&
    strings(p.x) &&
    moneyBlock(p.m) &&
    payBlock(p.py) &&
    (p.p === "p" || p.p === "d" || p.p === "e") &&
    typeof p.nx === "string" &&
    /^\d{4}-\d{2}$/.test(p.nx)
  );
}

/** The app's own address, so links work on localhost and custom domains too. */
export function appBaseUrl() {
  if (typeof location === "undefined" || !/^https?:$/.test(location.protocol)) return PUBLIC_BASE;
  return `${location.origin}${location.pathname}`;
}

export async function linkForPayload(payload: CertPayload) {
  return `${appBaseUrl()}${HASH_PREFIX}${await encodePayload(payload)}`;
}

export async function buildShareLink(job: Job, settings: Settings, lang: ReportLang, options: { includeNotes?: boolean } = {}) {
  return linkForPayload(buildCertPayload(job, settings, lang, options));
}

/** The encoded payload in a hash like "#c=z...", or null. */
export function payloadFromHash(hash: string) {
  return hash.startsWith(HASH_PREFIX) ? hash.slice(HASH_PREFIX.length) : null;
}

/** Only http(s) links from a payload may become hrefs. */
export function safeHttpUrl(raw: string | undefined) {
  const value = raw?.trim();
  if (!value) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(withScheme);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}
