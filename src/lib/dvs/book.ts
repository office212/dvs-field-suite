import { addMonthsISO, daysBetweenISO, isoFromDate, todayISO, totals } from "./calc";
import type { Job, SavedJob } from "./types";

/** One entry per job id: the archive keeps the newest save first. */
export function latestJobs(archive: SavedJob[]): Job[] {
  const seen = new Set<string>();
  const jobs: Job[] = [];
  for (const entry of archive) {
    if (seen.has(entry.job.id)) continue;
    seen.add(entry.job.id);
    jobs.push(entry.job);
  }
  return jobs;
}

/** Today's book from the archive: jobs serviced today or saved today, once per job id. */
export function todaysBook(archive: SavedJob[]) {
  const today = todayISO();
  const seen = new Set<string>();
  const jobs: Job[] = [];
  for (const entry of archive) {
    const onDay = entry.job.serviceDate === today || isoFromDate(new Date(entry.savedAt)) === today;
    if (!onDay || seen.has(entry.job.id)) continue;
    seen.add(entry.job.id);
    jobs.push(entry.job);
  }
  let collected = 0;
  let outstanding = 0;
  for (const job of jobs) {
    const total = totals(job).total;
    if (job.payStatus === "paid") collected += total;
    else if (job.payStatus === "due") outstanding += totals(job).balance;
  }
  return { count: jobs.length, collected, outstanding, jobs };
}

/** Repeat cleanings coming due: service date + the reminder interval (default 12 months). */
export function comingDue(archive: SavedJob[], months = 12, windowAhead = 60, windowBehind = 45) {
  const rows: { job: Job; days: number; due: string }[] = [];
  const today = todayISO();
  // Only the most recent visit per client counts: an older visit is not "due"
  // if the same client has been serviced since.
  const newestByClient = new Map<string, Job>();
  for (const job of latestJobs(archive)) {
    const key = job.clientPhone.replace(/\D/g, "").slice(-10) || job.clientAddress.trim().toLowerCase() || job.id;
    const known = newestByClient.get(key);
    if (!known || known.serviceDate < job.serviceDate) newestByClient.set(key, job);
  }
  for (const job of newestByClient.values()) {
    if (job.payStatus === "estimate") continue;
    const due = addMonthsISO(job.serviceDate, months);
    const days = daysBetweenISO(today, due);
    if (days > windowAhead || days < -windowBehind) continue;
    rows.push({ job, days, due });
  }
  return rows.sort((a, b) => a.days - b.days);
}
