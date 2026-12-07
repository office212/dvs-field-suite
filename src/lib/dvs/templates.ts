import { formatISODate, money, totals } from "./calc";
import type { Appointment, Job, Settings } from "./types";

export type TemplateVars = Record<string, string>;

/** Replace {name}-style placeholders; unknown ones are left visible so the tech notices. */
export function fillTemplate(body: string, vars: TemplateVars) {
  return body.replace(/\{(\w+)\}/g, (whole, key: string) => (key in vars && vars[key] !== "" ? vars[key] : whole));
}

/** Placeholders every template can use. */
export const TEMPLATE_KEYS = ["name", "tech", "biz", "phone", "address", "date", "time", "eta", "job", "total", "balance", "link"] as const;

export function baseVars(settings: Settings): TemplateVars {
  return {
    tech: settings.techName,
    biz: settings.businessName || "Dryer Vent Services",
    phone: settings.phone,
    link: settings.reviewLink,
    eta: "20",
  };
}

export function jobVars(job: Job, settings: Settings): TemplateVars {
  const sum = totals(job);
  return {
    ...baseVars(settings),
    name: job.clientName.trim().split(/\s+/)[0] || "there",
    address: job.clientAddress,
    date: formatISODate(job.serviceDate, "en-US"),
    job: job.id,
    total: money(sum.total),
    balance: money(sum.balance),
  };
}

export function apptVars(appt: Appointment, settings: Settings): TemplateVars {
  return {
    ...baseVars(settings),
    name: appt.clientName.trim().split(/\s+/)[0] || "there",
    address: appt.clientAddress,
    date: formatISODate(appt.date, "en-US"),
    time: appt.time,
  };
}
