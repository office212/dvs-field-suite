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
    "Start", "Renews", "Auto-renew", "Next visit", "Note", "Monthly value", "Per visit", "Cancelled on", "Last reminder",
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
    ((plan.price || 0) / 12).toFixed(2),
    perVisit(plan).toFixed(2),
    plan.cancelledAt?.slice(0, 10) ?? "",
    plan.remindedAt?.slice(0, 10) ?? "",
  ]);
  return toCsv(header, rows);
}

/* ------------------------------------------------------------------ */
/* Recurring revenue over time, churn, mix                             */
/* ------------------------------------------------------------------ */

function lastDayOf(monthIso: string) {
  const [y, m] = monthIso.split("-").map(Number);
  return isoFromDate(new Date(y, m, 0));
}

/** When a cancelled plan stopped: its cancel date, or (for older data) its renewal date. */
export function endedOn(plan: ServicePlan) {
  if (plan.status !== "cancelled") return null;
  return plan.cancelledAt?.slice(0, 10) ?? plan.renewDate;
}

/** MRR at the end of each of the last `months` months, oldest first. Paused plans count while not cancelled. */
export function mrrSeries(plans: ServicePlan[], months = 12, today = todayISO()) {
  const out: { month: string; mrr: number; count: number }[] = [];
  for (let i = months - 1; i >= 0; i -= 1) {
    const monthStart = `${addMonthsISO(`${today.slice(0, 7)}-01`, -i).slice(0, 7)}-01`;
    const end = i === 0 ? today : lastDayOf(monthStart);
    let mrr = 0;
    let count = 0;
    for (const plan of plans) {
      if (plan.startDate > end) continue;
      const ended = endedOn(plan);
      if (ended && ended <= end) continue;
      if (plan.status === "paused" && i === 0) continue;
      mrr += (plan.price || 0) / 12;
      count += 1;
    }
    out.push({ month: monthStart.slice(0, 7), mrr: Math.round(mrr * 100) / 100, count });
  }
  return out;
}

/** Plans lost over the last 12 months against the plans you had at risk in that time. */
export function churnStats(plans: ServicePlan[], today = todayISO()) {
  const from = addMonthsISO(today, -12);
  const lost = plans.filter((plan) => {
    const ended = endedOn(plan);
    return ended !== null && ended >= from && ended <= today;
  });
  const atRisk = plans.filter((plan) => plan.startDate <= today && (endedOn(plan) === null || (endedOn(plan) as string) >= from));
  const lostArr = lost.reduce((sum, plan) => sum + (plan.price || 0), 0);
  return {
    lost: lost.length,
    lostArr,
    rate: atRisk.length ? lost.length / atRisk.length : null,
    // Plans that came up for renewal in the year and stayed.
    renewedRate: (() => {
      const due = plans.filter((plan) => plan.startDate <= addMonthsISO(today, -12));
      if (!due.length) return null;
      return due.filter((plan) => plan.status !== "cancelled").length / due.length;
    })(),
  };
}

export function tierMix(plans: ServicePlan[]) {
  return PLAN_TIERS.map((tier) => {
    const list = plans.filter((plan) => plan.tier === tier && plan.status === "active");
    return { tier, count: list.length, arr: list.reduce((sum, plan) => sum + (plan.price || 0), 0) };
  }).filter((row) => row.count > 0);
}

/** Money a plan has brought in so far: one year's price per started term. */
export function lifetimeValue(plan: ServicePlan, today = todayISO()) {
  const end = endedOn(plan) ?? today;
  const days = Math.max(0, daysBetweenISO(plan.startDate, end));
  const terms = Math.max(1, Math.ceil(days / 365.25) || 1);
  return terms * (plan.price || 0);
}

export function perVisit(plan: Pick<ServicePlan, "price" | "visitsPerYear">) {
  return Math.round(((plan.price || 0) / Math.max(1, plan.visitsPerYear)) * 100) / 100;
}

/* ------------------------------------------------------------------ */
/* Renewal reminders                                                   */
/* ------------------------------------------------------------------ */

/** Reminder rungs: a month out, two weeks out, and on or after the date. */
export type RenewalStage = "month" | "fortnight" | "due";

export function renewalStage(plan: ServicePlan, today = todayISO()): RenewalStage | null {
  const days = daysToRenew(plan, today);
  if (days > 30) return null;
  return days <= 0 ? "due" : days <= 14 ? "fortnight" : "month";
}

/** True when this plan should get a reminder now: in a rung and none sent since entering it. */
export function needsReminder(plan: ServicePlan, today = todayISO()) {
  if (plan.status === "cancelled" || !plan.clientPhone) return false;
  const stage = renewalStage(plan, today);
  if (!stage) return false;
  if (!plan.remindedAt) return true;
  const sentDaysBefore = daysBetweenISO(plan.remindedAt.slice(0, 10), plan.renewDate);
  const rungStart = stage === "due" ? 0 : stage === "fortnight" ? 14 : 30;
  return sentDaysBefore > rungStart;
}

/* ------------------------------------------------------------------ */
/* Printable plan card                                                 */
/* ------------------------------------------------------------------ */

const esc = (text: string) => text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);

/** A wallet-size membership card (and a fridge copy) as a printable HTML page. */
export function planCardHtml(plan: ServicePlan, settings: Settings, today = todayISO()) {
  const biz = settings.businessName || "Dryer Vent Services";
  const next = nextVisit(plan, today);
  const visits = planVisits(plan, today, addMonthsISO(today, 12)).slice(0, 6);
  const rows = [
    ["Member", plan.clientName || "-"],
    plan.clientAddress ? ["Address", plan.clientAddress] : null,
    ["Plan", `${TIER_NAME[plan.tier].en}${plan.tier === "landlord" ? ` · ${plan.units} units` : ""}`],
    ["Covers", TIER_COVERS[plan.tier].en],
    ["Visits", `${plan.visitsPerYear} per year`],
    ["Valid", `${formatISODate(plan.startDate, "en-US")} – ${formatISODate(plan.renewDate, "en-US")}${plan.autoRenew ? " (auto-renews)" : ""}`],
    next ? ["Next visit", formatISODate(next, "en-US")] : null,
  ].filter(Boolean) as [string, string][];
  const card = `
  <div class="card">
    <div class="top"><div class="biz">${esc(biz)}</div><div class="tier">${esc(TIER_NAME[plan.tier].en)} member</div></div>
    <table>${rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join("")}</table>
    <div class="foot">${esc([settings.phone, settings.site].filter(Boolean).join(" · "))}${settings.licenseNo ? ` · Lic. ${esc(settings.licenseNo)}` : ""}</div>
  </div>`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(biz)} plan card – ${esc(plan.clientName)}</title>
<style>
  :root { --navy:#13294b; --orange:#e8742a; }
  body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; color:#111; margin:24px; }
  .card { width: 3.375in; min-height: 2.125in; border-radius: 12px; overflow: hidden; border: 1px solid #ccd; box-sizing: border-box; margin-bottom: 24px; break-inside: avoid; }
  .top { background: var(--navy); color: #fff; padding: 8px 12px; display:flex; justify-content:space-between; align-items:center; border-bottom: 4px solid var(--orange); }
  .biz { font-weight: 800; font-size: 13px; } .tier { font-size: 10px; text-transform: uppercase; letter-spacing: .1em; color: #ffd5b8; }
  table { border-collapse: collapse; margin: 6px 12px; font-size: 9.5px; } th { text-align:left; color:#667; font-weight:600; padding:1px 8px 1px 0; vertical-align:top; white-space:nowrap; } td { padding:1px 0; }
  .foot { font-size: 9px; color: #445; padding: 4px 12px 8px; }
  .big { width: auto; max-width: 6.5in; } .big .biz { font-size: 20px; } .big .tier { font-size: 13px; } .big table { font-size: 14px; margin: 12px 16px; } .big .foot { font-size: 12px; padding: 8px 16px 14px; }
  h2 { font-size: 14px; margin: 18px 0 6px; } ul { margin: 0; padding-left: 18px; font-size: 13px; }
  @media print { body { margin: 0.4in; } button { display:none; } }
</style></head><body>
<button onclick="print()" style="margin-bottom:16px;padding:8px 14px;font-weight:700">Print</button>
${card}
<div class="card big">${card.replace('<div class="card">', "<div>").replace(/<\/div>\s*$/, "")}</div>
${visits.length ? `<h2>Upcoming visits</h2><ul>${visits.map((d) => `<li>${esc(formatISODate(d, "en-US"))}</li>`).join("")}</ul>` : ""}
</body></html>`;
}
