import { latestJobs } from "./book";
import { totals } from "./calc";
import { jobMetrics } from "./report";
import type { SavedJob } from "./types";

/**
 * Badges earned from real work. All derived from the job history, so they
 * can't drift out of sync and there's nothing extra to store.
 */
export type Achievement = {
  id: string;
  en: string;
  he: string;
  hintEn: string;
  hintHe: string;
  /** 0..1 toward the next tier (1 once every tier is reached). */
  progress: number;
  current: number;
  /** The next tier's goal, or the top tier's once maxed. */
  goal: number;
  /** True as soon as the first tier is reached: lower tiers count. */
  earned: boolean;
  /** Tiers reached so far (0 = none). */
  tier: number;
  /** How many tiers this badge has. */
  tiers: number;
  /** Every tier's goal, lowest first. */
  goals: number[];
  /** Every tier reached. */
  maxed: boolean;
};

const ROMAN = ["I", "II", "III", "IV", "V", "VI"];

export function tierName(tier: number) {
  return ROMAN[tier - 1] ?? String(tier);
}

function tiered(id: string, en: string, he: string, hintEn: string, hintHe: string, value: number, goals: number[]): Achievement {
  // Aim at the first tier not yet reached; once all are reached, the top one.
  const level = goals.filter((g) => value >= g).length;
  const maxed = level >= goals.length;
  const goal = maxed ? goals[goals.length - 1] : goals[level];
  const floor = level > 0 ? goals[level - 1] : 0;
  const progress = maxed ? 1 : Math.max(0, Math.min(1, (value - floor) / Math.max(1, goal - floor)));
  const suffix = level > 0 ? ` ${tierName(level)}` : "";
  return {
    id,
    en: `${en}${suffix}`,
    he: `${he}${suffix}`,
    hintEn: hintEn.replace("{n}", goal.toLocaleString("en-US")),
    hintHe: hintHe.replace("{n}", goal.toLocaleString("en-US")),
    progress,
    current: value,
    goal,
    earned: level > 0,
    tier: level,
    tiers: goals.length,
    goals,
    maxed,
  };
}

export function achievements(archive: SavedJob[]): Achievement[] {
  const jobs = latestJobs(archive).filter((job) => job.payStatus !== "estimate");
  const revenue = jobs.reduce((sum, job) => sum + totals(job).total, 0);
  const perDay = new Map<string, number>();
  for (const job of jobs) perDay.set(job.serviceDate, (perDay.get(job.serviceDate) ?? 0) + 1);
  const busiest = Math.max(0, ...perDay.values());
  const bestRecovery = Math.max(0, ...jobs.map((job) => jobMetrics(job).pct ?? 0));
  const nests = jobs.filter((job) => job.hazards.includes("h8")).length;
  const roofs = jobs.filter((job) => job.termination === "roof" || job.termination === "wall3").length;
  const signed = jobs.filter((job) => job.signature && job.photoBefore.length && job.photoAfter.length).length;
  const earlyStarts = jobs.filter((job) => job.clock.some((span) => new Date(span.start).getHours() < 8)).length;
  const foil = jobs.filter((job) => job.hazards.includes("h3") && job.actions.includes("a3")).length;
  const gas = jobs.filter((job) => job.dryer === "gas" && job.coPpm >= 0 && job.actions.includes("a7")).length;
  const upsells = jobs.filter((job) => job.customItems.length > 0 || job.catalogOn.length > 1).length;
  const reviews = jobs.filter((job) => job.reviewAskedAt).length;
  const tipped = jobs.filter((job) => totals(job).tip > 0).length;
  const seen = new Map<string, number>();
  for (const job of jobs) {
    const key = job.clientPhone.replace(/\D/g, "").slice(-10) || job.clientAddress.trim().toLowerCase();
    if (key) seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  const regulars = [...seen.values()].filter((n) => n > 1).length;

  // Longest run of consecutive days with at least one job.
  const days = [...perDay.keys()].sort();
  let streak = 0;
  let run = 0;
  let prev = 0;
  for (const day of days) {
    const t = Date.parse(`${day}T12:00:00`);
    run = prev && Math.round((t - prev) / 86_400_000) === 1 ? run + 1 : 1;
    streak = Math.max(streak, run);
    prev = t;
  }

  return [
    tiered("jobs", "Vents cleaned", "תעלות נוקו", "{n} jobs", "{n} עבודות", jobs.length, [1, 10, 50, 100, 250]),
    tiered("revenue", "Money maker", "מכונת כסף", "${n} billed", "${n} חשבונות", Math.round(revenue), [1000, 10000, 25000, 50000, 100000]),
    tiered("busy", "Marathon day", "יום מרתון", "{n} jobs in one day", "{n} עבודות ביום אחד", busiest, [3, 5, 7]),
    tiered("streak", "On a roll", "ברצף", "{n} days in a row", "{n} ימים ברצף", streak, [3, 5, 10]),
    tiered("recovery", "Airflow hero", "גיבור הזרימה", "+{n}% recovery on one job", "+{n}% שיפור בעבודה אחת", Math.round(bestRecovery), [100, 200, 400]),
    tiered("nests", "Nest buster", "מפרק קינים", "{n} bird nests removed", "{n} קינים פונו", nests, [1, 5, 15]),
    tiered("roofs", "Head for heights", "בלי פחד גבהים", "{n} roof or 3rd-floor jobs", "{n} עבודות גג או קומה 3", roofs, [1, 10, 25]),
    tiered("paper", "Paper trail", "תיעוד מושלם", "{n} jobs signed with before/after photos", "{n} עבודות חתומות עם תמונות לפני/אחרי", signed, [5, 25, 100]),
    tiered("foil", "Foil hunter", "צייד הפויל", "{n} foil hoses replaced", "{n} צינורות פויל הוחלפו", foil, [5, 25, 75]),
    tiered("early", "Early bird", "משכים קום", "{n} jobs started before 8 am", "{n} עבודות שהתחילו לפני 8", earlyStarts, [1, 10, 30]),
    tiered("gas", "Gas guardian", "שומר הגז", "{n} gas lines verified", "{n} חיבורי גז נבדקו", gas, [5, 25, 75]),
    tiered("upsell", "Upsell pro", "מלך התוספות", "{n} jobs with an add-on", "{n} עבודות עם תוספת", upsells, [5, 25, 100]),
    tiered("reviews", "Word of mouth", "פה לאוזן", "{n} review requests sent", "{n} בקשות ביקורת נשלחו", reviews, [5, 25, 100]),
    tiered("tips", "Crowd favorite", "אהוב הלקוחות", "{n} jobs with a tip", "{n} עבודות עם טיפ", tipped, [3, 15, 50]),
    tiered("regulars", "Regulars", "לקוחות קבועים", "{n} clients who came back", "{n} לקוחות שחזרו", regulars, [3, 15, 50]),
  ];
}
