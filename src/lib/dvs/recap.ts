import { achievements, type Achievement } from "./achievements";
import { areaName, areaOf, hasRealReadings } from "./analytics";
import { latestJobs } from "./book";
import { clientKey, clockMinutes, isoFromDate, todayISO, totals } from "./calc";
import { AREAS } from "./content";
import { proposalValue } from "./proposals";
import { jobMetrics } from "./report";
import type { Campaign, Job, Lead, PayMethod, Proposal, SavedJob, ServicePlan, UiLang } from "./types";

/**
 * "Your season": a year-in-review of the business, built only from what is
 * already in the store. Pure functions, no React, no DOM, so the numbers can
 * be checked on their own. Every section is null when there is nothing honest
 * to say about it, and the story skips that slide.
 */

export type RecapPeriod = "month" | "quarter" | "year" | "all";
export const RECAP_PERIODS: RecapPeriod[] = ["month", "quarter", "year", "all"];

/** Verrazzano-Narrows Bridge main span, in feet. */
export const VERRAZZANO_FT = 4260;
/** Statue of Liberty, ground to torch, in feet. */
export const LIBERTY_FT = 305;
/** Roughly what a household dryer moves through a clear 4 in vent. */
export const DRYER_CFM = 150;

export function periodStart(period: RecapPeriod, today = todayISO()): string | null {
  const [y, m] = today.split("-").map(Number);
  if (period === "month") return `${y}-${String(m).padStart(2, "0")}-01`;
  if (period === "quarter") return `${y}-${String(Math.floor((m - 1) / 3) * 3 + 1).padStart(2, "0")}-01`;
  if (period === "year") return `${y}-01-01`;
  return null;
}

export type RecapInput = {
  archive: SavedJob[];
  leads: Lead[];
  plans: ServicePlan[];
  proposals: Proposal[];
  campaigns: Campaign[];
};

export type RecapPerson = { firstName: string; date: string };

export type RecapStats = {
  period: RecapPeriod;
  start: string | null;
  end: string;
  /** First and last service date actually in the data. */
  firstDate: string | null;
  lastDate: string | null;
  year: number;

  jobs: number;
  minutes: number;
  /** Jobs with a clock, so "hours" is honest about coverage. */
  clockedJobs: number;
  clients: number;
  newClients: number;

  air: null | {
    measured: number;
    cfmGained: number;
    dryersEquivalent: number;
    /** Vents that came in critical or poor and left good or better. */
    rescued: number;
    best: { before: number; after: number; pct: number | null; firstName: string; date: string };
  };

  hazards: null | {
    total: number;
    jobsWithHazards: number;
    byType: { id: string; count: number }[];
    /** The single visit with the most problems found at once. */
    worst: { count: number; ids: string[]; firstName: string; date: string; town: string };
    nests: number;
  };

  duct: null | {
    feet: number;
    bridges: number;
    liberty: number;
    longest: number;
  };

  money: null | {
    revenue: number;
    avgTicket: number;
    tips: number;
    tippedJobs: number;
    bestMonth: { key: string; revenue: number } | null;
    months: { key: string; revenue: number }[];
    methods: { id: PayMethod; count: number; value: number }[];
  };

  rhythm: null | {
    busiestDay: { date: string; jobs: number } | null;
    busiestMonth: { key: string; jobs: number } | null;
    busiestWeekday: { day: number; jobs: number } | null;
    town: { name: string; jobs: number } | null;
    loyal: { firstName: string; visits: number } | null;
    earliest: { hour: number; minute: number } | null;
  };

  growth: null | {
    leadsWon: number;
    leadsTotal: number;
    plansStarted: number;
    plansValue: number;
    proposalsWon: number;
    proposalsValue: number;
    messagesSent: number;
  };

  achievements: Achievement[];
  /** The closest badge not yet earned, as a teaser for next season. */
  nextBadge: Achievement | null;
};

const firstNameOf = (name: string) => name.trim().split(/\s+/)[0] ?? "";

/** Town from a free-text address: "12 Main St, Lakewood, NJ 08701" gives "Lakewood". */
export function townOf(address: string): string {
  const parts = address.split(",").map((part) => part.trim()).filter(Boolean);
  for (let i = parts.length - 1; i >= 1; i--) {
    if (/^(NY|NJ|New York|New Jersey)\b/i.test(parts[i])) {
      const town = parts[i - 1].replace(/\d+/g, "").trim();
      if (town && !/\d/.test(parts[i - 1].slice(0, 2))) return town;
    }
  }
  return "";
}

/** A town name in the UI language: known boroughs get their Hebrew name. */
export function townLabel(town: string, lang: UiLang) {
  if (lang !== "he") return town;
  const hit = AREAS.find((area) => area.en.toLowerCase() === town.toLowerCase());
  return hit ? hit.he : town;
}

function sortedCounts<K>(map: Map<K, number>) {
  return [...map.entries()].sort((a, b) => b[1] - a[1]);
}

function bump<K>(map: Map<K, number>, key: K, by = 1) {
  map.set(key, (map.get(key) ?? 0) + by);
}

function dayOf(iso: string | null | undefined) {
  if (!iso) return "";
  return iso.length === 10 ? iso : isoFromDate(new Date(iso));
}

export function buildRecap(input: RecapInput, period: RecapPeriod, lang: UiLang, today = todayISO()): RecapStats {
  const start = periodStart(period, today);
  const inPeriod = (date: string) => Boolean(date) && (start === null || date >= start) && date <= today;
  const all = latestJobs(input.archive).filter((job) => job.payStatus !== "estimate");
  const jobs = all.filter((job) => inPeriod(job.serviceDate));
  const dates = jobs.map((job) => job.serviceDate).sort();

  // Clients: who was here this period, and who was new (no earlier visit at all).
  const keys = new Set<string>();
  const seenBefore = new Set<string>();
  for (const job of all) if (start && job.serviceDate < start) seenBefore.add(clientKey(job));
  for (const job of jobs) keys.add(clientKey(job));
  keys.delete("");
  const newClients = [...keys].filter((key) => !seenBefore.has(key)).length;

  let minutes = 0;
  let clockedJobs = 0;
  for (const job of jobs) {
    const m = clockMinutes(job.clock);
    if (m > 0) {
      minutes += m;
      clockedJobs++;
    }
  }

  const stats: RecapStats = {
    period,
    start,
    end: today,
    firstDate: dates[0] ?? null,
    lastDate: dates[dates.length - 1] ?? null,
    year: Number(today.slice(0, 4)),
    jobs: jobs.length,
    minutes,
    clockedJobs,
    clients: keys.size,
    newClients,
    air: airSection(jobs),
    hazards: hazardSection(jobs),
    duct: ductSection(jobs),
    money: moneySection(jobs),
    rhythm: rhythmSection(jobs, lang),
    growth: growthSection(input, inPeriod),
    achievements: [],
    nextBadge: null,
  };

  // Badges earned on this period's work alone.
  const periodArchive = input.archive.filter((entry) => inPeriod(entry.job.serviceDate));
  const badges = achievements(periodArchive);
  stats.achievements = badges.filter((badge) => badge.earned);
  stats.nextBadge = badges.filter((badge) => !badge.earned && badge.progress >= 0.4).sort((a, b) => b.progress - a.progress)[0] ?? null;
  return stats;
}

function airSection(jobs: Job[]): RecapStats["air"] {
  const measured = jobs.filter((job) => hasRealReadings(job) && job.airBefore > 0);
  if (measured.length === 0) return null;
  let cfmGained = 0;
  let rescued = 0;
  let best: NonNullable<RecapStats["air"]>["best"] | null = null;
  let bestGain = -Infinity;
  for (const job of measured) {
    const m = jobMetrics(job);
    const gain = m.afterCfm - m.beforeCfm;
    if (gain > 0) cfmGained += gain;
    if ((m.beforeBand === "critical" || m.beforeBand === "poor") && (m.band === "good" || m.band === "excellent")) rescued++;
    if (gain > bestGain) {
      bestGain = gain;
      best = { before: Math.round(m.beforeCfm), after: Math.round(m.afterCfm), pct: m.pct, firstName: firstNameOf(job.clientName), date: job.serviceDate };
    }
  }
  if (!best || cfmGained <= 0) return null;
  cfmGained = Math.round(cfmGained);
  return { measured: measured.length, cfmGained, dryersEquivalent: Math.floor(cfmGained / DRYER_CFM), rescued, best };
}

function hazardSection(jobs: Job[]): RecapStats["hazards"] {
  const counts = new Map<string, number>();
  let worst: NonNullable<RecapStats["hazards"]>["worst"] | null = null;
  let jobsWithHazards = 0;
  for (const job of jobs) {
    if (!job.hazards.length) continue;
    jobsWithHazards++;
    for (const id of job.hazards) bump(counts, id);
    if (!worst || job.hazards.length > worst.count) {
      worst = { count: job.hazards.length, ids: [...job.hazards], firstName: firstNameOf(job.clientName), date: job.serviceDate, town: townOf(job.clientAddress) };
    }
  }
  if (!worst) return null;
  const byType = sortedCounts(counts).map(([id, count]) => ({ id, count }));
  return { total: byType.reduce((sum, row) => sum + row.count, 0), jobsWithHazards, byType, worst, nests: counts.get("h8") ?? 0 };
}

function ductSection(jobs: Job[]): RecapStats["duct"] {
  const lengths = jobs.map((job) => Math.max(0, Number(job.ductFeet) || 0));
  const feet = Math.round(lengths.reduce((a, b) => a + b, 0));
  if (feet <= 0) return null;
  return { feet, bridges: feet / VERRAZZANO_FT, liberty: feet / LIBERTY_FT, longest: Math.max(...lengths) };
}

function moneySection(jobs: Job[]): RecapStats["money"] {
  if (jobs.length === 0) return null;
  const byMonth = new Map<string, number>();
  const methods = new Map<PayMethod, { count: number; value: number }>();
  let revenue = 0;
  let tips = 0;
  let tippedJobs = 0;
  for (const job of jobs) {
    const sum = totals(job);
    revenue += sum.total;
    if (sum.tip > 0) {
      tips += sum.tip;
      tippedJobs++;
    }
    bump(byMonth, job.serviceDate.slice(0, 7), sum.total);
    if (job.payStatus === "paid") {
      const row = methods.get(job.payMethod) ?? { count: 0, value: 0 };
      row.count++;
      row.value += sum.total;
      methods.set(job.payMethod, row);
    }
  }
  if (revenue <= 0) return null;
  const months = [...byMonth.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([key, value]) => ({ key, revenue: Math.round(value) }));
  const top = [...months].sort((a, b) => b.revenue - a.revenue)[0];
  return {
    revenue: Math.round(revenue),
    avgTicket: Math.round(revenue / jobs.length),
    tips: Math.round(tips),
    tippedJobs,
    bestMonth: months.length > 1 && top ? top : null,
    months,
    methods: [...methods.entries()].map(([id, row]) => ({ id, ...row })).sort((a, b) => b.value - a.value),
  };
}

function rhythmSection(jobs: Job[], lang: UiLang): RecapStats["rhythm"] {
  if (jobs.length < 2) return null;
  const perDay = new Map<string, number>();
  const perMonth = new Map<string, number>();
  const perWeekday = new Map<number, number>();
  const perTown = new Map<string, number>();
  const perClient = new Map<string, { name: string; visits: number }>();
  let earliest: { hour: number; minute: number } | null = null;
  for (const job of jobs) {
    bump(perDay, job.serviceDate);
    bump(perMonth, job.serviceDate.slice(0, 7));
    const [y, m, d] = job.serviceDate.split("-").map(Number);
    bump(perWeekday, new Date(y, m - 1, d).getDay());
    const town = townOf(job.clientAddress) || (areaOf(job.clientAddress) !== "other" ? areaName(areaOf(job.clientAddress), "en") : "");
    if (town) bump(perTown, town);
    const key = clientKey(job);
    if (key) {
      const row = perClient.get(key) ?? { name: job.clientName, visits: 0 };
      row.visits++;
      perClient.set(key, row);
    }
    for (const span of job.clock) {
      const t = new Date(span.start);
      if (Number.isNaN(t.getTime())) continue;
      const mins = t.getHours() * 60 + t.getMinutes();
      if (!earliest || mins < earliest.hour * 60 + earliest.minute) earliest = { hour: t.getHours(), minute: t.getMinutes() };
    }
  }
  const [day] = sortedCounts(perDay);
  const [month] = sortedCounts(perMonth);
  const [weekday] = sortedCounts(perWeekday);
  const [town] = sortedCounts(perTown);
  const loyal = [...perClient.values()].sort((a, b) => b.visits - a.visits)[0];
  return {
    busiestDay: day && day[1] > 1 ? { date: day[0], jobs: day[1] } : null,
    busiestMonth: month && perMonth.size > 1 ? { key: month[0], jobs: month[1] } : null,
    busiestWeekday: weekday ? { day: weekday[0], jobs: weekday[1] } : null,
    town: town ? { name: townLabel(town[0], lang), jobs: town[1] } : null,
    loyal: loyal && loyal.visits > 1 && firstNameOf(loyal.name) ? { firstName: firstNameOf(loyal.name), visits: loyal.visits } : null,
    earliest,
  };
}

function growthSection(input: RecapInput, inPeriod: (date: string) => boolean): RecapStats["growth"] {
  const leads = input.leads.filter((lead) => inPeriod(dayOf(lead.createdAt)));
  const leadsWon = leads.filter((lead) => lead.status === "won").length;
  const plans = input.plans.filter((plan) => inPeriod(dayOf(plan.startDate)) && plan.status !== "cancelled");
  const won = input.proposals.filter((p) => p.status === "accepted" && inPeriod(dayOf(p.decidedAt ?? p.createdAt)));
  let messagesSent = 0;
  for (const campaign of input.campaigns) for (const r of campaign.recipients) if (r.sentAt && inPeriod(dayOf(r.sentAt))) messagesSent++;
  const out = {
    leadsWon,
    leadsTotal: leads.length,
    plansStarted: plans.length,
    plansValue: Math.round(plans.reduce((sum, plan) => sum + (Number(plan.price) || 0), 0)),
    proposalsWon: won.length,
    proposalsValue: Math.round(won.reduce((sum, p) => sum + proposalValue(p), 0)),
    messagesSent,
  };
  return out.leadsWon || out.plansStarted || out.proposalsWon || out.messagesSent ? out : null;
}

/** "12.4" style multiplier, or a percentage when below one. */
export function bridgeLine(bridges: number) {
  if (bridges >= 10) return { kind: "times" as const, value: Math.round(bridges).toString() };
  if (bridges >= 1) return { kind: "times" as const, value: (Math.round(bridges * 10) / 10).toString() };
  return { kind: "pct" as const, value: Math.max(1, Math.round(bridges * 100)).toString() };
}

/** Short names for the hazard ids, as the tech would say them out loud. */
export const HAZARD_SHORT: Record<string, { en: string; he: string }> = {
  h1: { en: "Heavy lint", he: "מוך כבד" },
  h2: { en: "Crushed transitions", he: "צינורות מעבר מעוכים" },
  h3: { en: "Foil and vinyl hose", he: "צינורות פויל וויניל" },
  h4: { en: "Stuck dampers", he: "מדפים תקועים" },
  h5: { en: "Clogged bird screens", he: "רשתות סתומות" },
  h6: { en: "Open wall holes", he: "חורים פתוחים בקיר" },
  h7: { en: "Moisture in the duct", he: "לחות בתעלה" },
  h8: { en: "Bird and rodent nests", he: "קינים של ציפורים ומכרסמים" },
  h9: { en: "Disconnected ducts", he: "תעלות מנותקות" },
};

export function hazardShort(id: string, lang: UiLang) {
  const row = HAZARD_SHORT[id];
  return row ? (lang === "he" ? row.he : row.en) : id;
}
