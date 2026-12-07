import { addMonthsISO, daysBetweenISO, formatISODate, isoFromDate, money, todayISO, uid } from "./calc";
import { toCsv } from "./exporters";
import { nextFreeSlot, newAppointment } from "./scheduling";
import type { Appointment, PlanStatus, PlanTier, ServicePlan, Settings } from "./types";

/**
 * Pure helpers behind the Plans screen: tier defaults, when each plan's
 * visits fall, the recurring-revenue numbers and the batch scheduler.
 */

export const PLAN_TIERS: PlanTier[] = ["basic", "plus", "landlord"];
export const PLAN_STATUSES: PlanStatus[] = ["active", "paused", "cancelled"];

/** Sensible starting points; every number stays editable on the plan itself. */
export const TIER_DEFAULTS: Record<PlanTier, { price: number; visitsPerYear: number; units: number; unitPrice: number }> = {
  basic: { price: 159, visitsPerYear: 1, units: 1, unitPrice: 159 },
  plus: { price: 279, visitsPerYear: 2, units: 1, unitPrice: 279 },
  landlord: { price: 89 * 6, visitsPerYear: 1, units: 6, unitPrice: 89 },
};

export const TIER_NAME: Record<PlanTier, { en: string; he: string }> = {
  basic: { en: "Basic", he: "בסיסי" },
  plus: { en: "Plus", he: "פלוס" },
  landlord: { en: "Landlord", he: "בעל נכס" },
};

/** What each tier covers, in the words used in the renewal message and summary. */
export const TIER_COVERS: Record<PlanTier, { en: string; he: string }> = {
  basic: { en: "Yearly dryer vent cleaning with airflow test", he: "ניקוי צנרת מייבש שנתי עם בדיקת זרימה" },
  plus: { en: "Two cleanings a year, exterior hood service and CO check", he: "שני ניקויים בשנה, טיפול בכיסוי החיצוני ובדיקת CO" },
  landlord: { en: "Every unit in the building on one schedule", he: "כל הדירות בבניין בלוח זמנים אחד" },
};

export const PLAN_MARK = (id: string) => `[plan:${id}]`;

export function newPlan(tier: PlanTier = "basic", partial: Partial<ServicePlan> = {}, today = todayISO()): ServicePlan {
  const d = TIER_DEFAULTS[tier];
  const startDate = partial.startDate ?? today;
  return {
    id: uid("pl"),
    clientName: "",
    clientPhone: "",
    clientAddress: "",
    tier,
    price: d.price,
    visitsPerYear: d.visitsPerYear,
    units: d.units,
    startDate,
    renewDate: addMonthsISO(startDate, 12),
    status: "active",
    autoRenew: true,
    note: "",
    createdAt: new Date().toISOString(),
    ...partial,
  };
}

/** Switch tier and take its defaults, keeping the client and dates. */
export function withTier(plan: ServicePlan, tier: PlanTier): ServicePlan {
  const d = TIER_DEFAULTS[tier];
  const units = tier === "landlord" ? Math.max(2, plan.units > 1 ? plan.units : d.units) : 1;
  return { ...plan, tier, units, visitsPerYear: d.visitsPerYear, price: tier === "landlord" ? units * d.unitPrice : d.price };
}

export function unitPrice(plan: Pick<ServicePlan, "price" | "units">) {
  return plan.units > 0 ? Math.round((plan.price / plan.units) * 100) / 100 : plan.price;
}

/* ------------------------------------------------------------------ */
/* Visit dates                                                         */
/* ------------------------------------------------------------------ */

function addDaysISO(iso: string, days: number) {
  const [y, m, d] = iso.split("-").map(Number);
  return isoFromDate(new Date(y, m - 1, d + days));
}

/** The k-th visit after the start, spread evenly over each 12 months. */
function visitDate(startDate: string, visitsPerYear: number, k: number) {
  const v = Math.max(1, Math.round(visitsPerYear));
  if (12 % v === 0) return addMonthsISO(startDate, (12 / v) * k);
  const year = Math.floor(k / v);
  const within = k % v;
  return addDaysISO(addMonthsISO(startDate, 12 * year), Math.round((365 / v) * within));
}

/**
 * Visit dates for a plan between `from` and `to` (inclusive). Visits run from
 * the start date up to the renewal date; a plan on auto-renew keeps going.
 */
export function planVisits(plan: ServicePlan, from: string, to: string) {
  const dates: string[] = [];
  if (plan.status !== "active") return dates;
  const end = plan.autoRenew ? to : plan.renewDate < to ? addDaysISO(plan.renewDate, -1) : to;
  for (let k = 0; k < 500; k += 1) {
    const date = visitDate(plan.startDate, plan.visitsPerYear, k);
    if (date > end) break;
    if (date >= from) dates.push(date);
  }
  return dates;
}

/** Next visit on or after today; null for plans that aren't running. */
export function nextVisit(plan: ServicePlan, today = todayISO()) {
  if (plan.status !== "active") return null;
  return planVisits(plan, today, addMonthsISO(today, 13))[0] ?? null;
}

export function daysToRenew(plan: ServicePlan, today = todayISO()) {
  return daysBetweenISO(today, plan.renewDate);
}

/** Active or paused plans renewing within `days` (overdue ones included). */
export function renewalsDue(plans: ServicePlan[], days = 30, today = todayISO()) {
  return plans
    .filter((plan) => plan.status !== "cancelled" && daysToRenew(plan, today) <= days)
    .sort((a, b) => a.renewDate.localeCompare(b.renewDate));
}

/** Push the renewal a year out. Only the date changes. */
export function renewed(plan: ServicePlan): ServicePlan {
  return { ...plan, renewDate: addMonthsISO(plan.renewDate, 12) };
}

/* ------------------------------------------------------------------ */
/* KPIs                                                                */
/* ------------------------------------------------------------------ */

export function planKpis(plans: ServicePlan[], today = todayISO()) {
  const active = plans.filter((plan) => plan.status === "active");
  const arr = active.reduce((sum, plan) => sum + (plan.price || 0), 0);
  return {
    active: active.length,
    paused: plans.filter((plan) => plan.status === "paused").length,
    churned: plans.filter((plan) => plan.status === "cancelled").length,
    arr,
    mrr: Math.round((arr / 12) * 100) / 100,
    avg: active.length ? Math.round((arr / active.length) * 100) / 100 : 0,
    renewals: renewalsDue(plans, 30, today).length,
    visitsPerYear: active.reduce((sum, plan) => sum + plan.visitsPerYear, 0),
  };
}

/* ------------------------------------------------------------------ */
/* Batch scheduling                                                    */
/* ------------------------------------------------------------------ */

/** A booked plan visit moved by up to this many days still counts as that visit. */
const SAME_VISIT_DAYS = 14;

export type PlannedVisit = { plan: ServicePlan; date: string; existing: Appointment | null };

export function visitMinutes(plan: ServicePlan) {
  if (plan.tier === "landlord") return Math.min(480, Math.max(60, plan.units * 45));
  return plan.tier === "plus" ? 90 : 60;
}

/** Every plan visit due in the window, each paired with its appointment if one is already booked. */
export function visitsInWindow(plans: ServicePlan[], appointments: Appointment[], days = 60, today = todayISO()): PlannedVisit[] {
  const to = addDaysISO(today, days);
  const out: PlannedVisit[] = [];
  for (const plan of plans) {
    const mark = PLAN_MARK(plan.id);
    const booked = appointments.filter((appt) => appt.note.includes(mark));
    for (const date of planVisits(plan, today, to)) {
      const existing = booked.find((appt) => Math.abs(daysBetweenISO(appt.date, date)) <= SAME_VISIT_DAYS) ?? null;
      out.push({ plan, date, existing });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.plan.clientName.localeCompare(b.plan.clientName));
}

/** Appointments for the visits that aren't booked yet, packed into free slots day by day. */
export function appointmentsFor(visits: PlannedVisit[], appointments: Appointment[], settings: Settings): Appointment[] {
  const taken = [...appointments];
  const created: Appointment[] = [];
  for (const visit of visits) {
    if (visit.existing) continue;
    const { plan } = visit;
    const durationMin = visitMinutes(plan);
    const time =
      nextFreeSlot(taken, visit.date, durationMin, { dayStart: settings.dayStart, slotMinutes: settings.slotMinutes }) ??
      settings.dayStart ??
      "08:00";
    const tierName = TIER_NAME[plan.tier].en;
    const units = plan.tier === "landlord" ? ` (${plan.units} units)` : "";
    const appt = newAppointment({
      id: uid("ap"),
      date: visit.date,
      time,
      durationMin,
      clientName: plan.clientName,
      clientPhone: plan.clientPhone,
      clientAddress: plan.clientAddress,
      termination: "side1",
      note: `${tierName} plan visit${units} ${PLAN_MARK(plan.id)}`,
      status: "booked",
      jobId: null,
      createdAt: new Date().toISOString(),
    });
    taken.push(appt);
    created.push(appt);
  }
  return created;
}

/* ------------------------------------------------------------------ */
/* Text out                                                            */
/* ------------------------------------------------------------------ */

export function renewalMessage(plan: ServicePlan, settings: Settings) {
  const first = plan.clientName.trim().split(/\s+/)[0] || "there";
  const biz = settings.businessName || "Dryer Vent Services";
  const tier = TIER_NAME[plan.tier].en;
  const visits = plan.visitsPerYear === 1 ? "one visit a year" : `${plan.visitsPerYear} visits a year`;
  const units = plan.tier === "landlord" ? ` for all ${plan.units} units` : "";
  const date = formatISODate(plan.renewDate, "en-US");
  const lines = [
    `Hi ${first}, it's ${settings.techName || "your technician"} from ${biz}.`,
    `Your ${tier} maintenance plan (${visits}${units}) comes up for renewal on ${date} at ${money(plan.price)} for the year.`,
    plan.autoRenew
      ? "It renews automatically, so there's nothing you need to do. If anything has changed, just reply here."
      : "Want me to keep you covered for another year? Reply YES and I'll take care of the rest.",
    `Thanks for trusting us with your dryer vent safety.${settings.phone ? ` ${settings.phone}` : ""}`,
  ];
  return lines.join("\n");
}

export function planSummary(plan: ServicePlan, settings: Settings, today = todayISO()) {
  const next = nextVisit(plan, today);
  const lines = [
    `${settings.businessName || "Dryer Vent Services"} maintenance plan`,
    `Client: ${plan.clientName || "-"}`,
    plan.clientPhone ? `Phone: ${plan.clientPhone}` : "",
    plan.clientAddress ? `Address: ${plan.clientAddress}` : "",
    `Plan: ${TIER_NAME[plan.tier].en} (${TIER_COVERS[plan.tier].en})`,
    plan.tier === "landlord" ? `Units: ${plan.units} at ${money(unitPrice(plan))} each` : "",
    `Visits per year: ${plan.visitsPerYear}`,
    `Price: ${money(plan.price)} per year`,
    `Term: ${formatISODate(plan.startDate, "en-US")} to ${formatISODate(plan.renewDate, "en-US")}${plan.autoRenew ? " (auto-renews)" : ""}`,
    next ? `Next visit: ${formatISODate(next, "en-US")}` : "",
    plan.status !== "active" ? `Status: ${plan.status}` : "",
    plan.note.trim() ? `Note: ${plan.note.trim()}` : "",
  ];
  return lines.filter(Boolean).join("\n");
}

export function plansCsv(plans: ServicePlan[], today = todayISO()) {
  const header = [
    "Client", "Phone", "Address", "Tier", "Status", "Price / year", "Visits / year", "Units",
    "Start", "Renews", "Auto-renew", "Next visit", "Note",
  ];
  const rows = plans.map((plan) => [
    plan.clientName,
    plan.clientPhone,
    plan.clientAddress,
    plan.tier,
    plan.status,
    plan.price.toFixed(2),
    plan.visitsPerYear,
    plan.units,
    plan.startDate,
    plan.renewDate,
    plan.autoRenew ? "yes" : "no",
    nextVisit(plan, today) ?? "",
    plan.note,
  ]);
  return toCsv(header, rows);
}
