import { latestJobs } from "./book";
import { addMonthsISO, clockMinutes, daysBetweenISO, flowBand, isoFromDate, pricedLines, totals } from "./calc";
import { AREAS, catalogItem, HAZARDS } from "./content";
import { jobMetrics } from "./report";
import { tx } from "./tx";
import type { Appointment, Expense, FlowBand, Job, PayMethod, SavedJob, UiLang } from "./types";

/*
 * Pure aggregation over the archive, expenses and appointments. Nothing here
 * touches the store or the DOM, so every function is safe inside useMemo.
 *
 * Money conventions used throughout:
 *  - Estimates are never revenue.
 *  - "Billed" is the job total of paid + due jobs.
 *  - "Collected" is paid totals plus deposits taken on jobs still due.
 *  - "Outstanding" is the open balance on due jobs.
 */

/* ------------------------------------------------------------------ */
/* Dates                                                               */
/* ------------------------------------------------------------------ */

export type RangeId = "30d" | "90d" | "12m" | "ytd" | "all";

export const RANGE_IDS: RangeId[] = ["30d", "90d", "12m", "ytd", "all"];

export function rangeLabel(range: RangeId, lang: UiLang) {
  switch (range) {
    case "30d":
      return tx(lang, "30 days", "30 יום");
    case "90d":
      return tx(lang, "90 days", "90 יום");
    case "12m":
      return tx(lang, "12 months", "12 חודשים");
    case "ytd":
      return tx(lang, "This year", "השנה");
    case "all":
      return tx(lang, "All time", "הכול");
  }
}

/** First day (inclusive) covered by a range, or null for "all". */
export function rangeStart(range: RangeId, today: string): string | null {
  switch (range) {
    case "30d":
      return shiftDays(today, -29);
    case "90d":
      return shiftDays(today, -89);
    case "12m":
      return `${addMonthsISO(today, -11).slice(0, 7)}-01`;
    case "ytd":
      return `${today.slice(0, 4)}-01-01`;
    case "all":
      return null;
  }
}

export function shiftDays(iso: string, days: number) {
  const [y, m, d] = iso.split("-").map(Number);
  return isoFromDate(new Date(y || 2026, (m || 1) - 1, (d || 1) + days));
}

export function daysInMonth(iso: string) {
  const [y, m] = iso.split("-").map(Number);
  return new Date(y || 2026, m || 1, 0).getDate();
}

/** Sunday that starts the calendar week containing `iso` (US week). */
export function weekStart(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y || 2026, (m || 1) - 1, d || 1);
  return shiftDays(iso, -dt.getDay());
}

export function weekdayOf(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y || 2026, (m || 1) - 1, d || 1).getDay();
}

/** Every YYYY-MM from `startIso`'s month through `endIso`'s month. */
export function monthKeys(startIso: string, endIso: string) {
  const keys: string[] = [];
  let cursor = `${startIso.slice(0, 7)}-01`;
  const last = endIso.slice(0, 7);
  while (cursor.slice(0, 7) <= last && keys.length < 240) {
    keys.push(cursor.slice(0, 7));
    cursor = addMonthsISO(cursor, 1);
  }
  return keys;
}

/** Sunday of every week from `startIso`'s week through `endIso`'s week. */
export function weekKeys(startIso: string, endIso: string) {
  const keys: string[] = [];
  let cursor = weekStart(startIso);
  while (cursor <= endIso && keys.length < 120) {
    keys.push(cursor);
    cursor = shiftDays(cursor, 7);
  }
  return keys;
}

export function inRange(date: string, start: string | null, end: string) {
  return (start === null || date >= start) && date <= end;
}

/* ------------------------------------------------------------------ */
/* Money per job                                                       */
/* ------------------------------------------------------------------ */

export function isBillable(job: Job) {
  return job.payStatus !== "estimate";
}

export function jobMoney(job: Job) {
  const sum = totals(job);
  if (job.payStatus === "estimate") return { billed: 0, collected: 0, outstanding: 0, total: sum.total };
  if (job.payStatus === "paid") return { billed: sum.total, collected: sum.total, outstanding: 0, total: sum.total };
  return { billed: sum.total, collected: sum.deposit, outstanding: sum.balance, total: sum.total };
}

/** Readings worth trusting: a real after-reading that isn't the demo sample. */
export function hasRealReadings(job: Job) {
  return job.airAfter > 0 && !job.readingsAreSample;
}

/* ------------------------------------------------------------------ */
/* Areas                                                               */
/* ------------------------------------------------------------------ */

export type AreaId = "si" | "bk" | "qn" | "bx" | "mn" | "nj" | "other";

export const AREA_IDS: AreaId[] = ["si", "bk", "qn", "bx", "mn", "nj", "other"];

export function areaName(id: AreaId, lang: UiLang) {
  if (id === "other") return tx(lang, "Other", "אחר");
  const area = AREAS.find((item) => item.id === id);
  return area ? (lang === "he" ? area.he : area.en) : id;
}

const AREA_WORDS: [AreaId, RegExp][] = [
  ["si", /staten\s*island/i],
  ["bk", /brooklyn/i],
  ["bx", /bronx/i],
  ["qn", /queens|flushing|astoria|jamaica|forest hills|far rockaway|bayside|long island city/i],
  ["mn", /manhattan/i],
  ["nj", /new\s*jersey|\bn\.?j\.?\b/i],
];

/** Borough / state from a free-text address: names first, then the ZIP. */
export function areaOf(address: string): AreaId {
  for (const [id, pattern] of AREA_WORDS) if (pattern.test(address)) return id;
  const zips = address.match(/\b\d{5}\b/g);
  const zip = zips ? zips[zips.length - 1] : "";
  if (!zip) return "other";
  const prefix = Number(zip.slice(0, 3));
  if (prefix === 103) return "si";
  if (prefix === 112) return "bk";
  if (prefix === 104) return "bx";
  if (prefix >= 100 && prefix <= 102) return "mn";
  if ([110, 111, 113, 114, 116].includes(prefix)) return "qn";
  if (zip.startsWith("07") || zip.startsWith("08")) return "nj";
  return "other";
}

/* ------------------------------------------------------------------ */
/* Insights                                                            */
/* ------------------------------------------------------------------ */

export type Kpis = {
  revenue: number;
  collected: number;
  outstanding: number;
  jobs: number;
  estimates: number;
  avgTicket: number;
  collectionRate: number | null;
  avgMinutes: number | null;
  revenuePerHour: number | null;
  expenses: number;
  profit: number;
};

export type Period = "week" | "month";
/** Revenue for one period; `key` is YYYY-MM for months or the Sunday's YYYY-MM-DD for weeks. */
export type MonthBucket = { key: string; paid: number; due: number; jobs: number };
export type CountRow<K extends string = string> = { id: K; label: string; count: number; value: number };
export type AirflowPoint = { key: string; before: number; after: number; n: number };

export type Insights = {
  start: string | null;
  end: string;
  jobs: Job[];
  kpis: Kpis;
  period: Period;
  months: MonthBucket[];
  weekdays: number[];
  areas: CountRow<AreaId>[];
  hazards: CountRow[];
  /** Jobs that could carry hazard findings (billable visits in range). */
  hazardBase: number;
  airflow: AirflowPoint[];
  bands: Record<FlowBand, number>;
  payMethods: CountRow<PayMethod>[];
  addons: CountRow[];
  hours: number[];
};

const PAY_METHODS: PayMethod[] = ["zelle", "cash", "card", "check", "venmo", "cashapp", "paypal", "invoice", "other"];
export const FLOW_BANDS: FlowBand[] = ["critical", "poor", "marginal", "good", "excellent"];

export function buildInsights(
  archive: SavedJob[],
  expenses: Expense[],
  appointments: Appointment[],
  range: RangeId,
  today: string,
  lang: UiLang,
): Insights {
  const allJobs = latestJobs(archive);
  const start = rangeStart(range, today);
  const jobs = allJobs.filter((job) => inRange(job.serviceDate, start, today));
  const billable = jobs.filter(isBillable);

  // Kpis
  let revenue = 0;
  let collected = 0;
  let outstanding = 0;
  let timedMinutes = 0;
  let timedRevenue = 0;
  let timedJobs = 0;
  for (const job of billable) {
    const m = jobMoney(job);
    revenue += m.billed;
    collected += m.collected;
    outstanding += m.outstanding;
    const minutes = clockMinutes(job.clock);
    if (minutes > 0) {
      timedMinutes += minutes;
      timedRevenue += m.billed;
      timedJobs += 1;
    }
  }
  const spent = expenses
    .filter((item) => inRange(item.date, start, today))
    .reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const kpis: Kpis = {
    revenue,
    collected,
    outstanding,
    jobs: billable.length,
    estimates: jobs.length - billable.length,
    avgTicket: billable.length ? revenue / billable.length : 0,
    collectionRate: revenue > 0 ? collected / revenue : null,
    avgMinutes: timedJobs ? timedMinutes / timedJobs : null,
    revenuePerHour: timedMinutes >= 15 ? timedRevenue / (timedMinutes / 60) : null,
    expenses: spent,
    profit: revenue - spent,
  };

  // Revenue over time: weekly buckets for short ranges, monthly otherwise,
  // from the range start (or the first job) to today.
  const firstDate = start ?? billable.reduce((min, job) => (job.serviceDate < min ? job.serviceDate : min), today);
  const period: Period = range === "30d" || range === "90d" ? "week" : "month";
  const periodOf = (iso: string) => (period === "week" ? weekStart(iso) : iso.slice(0, 7));
  const keys = period === "week" ? weekKeys(firstDate, today) : monthKeys(firstDate, today);
  const months: MonthBucket[] = keys.map((key) => ({ key, paid: 0, due: 0, jobs: 0 }));
  const monthIndex = new Map(months.map((bucket, index) => [bucket.key, index]));
  const weekdays = [0, 0, 0, 0, 0, 0, 0];
  const areaTotals = new Map<AreaId, { count: number; value: number }>();
  const payTotals = new Map<PayMethod, { count: number; value: number }>();
  const addonTotals = new Map<string, { label: string; count: number; value: number }>();
  for (const job of billable) {
    const m = jobMoney(job);
    const bucket = months[monthIndex.get(periodOf(job.serviceDate)) ?? -1];
    if (bucket) {
      bucket.paid += m.collected;
      bucket.due += m.outstanding;
      bucket.jobs += 1;
    }
    weekdays[weekdayOf(job.serviceDate)] += 1;

    const area = areaOf(job.clientAddress);
    const areaRow = areaTotals.get(area) ?? { count: 0, value: 0 };
    areaRow.count += 1;
    areaRow.value += m.billed;
    areaTotals.set(area, areaRow);

    if (job.payStatus === "paid") {
      const method = PAY_METHODS.includes(job.payMethod) ? job.payMethod : "other";
      const payRow = payTotals.get(method) ?? { count: 0, value: 0 };
      payRow.count += 1;
      payRow.value += m.billed;
      payTotals.set(method, payRow);
    }

    for (const line of pricedLines(job, lang)) {
      // Cleaning tiers are the job itself, not an add-on.
      if (line.catalog && catalogItem(line.id)?.group !== "addon") continue;
      const key = line.catalog ? line.id : `custom:${line.name.trim().toLowerCase()}`;
      if (!line.name.trim()) continue;
      const row = addonTotals.get(key) ?? { label: line.name.trim(), count: 0, value: 0 };
      row.count += 1;
      row.value += Number(line.price) || 0;
      addonTotals.set(key, row);
    }
  }

  const areas = AREA_IDS.map((id) => ({ id, label: areaName(id, lang), ...(areaTotals.get(id) ?? { count: 0, value: 0 }) }))
    .filter((row) => row.count > 0)
    .sort((a, b) => b.value - a.value);

  const payMethods = PAY_METHODS.map((id) => ({
    id,
    label: payMethodName(id, lang),
    ...(payTotals.get(id) ?? { count: 0, value: 0 }),
  })).filter((row) => row.value > 0);

  const addons = [...addonTotals.entries()]
    .map(([id, row]) => ({ id, ...row }))
    .sort((a, b) => b.count - a.count || b.value - a.value)
    .slice(0, 8);

  // Hazards: share of billable visits where each was found.
  const hazardCounts = new Map<string, number>();
  for (const job of billable) for (const id of new Set(job.hazards)) hazardCounts.set(id, (hazardCounts.get(id) ?? 0) + 1);
  const hazards = HAZARDS.map((hazard) => ({
    id: hazard.id,
    label: hazard.name[lang],
    count: hazardCounts.get(hazard.id) ?? 0,
    value: billable.length ? (hazardCounts.get(hazard.id) ?? 0) / billable.length : 0,
  }))
    .filter((row) => row.count > 0)
    .sort((a, b) => b.count - a.count);

  // Airflow before/after per month, and the after-band spread.
  const airMonths = new Map<string, { before: number; after: number; n: number }>();
  const bands: Record<FlowBand, number> = { critical: 0, poor: 0, marginal: 0, good: 0, excellent: 0 };
  for (const job of jobs) {
    if (!hasRealReadings(job)) continue;
    const metrics = jobMetrics(job);
    bands[flowBand(metrics.afterCfm)] += 1;
    const key = job.serviceDate.slice(0, 7);
    const row = airMonths.get(key) ?? { before: 0, after: 0, n: 0 };
    row.before += metrics.beforeCfm;
    row.after += metrics.afterCfm;
    row.n += 1;
    airMonths.set(key, row);
  }
  const airflow = [...airMonths.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, row]) => ({ key, before: row.before / row.n, after: row.after / row.n, n: row.n }));

  // Busiest booking hours, from appointments that actually happened or are booked.
  const hours = Array.from({ length: 24 }, () => 0);
  for (const appt of appointments) {
    if (appt.status === "cancelled" || appt.status === "noshow") continue;
    if (!inRange(appt.date, start, today)) continue;
    const hour = Number(appt.time.slice(0, 2));
    if (Number.isInteger(hour) && hour >= 0 && hour < 24) hours[hour] += 1;
  }

  return {
    start,
    end: today,
    jobs,
    kpis,
    period,
    months,
    weekdays,
    areas,
    hazards,
    hazardBase: billable.length,
    airflow,
    bands,
    payMethods,
    addons,
    hours,
  };
}

export function payMethodName(method: PayMethod, lang: UiLang) {
  const names: Record<PayMethod, [string, string]> = {
    zelle: ["Zelle", "Zelle"],
    venmo: ["Venmo", "Venmo"],
    cashapp: ["Cash App", "Cash App"],
    paypal: ["PayPal", "PayPal"],
    cash: ["Cash", "מזומן"],
    card: ["Card", "כרטיס"],
    check: ["Check", "צ׳ק"],
    invoice: ["Invoice", "חשבונית"],
    other: ["Other", "אחר"],
  };
  const [en, he] = names[method];
  return tx(lang, en, he);
}

export function bandName(band: FlowBand, lang: UiLang) {
  const names: Record<FlowBand, [string, string]> = {
    critical: ["Critical", "קריטי"],
    poor: ["Poor", "חלש"],
    marginal: ["Marginal", "גבולי"],
    good: ["Good", "טוב"],
    excellent: ["Excellent", "מצוין"],
  };
  const [en, he] = names[band];
  return tx(lang, en, he);
}

const pct = (n: number) => `${Math.round(n * 100)}%`;

/**
 * Three to five plain-language sentences worth acting on. Each finding only
 * appears when there's enough data behind it to mean something.
 */
export function buildFindings(data: Insights, lang: UiLang, weekdayNames: string[]): string[] {
  const out: string[] = [];
  const { kpis } = data;
  if (kpis.jobs === 0) return out;

  const topArea = data.areas[0];
  if (topArea && kpis.revenue > 0 && data.areas.length > 1) {
    out.push(
      tx(lang, "{area} brought {pct} of revenue ({jobs} jobs).", "{area} הביא {pct} מההכנסות ({jobs} עבודות).", {
        area: topArea.label,
        pct: pct(topArea.value / kpis.revenue),
        jobs: topArea.count,
      }),
    );
  }

  const foil = data.hazards.find((row) => row.id === "h3");
  const topHazard = data.hazards[0];
  if (foil && foil.value >= 0.2 && data.hazardBase >= 5) {
    out.push(
      tx(lang, "Foil or vinyl hose found on {pct} of visits — keep semi-rigid transitions on the truck.", "צינור פויל או ויניל נמצא ב־{pct} מהביקורים — כדאי להחזיק צינורות חצי קשיחים ברכב.", {
        pct: pct(foil.value),
      }),
    );
  } else if (topHazard && data.hazardBase >= 5) {
    out.push(
      tx(lang, "Most common finding: {name} ({pct} of visits).", "הממצא הנפוץ ביותר: {name} ({pct} מהביקורים).", {
        name: topHazard.label,
        pct: pct(topHazard.value),
      }),
    );
  }

  if (kpis.collectionRate !== null && kpis.collectionRate < 0.9 && kpis.outstanding > 0) {
    out.push(
      tx(lang, "Only {pct} of billed work is collected — {amount} still open.", "רק {pct} מהעבודה שחויבה נגבתה — {amount} עדיין פתוח.", {
        pct: pct(kpis.collectionRate),
        amount: `$${Math.round(kpis.outstanding).toLocaleString("en-US")}`,
      }),
    );
  } else if (kpis.collectionRate !== null && kpis.collectionRate >= 0.97) {
    out.push(tx(lang, "Collections are clean: {pct} of billed work is paid.", "הגבייה נקייה: {pct} מהעבודה שחויבה שולמה.", { pct: pct(kpis.collectionRate) }));
  }

  const totalWeekday = data.weekdays.reduce((a, b) => a + b, 0);
  if (totalWeekday >= 6) {
    const busiest = data.weekdays.indexOf(Math.max(...data.weekdays));
    const quietest = data.weekdays.indexOf(Math.min(...data.weekdays.slice(1, 6)), 1);
    out.push(
      tx(lang, "{busy} is your busiest day; {quiet} is the slowest weekday — a good day for promos.", "{busy} הוא היום העמוס ביותר; {quiet} הוא היום השקט ביותר באמצע השבוע — זמן טוב למבצעים.", {
        busy: weekdayNames[busiest] ?? "",
        quiet: weekdayNames[quietest] ?? "",
      }),
    );
  }

  const measured = FLOW_BANDS.reduce((sum, band) => sum + data.bands[band], 0);
  if (measured >= 3 && data.airflow.length > 0) {
    const before = data.airflow.reduce((sum, p) => sum + p.before * p.n, 0) / measured;
    const after = data.airflow.reduce((sum, p) => sum + p.after * p.n, 0) / measured;
    const healthy = (data.bands.good + data.bands.excellent) / measured;
    out.push(
      tx(lang, "Average airflow went from {before} to {after} CFM; {pct} of vents left in the good range.", "זרימת האוויר הממוצעת עלתה מ־{before} ל־{after} CFM; {pct} מהתעלות נשארו בטווח התקין.", {
        before: Math.round(before),
        after: Math.round(after),
        pct: pct(healthy),
      }),
    );
  }

  if (kpis.revenuePerHour !== null && out.length < 5) {
    out.push(
      tx(lang, "On-site time earns about {rate} per hour.", "זמן בשטח מכניס בערך {rate} לשעה.", {
        rate: `$${Math.round(kpis.revenuePerHour).toLocaleString("en-US")}`,
      }),
    );
  }

  const topAddon = data.addons[0];
  if (topAddon && out.length < 5) {
    out.push(
      tx(lang, "Top add-on: {name}, sold {count} times.", "התוספת המובילה: {name}, נמכרה {count} פעמים.", {
        name: topAddon.label,
        count: topAddon.count,
      }),
    );
  }

  return out.slice(0, 5);
}

/* ------------------------------------------------------------------ */
/* Home                                                                */
/* ------------------------------------------------------------------ */

export function monthPace(archive: SavedJob[], today: string, goal: number) {
  const monthKey = today.slice(0, 7);
  let revenue = 0;
  let collected = 0;
  let jobs = 0;
  for (const job of latestJobs(archive)) {
    if (!isBillable(job) || job.serviceDate.slice(0, 7) !== monthKey || job.serviceDate > today) continue;
    const m = jobMoney(job);
    revenue += m.billed;
    collected += m.collected;
    jobs += 1;
  }
  const day = Number(today.slice(8, 10)) || 1;
  const days = daysInMonth(today);
  const projected = (revenue / day) * days;
  const progress = goal > 0 ? revenue / goal : 0;
  // How far ahead or behind a straight-line pace to the goal we are today.
  const expectedByNow = goal > 0 ? (goal * day) / days : 0;
  return { revenue, collected, jobs, projected, progress, goal, day, days, gap: revenue - expectedByNow };
}

/** Minutes on the job clock that fell on `today`, across the archive and the job on screen. */
export function clockMinutesOn(today: string, jobs: Job[], now = Date.now()) {
  const seen = new Set<string>();
  let total = 0;
  for (const job of jobs) {
    if (seen.has(job.id)) continue;
    seen.add(job.id);
    const spans = job.clock.filter((span) => isoFromDate(new Date(span.start)) === today);
    total += clockMinutes(spans, now);
  }
  return total;
}

export function receivables(archive: SavedJob[]) {
  return latestJobs(archive)
    .filter((job) => job.payStatus === "due" && totals(job).balance > 0)
    .sort((a, b) => a.serviceDate.localeCompare(b.serviceDate));
}

export function openEstimates(archive: SavedJob[]) {
  return latestJobs(archive)
    .filter((job) => job.payStatus === "estimate")
    .sort((a, b) => a.serviceDate.localeCompare(b.serviceDate));
}

export function personalRecords(archive: SavedJob[], today: string) {
  const byDay = new Map<string, number>();
  let bestRecovery: { pct: number; job: Job } | null = null;
  const thisWeek = weekStart(today);
  const lastWeek = shiftDays(thisWeek, -7);
  let jobsThisWeek = 0;
  let jobsLastWeek = 0;
  for (const job of latestJobs(archive)) {
    if (!isBillable(job)) continue;
    byDay.set(job.serviceDate, (byDay.get(job.serviceDate) ?? 0) + jobMoney(job).billed);
    if (hasRealReadings(job) && job.airBefore > 0) {
      const pct = jobMetrics(job).pct;
      if (pct !== null && (!bestRecovery || pct > bestRecovery.pct)) bestRecovery = { pct, job };
    }
    if (job.serviceDate >= thisWeek && job.serviceDate <= today) jobsThisWeek += 1;
    else if (job.serviceDate >= lastWeek && job.serviceDate < thisWeek) jobsLastWeek += 1;
  }
  let bestDay: { date: string; revenue: number } | null = null;
  for (const [date, revenue] of byDay) if (revenue > 0 && (!bestDay || revenue > bestDay.revenue)) bestDay = { date, revenue };
  return { bestDay, bestRecovery, jobsThisWeek, jobsLastWeek };
}

export function daysAgo(iso: string, today: string) {
  return daysBetweenISO(iso, today);
}

/* ------------------------------------------------------------------ */
/* Deeper insights (year over year, towns, upsell, repeat, forecast)   */
/* ------------------------------------------------------------------ */

/** The same window one year earlier, for year-over-year deltas. Null for "all". */
export function priorYearWindow(range: RangeId, today: string): { start: string; end: string } | null {
  const start = rangeStart(range, today);
  if (!start) return null;
  return { start: addMonthsISO(start, -12), end: addMonthsISO(today, -12) };
}

export type KpiDelta = { revenue: number | null; jobs: number | null; avgTicket: number | null; profit: number | null };

/** Relative change against the same window last year; null where last year had nothing. */
export function yoyDeltas(archive: SavedJob[], expenses: Expense[], range: RangeId, today: string, now: Kpis): KpiDelta | null {
  const window = priorYearWindow(range, today);
  if (!window) return null;
  const jobs = latestJobs(archive).filter((job) => isBillable(job) && inRange(job.serviceDate, window.start, window.end));
  if (jobs.length === 0) return null;
  const revenue = jobs.reduce((sum, job) => sum + jobMoney(job).billed, 0);
  const spent = expenses.filter((e) => inRange(e.date, window.start, window.end)).reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const rel = (a: number, b: number) => (b !== 0 ? (a - b) / Math.abs(b) : null);
  return {
    revenue: rel(now.revenue, revenue),
    jobs: rel(now.jobs, jobs.length),
    avgTicket: rel(now.avgTicket, revenue / jobs.length),
    profit: rel(now.profit, revenue - spent),
  };
}

/** Revenue per calendar month, this year against last year (Jan..Dec). */
export function yearOverYear(archive: SavedJob[], today: string) {
  const year = Number(today.slice(0, 4));
  const rows = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, thisYear: 0, lastYear: 0, jobsThis: 0, jobsLast: 0 }));
  for (const job of latestJobs(archive)) {
    if (!isBillable(job)) continue;
    const y = Number(job.serviceDate.slice(0, 4));
    const m = Number(job.serviceDate.slice(5, 7)) - 1;
    const row = rows[m];
    if (!row) continue;
    if (y === year && job.serviceDate <= today) {
      row.thisYear += jobMoney(job).billed;
      row.jobsThis += 1;
    } else if (y === year - 1) {
      row.lastYear += jobMoney(job).billed;
      row.jobsLast += 1;
    }
  }
  const currentMonth = Number(today.slice(5, 7));
  const ytdThis = rows.slice(0, currentMonth).reduce((sum, r) => sum + r.thisYear, 0);
  // Last year's same stretch, cut at today's day of the month.
  const cut = `${year - 1}${today.slice(4)}`;
  let ytdLast = 0;
  for (const job of latestJobs(archive)) {
    if (isBillable(job) && job.serviceDate.startsWith(String(year - 1)) && job.serviceDate <= cut) ytdLast += jobMoney(job).billed;
  }
  return { year, rows, currentMonth, ytdThis, ytdLast, hasLastYear: rows.some((r) => r.jobsLast > 0) };
}

/** Town or neighborhood from a free-text address: the part before "NY 10314" or the ZIP. */
export function townOf(address: string): string {
  const parts = address
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    // "123 Main St, Staten Island, NY 10314" → "Staten Island"; "…, Bayonne NJ 07002" → "Bayonne".
    for (let i = parts.length - 1; i >= 1; i -= 1) {
      const cleaned = parts[i]
        .replace(/\b\d{5}(-\d{4})?\b/g, "")
        .replace(/\b(NY|NJ|N\.Y\.|N\.J\.|New York|New Jersey|USA|US)\b\.?/gi, "")
        .trim();
      if (cleaned && !/^\d/.test(cleaned) && !/\b(apt|unit|fl|floor|suite|#)\b/i.test(cleaned)) return cleaned.replace(/\s+/g, " ");
    }
  }
  return "";
}

export type TownRow = { id: string; label: string; count: number; value: number; avg: number };

/** Revenue by town, hottest first; towns with no name fall back to the borough. */
export function townHeat(jobs: Job[], lang: UiLang): TownRow[] {
  const map = new Map<string, TownRow>();
  for (const job of jobs) {
    if (!isBillable(job)) continue;
    const town = townOf(job.clientAddress);
    const label = town || areaName(areaOf(job.clientAddress), lang);
    const id = label.toLowerCase();
    const row = map.get(id) ?? { id, label, count: 0, value: 0, avg: 0 };
    row.count += 1;
    row.value += jobMoney(job).billed;
    map.set(id, row);
  }
  return [...map.values()].map((row) => ({ ...row, avg: row.count ? row.value / row.count : 0 })).sort((a, b) => b.value - a.value);
}

/** How often a visit sells something beyond the cleaning itself. */
export function upsellStats(jobs: Job[], lang: UiLang) {
  const billable = jobs.filter(isBillable);
  let withAddon = 0;
  let addonRevenue = 0;
  for (const job of billable) {
    const extras = pricedLines(job, lang).filter((line) => !line.catalog || catalogItem(line.id)?.group === "addon");
    if (extras.length) withAddon += 1;
    addonRevenue += extras.reduce((sum, line) => sum + (Number(line.price) || 0), 0);
  }
  return {
    rate: billable.length ? withAddon / billable.length : null,
    withAddon,
    jobs: billable.length,
    perJob: billable.length ? addonRevenue / billable.length : 0,
    revenue: addonRevenue,
  };
}

function keyOf(job: Job) {
  return job.clientPhone.replace(/\D/g, "").slice(-10) || job.clientAddress.trim().toLowerCase() || job.clientName.trim().toLowerCase() || job.id;
}

/** New vs returning clients in the range, and how many clients ever came back. */
export function repeatStats(archive: SavedJob[], jobs: Job[]) {
  const all = latestJobs(archive).filter(isBillable);
  const firstSeen = new Map<string, string>();
  const visits = new Map<string, number>();
  for (const job of all) {
    const key = keyOf(job);
    const first = firstSeen.get(key);
    if (!first || job.serviceDate < first) firstSeen.set(key, job.serviceDate);
    visits.set(key, (visits.get(key) ?? 0) + 1);
  }
  const inRangeClients = new Map<string, Job>();
  let returningRevenue = 0;
  let revenue = 0;
  for (const job of jobs.filter(isBillable)) {
    const key = keyOf(job);
    const billed = jobMoney(job).billed;
    revenue += billed;
    if ((firstSeen.get(key) ?? job.serviceDate) < job.serviceDate) returningRevenue += billed;
    const seen = inRangeClients.get(key);
    // Keep the client's latest visit in range: a later visit is what makes them "returning".
    if (!seen || seen.serviceDate < job.serviceDate) inRangeClients.set(key, job);
  }
  let returning = 0;
  for (const [key, job] of inRangeClients) if ((firstSeen.get(key) ?? job.serviceDate) < job.serviceDate) returning += 1;
  const clients = visits.size;
  const repeaters = [...visits.values()].filter((n) => n > 1).length;
  return {
    clients: inRangeClients.size,
    returning,
    fresh: inRangeClients.size - returning,
    returningShare: revenue > 0 ? returningRevenue / revenue : null,
    repeatRate: clients ? repeaters / clients : null,
    everClients: clients,
    repeaters,
  };
}

/** Top clients by billed revenue in the range. */
export function topClients(jobs: Job[], limit = 5) {
  const map = new Map<string, { id: string; label: string; count: number; value: number }>();
  for (const job of jobs.filter(isBillable)) {
    const key = keyOf(job);
    const row = map.get(key) ?? { id: key, label: job.clientName.trim() || job.clientAddress.trim() || job.id, count: 0, value: 0 };
    row.count += 1;
    row.value += jobMoney(job).billed;
    map.set(key, row);
  }
  return [...map.values()].sort((a, b) => b.value - a.value).slice(0, limit);
}

/** Estimates that later turned into paid or due work for the same client. */
export function estimateConversion(archive: SavedJob[], jobs: Job[]) {
  const all = latestJobs(archive);
  const estimates = jobs.filter((job) => job.payStatus === "estimate");
  if (estimates.length === 0) return null;
  let won = 0;
  for (const est of estimates) {
    const key = keyOf(est);
    if (all.some((job) => isBillable(job) && keyOf(job) === key && job.serviceDate >= est.serviceDate && job.id !== est.id)) won += 1;
  }
  return { estimates: estimates.length, won, rate: won / estimates.length };
}

/** Discounts given in the range, and their share of list price. */
export function discountStats(jobs: Job[]) {
  let given = 0;
  let list = 0;
  let count = 0;
  for (const job of jobs.filter(isBillable)) {
    const sum = totals(job);
    list += sum.subtotal;
    if (sum.discount > 0) {
      given += sum.discount;
      count += 1;
    }
  }
  return { given, count, share: list > 0 ? given / list : 0 };
}

/** Revenue per weekday (Sun..Sat), to go with the job count. */
export function weekdayRevenue(jobs: Job[]) {
  const out = [0, 0, 0, 0, 0, 0, 0];
  for (const job of jobs.filter(isBillable)) out[weekdayOf(job.serviceDate)] += jobMoney(job).billed;
  return out;
}

/** Start hours from the job clock, for when there are no appointments to read. */
export function clockHours(jobs: Job[]) {
  const hours = Array.from({ length: 24 }, () => 0);
  for (const job of jobs) {
    const first = job.clock[0];
    if (!first) continue;
    const d = new Date(first.start);
    if (!Number.isNaN(d.getTime())) hours[d.getHours()] += 1;
  }
  return hours;
}

/** Average ticket per bucket, null where the bucket had no jobs. */
export function ticketTrend(months: MonthBucket[]) {
  return months.map((bucket) => (bucket.jobs > 0 ? (bucket.paid + bucket.due) / bucket.jobs : null));
}

export type Forecast = {
  month: string;
  booked: { count: number; value: number };
  plans: { count: number; value: number };
  due: { count: number; value: number; rate: number };
  avgTicket: number;
  total: number;
  lastYear: number | null;
};

/**
 * Next month, from what is already known: booked appointments at the average
 * ticket, plan visits at their per-visit value, and clients coming due for
 * their yearly cleaning at the rate past reminders turned into bookings.
 */
export function forecastNextMonth(
  archive: SavedJob[],
  appointments: Appointment[],
  plans: { status: string; price: number; visitsPerYear: number; startDate: string; renewDate: string; autoRenew: boolean; id: string; clientPhone: string }[],
  planVisitDates: (index: number, from: string, to: string) => string[],
  reminderMonths: number,
  today: string,
): Forecast {
  const from = `${addMonthsISO(`${today.slice(0, 7)}-01`, 1).slice(0, 7)}-01`;
  const to = `${from.slice(0, 7)}-${String(daysInMonth(from)).padStart(2, "0")}`;
  const all = latestJobs(archive).filter(isBillable);
  const recent = all.filter((job) => job.serviceDate >= addMonthsISO(today, -6));
  const base = recent.length >= 5 ? recent : all;
  const avgTicket = base.length ? base.reduce((sum, job) => sum + jobMoney(job).billed, 0) / base.length : 0;

  const bookedAppts = appointments.filter((a) => a.date >= from && a.date <= to && a.status !== "cancelled" && a.status !== "noshow");
  const planAppt = (a: Appointment) => a.note.includes("[plan:");
  const booked = { count: bookedAppts.filter((a) => !planAppt(a)).length, value: 0 };
  booked.value = booked.count * avgTicket;

  const plan = { count: 0, value: 0 };
  plans.forEach((p, index) => {
    if (p.status !== "active") return;
    const dates = planVisitDates(index, from, to);
    plan.count += dates.length;
    plan.value += dates.length * (p.price / Math.max(1, p.visitsPerYear));
  });

  // Clients whose yearly cleaning comes due next month and aren't booked yet.
  const bookedPhones = new Set(bookedAppts.map((a) => a.clientPhone.replace(/\D/g, "").slice(-10)).filter(Boolean));
  const planPhones = new Set(plans.filter((p) => p.status === "active").map((p) => p.clientPhone.replace(/\D/g, "").slice(-10)).filter(Boolean));
  const newest = new Map<string, Job>();
  for (const job of all) {
    const key = keyOf(job);
    const known = newest.get(key);
    if (!known || known.serviceDate < job.serviceDate) newest.set(key, job);
  }
  let dueCount = 0;
  let cameBack = 0;
  let cameDue = 0;
  for (const job of newest.values()) {
    const dueDate = addMonthsISO(job.serviceDate, reminderMonths);
    const phone = job.clientPhone.replace(/\D/g, "").slice(-10);
    if (dueDate >= from && dueDate <= to && !(phone && (bookedPhones.has(phone) || planPhones.has(phone)))) dueCount += 1;
  }
  // Rebook rate: of past visits that came due before today, how many were followed by another visit.
  const byClient = new Map<string, string[]>();
  for (const job of all) {
    const key = keyOf(job);
    const list = byClient.get(key) ?? [];
    list.push(job.serviceDate);
    byClient.set(key, list);
  }
  for (const dates of byClient.values()) {
    dates.sort();
    for (let i = 0; i < dates.length; i += 1) {
      const dueDate = addMonthsISO(dates[i], reminderMonths);
      if (dueDate > today) continue;
      cameDue += 1;
      if (dates[i + 1]) cameBack += 1;
    }
  }
  const rate = cameDue >= 5 ? Math.min(0.9, Math.max(0.1, cameBack / cameDue)) : 0.35;
  const due = { count: dueCount, value: dueCount * rate * avgTicket, rate };

  const lyFrom = addMonthsISO(from, -12);
  const lyTo = addMonthsISO(to, -12);
  const ly = all.filter((job) => job.serviceDate >= lyFrom && job.serviceDate <= lyTo);
  return {
    month: from.slice(0, 7),
    booked,
    plans: plan,
    due,
    avgTicket,
    total: booked.value + plan.value + due.value,
    lastYear: ly.length ? ly.reduce((sum, job) => sum + jobMoney(job).billed, 0) : null,
  };
}

/** Months of data behind the insights, as CSV rows. */
export function insightsCsvRows(data: Insights) {
  return data.months.map((bucket) => [bucket.key, bucket.jobs, (bucket.paid + bucket.due).toFixed(2), bucket.paid.toFixed(2), bucket.due.toFixed(2), bucket.jobs ? ((bucket.paid + bucket.due) / bucket.jobs).toFixed(2) : ""]);
}
