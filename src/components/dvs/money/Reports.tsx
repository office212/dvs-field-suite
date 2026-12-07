import { BookOpen, ChevronLeft, ChevronRight, ClipboardCopy, FileDown, FileSpreadsheet } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { formatISODate, money, todayISO } from "@/lib/dvs/calc";
import { download, jobsCsv, toCsv } from "@/lib/dvs/exporters";
import {
  billable,
  cardFees,
  categoryLabel,
  journalCsv,
  mileageSummary,
  monthlyPnl,
  monthlyPnlCsv,
  quickbooksCsv,
  expensesCsv,
  expensesIn,
  inPeriod,
  periodFor,
  pnlCsv,
  pnlRows,
  pnlText,
  profitAndLoss,
  salesTaxCsv,
  salesTaxSummary,
  shiftAnchor,
  yearPeriod,
  type Period,
  type PeriodKind,
} from "@/lib/dvs/ledger";
import { copyText } from "@/lib/dvs/share";
import { useDvs } from "@/lib/dvs/store";
import { localeOf, useTx } from "@/lib/dvs/tx";
import type { Job } from "@/lib/dvs/types";
import { Btn, Field, Section, Segment, controlClass } from "../ui";
import { MonthlyPnlTable, TaxHelper, TipsReport } from "./ReportExtras";

function periodName(kind: PeriodKind, period: Period, locale: string) {
  const [y, m] = period.from.split("-").map(Number);
  if (kind === "month") return new Date(y, m - 1, 1).toLocaleDateString(locale, { month: "long", year: "numeric" });
  if (kind === "quarter") return `Q${Math.floor((m - 1) / 3) + 1} ${y}`;
  if (kind === "year") return String(y);
  return `${formatISODate(period.from, locale)} – ${formatISODate(period.to, locale)}`;
}

function fileStamp(period: Period) {
  return period.from === period.to ? period.from : `${period.from}_${period.to}`;
}

export function ReportsTab({ jobs }: { jobs: Job[] }) {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang);
  const business = useDvs((state) => state.settings.businessName);
  const feePct = useDvs((state) => state.settings.cardFeePct);
  const expenses = useDvs((state) => state.expenses);
  const locale = localeOf(lang);
  const today = todayISO();

  const [kind, setKind] = useState<PeriodKind>("month");
  const [anchor, setAnchor] = useState(today);
  const [from, setFrom] = useState(`${today.slice(0, 7)}-01`);
  const [to, setTo] = useState(today);

  const period: Period = kind === "custom" ? (from <= to ? { from, to } : { from: to, to: from }) : periodFor(kind, anchor);
  const pnl = profitAndLoss(jobs, expenses, period);
  const taxRows = salesTaxSummary(jobs, period);
  const name = periodName(kind, period, locale);
  const stamp = fileStamp(period);
  const miles = mileageSummary(expenses, period);
  const fees = cardFees(jobs, period, feePct);
  const year = Number(period.to.slice(0, 4));

  const copy = async () => {
    const ok = await copyText(`${pnlText(pnl, lang, business || "DVS")}\n(${name})`);
    if (ok) toast.success(L("Copied", "הועתק"));
    else toast.error(L("Could not copy", "ההעתקה נכשלה"));
  };

  const yearEnd = () => {
    const year = yearPeriod(period.to);
    const yearPnl = profitAndLoss(jobs, expenses, year);
    const yearJobs = billable(jobs).filter((job) => inPeriod(job.serviceDate, year));
    const yearExpenses = expensesIn(expenses, year);
    const sections = [
      toCsv([`${business || "DVS"} year-end summary ${year.from.slice(0, 4)}`, "Amount (USD)"], pnlRows(yearPnl)),
      toCsv(["Sales tax rate %", "Jobs", "Taxable sales", "Tax collected"], salesTaxSummary(jobs, year).map((r) => [r.rate, r.jobs, r.taxable.toFixed(2), r.tax.toFixed(2)])),
      "JOBS\r\n" + jobsCsv(yearJobs),
      "EXPENSES\r\n" + expensesCsv(yearExpenses),
      "BY MONTH\r\n" + monthlyPnlCsv(monthlyPnl(jobs, expenses, Number(year.from.slice(0, 4)))),
      toCsv(["Mileage", "Value"], [["Miles", mileageSummary(expenses, year).miles], ["Trips", mileageSummary(expenses, year).trips], ["Deduction (USD)", mileageSummary(expenses, year).amount.toFixed(2)]]),
    ];
    download(`dvs-year-end-${year.from.slice(0, 4)}.csv`, sections.join("\r\n\r\n"), "text/csv");
  };

  const line = (label: string, value: number, opts?: { strong?: boolean; negative?: boolean; muted?: boolean }) => (
    <div className={cn("flex items-baseline justify-between gap-3 py-1.5", opts?.strong && "border-t border-line pt-2 font-bold", opts?.muted && "text-muted")}>
      <span className={cn("text-sm", opts?.strong && "text-base")}>{label}</span>
      <span dir="ltr" className={cn("font-mono text-sm", opts?.strong && "text-base", opts?.negative && "text-danger")}>
        {opts?.negative && value > 0 ? `−${money(value)}` : money(value)}
      </span>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-xl border border-line bg-surface p-3">
        <Segment<PeriodKind>
          value={kind}
          onChange={setKind}
          label={L("Period", "תקופה")}
          options={[
            { id: "month", label: L("Month", "חודש") },
            { id: "quarter", label: L("Quarter", "רבעון") },
            { id: "year", label: L("Year", "שנה") },
            { id: "custom", label: L("Custom", "מותאם") },
          ]}
        />
        {kind === "custom" ? (
          <div className="grid grid-cols-2 gap-3">
            <Field label={L("From", "מתאריך")}>
              <input dir="ltr" type="date" className={controlClass} value={from} onChange={(event) => setFrom(event.target.value)} />
            </Field>
            <Field label={L("To", "עד תאריך")}>
              <input dir="ltr" type="date" className={controlClass} value={to} onChange={(event) => setTo(event.target.value)} />
            </Field>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <Btn title={L("Previous", "הקודם")} onClick={() => setAnchor(shiftAnchor(kind, anchor, -1))}>
              <ChevronLeft className="size-4 rtl:rotate-180" />
            </Btn>
            <p className="flex-1 text-center font-bold">{name}</p>
            <Btn title={L("Next", "הבא")} onClick={() => setAnchor(shiftAnchor(kind, anchor, 1))}>
              <ChevronRight className="size-4 rtl:rotate-180" />
            </Btn>
          </div>
        )}
      </div>

      <Section title={L("Profit & loss · {p}", "רווח והפסד · {p}", { p: name })}>
        <p className="mb-2 text-xs text-faint">{L("{n} jobs, by service date", "{n} עבודות, לפי תאריך שירות", { n: pnl.jobCount })}</p>
        {line(L("Sales before discounts", "מכירות לפני הנחות"), pnl.subtotal)}
        {line(L("Discounts", "הנחות"), pnl.discounts, { negative: true })}
        {pnl.refunds > 0 ? line(L("Refunds", "החזרים"), pnl.refunds, { negative: true }) : null}
        {line(L("Net sales", "מכירות נטו"), pnl.netSales, { strong: true })}
        {line(L("Tips", "טיפים"), pnl.tips)}
        <div className="mt-3">
          <p className="text-xs font-bold tracking-widest text-faint uppercase">{L("Expenses", "הוצאות")}</p>
          {pnl.expenses.length === 0 ? <p className="py-1.5 text-sm text-muted">{L("None recorded", "לא נרשמו")}</p> : null}
          {pnl.expenses.map((e) => (
            <div key={e.category}>{line(categoryLabel(e.category, lang), e.amount, { negative: true, muted: true })}</div>
          ))}
          {line(L("Total expenses", "סה״כ הוצאות"), pnl.expenseTotal, { negative: true })}
        </div>
        <div
          className={cn(
            "mt-3 flex items-baseline justify-between gap-3 rounded-lg px-3 py-3",
            pnl.net >= 0 ? "bg-ok-soft text-ok" : "bg-danger-soft text-danger",
          )}
        >
          <span className="font-extrabold">{L("Net profit", "רווח נקי")}</span>
          <span dir="ltr" className="font-mono text-xl font-extrabold">
            {money(pnl.net)}
            {pnl.margin !== null ? <span className="ms-2 text-sm font-bold opacity-80">{pnl.margin}%</span> : null}
          </span>
        </div>
        <div className="mt-3 text-sm">
          {line(L("Collected in period", "נגבה בתקופה"), pnl.collected, { muted: true })}
          {line(L("Gross receipts incl. tax and tips", "תקבולים ברוטו כולל מס וטיפים"), pnl.grossReceipts, { muted: true })}
          {miles.trips > 0 ? (
            <div className="flex items-baseline justify-between gap-3 py-1.5 text-muted">
              <span className="text-sm">{L("Mileage ({m} mi, {n} trips)", "קילומטראז׳ ({m} מייל, {n} נסיעות)", { m: miles.miles, n: miles.trips })}</span>
              <span dir="ltr" className="font-mono text-sm">
                {money(miles.amount)}
              </span>
            </div>
          ) : null}
          {fees > 0 ? (
            <div className="flex items-baseline justify-between gap-3 py-1.5 text-muted">
              <span className="text-sm">{L("Card fees, est. ({p}%) — log them as an expense", "עמלות כרטיס, הערכה ({p}%) — רשמו כהוצאה", { p: feePct })}</span>
              <span dir="ltr" className="font-mono text-sm">
                {money(fees)}
              </span>
            </div>
          ) : null}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Btn onClick={() => void copy()}>
            <ClipboardCopy className="size-4" /> {L("Copy as text", "העתק כטקסט")}
          </Btn>
          <Btn onClick={() => download(`dvs-pnl-${stamp}.csv`, pnlCsv(pnl), "text/csv")}>
            <FileDown className="size-4" /> {L("P&L CSV", "רווח והפסד CSV")}
          </Btn>
          <Btn onClick={() => download(`dvs-expenses-${stamp}.csv`, expensesCsv(expensesIn(expenses, period)), "text/csv")}>
            <FileDown className="size-4" /> {L("Expenses CSV", "הוצאות CSV")}
          </Btn>
        </div>
      </Section>

      <Section
        title={L("Sales tax collected", "מס מכירה שנגבה")}
        action={
          taxRows.length > 0 ? (
            <Btn size="sm" tone="ghost" onClick={() => download(`dvs-sales-tax-${stamp}.csv`, salesTaxCsv(taxRows), "text/csv")}>
              <FileDown className="size-3.5" /> CSV
            </Btn>
          ) : null
        }
      >
        {taxRows.length === 0 ? (
          <p className="text-sm text-muted">{L("No jobs in this period.", "אין עבודות בתקופה זו.")}</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-faint">
                <th className="py-1 text-start font-semibold">{L("Rate", "שיעור")}</th>
                <th className="py-1 text-end font-semibold">{L("Jobs", "עבודות")}</th>
                <th className="py-1 text-end font-semibold">{L("Taxable", "חייב במס")}</th>
                <th className="py-1 text-end font-semibold">{L("Tax", "מס")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {taxRows.map((r) => (
                <tr key={r.rate}>
                  <td dir="ltr" className="py-2 text-start font-mono">
                    {r.rate}%
                  </td>
                  <td className="py-2 text-end font-mono">{r.jobs}</td>
                  <td dir="ltr" className="py-2 text-end font-mono">
                    {money(r.taxable)}
                  </td>
                  <td dir="ltr" className="py-2 text-end font-mono font-bold">
                    {money(r.tax)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="mt-2 text-xs text-faint">{L("Collected for the state — not part of profit.", "נגבה עבור המדינה — לא חלק מהרווח.")}</p>
      </Section>

      <TipsReport jobs={jobs} period={period} name={name} />

      <MonthlyPnlTable jobs={jobs} year={year} />

      <div id="money-taxes" className="scroll-mt-24">
        <TaxHelper jobs={jobs} year={year} />
      </div>

      <Section title={L("For the accountant", "לרואה החשבון")} icon={<BookOpen />}>
        <p className="mb-3 text-sm text-muted">
          {L(
            "One CSV with the {y} summary, sales tax, every job and every expense.",
            "קובץ CSV אחד עם סיכום {y}, מס מכירה, כל העבודות וכל ההוצאות.",
            { y: period.to.slice(0, 4) },
          )}
        </p>
        <div className="flex flex-wrap gap-2">
          <Btn tone="accent" onClick={yearEnd}>
            <FileSpreadsheet className="size-4" /> {L("Year-end CSV {y}", "סיכום שנתי {y}", { y: period.to.slice(0, 4) })}
          </Btn>
          <Btn
            onClick={() => {
              const year = yearPeriod(period.to);
              download(`dvs-jobs-${year.from.slice(0, 4)}.csv`, jobsCsv(billable(jobs).filter((job) => inPeriod(job.serviceDate, year))), "text/csv");
            }}
          >
            <FileDown className="size-4" /> {L("Jobs CSV", "עבודות CSV")}
          </Btn>
          <Btn onClick={() => download(`dvs-quickbooks-${stamp}.csv`, quickbooksCsv(jobs, expenses, period), "text/csv")} title={L("Date, Description, Amount — QuickBooks bank upload", "תאריך, תיאור, סכום — העלאה ל-QuickBooks")}>
            <FileDown className="size-4" /> {L("QuickBooks CSV · {p}", "QuickBooks CSV · {p}", { p: name })}
          </Btn>
          <Btn onClick={() => download(`dvs-journal-${stamp}.csv`, journalCsv(jobs, expenses, period), "text/csv")}>
            <FileDown className="size-4" /> {L("Journal CSV · {p}", "יומן CSV · {p}", { p: name })}
          </Btn>
        </div>
        <p className="mt-2 text-xs text-faint">
          {L(
            "QuickBooks: Banking → Upload transactions → pick this file. Money in is positive, money out negative. The journal has every sale, payment, expense and refund with its account.",
            "QuickBooks: Banking ← Upload transactions ← בחרו את הקובץ. כסף נכנס חיובי, יוצא שלילי. היומן כולל כל מכירה, תשלום, הוצאה והחזר עם החשבון שלו.",
          )}
        </p>
      </Section>
    </div>
  );
}
