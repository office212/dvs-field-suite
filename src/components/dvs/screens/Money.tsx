import { Banknote, Car, ChevronRight, Landmark, Plus, Repeat, Target } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { addMonthsISO, daysBetweenISO, formatISODate, money, moneyShort, todayISO } from "@/lib/dvs/calc";
import { latestJobs } from "@/lib/dvs/book";
import { registerCommands } from "@/lib/dvs/commands";
import { download } from "@/lib/dvs/exporters";
import {
  cardFees,
  cashOn,
  estTaxPct,
  expensesCsv,
  goalPace,
  methodLabel,
  methodSplit,
  monthPeriod,
  monthlySeries,
  outstandingTotal,
  profitAndLoss,
  quarterlyEstimate,
  quickbooksCsv,
  receivables,
  recurringExpenses,
  yearPeriod,
} from "@/lib/dvs/ledger";
import { useDvs } from "@/lib/dvs/store";
import { localeOf, tx, useTx } from "@/lib/dvs/tx";
import type { Job } from "@/lib/dvs/types";
import { DeltaBadge } from "../charts";
import { MonthBars, ProgressBar, ShareBars } from "../money/bars";
import { CashCountSheet } from "../money/CashCount";
import { ExpenseSheet, MileageSheet, type ExpenseDraft } from "../money/ExpenseSheet";
import { ExpensesTab } from "../money/Expenses";
import { requestMoney, useMoneyIntent, type MoneyTab } from "../money/intent";
import { ReceivablesTab } from "../money/Receivables";
import { ReportsTab } from "../money/Reports";
import { Badge, Btn, NumberInput, PageTitle, Section, Segment, StatCard } from "../ui";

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
    { id: "money-receivables", group, title: L("Money: receivables", "כספים: חובות פתוחים"), keywords: "unpaid owed balance aging partial payment reminder dunning", run: open({ kind: "tab", tab: "receivables" }) },
    {
      id: "money-expenses-csv",
      group,
      title: L("Export expenses CSV", "ייצוא הוצאות CSV"),
      keywords: "download spreadsheet accountant",
      run: () => download(`dvs-expenses-${todayISO()}.csv`, expensesCsv(useDvs.getState().expenses), "text/csv"),
    },
    { id: "money-pnl", group, title: L("Profit & loss: this month", "רווח והפסד: החודש"), keywords: "p&l profit report net", run: open({ kind: "pnl-month" }) },
    { id: "money-cash", group, title: L("Count the cash drawer", "ספירת קופה"), keywords: "cash drawer count till over short מזומן", run: open({ kind: "cash" }) },
    { id: "money-taxes", group, title: L("Quarterly estimated tax", "מקדמות מס רבעוניות"), keywords: "irs 1040-es estimated tax quarter set aside מס", run: open({ kind: "taxes" }) },
    {
      id: "money-quickbooks",
      group,
      title: L("QuickBooks CSV: this year", "QuickBooks CSV: השנה"),
      keywords: "quickbooks qbo bank upload accountant export",
      run: () => {
        const state = useDvs.getState();
        download(`dvs-quickbooks-${todayISO().slice(0, 4)}.csv`, quickbooksCsv(latestJobs(state.archive), state.expenses, yearPeriod(todayISO())), "text/csv");
      },
    },
  ];
});

export function MoneyScreen() {
  const L = useTx();
  const archive = useDvs((state) => state.archive);
  const jobs = useMemo(() => latestJobs(archive), [archive]);
  const [tab, setTab] = useState<MoneyTab>("overview");
  const [draft, setDraft] = useState<ExpenseDraft>(null);
  const [mileage, setMileage] = useState(false);
  const [cash, setCash] = useState(false);
  // Bumped to remount Reports at "this month" when the palette asks for it.
  const [reportKey, setReportKey] = useState(0);
  const [scrollTo, setScrollTo] = useState<string | null>(null);

  useMoneyIntent((intent) => {
    if (intent.kind === "tab") setTab(intent.tab);
    else if (intent.kind === "expense") {
      setTab("expenses");
      setDraft({ date: todayISO() });
    } else if (intent.kind === "mileage") {
      setTab("expenses");
      setMileage(true);
    } else if (intent.kind === "cash") {
      setTab("overview");
      setCash(true);
    } else if (intent.kind === "taxes") {
      setTab("reports");
      setScrollTo("money-taxes");
    } else {
      setTab("reports");
      setReportKey((n) => n + 1);
    }
  });

  useEffect(() => {
    if (!scrollTo) return;
    const frame = requestAnimationFrame(() => {
      document.getElementById(scrollTo)?.scrollIntoView({ behavior: "smooth", block: "start" });
      setScrollTo(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [scrollTo, tab]);

  const openCount = useMemo(() => receivables(jobs).rows.length, [jobs]);

  return (
    <>
      <PageTitle
        title={L("Money", "כספים")}
        action={
          <div className="flex gap-2">
            <Btn onClick={() => setCash(true)} title={L("Count the cash drawer", "ספירת קופה")}>
              <Banknote className="size-4" />
              <span className="hidden sm:inline">{L("Cash", "קופה")}</span>
            </Btn>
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
      {tab === "overview" ? <Overview jobs={jobs} onTab={setTab} onCash={() => setCash(true)} onTaxes={() => {
            setTab("reports");
            setScrollTo("money-taxes");
          }} /> : null}
      {tab === "receivables" ? <ReceivablesTab jobs={jobs} /> : null}
      {tab === "expenses" ? <ExpensesTab onEdit={setDraft} /> : null}
      {tab === "reports" ? <ReportsTab key={reportKey} jobs={jobs} /> : null}

      <ExpenseSheet draft={draft} onClose={() => setDraft(null)} />
      <MileageSheet open={mileage} onClose={() => setMileage(false)} />
      <CashCountSheet open={cash} onClose={() => setCash(false)} />
    </>
  );
}

function Overview({ jobs, onTab, onCash, onTaxes }: { jobs: Job[]; onTab: (tab: MoneyTab) => void; onCash: () => void; onTaxes: () => void }) {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang);
  const settings = useDvs((state) => state.settings);
  const goal = settings.monthlyGoal;
  const patchSettings = useDvs((state) => state.patchSettings);
  const expenses = useDvs((state) => state.expenses);
  const locale = localeOf(lang);
  const today = todayISO();
  const [goalDraft, setGoalDraft] = useState(goal > 0 ? goal : 8000);
  const [editingGoal, setEditingGoal] = useState(false);

  const month = monthPeriod(today);
  const pnl = profitAndLoss(jobs, expenses, month);
  // Last month up to the same day, for a fair month-to-date comparison.
  const lastMonthStart = addMonthsISO(month.from, -1);
  const lastMonthSameDay = (() => {
    const cap = monthPeriod(lastMonthStart).to;
    const same = addMonthsISO(today, -1);
    return same > cap ? cap : same;
  })();
  const prior = profitAndLoss(jobs, expenses, { from: lastMonthStart, to: lastMonthSameDay });
  const outstanding = useMemo(() => outstandingTotal(jobs), [jobs]);
  const open = useMemo(() => receivables(jobs), [jobs]);
  const series = useMemo(() => monthlySeries(jobs, expenses, 6, today), [jobs, expenses, today]);
  const split = methodSplit(jobs, month);
  const fees = cardFees(jobs, month, settings.cardFeePct);
  const todayIn = profitAndLoss(jobs, expenses, { from: today, to: today }).collected;
  const cashToday = cashOn(jobs, today);
  const dueRepeats = useMemo(() => recurringExpenses(expenses, today).filter((r) => r.due), [expenses, today]);
  const tax = useMemo(() => quarterlyEstimate(jobs, expenses, Number(today.slice(0, 4)), estTaxPct(settings), today), [jobs, expenses, today, settings]);

  const revenue = pnl.netSales + pnl.tips;
  const priorRevenue = prior.netSales + prior.tips;
  const pace = goal > 0 ? (goal * (daysBetweenISO(month.from, today) + 1)) / (daysBetweenISO(month.from, month.to) + 1) : 0;
  const goalPct = goal > 0 ? Math.round((revenue / goal) * 100) : 0;
  const forecast = goalPace(revenue, goal, today);
  const avgTicket = pnl.jobCount > 0 ? revenue / pnl.jobCount : 0;
  const jobsNeeded = avgTicket > 0 ? Math.ceil(forecast.remaining / avgTicket) : null;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-5 [&>*:last-child]:col-span-2 lg:[&>*:last-child]:col-span-1">
        <StatCard
          label={L("Revenue (MTD)", "הכנסות החודש")}
          value={<span dir="ltr">{moneyShort(revenue)}</span>}
          hint={
            <span className="inline-flex items-center gap-1.5">
              {L("{n} jobs", "{n} עבודות", { n: pnl.jobCount })}
              {priorRevenue > 0 ? <DeltaBadge value={(revenue - priorRevenue) / priorRevenue} label={L("vs last month to date", "לעומת החודש שעבר עד היום")} /> : null}
            </span>
          }
          tone="accent"
        />
        <StatCard label={L("Collected", "נגבה")} value={<span dir="ltr">{moneyShort(pnl.collected)}</span>} hint={todayIn > 0 ? L("{a} today", "{a} היום", { a: moneyShort(todayIn) }) : undefined} tone="ok" />
        <StatCard
          label={L("Outstanding", "פתוח לגבייה")}
          value={<span dir="ltr">{moneyShort(outstanding)}</span>}
          hint={open.rows.length ? L("{n} jobs · all time", "{n} עבודות · סה״כ", { n: open.rows.length }) : L("all time", "סה״כ")}
          tone={outstanding > 0 ? "warn" : "plain"}
          onClick={() => onTab("receivables")}
        />
        <StatCard
          label={L("Expenses", "הוצאות")}
          value={<span dir="ltr">{moneyShort(pnl.expenseTotal)}</span>}
          hint={prior.expenseTotal > 0 ? <DeltaBadge value={(pnl.expenseTotal - prior.expenseTotal) / prior.expenseTotal} good="down" label={L("vs last month to date", "לעומת החודש שעבר עד היום")} /> : undefined}
          onClick={() => onTab("expenses")}
        />
        <StatCard
          label={L("Net profit", "רווח נקי")}
          value={<span dir="ltr">{moneyShort(pnl.net)}</span>}
          hint={pnl.margin !== null ? L("{n}% margin", "{n}% רווחיות", { n: pnl.margin }) : undefined}
          tone={pnl.net >= 0 ? "ok" : "danger"}
          onClick={() => onTab("reports")}
        />
      </div>

      {dueRepeats.length ? (
        <button
          type="button"
          onClick={() => onTab("expenses")}
          className="press flex w-full items-center gap-3 rounded-xl border border-warn bg-warn-soft px-4 py-3 text-start"
        >
          <Repeat className="size-5 shrink-0 text-warn" />
          <span className="min-w-0 flex-1 text-sm">
            <span className="block font-bold">{L("{n} recurring expenses to log", "{n} הוצאות קבועות לרישום", { n: dueRepeats.length })}</span>
            <span className="block truncate text-muted">{dueRepeats.map((r) => r.expense.vendor || r.expense.category).join(" · ")}</span>
          </span>
          <ChevronRight className="size-4 text-muted rtl:rotate-180" />
        </button>
      ) : null}

      {goal > 0 && !editingGoal ? (
        <Section
          title={L("Monthly goal", "יעד חודשי")}
          icon={<Target />}
          action={
            <Btn size="sm" tone="ghost" onClick={() => {
                setGoalDraft(goal);
                setEditingGoal(true);
              }}>
              {L("Change", "שנה")}
            </Btn>
          }
        >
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
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            <PaceBox label={L("Month-end pace", "צפי לסוף החודש")} value={moneyShort(forecast.projected)} tone={forecast.projected >= goal ? "ok" : "warn"} />
            <PaceBox label={L("Needed per day", "נדרש ליום")} value={revenue >= goal ? "—" : moneyShort(forecast.perDay)} hint={L("{n} days left", "נשארו {n} ימים", { n: forecast.left })} />
            <PaceBox label={L("Jobs to go", "עבודות שחסרות")} value={revenue >= goal ? "0" : jobsNeeded === null ? "—" : String(jobsNeeded)} hint={avgTicket > 0 ? L("at {a} avg", "לפי ממוצע {a}", { a: moneyShort(avgTicket) }) : undefined} />
          </div>
        </Section>
      ) : (
        <Section title={L("Monthly goal", "יעד חודשי")} icon={<Target />}>
          <p className="mb-3 text-sm text-muted">{L("Set a revenue goal and the app tracks your pace every day.", "קבעו יעד הכנסות והאפליקציה תעקוב אחרי הקצב כל יום.")}</p>
          <form
            className="flex items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              patchSettings({ monthlyGoal: Math.max(0, Math.round(goalDraft)) });
              setEditingGoal(false);
              toast.success(L("Goal set", "היעד נקבע"));
            }}
          >
            <NumberInput className="max-w-40" value={goalDraft} step={500} ariaLabel={L("Monthly goal", "יעד חודשי")} onChange={setGoalDraft} />
            <Btn type="submit" tone="accent">
              {L("Save", "שמור")}
            </Btn>
            {editingGoal ? (
              <Btn tone="ghost" onClick={() => setEditingGoal(false)}>
                {L("Cancel", "ביטול")}
              </Btn>
            ) : null}
          </form>
        </Section>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Section
          title={L("Today", "היום")}
          icon={<Banknote />}
          action={
            <Btn size="sm" tone="outline" onClick={onCash}>
              {L("Count drawer", "ספירת קופה")}
            </Btn>
          }
        >
          <div className="grid grid-cols-2 gap-2">
            <PaceBox label={L("Collected today", "נגבה היום")} value={money(todayIn)} />
            <PaceBox label={L("In cash", "במזומן")} value={money(cashToday)} />
          </div>
        </Section>
        {tax.next ? (
          <button type="button" onClick={onTaxes} className="press flex min-w-0 items-center gap-3 rounded-xl border border-line bg-surface p-4 text-start hover:border-accent">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-navy text-white">
              <Landmark className="size-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[11px] font-bold tracking-[0.14em] text-muted uppercase">{L("Estimated tax · Q{q}", "מקדמת מס · רבעון {q}", { q: tax.next.q })}</span>
              <span className="block text-sm">
                {L("Set aside {a} by {d}", "להפריש {a} עד {d}", { a: money(tax.next.total), d: formatISODate(tax.next.due, locale) })}
              </span>
            </span>
            <ChevronRight className="size-4 text-muted rtl:rotate-180" />
          </button>
        ) : null}
      </div>

      {open.rows.length ? (
        <Section
          title={L("Oldest open balances", "היתרות הוותיקות")}
          action={
            <Btn size="sm" tone="ghost" onClick={() => onTab("receivables")}>
              {L("All {n}", "כל ה-{n}", { n: open.rows.length })}
            </Btn>
          }
        >
          <ul className="divide-y divide-line">
            {open.rows.slice(0, 3).map((row) => (
              <li key={row.job.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="min-w-0 truncate font-semibold">{row.job.clientName || row.job.clientAddress || row.job.id}</span>
                <span className="flex shrink-0 items-center gap-2">
                  <Badge tone={row.days > 60 ? "danger" : row.days > 30 ? "warn" : "plain"}>{L("{n}d", "{n} ימים", { n: row.days })}</Badge>
                  <span dir="ltr" className="font-mono font-bold">
                    {money(row.balance)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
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
            <>
              <ShareBars rows={split.map((s) => ({ id: s.method, label: methodLabel(s.method, lang), amount: s.amount }))} />
              {fees > 0 ? (
                <p className="mt-3 text-xs text-faint">
                  {L("Card fees this month, est.: {a} at {p}%", "עמלות כרטיס החודש, הערכה: {a} לפי {p}%", { a: money(fees), p: settings.cardFeePct })}
                </p>
              ) : null}
            </>
          )}
        </Section>
      </div>
    </div>
  );
}

function PaceBox({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "ok" | "warn" }) {
  return (
    <div className="min-w-0 rounded-lg border border-line bg-bg px-2 py-2">
      <p className="line-clamp-2 min-h-[2.2em] text-[10px] leading-tight font-bold tracking-wider text-faint uppercase">{label}</p>
      <p dir="ltr" className={tone === "ok" ? "font-mono text-base font-bold text-ok" : tone === "warn" ? "font-mono text-base font-bold text-warn" : "font-mono text-base font-bold"}>
        {value}
      </p>
      {hint ? <p className="truncate text-[10px] text-muted">{hint}</p> : null}
    </div>
  );
}
