import { catalogItem } from "./content";
import type { FlowBand, Job, Unit } from "./types";

/** Inside area of a 4 in round duct, in square feet. */
export const DUCT_AREA_SQFT = Math.PI * (2 / 12) ** 2;
export const CODE_LIMIT_FT = 35;
export const LINT_CARRY_FPM = 1000;

export function money(n: number) {
  return n.toLocaleString("en-US", { style: "currency", currency: "USD" });
}

export function todayISO() {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export function addYearsISO(iso: string, years: number) {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y || 2026, (m || 1) - 1, d || 1);
  dt.setFullYear(dt.getFullYear() + years);
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  return `${dt.getFullYear()}-${mm}-${dd}`;
}

export function formatISODate(iso: string, locale: string) {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y || 2026, (m || 1) - 1, d || 1);
  return dt.toLocaleDateString(locale, { month: "short", day: "numeric", year: "numeric" });
}

export function formatMonthYear(iso: string, locale: string) {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y || 2026, (m || 1) - 1, d || 1);
  return dt.toLocaleDateString(locale, { month: "long", year: "numeric" });
}

/** Sequential job numbers: the first job is DVS-1001, then DVS-1002, ... */
export function sequentialJobId(counter: number) {
  return `DVS-${1000 + Math.max(1, Math.floor(counter) || 1)}`;
}

export function toCfm(value: number, unit: Unit) {
  if (!Number.isFinite(value)) return 0;
  switch (unit) {
    case "CFM":
      return value;
    case "FPM":
      return value * DUCT_AREA_SQFT;
    case "MPH":
      return value * 88 * DUCT_AREA_SQFT;
    case "km/h":
      return (value / 1.60934) * 88 * DUCT_AREA_SQFT;
  }
}

export function fromCfm(cfm: number, unit: Unit) {
  switch (unit) {
    case "CFM":
      return Math.round(cfm);
    case "FPM":
      return Math.round(cfm / DUCT_AREA_SQFT);
    case "MPH":
      return Math.round((cfm / DUCT_AREA_SQFT / 88) * 10) / 10;
    case "km/h":
      return Math.round(((cfm / DUCT_AREA_SQFT / 88) * 1.60934) * 10) / 10;
  }
}
export function flowFromCfm(cfm: number) {
  const fpm = cfm / DUCT_AREA_SQFT;
  const mph = fpm / 88;
  return {
    cfm: Math.round(cfm),
    fpm: Math.round(fpm),
    mph: Math.round(mph * 10) / 10,
    kmh: Math.round(mph * 1.60934 * 10) / 10,
  };
}

export function flowBand(cfm: number): FlowBand {
  if (cfm >= 160) return "excellent";
  if (cfm >= 120) return "good";
  if (cfm >= 80) return "marginal";
  if (cfm >= 40) return "poor";
  return "critical";
}

export function gainPct(before: number, after: number) {
  if (before > 0 && after >= before) return Math.round(((after - before) / before) * 100);
  if (before === 0 && after > 0) return null;
  if (after < before && before > 0) return Math.round(((after - before) / before) * 100);
  return 0;
}

export function ductLimit(job: Pick<Job, "limitFt">) {
  const n = Number(job.limitFt);
  return Number.isFinite(n) && n > 0 ? n : CODE_LIMIT_FT;
}

export function equivalentLength(job: Pick<Job, "ductFeet" | "elbows90" | "elbows45">) {
  const feet = Number(job.ductFeet) || 0;
  const e90 = Number(job.elbows90) || 0;
  const e45 = Number(job.elbows45) || 0;
  const ded = feet + e90 * 5 + e45 * 2.5;
  return Math.round(ded * 10) / 10;
}

export type PricedLine = {
  id: string;
  name: string;
  price: number;
  catalog: boolean;
};

export function pricedLines(job: Job, lang: "en" | "es" | "he"): PricedLine[] {
  const lines: PricedLine[] = [];
  for (const id of job.catalogOn) {
    const item = catalogItem(id);
    if (!item) continue;
    lines.push({
      id,
      name: item.name[lang],
      price: job.priceOverrides[id] ?? item.price,
      catalog: true,
    });
  }
  for (const custom of job.customItems) {
    lines.push({ id: custom.id, name: custom.name, price: custom.price, catalog: false });
  }
  return lines;
}

export function totals(job: Job) {
  const subtotal = pricedLines(job, "en").reduce((sum, line) => sum + (Number(line.price) || 0), 0);
  const raw = Math.max(0, Number(job.discount) || 0);
  const discount =
    job.discountMode === "pct"
      ? Math.round(subtotal * (Math.min(raw, 100) / 100) * 100) / 100
      : Math.min(raw, subtotal);
  const taxable = Math.max(0, subtotal - discount);
  const taxRate = Math.max(0, Number(job.taxRate) || 0);
  const tax = Math.round(taxable * (taxRate / 100) * 100) / 100;
  const tip = Math.max(0, Number(job.tip) || 0);
  const total = Math.round((taxable + tax + tip) * 100) / 100;
  const deposit = Math.min(total, Math.max(0, Number(job.deposit) || 0));
  return { subtotal, discount, taxRate, tax, tip, total, deposit, balance: Math.max(0, total - deposit) };
}

export function readiness(job: Job) {
  const phoneDigits = job.clientPhone.replace(/\D/g, "").length;
  const checks: { key: string; ok: boolean; weight: number }[] = [
    { key: "missingName", ok: job.clientName.trim().length > 1, weight: 15 },
    { key: "missingAddress", ok: job.clientAddress.trim().length > 3, weight: 15 },
    { key: "missingPhone", ok: phoneDigits >= 10, weight: 10 },
    { key: "missingAir", ok: job.airAfter > 0 && !job.readingsAreSample, weight: 15 },
    { key: "missingWork", ok: job.docKind === "estimate" || job.actions.length > 0, weight: 10 },
    { key: "missingPrice", ok: job.catalogOn.length + job.customItems.length > 0, weight: 15 },
    { key: "missingSig", ok: Boolean(job.signature), weight: 10 },
    { key: "missingPhotos", ok: job.photoBefore.length > 0 && job.photoAfter.length > 0, weight: 10 },
  ];
  const score = checks.reduce((sum, check) => sum + (check.ok ? check.weight : 0), 0);
  return { score, missing: checks.filter((check) => !check.ok).map((check) => check.key) };
}

export function unitStep(unit: Unit) {
  if (unit === "MPH" || unit === "km/h") return 0.5;
  if (unit === "FPM") return 50;
  return 1;
}

export function clampReading(n: number, step: number) {
  if (!Number.isFinite(n)) return 0;
  const decimals = step < 1 ? 1 : 0;
  return Number(Math.min(20000, Math.max(0, n)).toFixed(decimals));
}

export function tagAddress(current: string, tag: string) {
  const town = tag.split(",")[0]?.trim().toLowerCase() ?? "";
  if (!current.trim()) return tag;
  if (town && current.toLowerCase().includes(town)) return current;
  return `${current.replace(/[,\s]+$/, "")}, ${tag}`;
}

export function digitsPhone(raw: string) {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 10) return `1${digits}`;
  return digits;
}

/* ------------------------------------------------------------------ */
/* v4 helpers                                                          */
/* ------------------------------------------------------------------ */

/** Minutes logged on a job's clock; a running span counts up to `now`. */
export function clockMinutes(spans: { start: string; end: string | null }[], now = Date.now()) {
  let ms = 0;
  for (const span of spans) {
    const a = Date.parse(span.start);
    const b = span.end ? Date.parse(span.end) : now;
    if (Number.isFinite(a) && Number.isFinite(b) && b > a) ms += b - a;
  }
  return Math.round(ms / 60000);
}

export function isClockRunning(spans: { end: string | null }[]) {
  return spans.some((span) => span.end === null);
}

export function formatDuration(minutes: number, lang: "en" | "he" = "en") {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (lang === "he") return h > 0 ? `${h}:${String(r).padStart(2, "0")} ש׳` : `${r} דק׳`;
  return h > 0 ? `${h}h ${String(r).padStart(2, "0")}m` : `${r}m`;
}

/** Mean of the main after-reading and any extra traverse points. */
export function traverseAverage(job: Pick<Job, "airAfter" | "traverse">) {
  const points = [job.airAfter, ...(job.traverse ?? [])].filter((n) => Number.isFinite(n) && n > 0);
  if (points.length === 0) return 0;
  return Math.round((points.reduce((a, b) => a + b, 0) / points.length) * 10) / 10;
}

export function addMonthsISO(iso: string, months: number) {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y || 2026, (m || 1) - 1 + months, d || 1);
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  return `${dt.getFullYear()}-${mm}-${dd}`;
}

export function daysBetweenISO(fromIso: string, toIso: string) {
  const [y1, m1, d1] = fromIso.split("-").map(Number);
  const [y2, m2, d2] = toIso.split("-").map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

export function isoFromDate(d: Date) {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

/** Normalized key that ties visits to one client: phone digits, else address. */
export function clientKey(job: Pick<Job, "clientPhone" | "clientAddress" | "clientName">) {
  const digits = job.clientPhone.replace(/\D/g, "").slice(-10);
  if (digits.length >= 7) return `p:${digits}`;
  const addr = job.clientAddress.trim().toLowerCase().replace(/\s+/g, " ");
  if (addr) return `a:${addr}`;
  const name = job.clientName.trim().toLowerCase();
  return name ? `n:${name}` : "";
}

export function moneyShort(n: number) {
  if (Math.abs(n) >= 10000) return `$${(n / 1000).toFixed(1)}k`;
  return `$${Math.round(n).toLocaleString("en-US")}`;
}

export function uid(prefix = "id") {
  return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}
