import { addMonthsISO, formatISODate, money, pricedLines, totals } from "@/lib/dvs/calc";
import { COMPANY } from "@/lib/dvs/content";
import { t } from "@/lib/dvs/i18n";
import { paymentMethodsFor, payMemo } from "@/lib/dvs/payments";
import type { Job, ReportLang, Settings } from "@/lib/dvs/types";
import { addDaysISO, estimateDays, jobBalance, paidDateOf, statementOf } from "./documents";
import { daysPastDue, docPrefs, invoiceNumber } from "./prefs";
import { d, DOC_LOCALES, type DocKey } from "./strings";

/**
 * Email-friendly plain-text versions of the documents: no tables, no
 * images, aligned enough to read in any mail app or a WhatsApp message.
 */

const RULE = "—".repeat(24);

function line(label: string, value: string) {
  return `${label}: ${value}`;
}

function header(settings: Settings, title: string) {
  const biz = settings.businessName.trim() || COMPANY.name;
  const out = [biz.toUpperCase(), title];
  const prefs = docPrefs(settings);
  const ids = [settings.licenseNo?.trim(), prefs.taxId].filter(Boolean);
  if (ids.length) out.push(ids.join(" · "));
  out.push(RULE);
  return out;
}

function footer(settings: Settings, lang: ReportLang) {
  const contact = [settings.phone.trim(), settings.email.trim(), settings.site.trim()].filter(Boolean).join(" · ");
  return [RULE, d(lang, "thanksBusiness"), contact].filter(Boolean);
}

function payLines(settings: Settings, lang: ReportLang, amount: number, reference: string) {
  const L = (key: DocKey, vars?: Record<string, string | number>) => d(lang, key, vars);
  const options = paymentMethodsFor(settings, amount, payMemo(reference, settings));
  const out = ["", L("howToPay")];
  if (options.length === 0) {
    const zelle = [settings.phone, settings.email].map((s) => s.trim()).filter(Boolean).join(" / ");
    if (zelle) out.push(`• ${L("payZelle", { to: zelle })}`);
    out.push(`• ${L("payCheck", { name: settings.businessName.trim() || COMPANY.name })}`);
  } else {
    for (const o of options) out.push(`• ${o.name}: ${o.url ?? o.handle}${o.fee > 0 ? ` (${money(o.amount)})` : ""}`);
  }
  out.push(L("payRef", { id: reference }));
  return out;
}

function itemLines(job: Job, lang: ReportLang) {
  const lines = pricedLines(job, lang);
  if (lines.length === 0) return [d(lang, "noLines")];
  return lines.map((item) => `• ${item.name} — ${money(item.price)}`);
}

function totalLines(job: Job, lang: ReportLang) {
  const L = (key: DocKey) => d(lang, key);
  const sum = totals(job);
  const out = [line(L("subtotal"), money(sum.subtotal))];
  if (sum.discount > 0) out.push(line(L("discount"), `-${money(sum.discount)}`));
  if (sum.tax > 0) out.push(line(`${L("tax")} (${sum.taxRate}%)`, money(sum.tax)));
  if (sum.tip > 0) out.push(line(L("tip"), money(sum.tip)));
  out.push(line(L("total").toUpperCase(), money(sum.total)));
  return out;
}

const fmt = (iso: string, lang: ReportLang) => formatISODate(iso, DOC_LOCALES[lang]);

export function invoiceText(job: Job, settings: Settings, lang: ReportLang, issueDate: string, netDays: number) {
  const L = (key: DocKey, vars?: Record<string, string | number>) => d(lang, key, vars);
  const number = invoiceNumber(job, settings);
  const { received, owed } = jobBalance(job.payStatus === "estimate" ? { ...job, payStatus: "due" } : job);
  const paid = job.payStatus === "paid";
  const due = addDaysISO(issueDate, netDays);
  const out = [
    ...header(settings, `${L("invoice")} ${number}`),
    line(L("issued"), fmt(issueDate, lang)),
    paid
      ? line(L("paidDate"), fmt(paidDateOf(job), lang))
      : line(L("dueDate"), netDays === 0 ? L("dueOnReceipt") : fmt(due, lang)),
    line(L("billTo"), [job.clientName || t(lang, "valued"), job.clientAddress].filter(Boolean).join(", ")),
    line(L("serviceDate"), fmt(job.serviceDate, lang)),
    "",
    ...itemLines(job, lang),
    "",
    ...totalLines(job, lang),
  ];
  if (received > 0) out.push(line(L("paymentsReceived"), `-${money(received)}`));
  out.push(line(L("balanceDue").toUpperCase(), money(owed)));
  const late = !paid && owed > 0 ? daysPastDue(due) : 0;
  if (late > 0) out.push(L("daysOverdue", { n: late }));
  if (!paid && owed > 0) out.push(...payLines(settings, lang, owed, number));
  const prefs = docPrefs(settings);
  if (prefs.invoiceNote.trim()) out.push("", prefs.invoiceNote.trim());
  if (prefs.invoiceTerms.trim()) out.push("", `${L("terms")}: ${prefs.invoiceTerms.trim()}`);
  return [...out, ...footer(settings, lang)].join("\n");
}

export function estimateText(job: Job, settings: Settings, lang: ReportLang, issueDate: string) {
  const L = (key: DocKey, vars?: Record<string, string | number>) => d(lang, key, vars);
  const days = estimateDays(settings);
  const sum = totals(job);
  const out = [
    ...header(settings, `${L("estimate")} ${job.id}`),
    line(L("date"), fmt(issueDate, lang)),
    line(L("validUntil"), fmt(addDaysISO(issueDate, days), lang)),
    line(L("preparedFor"), [job.clientName || t(lang, "valued"), job.clientAddress].filter(Boolean).join(", ")),
    "",
    L("proposedWork"),
    ...itemLines(job, lang),
    "",
    ...totalLines(job, lang),
  ];
  if (sum.deposit > 0) out.push(line(L("depositToBook"), money(sum.deposit)));
  out.push("", L("estimateValid", { n: days }));
  return [...out, ...footer(settings, lang)].join("\n");
}

export function receiptText(job: Job, settings: Settings, lang: ReportLang) {
  const L = (key: DocKey) => d(lang, key);
  const sum = totals(job);
  const out = [
    ...header(settings, `${L("receipt")} ${job.id}`),
    line(L("paidDate"), fmt(paidDateOf(job), lang)),
    line(L("method"), t(lang, job.payMethod)),
    line(L("receivedFrom"), job.clientName || t(lang, "valued")),
    line(L("serviceDate"), fmt(job.serviceDate, lang)),
    "",
    ...itemLines(job, lang),
    "",
    ...totalLines(job, lang),
    line(L("amountPaid").toUpperCase(), money(sum.total)),
    "",
    L("receiptNote"),
  ];
  return [...out, ...footer(settings, lang)].join("\n");
}

export function statementText(name: string, jobs: Job[], from: string, to: string, settings: Settings, lang: ReportLang) {
  const L = (key: DocKey) => d(lang, key);
  const { forward, rows, due } = statementOf(jobs, from, to);
  const out = [
    ...header(settings, L("statement")),
    line(L("account"), name || t(lang, "valued")),
    line(L("period"), `${fmt(from, lang)} – ${fmt(to, lang)}`),
    "",
    line(L("balanceForward"), money(forward)),
  ];
  if (rows.length === 0) out.push(L("noActivity"));
  for (const row of rows) {
    const where = row.job.clientAddress.trim();
    out.push(
      `${fmt(row.job.serviceDate, lang)} · ${row.job.id}${where ? ` · ${where}` : ""}`,
      `   ${L("charges")} ${money(row.charge)}${row.payment > 0 ? ` · ${L("payments")} -${money(row.payment)}` : ""} · ${L("balance")} ${money(row.balance)}`,
    );
  }
  out.push("", line(L("totalDue").toUpperCase(), money(due)));
  if (due > 0) out.push(...payLines(settings, lang, due, name));
  return [...out, ...footer(settings, lang)].join("\n");
}

/** Short note for the thank-you card when sent as a message instead of printed. */
export function nextDueText(job: Job, settings: Settings, lang: ReportLang) {
  const next = addMonthsISO(job.serviceDate, settings.reminderMonths > 0 ? settings.reminderMonths : 12);
  return d(lang, "thanksNext", { date: new Date(`${next}T12:00:00`).toLocaleDateString(DOC_LOCALES[lang], { month: "long", year: "numeric" }) });
}

export function warrantyText(job: Job, settings: Settings, lang: ReportLang, months: number) {
  const L = (key: DocKey, vars?: Record<string, string | number>) => d(lang, key, vars);
  const biz = settings.businessName.trim() || COMPANY.name;
  const out = [
    ...header(settings, `${L("warrantyTitle")} W-${job.id}`),
    line(L("serviceDate"), fmt(job.serviceDate, lang)),
    line(L("warrantyThrough"), `${fmt(addMonthsISO(job.serviceDate, months), lang)} (${L("warrantyLength", { n: months })})`),
    "",
    L("warrantyIntro", { biz }),
    "",
    `${L("warrantyCovers")}: ${L("warrantyCoversBody")}`,
    "",
    `${L("warrantyExcludes")}: ${L("warrantyExcludesBody")}`,
    "",
    `${L("warrantyClaim")}: ${L("warrantyClaimBody", { phone: settings.phone.trim() || "—" })}`,
  ];
  return [...out, ...footer(settings, lang)].join("\n");
}

export function thanksText(job: Job, settings: Settings, lang: ReportLang) {
  const first = job.clientName.trim().split(/\s+/)[0] ?? "";
  const out = [
    d(lang, "thanksTitle"),
    first ? d(lang, "thanksBody", { name: first }) : d(lang, "thanksBodyAnon"),
    nextDueText(job, settings, lang),
    d(lang, "thanksTips"),
  ];
  if (settings.reviewLink.trim()) out.push("", `${d(lang, "thanksReview")}: ${settings.reviewLink.trim()}`);
  out.push("", `— ${[settings.techName.trim(), settings.businessName.trim() || COMPANY.name].filter(Boolean).join(", ")}`);
  return out.join("\n");
}
