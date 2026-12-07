import { Car, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { daysBetweenISO, money, moneyShort, todayISO } from "@/lib/dvs/calc";
import { latestJobs } from "@/lib/dvs/book";
import { registerCommands } from "@/lib/dvs/commands";
import { download } from "@/lib/dvs/exporters";
import { expensesCsv, methodLabel, methodSplit, monthPeriod, monthlySeries, outstandingTotal, profitAndLoss, receivables } from "@/lib/dvs/ledger";
import { useDvs } from "@/lib/dvs/store";
import { localeOf, tx, useTx } from "@/lib/dvs/tx";
import type { Job } from "@/lib/dvs/types";
import { MonthBars, ProgressBar, ShareBars } from "../money/bars";
import { ExpenseSheet, MileageSheet, type ExpenseDraft } from "../money/ExpenseSheet";
import { ExpensesTab } from "../money/Expenses";
import { requestMoney, useMoneyIntent, type MoneyTab } from "../money/intent";
import { ReceivablesTab } from "../money/Receivables";
import { ReportsTab } from "../money/Reports";
import { Btn, PageTitle, Section, Segment, StatCard } from "../ui";

registerCommands((lang) => {
  const L = (en: string, he: string) => tx(lang, en, he);
  const group = L("Money", "כספים");
  const open = (intent: Parameters<typeof requestMoney>[0]) => () => {
    requestMoney(intent);
    useDvs.getState().setScreen("money");
  };
  return [
    { id: "money-expense", group, title: L("Add expense", "הוסף הוצאה"), keywords: "expense receipt gas cost הוצאה", run: open({ kind: "expense" }) },
    { id: "money-mileage", group, title: L("Log mileage", "רישום קילומטראז׳"), keywords: "miles drive car vehicle נסיעה", run: open({ kind: "mileage" }) },
    { id: "money-receivables", group, title: L("Money: receivables", "כספים: חובות פתוחים"), keywords: "unpaid owed balance aging", run: open({ kind: "tab", tab: "receivables" }) },
    {
      id: "money-expenses-csv",
      group,
      title: L("Export expenses CSV", "ייצוא הוצאות CSV"),
      keywords: "download spreadsheet accountant",
      run: () => download(`dvs-expenses-${todayISO()}.csv`, expensesCsv(useDvs.getState().expenses), "text/csv"),
    },
    { id: "money-pnl", group, title: L("Profit & loss: this month", "רווח והפסד: החודש"), keywords: "p&l profit report net", run: open({ kind: "pnl-month" }) },
  ];
});

export function MoneyScreen() {
  const L = useTx();
  const archive = useDvs((state) => state.archive);
  const jobs = useMemo(() => latestJobs(archive), [archive]);
  const [tab, setTab] = useState<MoneyTab>("overview");
  const [draft, setDraft] = useState<ExpenseDraft>(null);
  const [mileage, setMileage] = useState(false);
  // Bumped to remount Reports at "this month" when the palette asks for it.
  const [reportKey, setReportKey] = useState(0);

  useMoneyIntent((intent) => {
    if (intent.kind === "tab") setTab(intent.tab);
    else if (intent.kind === "expense") {
      setTab("expenses");
      setDraft({ date: todayISO() });
    } else if (intent.kind === "mileage") {
      setTab("expenses");
      setMileage(true);
    } else {
      setTab("reports");
      setReportKey((n) => n + 1);
    }
  });

  const openCount = useMemo(() => receivables(jobs).rows.length, [jobs]);

  return (
    <>
      <PageTitle
        title={L("Money", "כספים")}
        action={
          <div className="flex gap-2">
            <Btn onClick={() => setMileage(true)} title={L("Log mileage", "רישום קילומטראז׳")}>
              <Car className="size-4" />
              <span className="hidden sm:inline">{L("Mileage", "קילומטראז׳")}</span>
            </Btn>
            <Btn tone="accent" onClick={() => setDraft({ date: todayISO() })}>
              <Plus className="size-4" /> {L("Expense", "הוצאה")}
            </Btn>
          </div>
        }
      />
      <Segment<MoneyTab>
        value={tab}
        onChange={setTab}
        label={L("Money sections", "אזורי כספים")}
        options={[
          { id: "overview", label: L("Overview", "סקירה") },
          { id: "receivables", label: openCount ? L("Receivables ({n})", "חובות ({n})", { n: openCount }) : L("Receivables", "חובות") },
          { id: "expenses", label: L("Expenses", "הוצאות") },
          { id: "reports", label: L("Reports", "דוחות") },
        ]}
      />
      {tab === "overview" ? <Overview jobs={jobs} onTab={setTab} /> : null}
      {tab === "receivables" ? <ReceivablesTab jobs={jobs} /> : null}
      {tab === "expenses" ? <ExpensesTab onEdit={setDraft} /> : null}
      {tab === "reports" ? <ReportsTab key={reportKey} jobs={jobs} /> : null}

      <ExpenseSheet draft={draft} onClose={() => setDraft(null)} />
      <MileageSheet open={mileage} onClose={() => setMileage(false)} />
    </>
  );
}

function Overview({ jobs, onTab }: { jobs: Job[]; onTab: (tab: MoneyTab) => void }) {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang);
  const goal = useDvs((state) => state.settings.monthlyGoal);
  const expenses = useDvs((state) => state.expenses);
  const locale = localeOf(lang);
  const today = todayISO();

  const month = monthPeriod(today);
  const pnl = profitAndLoss(jobs, expenses, month);
  const outstanding = useMemo(() => outstandingTotal(jobs), [jobs]);
  const series = useMemo(() => monthlySeries(jobs, expenses, 6, today), [jobs, expenses, today]);
  const split = methodSplit(jobs, month);

  const revenue = pnl.netSales + pnl.tips;
  const daysInMonth = daysBetweenISO(month.from, month.to) + 1;
  const dayOfMonth = daysBetweenISO(month.from, today) + 1;
  const pace = goal > 0 ? (goal * dayOfMonth) / daysInMonth : 0;
  const goalPct = goal > 0 ? Math.round((revenue / goal) * 100) : 0;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
        <StatCard label={L("Revenue (MTD)", "הכנסות החודש")} value={<span dir="ltr">{moneyShort(revenue)}</span>} hint={L("{n} jobs", "{n} עבודות", { n: pnl.jobCount })} tone="accent" />
        <StatCard label={L("Collected", "נגבה")} value={<span dir="ltr">{moneyShort(pnl.collected)}</span>} tone="ok" />
        <StatCard
          label={L("Outstanding", "פתוח לגבייה")}
          value={<span dir="ltr">{moneyShort(outstanding)}</span>}
          hint={L("all time", "סה״כ")}
          tone={outstanding > 0 ? "warn" : "plain"}
          onClick={() => onTab("receivables")}
        />
        <StatCard label={L("Expenses", "הוצאות")} value={<span dir="ltr">{moneyShort(pnl.expenseTotal)}</span>} onClick={() => onTab("expenses")} />
        <StatCard
          label={L("Net profit", "רווח נקי")}
          value={<span dir="ltr">{moneyShort(pnl.net)}</span>}
          hint={pnl.margin !== null ? L("{n}% margin", "{n}% רווחיות", { n: pnl.margin }) : undefined}
          tone={pnl.net >= 0 ? "ok" : "danger"}
          onClick={() => onTab("reports")}
        />
      </div>

      {goal > 0 ? (
        <Section title={L("Monthly goal", "יעד חודשי")}>
          <div className="mb-2 flex items-baseline justify-between gap-3">
            <p className="text-sm text-muted">
              <span dir="ltr" className="font-mono font-bold text-fg">
                {money(revenue)}
              </span>{" "}
              {L("of", "מתוך")}{" "}
              <span dir="ltr" className="font-mono">
                {money(goal)}
              </span>
            </p>
            <p className="font-mono text-sm font-bold">{goalPct}%</p>
          </div>
          <ProgressBar value={revenue} max={goal} marker={pace} />
          <p className="mt-2 text-xs text-faint">
            {revenue >= goal
              ? L("Goal reached.", "היעד הושג.")
              : revenue >= pace
                ? L("Ahead of pace — the line marks where today should be.", "מקדים את הקצב — הקו מסמן איפה צריך להיות היום.")
                : L("{a} behind today's pace.", "{a} מאחורי הקצב של היום.", { a: moneyShort(pace - revenue) })}
          </p>
        </Section>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title={L("Last 6 months", "6 חודשים אחרונים")}>
          <MonthBars data={series} locale={locale} revenueLabel={L("Revenue", "הכנסות")} expenseLabel={L("Expenses", "הוצאות")} />
        </Section>
        <Section title={L("Paid by (this month)", "אמצעי תשלום (החודש)")}>
          {split.length === 0 ? (
            <p className="text-sm text-muted">{L("No payments recorded this month yet.", "עדיין לא נרשמו תשלומים החודש.")}</p>
          ) : (
            <ShareBars rows={split.map((s) => ({ id: s.method, label: methodLabel(s.method, lang), amount: s.amount }))} />
          )}
        </Section>
      </div>
    </div>
  );
}
