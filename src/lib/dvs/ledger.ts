import { addMonthsISO, daysBetweenISO, isoFromDate, todayISO, totals, uid } from "./calc";
import { toCsv } from "./exporters";
import type { Expense, ExpenseCategory, Job, PayMethod, UiLang } from "./types";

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

/** Money that actually came in during the period, with the method it came by. */
export function collections(jobs: Job[], period: Period) {
  const rows: { job: Job; date: string; amount: number; method: PayMethod }[] = [];
  for (const job of billable(jobs)) {
    const sum = totals(job);
    if (job.payStatus === "paid") {
      const date = paidDate(job);
      if (inPeriod(date, period) && sum.total > 0) rows.push({ job, date, amount: sum.total, method: job.payMethod });
    } else if (sum.deposit > 0 && inPeriod(job.serviceDate, period)) {
      rows.push({ job, date: job.serviceDate, amount: sum.deposit, method: job.payMethod });
    }
  }
  return rows;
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

export function byCategory(expenses: Expense[]) {
  const map = new Map<ExpenseCategory, number>();
  for (const e of expenses) map.set(e.category, (map.get(e.category) ?? 0) + (Number(e.amount) || 0));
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
  const spent = expensesIn(expenses, period);
  const expenseTotal = sumExpenses(spent);
  const netSales = cents(subtotal - discounts);
  const income = netSales + tips;
  const net = cents(income - expenseTotal);
  return {
    period,
    jobCount: count,
    subtotal: cents(subtotal),
    discounts: cents(discounts),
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
    .map((e) => [e.date, categoryLabel(e.category, "en"), (Number(e.amount) || 0).toFixed(2), e.vendor, e.note, e.receipt ? "yes" : "", e.id]);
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
