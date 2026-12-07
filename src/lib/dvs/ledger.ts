import { addMonthsISO, daysBetweenISO, isoFromDate, todayISO, totals, uid } from "./calc";
import { toCsv } from "./exporters";
import type { Expense, ExpenseCategory, Job, JobPayment, PayMethod, ReportLang, Settings, UiLang } from "./types";

/**
 * Money math for the Money screen. Everything is derived from the job archive
 * and the expense list; amounts are rounded to cents only at the edges.
 *
 * Booking rules (kept simple on purpose, one tech, cash basis-ish):
 *  - Estimates never count as revenue.
 *  - A job's revenue lands on its service date.
 *  - Cash in lands on the day it was paid (paidAt) for paid jobs; a deposit on
 *    a job still due counts on the service date.
 *  - Sales tax is shown separately: it is collected for the state, not earned.
 */

export const EXPENSE_CATEGORIES: { id: ExpenseCategory; en: string; he: string }[] = [
  { id: "fuel", en: "Fuel", he: "דלק" },
  { id: "tolls", en: "Tolls & parking", he: "אגרות וחניה" },
  { id: "parts", en: "Parts & supplies", he: "חלקים וחומרים" },
  { id: "tools", en: "Tools & equipment", he: "כלים וציוד" },
  { id: "vehicle", en: "Vehicle & mileage", he: "רכב וקילומטראז׳" },
  { id: "marketing", en: "Marketing", he: "שיווק" },
  { id: "insurance", en: "Insurance", he: "ביטוח" },
  { id: "phone", en: "Phone & software", he: "טלפון ותוכנה" },
  { id: "meals", en: "Meals", he: "ארוחות" },
  { id: "other", en: "Other", he: "אחר" },
];

export function categoryLabel(id: ExpenseCategory, lang: UiLang) {
  const found = EXPENSE_CATEGORIES.find((c) => c.id === id);
  return found ? found[lang] : id;
}

export const PAY_METHODS: { id: PayMethod; en: string; he: string }[] = [
  { id: "cash", en: "Cash", he: "מזומן" },
  { id: "zelle", en: "Zelle", he: "Zelle" },
  { id: "card", en: "Card", he: "כרטיס" },
  { id: "check", en: "Check", he: "צ׳ק" },
  { id: "venmo", en: "Venmo", he: "Venmo" },
  { id: "cashapp", en: "Cash App", he: "Cash App" },
  { id: "paypal", en: "PayPal", he: "PayPal" },
  { id: "invoice", en: "Invoice", he: "חשבונית" },
  { id: "other", en: "Other", he: "אחר" },
];

export function methodLabel(id: PayMethod, lang: UiLang) {
  const found = PAY_METHODS.find((m) => m.id === id);
  return found ? found[lang] : id;
}

const cents = (n: number) => Math.round(n * 100) / 100;

/* ------------------------------------------------------------------ */
/* Periods                                                             */
/* ------------------------------------------------------------------ */

/** Inclusive date range, local YYYY-MM-DD on both ends. */
export type Period = { from: string; to: string };
export type PeriodKind = "month" | "quarter" | "year" | "custom";

export function inPeriod(date: string, period: Period) {
  return date >= period.from && date <= period.to;
}

function lastDayOfMonth(year: number, month1: number) {
  return new Date(year, month1, 0).getDate();
}

function iso(year: number, month1: number, day: number) {
  return `${year}-${String(month1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function monthPeriod(anchor: string): Period {
  const [y, m] = anchor.split("-").map(Number);
  return { from: iso(y, m, 1), to: iso(y, m, lastDayOfMonth(y, m)) };
}

export function quarterPeriod(anchor: string): Period {
  const [y, m] = anchor.split("-").map(Number);
  const first = Math.floor((m - 1) / 3) * 3 + 1;
  return { from: iso(y, first, 1), to: iso(y, first + 2, lastDayOfMonth(y, first + 2)) };
}

export function yearPeriod(anchor: string): Period {
  const y = Number(anchor.slice(0, 4));
  return { from: iso(y, 1, 1), to: iso(y, 12, 31) };
}

export function periodFor(kind: Exclude<PeriodKind, "custom">, anchor: string) {
  return kind === "month" ? monthPeriod(anchor) : kind === "quarter" ? quarterPeriod(anchor) : yearPeriod(anchor);
}

/** Move a period anchor one step back or forward. */
export function shiftAnchor(kind: Exclude<PeriodKind, "custom">, anchor: string, dir: -1 | 1) {
  const step = kind === "month" ? 1 : kind === "quarter" ? 3 : 12;
  return addMonthsISO(`${anchor.slice(0, 7)}-01`, step * dir);
}

export function monthKey(date: string) {
  return date.slice(0, 7);
}

/* ------------------------------------------------------------------ */
/* Jobs                                                                */
/* ------------------------------------------------------------------ */

export function billable(jobs: Job[]) {
  return jobs.filter((job) => job.payStatus !== "estimate");
}

function paidDate(job: Job) {
  if (job.paidAt) {
    const d = new Date(job.paidAt);
    if (!Number.isNaN(d.getTime())) return isoFromDate(d);
  }
  return job.serviceDate;
}

/** Part-payments recorded on a job, oldest first. */
export function paymentsOf(job: Job): JobPayment[] {
  return [...(job.payments ?? [])].filter((p) => p && Number(p.amount) > 0).sort((a, b) => a.at.localeCompare(b.at));
}

function dayOf(at: string, fallback: string) {
  const d = new Date(at);
  return Number.isNaN(d.getTime()) ? fallback : isoFromDate(d);
}

/**
 * Money that actually came in during the period, with the method it came by.
 * Part-payments land on the day they were taken; whatever else was paid
 * lands on the paid date (paid jobs) or the service date (deposits).
 */
export function collections(jobs: Job[], period: Period) {
  const rows: { job: Job; date: string; amount: number; method: PayMethod }[] = [];
  for (const job of billable(jobs)) {
    const sum = totals(job);
    const parts = paymentsOf(job);
    let partTotal = 0;
    for (const part of parts) {
      const amount = Math.min(Number(part.amount) || 0, Math.max(0, sum.total - partTotal));
      partTotal += amount;
      const date = dayOf(part.at, job.serviceDate);
      if (amount > 0 && inPeriod(date, period)) rows.push({ job, date, amount: cents(amount), method: part.method });
    }
    if (job.payStatus === "paid") {
      const date = paidDate(job);
      const rest = cents(sum.total - partTotal);
      if (inPeriod(date, period) && rest > 0) rows.push({ job, date, amount: rest, method: job.payMethod });
    } else {
      const upfront = cents(sum.deposit - partTotal);
      if (upfront > 0 && inPeriod(job.serviceDate, period)) rows.push({ job, date: job.serviceDate, amount: upfront, method: job.payMethod });
    }
  }
  return rows;
}

/**
 * Job changes for a part-payment: it raises the deposit, keeps a dated record,
 * and closes the job as paid once nothing is left.
 */
export function recordPayment(job: Job, amount: number, method: PayMethod, at = new Date().toISOString()): Partial<Job> {
  const sum = totals(job);
  const take = cents(Math.min(Math.max(0, amount), sum.balance));
  const payments = [...(job.payments ?? []), { at, amount: take, method }];
  const deposit = cents(sum.deposit + take);
  const done = deposit >= sum.total - 0.004;
  const log = [...(job.log ?? []), { at, text: `Payment received: ${usd(take)} (${method})${done ? " — paid in full" : ""}` }];
  return done ? { payments, deposit, log, payStatus: "paid", payMethod: method, paidAt: at, docKind: "certificate", stage: "closed" } : { payments, deposit, log };
}

export function methodSplit(jobs: Job[], period: Period) {
  const byMethod = new Map<PayMethod, number>();
  for (const row of collections(jobs, period)) byMethod.set(row.method, (byMethod.get(row.method) ?? 0) + row.amount);
  return [...byMethod.entries()].map(([method, amount]) => ({ method, amount: cents(amount) })).sort((a, b) => b.amount - a.amount);
}

export function outstandingTotal(jobs: Job[]) {
  return cents(billable(jobs).reduce((sum, job) => sum + (job.payStatus === "due" ? totals(job).balance : 0), 0));
}

/* ------------------------------------------------------------------ */
/* Receivables aging                                                   */
/* ------------------------------------------------------------------ */

export type AgingBucket = "0-30" | "31-60" | "61-90" | "90+";
export const AGING_BUCKETS: AgingBucket[] = ["0-30", "31-60", "61-90", "90+"];

export type Receivable = { job: Job; balance: number; days: number; bucket: AgingBucket };

export function bucketFor(days: number): AgingBucket {
  if (days <= 30) return "0-30";
  if (days <= 60) return "31-60";
  if (days <= 90) return "61-90";
  return "90+";
}

export function receivables(jobs: Job[], today = todayISO()) {
  const rows: Receivable[] = [];
  for (const job of billable(jobs)) {
    if (job.payStatus !== "due") continue;
    const balance = totals(job).balance;
    if (!(balance > 0)) continue;
    const days = Math.max(0, daysBetweenISO(job.serviceDate, today));
    rows.push({ job, balance, days, bucket: bucketFor(days) });
  }
  rows.sort((a, b) => b.days - a.days || b.balance - a.balance);
  const buckets = Object.fromEntries(AGING_BUCKETS.map((id) => [id, { count: 0, amount: 0 }])) as Record<
    AgingBucket,
    { count: number; amount: number }
  >;
  for (const row of rows) {
    buckets[row.bucket].count += 1;
    buckets[row.bucket].amount = cents(buckets[row.bucket].amount + row.balance);
  }
  return { rows, buckets, total: cents(rows.reduce((sum, row) => sum + row.balance, 0)) };
}

/* ------------------------------------------------------------------ */
/* Expenses                                                            */
/* ------------------------------------------------------------------ */

export function expensesIn(expenses: Expense[], period: Period) {
  return expenses.filter((e) => inPeriod(e.date, period));
}

export function sumExpenses(expenses: Expense[]) {
  return cents(expenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0));
}

export function isRefund(e: Expense) {
  return Boolean(e.refundOf);
}

export function byCategory(expenses: Expense[]) {
  const map = new Map<ExpenseCategory, number>();
  for (const e of expenses) if (!isRefund(e)) map.set(e.category, (map.get(e.category) ?? 0) + (Number(e.amount) || 0));
  return EXPENSE_CATEGORIES.filter((c) => map.has(c.id)).map((c) => ({ category: c.id, amount: cents(map.get(c.id) ?? 0) }));
}

/** Newest month first; inside a month, newest expense first. */
export function expensesByMonth(expenses: Expense[]) {
  const groups = new Map<string, Expense[]>();
  for (const e of expenses) {
    const key = monthKey(e.date);
    const list = groups.get(key);
    if (list) list.push(e);
    else groups.set(key, [e]);
  }
  return [...groups.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([month, items]) => ({
      month,
      items: [...items].sort((a, b) => b.date.localeCompare(a.date)),
      total: sumExpenses(items),
      categories: byCategory(items),
    }));
}

export function mileageExpense(miles: number, rate: number, date: string, note: string): Expense {
  const m = Math.max(0, miles);
  return {
    id: uid("ex"),
    date,
    category: "vehicle",
    amount: cents(m * Math.max(0, rate)),
    vendor: "Mileage",
    note: [`${m} mi × $${rate.toFixed(3).replace(/0+$/, "").replace(/\.$/, "")}/mi`, note.trim()].filter(Boolean).join(" · "),
    receipt: null,
    miles: m,
  };
}

/* ------------------------------------------------------------------ */
/* Profit & loss                                                       */
/* ------------------------------------------------------------------ */

export type ProfitLoss = {
  period: Period;
  jobCount: number;
  subtotal: number;
  discounts: number;
  /** Money handed back to clients in the period. Comes off sales, not expenses. */
  refunds: number;
  netSales: number;
  taxCollected: number;
  tips: number;
  grossReceipts: number;
  collected: number;
  expenses: { category: ExpenseCategory; amount: number }[];
  expenseTotal: number;
  /** Net sales + tips − expenses. Sales tax is excluded: it belongs to the state. */
  net: number;
  margin: number | null;
};

export function profitAndLoss(jobs: Job[], expenses: Expense[], period: Period): ProfitLoss {
  let subtotal = 0;
  let discounts = 0;
  let tax = 0;
  let tips = 0;
  let gross = 0;
  let count = 0;
  for (const job of billable(jobs)) {
    if (!inPeriod(job.serviceDate, period)) continue;
    const sum = totals(job);
    count += 1;
    subtotal += sum.subtotal;
    discounts += sum.discount;
    tax += sum.tax;
    tips += sum.tip;
    gross += sum.total;
  }
  const inside = expensesIn(expenses, period);
  const spent = inside.filter((e) => !isRefund(e));
  const refunds = sumExpenses(inside.filter(isRefund));
  const expenseTotal = sumExpenses(spent);
  const netSales = cents(subtotal - discounts - refunds);
  const income = netSales + tips;
  const net = cents(income - expenseTotal);
  return {
    period,
    jobCount: count,
    subtotal: cents(subtotal),
    discounts: cents(discounts),
    refunds,
    netSales,
    taxCollected: cents(tax),
    tips: cents(tips),
    grossReceipts: cents(gross),
    collected: cents(collections(jobs, period).reduce((sum, row) => sum + row.amount, 0)),
    expenses: byCategory(spent),
    expenseTotal,
    net,
    margin: income > 0 ? Math.round((net / income) * 100) : null,
  };
}

/** Sales tax grouped by the rate charged (NY and NJ jobs carry different rates). */
export function salesTaxSummary(jobs: Job[], period: Period) {
  const map = new Map<number, { rate: number; jobs: number; taxable: number; tax: number }>();
  for (const job of billable(jobs)) {
    if (!inPeriod(job.serviceDate, period)) continue;
    const sum = totals(job);
    const row = map.get(sum.taxRate) ?? { rate: sum.taxRate, jobs: 0, taxable: 0, tax: 0 };
    row.jobs += 1;
    row.taxable = cents(row.taxable + (sum.subtotal - sum.discount));
    row.tax = cents(row.tax + sum.tax);
    map.set(sum.taxRate, row);
  }
  return [...map.values()].sort((a, b) => b.rate - a.rate);
}

/** Revenue and expenses per month for the last `months` months, oldest first. */
export function monthlySeries(jobs: Job[], expenses: Expense[], months = 6, today = todayISO()) {
  const out: { month: string; revenue: number; expenses: number; net: number }[] = [];
  const start = `${today.slice(0, 7)}-01`;
  for (let i = months - 1; i >= 0; i -= 1) {
    const anchor = addMonthsISO(start, -i);
    const pnl = profitAndLoss(jobs, expenses, monthPeriod(anchor));
    const revenue = cents(pnl.netSales + pnl.tips);
    out.push({ month: monthKey(anchor), revenue, expenses: pnl.expenseTotal, net: pnl.net });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Text and CSV                                                        */
/* ------------------------------------------------------------------ */

const lab = (lang: UiLang, en: string, he: string) => (lang === "he" ? he : en);
const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });

export function pnlText(p: ProfitLoss, lang: UiLang, business: string) {
  const lines = [
    `${business} — ${lab(lang, "Profit & loss", "רווח והפסד")}`,
    `${p.period.from} → ${p.period.to}`,
    "",
    `${lab(lang, "Jobs", "עבודות")}: ${p.jobCount}`,
    `${lab(lang, "Sales (before discounts)", "מכירות (לפני הנחות)")}: ${usd(p.subtotal)}`,
    `${lab(lang, "Discounts", "הנחות")}: -${usd(p.discounts)}`,
    ...(p.refunds > 0 ? [`${lab(lang, "Refunds", "החזרים")}: -${usd(p.refunds)}`] : []),
    `${lab(lang, "Net sales", "מכירות נטו")}: ${usd(p.netSales)}`,
    `${lab(lang, "Tips", "טיפים")}: ${usd(p.tips)}`,
    "",
    `${lab(lang, "Expenses", "הוצאות")}:`,
    ...p.expenses.map((e) => `  ${categoryLabel(e.category, lang)}: ${usd(e.amount)}`),
    `${lab(lang, "Total expenses", "סה״כ הוצאות")}: ${usd(p.expenseTotal)}`,
    "",
    `${lab(lang, "Net profit", "רווח נקי")}: ${usd(p.net)}${p.margin !== null ? ` (${p.margin}%)` : ""}`,
    "",
    `${lab(lang, "Sales tax collected (owed to the state)", "מס מכירה שנגבה (לתשלום למדינה)")}: ${usd(p.taxCollected)}`,
    `${lab(lang, "Collected in period", "נגבה בתקופה")}: ${usd(p.collected)}`,
  ];
  return lines.join("\n");
}

/** P&L as two-column CSV rows (accountants paste this straight into a sheet). */
export function pnlRows(p: ProfitLoss): unknown[][] {
  return [
    ["Period from", p.period.from],
    ["Period to", p.period.to],
    ["Jobs", p.jobCount],
    ["Sales before discounts", p.subtotal.toFixed(2)],
    ["Discounts", (-p.discounts).toFixed(2)],
    ["Refunds", (-p.refunds).toFixed(2)],
    ["Net sales", p.netSales.toFixed(2)],
    ["Tips", p.tips.toFixed(2)],
    ...p.expenses.map((e) => [`Expense: ${categoryLabel(e.category, "en")}`, (-e.amount).toFixed(2)]),
    ["Total expenses", (-p.expenseTotal).toFixed(2)],
    ["Net profit", p.net.toFixed(2)],
    ["Sales tax collected", p.taxCollected.toFixed(2)],
    ["Gross receipts incl. tax and tips", p.grossReceipts.toFixed(2)],
    ["Collected in period", p.collected.toFixed(2)],
  ];
}

export function pnlCsv(p: ProfitLoss) {
  return toCsv(["Line", "Amount (USD)"], pnlRows(p));
}

const EXPENSE_HEADER = ["Date", "Category", "Amount", "Vendor", "Note", "Receipt", "Id"];

export function expenseRows(expenses: Expense[]): unknown[][] {
  return [...expenses]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((e) => [e.date, isRefund(e) ? "Refund" : categoryLabel(e.category, "en"), (Number(e.amount) || 0).toFixed(2), e.vendor, e.note, e.receipt ? "yes" : "", e.id]);
}

export function expensesCsv(expenses: Expense[]) {
  return toCsv(EXPENSE_HEADER, expenseRows(expenses));
}

export function salesTaxCsv(rows: ReturnType<typeof salesTaxSummary>) {
  return toCsv(
    ["Tax rate %", "Jobs", "Taxable sales", "Tax collected"],
    rows.map((r) => [r.rate, r.jobs, r.taxable.toFixed(2), r.tax.toFixed(2)]),
  );
}

/* ------------------------------------------------------------------ */
/* Collections: reminders, aging export, days to pay                   */
/* ------------------------------------------------------------------ */

export type DunningStep = 1 | 2 | 3;

/** Prefix written to the job log when a payment reminder goes out. */
export const REMINDER_LOG = "Payment reminder sent";

/** When the last payment reminder went out on this job, if ever. */
export function lastReminder(job: Job): { at: string; step: DunningStep } | null {
  const hits = (job.log ?? []).filter((entry) => entry.text.startsWith(REMINDER_LOG));
  const last = hits[hits.length - 1];
  if (!last) return null;
  const step = Number(last.text.match(/step (\d)/)?.[1] ?? 1);
  return { at: last.at, step: (Math.min(3, Math.max(1, step)) as DunningStep) };
}

/**
 * Which rung of the ladder fits: a friendly nudge, then a firm one, then a
 * final notice. Age moves it up; so does a reminder already sent on a rung.
 */
export function dunningStep(days: number, job?: Job): DunningStep {
  const byAge: DunningStep = days > 45 ? 3 : days > 14 ? 2 : 1;
  const last = job ? lastReminder(job) : null;
  if (!last) return byAge;
  return Math.max(byAge, Math.min(3, last.step + 1)) as DunningStep;
}

const DUNNING: Record<ReportLang, Record<2 | 3, string>> = {
  en: {
    2: "Hi {name}, this is {tech} from {biz}. Our records show {balance} still open for the dryer vent service on {date} (job {job}). Could you take care of it this week? Reply here if anything looks off.",
    3: "Hi {name}, final notice from {biz}: {balance} for job {job} ({date}) is now past due. Please pay today or call {phone} so we can sort it out together. Thank you.",
  },
  es: {
    2: "Hola {name}, le escribe {tech} de {biz}. Tenemos pendiente {balance} por el servicio de ducto de secadora del {date} (trabajo {job}). ¿Podría pagarlo esta semana? Responda aquí si algo no cuadra.",
    3: "Hola {name}, último aviso de {biz}: el saldo de {balance} del trabajo {job} ({date}) está vencido. Por favor pague hoy o llame al {phone} para resolverlo juntos. Gracias.",
  },
  he: {
    2: "שלום {name}, כאן {tech} מ-{biz}. לפי הרישומים שלנו נשארה יתרה של {balance} על ניקוי צנרת המייבש מ-{date} (עבודה {job}). אפשר להסדיר השבוע? אם משהו לא נראה נכון, ענו כאן.",
    3: "שלום {name}, הודעה אחרונה מ-{biz}: היתרה של {balance} על עבודה {job} ({date}) עברה את מועד התשלום. נא לשלם היום או להתקשר ל-{phone} ונסדיר יחד. תודה.",
  },
};

/** Step 1 is the user's own payment template; steps 2 and 3 are built in, in the client's language. */
export function dunningBody(step: DunningStep, lang: ReportLang, step1: string) {
  return step === 1 ? step1 : DUNNING[lang][step];
}

export function receivablesCsv(rows: Receivable[]) {
  return toCsv(
    ["Job", "Service date", "Client", "Phone", "Address", "Days open", "Bucket", "Total", "Paid so far", "Balance", "Last reminder"],
    rows.map((r) => {
      const sum = totals(r.job);
      const last = lastReminder(r.job);
      return [
        r.job.id,
        r.job.serviceDate,
        r.job.clientName,
        r.job.clientPhone,
        r.job.clientAddress,
        r.days,
        r.bucket,
        sum.total.toFixed(2),
        sum.deposit.toFixed(2),
        r.balance.toFixed(2),
        last ? `${last.at.slice(0, 10)} (step ${last.step})` : "",
      ];
    }),
  );
}

/** Average days from service to paid, over paid jobs in the last year. */
export function averageDaysToPay(jobs: Job[], today = todayISO()) {
  const from = addMonthsISO(today, -12);
  const spans: number[] = [];
  for (const job of billable(jobs)) {
    if (job.payStatus !== "paid" || !job.paidAt || job.serviceDate < from) continue;
    spans.push(Math.max(0, daysBetweenISO(job.serviceDate, paidDate(job))));
  }
  if (spans.length === 0) return null;
  return { days: Math.round((spans.reduce((a, b) => a + b, 0) / spans.length) * 10) / 10, jobs: spans.length, sameDay: spans.filter((d) => d === 0).length };
}

/** Collections taken on one day by cash, for the drawer count. */
export function cashOn(jobs: Job[], date: string) {
  return cents(
    collections(jobs, { from: date, to: date })
      .filter((row) => row.method === "cash")
      .reduce((sum, row) => sum + row.amount, 0),
  );
}

export const CASH_DENOMS = [100, 50, 20, 10, 5, 2, 1, 0.25, 0.1, 0.05, 0.01];

/* ------------------------------------------------------------------ */
/* Recurring expenses                                                  */
/* ------------------------------------------------------------------ */

export type Recurrence = NonNullable<Expense["recurring"]>;
export const RECURRENCES: { id: Recurrence; en: string; he: string; months: number }[] = [
  { id: "weekly", en: "Weekly", he: "שבועי", months: 0 },
  { id: "monthly", en: "Monthly", he: "חודשי", months: 1 },
  { id: "quarterly", en: "Quarterly", he: "רבעוני", months: 3 },
  { id: "yearly", en: "Yearly", he: "שנתי", months: 12 },
];

export function recurrenceLabel(id: Recurrence, lang: UiLang) {
  const found = RECURRENCES.find((r) => r.id === id);
  return found ? found[lang] : id;
}

export function nextOccurrence(e: Expense) {
  if (!e.recurring) return null;
  if (e.recurring === "weekly") {
    const [y, m, d] = e.date.split("-").map(Number);
    return isoFromDate(new Date(y, m - 1, d + 7));
  }
  const months = RECURRENCES.find((r) => r.id === e.recurring)?.months ?? 1;
  return addMonthsISO(e.date, months);
}

/** Every repeating expense with its next date; `due` when that date has come. */
export function recurringExpenses(expenses: Expense[], today = todayISO()) {
  return expenses
    .filter((e) => e.recurring && !e.refundOf)
    .map((e) => {
      const next = nextOccurrence(e) ?? e.date;
      return { expense: e, next, due: next <= today, days: daysBetweenISO(today, next) };
    })
    .sort((a, b) => a.next.localeCompare(b.next));
}

/** Log the next one: the new copy carries the repeat flag, the old one lets go of it. */
export function logRecurring(e: Expense, date: string): { next: Expense; previous: Expense } {
  return {
    next: { ...e, id: uid("ex"), date, receipt: null },
    previous: { ...e, recurring: undefined },
  };
}

/** Monthly cost of every repeating expense, as a run-rate. */
export function recurringMonthly(expenses: Expense[]) {
  return cents(
    expenses
      .filter((e) => e.recurring && !e.refundOf)
      .reduce((sum, e) => sum + (Number(e.amount) || 0) * (e.recurring === "weekly" ? 52 / 12 : 1 / (RECURRENCES.find((r) => r.id === e.recurring)?.months ?? 1)), 0),
  );
}

/** Past vendors with the category and amount they were last logged with, most used first. */
export function vendorMemory(expenses: Expense[]) {
  const map = new Map<string, { vendor: string; category: ExpenseCategory; amount: number; count: number; date: string }>();
  for (const e of expenses) {
    const vendor = e.vendor.trim();
    if (!vendor || e.refundOf || vendor === "Mileage") continue;
    const key = vendor.toLowerCase();
    const row = map.get(key);
    if (!row) map.set(key, { vendor, category: e.category, amount: e.amount, count: 1, date: e.date });
    else {
      row.count += 1;
      if (e.date >= row.date) Object.assign(row, { category: e.category, amount: e.amount, date: e.date, vendor });
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count || b.date.localeCompare(a.date));
}

/* ------------------------------------------------------------------ */
/* Mileage                                                             */
/* ------------------------------------------------------------------ */

/** Miles on a mileage entry: the stored number, or read back from the "12 mi ×" note. */
export function milesOf(e: Expense) {
  if (typeof e.miles === "number" && e.miles > 0) return e.miles;
  if (e.vendor !== "Mileage") return 0;
  const m = e.note.match(/([\d.]+)\s*mi\b/);
  return m ? Number(m[1]) || 0 : 0;
}

export function mileageSummary(expenses: Expense[], period: Period) {
  let miles = 0;
  let amount = 0;
  let trips = 0;
  for (const e of expensesIn(expenses, period)) {
    const mi = milesOf(e);
    if (mi <= 0) continue;
    miles += mi;
    amount += Number(e.amount) || 0;
    trips += 1;
  }
  return { miles: Math.round(miles * 10) / 10, amount: cents(amount), trips };
}

/** Recent distinct trips (by note), to repeat with one tap. */
export function recentTrips(expenses: Expense[], limit = 4) {
  const seen = new Set<string>();
  const out: { miles: number; note: string }[] = [];
  for (const e of [...expenses].sort((a, b) => b.date.localeCompare(a.date))) {
    const miles = milesOf(e);
    if (miles <= 0) continue;
    const note = e.note.split(" · ").slice(1).join(" · ").trim();
    const key = `${miles}|${note.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ miles, note });
    if (out.length >= limit) break;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Profit and loss by month, tips, method fees                          */
/* ------------------------------------------------------------------ */

/** One P&L row per month of the year, January first. */
export function monthlyPnl(jobs: Job[], expenses: Expense[], year: number) {
  return Array.from({ length: 12 }, (_, i) => {
    const period = monthPeriod(iso(year, i + 1, 1));
    return { month: monthKey(period.from), pnl: profitAndLoss(jobs, expenses, period) };
  });
}

export function monthlyPnlCsv(rows: ReturnType<typeof monthlyPnl>) {
  const totalsRow = rows.reduce(
    (acc, r) => ({
      jobs: acc.jobs + r.pnl.jobCount,
      sales: acc.sales + r.pnl.netSales,
      tips: acc.tips + r.pnl.tips,
      exp: acc.exp + r.pnl.expenseTotal,
      net: acc.net + r.pnl.net,
      tax: acc.tax + r.pnl.taxCollected,
    }),
    { jobs: 0, sales: 0, tips: 0, exp: 0, net: 0, tax: 0 },
  );
  return toCsv(
    ["Month", "Jobs", "Net sales", "Tips", "Expenses", "Net profit", "Margin %", "Sales tax collected"],
    [
      ...rows.map((r) => [r.month, r.pnl.jobCount, r.pnl.netSales.toFixed(2), r.pnl.tips.toFixed(2), r.pnl.expenseTotal.toFixed(2), r.pnl.net.toFixed(2), r.pnl.margin ?? "", r.pnl.taxCollected.toFixed(2)]),
      ["Total", totalsRow.jobs, totalsRow.sales.toFixed(2), totalsRow.tips.toFixed(2), totalsRow.exp.toFixed(2), totalsRow.net.toFixed(2), "", totalsRow.tax.toFixed(2)],
    ],
  );
}

/** Tips in a period: totals, how often clients tip, and the best tippers. */
export function tipsReport(jobs: Job[], period: Period) {
  const inside = billable(jobs).filter((job) => inPeriod(job.serviceDate, period));
  const tipped = inside.filter((job) => totals(job).tip > 0);
  const total = cents(tipped.reduce((sum, job) => sum + totals(job).tip, 0));
  const sales = inside.reduce((sum, job) => sum + totals(job).subtotal, 0);
  const byMonth = new Map<string, number>();
  for (const job of tipped) byMonth.set(monthKey(job.serviceDate), cents((byMonth.get(monthKey(job.serviceDate)) ?? 0) + totals(job).tip));
  const byClient = new Map<string, { name: string; amount: number; count: number }>();
  for (const job of tipped) {
    const key = job.clientName.trim() || job.clientAddress.trim() || job.id;
    const row = byClient.get(key) ?? { name: key, amount: 0, count: 0 };
    row.amount = cents(row.amount + totals(job).tip);
    row.count += 1;
    byClient.set(key, row);
  }
  return {
    total,
    count: tipped.length,
    jobs: inside.length,
    rate: inside.length ? tipped.length / inside.length : 0,
    average: tipped.length ? cents(total / tipped.length) : 0,
    pctOfSales: sales > 0 ? total / sales : 0,
    months: [...byMonth.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, amount]) => ({ month, amount })),
    top: [...byClient.values()].sort((a, b) => b.amount - a.amount).slice(0, 5),
  };
}

/** Rough card processing cost: the card fee % on card collections. */
export function cardFees(jobs: Job[], period: Period, feePct: number) {
  if (!(feePct > 0)) return 0;
  const card = collections(jobs, period).filter((row) => row.method === "card").reduce((sum, row) => sum + row.amount, 0);
  return cents((card * feePct) / 100);
}

/** Where the month will land at today's pace, and what each remaining day needs. */
export function goalPace(revenue: number, goal: number, today: string) {
  const month = monthPeriod(today);
  const days = daysBetweenISO(month.from, month.to) + 1;
  const day = daysBetweenISO(month.from, today) + 1;
  const left = Math.max(0, days - day);
  const projected = cents((revenue / Math.max(1, day)) * days);
  const remaining = Math.max(0, goal - revenue);
  return { days, day, left, projected, remaining, perDay: left > 0 ? cents(remaining / left) : remaining };
}

/* ------------------------------------------------------------------ */
/* Quarterly estimated tax                                             */
/* ------------------------------------------------------------------ */

/** Self-employment tax: 15.3% on 92.35% of net earnings. */
export const SE_RATE = 0.153 * 0.9235;

/** IRS 1040-ES due date for each quarter of `year` (Q4 is paid in January). */
export function estimatedDueDates(year: number) {
  return [iso(year, 4, 15), iso(year, 6, 15), iso(year, 9, 15), iso(year + 1, 1, 15)];
}

/**
 * A set-aside guide, not tax advice: profit per quarter, self-employment tax,
 * and the income-tax share the owner picks.
 */
export function quarterlyEstimate(jobs: Job[], expenses: Expense[], year: number, incomePct: number, today = todayISO()) {
  const due = estimatedDueDates(year);
  const quarters = [0, 1, 2, 3].map((q) => {
    const period = quarterPeriod(iso(year, q * 3 + 1, 1));
    const pnl = profitAndLoss(jobs, expenses, period);
    const base = Math.max(0, pnl.net);
    const se = cents(base * SE_RATE);
    const income = cents(base * (Math.max(0, incomePct) / 100));
    return {
      q: q + 1,
      period,
      net: pnl.net,
      se,
      income,
      total: cents(se + income),
      due: due[q],
      started: period.from <= today,
      past: due[q] < today,
    };
  });
  const next = quarters.find((q) => !q.past && q.started) ?? quarters.find((q) => !q.past) ?? null;
  return { quarters, next, yearTotal: cents(quarters.reduce((sum, q) => sum + q.total, 0)) };
}

/* ------------------------------------------------------------------ */
/* Accounting exports                                                  */
/* ------------------------------------------------------------------ */

function usDate(isoDate: string) {
  const [y, m, d] = isoDate.split("-");
  return `${m}/${d}/${y}`;
}

/**
 * Every money movement in the period, in QuickBooks Online's 3-column bank
 * import shape (Date, Description, Amount): money in positive, money out negative.
 */
export function quickbooksCsv(jobs: Job[], expenses: Expense[], period: Period) {
  const rows: [string, string, string, string][] = [];
  for (const row of collections(jobs, period)) {
    rows.push([row.date, usDate(row.date), `${row.job.clientName || row.job.clientAddress || "Client"} - ${row.job.id} (${row.method})`, row.amount.toFixed(2)]);
  }
  for (const e of expensesIn(expenses, period)) {
    const what = e.refundOf ? `Refund - ${e.refundOf}` : `${categoryLabel(e.category, "en")}${e.vendor ? ` - ${e.vendor}` : ""}`;
    rows.push([e.date, usDate(e.date), `${what}${e.note ? ` - ${e.note}` : ""}`, (-(Number(e.amount) || 0)).toFixed(2)]);
  }
  rows.sort((a, b) => a[0].localeCompare(b[0]));
  return toCsv(["Date", "Description", "Amount"], rows.map(([, date, desc, amount]) => [date, desc, amount]));
}

/** Detailed journal for an accountant: one line per sale, payment, expense and refund. */
export function journalCsv(jobs: Job[], expenses: Expense[], period: Period) {
  const rows: unknown[][] = [];
  for (const job of billable(jobs)) {
    if (!inPeriod(job.serviceDate, period)) continue;
    const sum = totals(job);
    rows.push([job.serviceDate, "Sale", job.id, job.clientName, "Services income", (sum.subtotal - sum.discount).toFixed(2), sum.tax.toFixed(2), sum.tip.toFixed(2), "", job.payStatus]);
  }
  for (const row of collections(jobs, period)) {
    rows.push([row.date, "Payment", row.job.id, row.job.clientName, "Undeposited funds", row.amount.toFixed(2), "", "", row.method, ""]);
  }
  for (const e of expensesIn(expenses, period)) {
    rows.push([
      e.date,
      e.refundOf ? "Refund" : "Expense",
      e.refundOf ?? e.id,
      e.vendor,
      e.refundOf ? "Refunds given" : categoryLabel(e.category, "en"),
      (-(Number(e.amount) || 0)).toFixed(2),
      "",
      "",
      "",
      e.note,
    ]);
  }
  rows.sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  return toCsv(["Date", "Type", "Ref", "Name", "Account", "Amount", "Sales tax", "Tip", "Method", "Memo"], rows);
}

/** A refund against a job, kept as a money-out line that the P&L shows under sales. */
export function refundExpense(job: Job, amount: number, method: PayMethod, note: string, date = todayISO()): Expense {
  return {
    id: uid("ex"),
    date,
    category: "other",
    amount: cents(Math.max(0, amount)),
    vendor: job.clientName || job.id,
    note: [`Refund ${job.id} (${method})`, note.trim()].filter(Boolean).join(" · "),
    receipt: null,
    refundOf: job.id,
  };
}

export function refundsFor(expenses: Expense[], jobId: string) {
  return sumExpenses(expenses.filter((e) => e.refundOf === jobId));
}

/** Settings-backed income share for the tax estimate, with a sane default. */
export function estTaxPct(settings: Pick<Settings, "estTaxPct">) {
  const n = Number(settings.estTaxPct);
  return Number.isFinite(n) && n >= 0 ? n : 15;
}
