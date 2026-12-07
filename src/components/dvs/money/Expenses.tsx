import { Car, CalendarClock, Paperclip, Plus, Receipt, Repeat, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { addMonthsISO, formatISODate, formatMonthYear, money, todayISO, uid } from "@/lib/dvs/calc";
import { categoryLabel, EXPENSE_CATEGORIES, expensesByMonth, isRefund, logRecurring, mileageSummary, recurrenceLabel, recurringExpenses, recurringMonthly, yearPeriod } from "@/lib/dvs/ledger";
import { useDvs } from "@/lib/dvs/store";
import { localeOf, useTx } from "@/lib/dvs/tx";
import type { Expense, ExpenseCategory } from "@/lib/dvs/types";
import { Badge, Btn, Chip, EmptyState, Section, SelectField, Sheet, controlClass } from "../ui";
import { ShareBars } from "./bars";
import { MileageForm, type ExpenseDraft } from "./ExpenseSheet";

type Quick = { id: string; en: string; he: string; category: ExpenseCategory; amount?: number; vendor?: string };

const QUICK: Quick[] = [
  { id: "gas", en: "Gas $60", he: "דלק $60", category: "fuel", amount: 60, vendor: "Gas" },
  { id: "tolls", en: "Tolls $17", he: "אגרה $17", category: "tolls", amount: 17, vendor: "Tolls" },
  { id: "parking", en: "Parking", he: "חניה", category: "tolls", vendor: "Parking" },
  { id: "lunch", en: "Lunch", he: "ארוחת צהריים", category: "meals", vendor: "Lunch" },
];

function shortDate(iso: string, locale: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(locale, { month: "short", day: "numeric" });
}

export function ExpensesTab({ onEdit }: { onEdit: (draft: ExpenseDraft) => void }) {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang);
  const locale = localeOf(lang);
  const expenses = useDvs((state) => state.expenses);
  const upsert = useDvs((state) => state.upsert);
  const removeFrom = useDvs((state) => state.removeFrom);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<ExpenseCategory | "all">("all");
  const [showMileage, setShowMileage] = useState(false);
  const [noReceipt, setNoReceipt] = useState(false);
  const [viewing, setViewing] = useState<Expense | null>(null);
  const today = todayISO();
  const repeats = useMemo(() => recurringExpenses(expenses, today), [expenses, today]);
  const runRate = useMemo(() => recurringMonthly(expenses), [expenses]);
  const miles = useMemo(() => mileageSummary(expenses, yearPeriod(today)), [expenses, today]);
  const missing = useMemo(() => expenses.filter((e) => !e.receipt && !isRefund(e) && e.vendor !== "Mileage" && e.amount >= 75).length, [expenses]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return expenses.filter(
      (e) =>
        (!noReceipt || (!e.receipt && !isRefund(e) && e.vendor !== "Mileage" && e.amount >= 75)) &&
        (category === "all" || e.category === category) &&
        (!q || `${e.vendor} ${e.note} ${categoryLabel(e.category, lang)} ${e.amount}`.toLowerCase().includes(q)),
    );
  }, [expenses, query, category, lang, noReceipt]);
  const months = useMemo(() => expensesByMonth(filtered), [filtered]);
  const monthTotals = useMemo(() => new Map(expensesByMonth(expenses).map((g) => [g.month, g.total])), [expenses]);

  const logNow = (e: Expense) => {
    const { next, previous } = logRecurring(e, today);
    upsert("expenses", previous);
    upsert("expenses", next);
    toast.success(L("Logged {a} · {v}", "נרשם {a} · {v}", { a: money(next.amount), v: next.vendor || categoryLabel(next.category, lang) }), {
      action: {
        label: L("Undo", "בטל"),
        onClick: () => {
          removeFrom("expenses", next.id);
          upsert("expenses", e);
        },
      },
    });
  };

  const quickAdd = (quick: Quick) => {
    if (!quick.amount) {
      onEdit({ category: quick.category, vendor: quick.vendor ?? "", date: todayISO() });
      return;
    }
    const expense: Expense = {
      id: uid("ex"),
      date: todayISO(),
      category: quick.category,
      amount: quick.amount,
      vendor: quick.vendor ?? "",
      note: "",
      receipt: null,
    };
    upsert("expenses", expense);
    toast.success(L("Added {a} · {c}", "נוסף {a} · {c}", { a: money(expense.amount), c: categoryLabel(expense.category, lang) }), {
      action: { label: L("Undo", "בטל"), onClick: () => removeFrom("expenses", expense.id) },
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5">
        <Btn tone="accent" onClick={() => onEdit({ date: todayISO() })}>
          <Plus className="size-4" /> {L("Add expense", "הוסף הוצאה")}
        </Btn>
        {QUICK.map((quick) => (
          <Btn key={quick.id} onClick={() => quickAdd(quick)}>
            {lang === "he" ? quick.he : quick.en}
          </Btn>
        ))}
        <Btn tone={showMileage ? "outline" : "plain"} onClick={() => setShowMileage((v) => !v)}>
          <Car className="size-4" /> {L("Mileage", "קילומטראז׳")}
        </Btn>
      </div>

      {repeats.length ? (
        <Section
          title={L("Recurring", "הוצאות קבועות")}
          icon={<Repeat />}
          action={
            <span className="text-xs text-muted">
              <span dir="ltr" className="font-mono font-bold text-fg">
                {money(runRate)}
              </span>{" "}
              {L("/ month", "לחודש")}
            </span>
          }
        >
          <ul className="divide-y divide-line">
            {repeats.map(({ expense: e, next, due, days }) => (
              <li key={e.id} className="flex items-center gap-3 py-2">
                <button type="button" className="min-w-0 flex-1 text-start" onClick={() => onEdit(e)}>
                  <span className="block truncate text-sm font-semibold">{e.vendor || categoryLabel(e.category, lang)}</span>
                  <span className="block truncate text-xs text-muted">
                    {recurrenceLabel(e.recurring!, lang)} · {categoryLabel(e.category, lang)} ·{" "}
                    <span className={due ? "font-bold text-warn" : ""}>
                      {due ? (days < 0 ? L("due {n}d ago", "הגיע לפני {n} ימים", { n: -days }) : L("due today", "היום")) : L("next {d}", "הבא {d}", { d: formatISODate(next, locale) })}
                    </span>
                  </span>
                </button>
                <span dir="ltr" className="font-mono text-sm font-bold">
                  {money(e.amount)}
                </span>
                <Btn size="sm" tone={due ? "accent" : "ghost"} onClick={() => logNow(e)} title={L("Log it now", "רשום עכשיו")}>
                  <CalendarClock className="size-3.5" />
                  {due ? L("Log", "רשום") : <span className="sr-only">{L("Log it now", "רשום עכשיו")}</span>}
                </Btn>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {miles.trips > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface px-4 py-3 text-sm">
          <span className="flex items-center gap-2 font-semibold">
            <Car className="size-4 text-accent" />
            {L("Mileage this year", "קילומטראז׳ השנה")}
          </span>
          <span className="text-muted">
            <span dir="ltr" className="font-mono font-bold text-fg">
              {miles.miles.toLocaleString("en-US")} mi
            </span>{" "}
            · {L("{n} trips", "{n} נסיעות", { n: miles.trips })} ·{" "}
            <span dir="ltr" className="font-mono font-bold text-ok">
              {money(miles.amount)}
            </span>{" "}
            {L("deduction", "ניכוי")}
          </span>
        </div>
      ) : null}

      {showMileage ? (
        <Section title={L("Mileage logger", "רישום נסיעות")}>
          <MileageForm onDone={() => setShowMileage(false)} />
        </Section>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-[1fr_14rem] sm:items-end">
        <label className="relative block">
          <span className="sr-only">{L("Search expenses", "חיפוש הוצאות")}</span>
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
          <input
            type="search"
            className={cn(controlClass, "ps-9")}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={L("Vendor, note or amount", "ספק, הערה או סכום")}
          />
        </label>
        <SelectField label={L("Category", "קטגוריה")} value={category} onChange={(v) => setCategory(v as ExpenseCategory | "all")}>
          <option value="all">{L("All categories", "כל הקטגוריות")}</option>
          {EXPENSE_CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c[lang]}
            </option>
          ))}
        </SelectField>
      </div>

      <div className="flex flex-wrap gap-1.5">
        <Chip on={noReceipt} tone="accent" onClick={() => setNoReceipt((v) => !v)}>
          <span className="inline-flex items-center gap-1.5">
            <Paperclip className="size-3.5" />
            {L("No receipt, $75+", "בלי קבלה, $75+")}
            {missing > 0 ? <Badge tone="warn">{missing}</Badge> : null}
          </span>
        </Chip>
      </div>

      {expenses.length === 0 ? (
        <EmptyState
          icon={<Receipt className="size-8" />}
          title={L("No expenses yet", "אין הוצאות עדיין")}
          body={L("Log gas, tolls and parts as you go — the profit numbers depend on it.", "רשום דלק, אגרות וחלקים תוך כדי — חישוב הרווח תלוי בזה.")}
        />
      ) : months.length === 0 ? (
        <EmptyState title={L("No matching expenses", "אין הוצאות מתאימות")} />
      ) : (
        months.map((group) => (
          <Section
            key={group.month}
            title={formatMonthYear(`${group.month}-01`, locale)}
            action={
              <span className="flex items-baseline gap-2">
                {group.month !== today.slice(0, 7) ? (
                  <MonthDelta now={monthTotals.get(group.month) ?? 0} before={monthTotals.get(addMonthsISO(`${group.month}-01`, -1).slice(0, 7))} />
                ) : null}
                <span dir="ltr" className="font-mono text-sm font-bold">
                  {money(group.total)}
                </span>
              </span>
            }
          >
            {group.categories.length > 1 ? (
              <div className="mb-4">
                <ShareBars tone="muted" rows={group.categories.map((c) => ({ id: c.category, label: categoryLabel(c.category, lang), amount: c.amount }))} />
              </div>
            ) : null}
            <ul className="divide-y divide-line">
              {group.items.map((e) => (
                <li key={e.id} className="flex items-center gap-2">
                  {e.receipt ? (
                    <button type="button" onClick={() => setViewing(e)} className="shrink-0" aria-label={L("View receipt", "הצג קבלה")}>
                      <img src={e.receipt} alt="" className="size-10 rounded-md border border-line object-cover" />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => onEdit(e)}
                    className="flex min-h-14 w-full items-center gap-3 py-2 text-start hover:text-accent"
                  >
                    <span className="w-14 shrink-0 text-xs text-faint">{shortDate(e.date, locale)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{e.vendor || categoryLabel(e.category, lang)}</span>
                      <span className="block truncate text-xs text-muted">
                        {categoryLabel(e.category, lang)}
                        {e.note ? ` · ${e.note}` : ""}
                      </span>
                    </span>
                    {e.recurring ? <Repeat className="size-3.5 shrink-0 text-faint" aria-label={L("Recurring", "קבועה")} /> : null}
                    {isRefund(e) ? <Badge tone="danger">{L("Refund", "החזר")}</Badge> : null}
                    <span dir="ltr" className="font-mono text-sm font-bold">
                      {money(e.amount)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </Section>
        ))
      )}

      <Sheet open={viewing !== null} onClose={() => setViewing(null)} title={viewing ? `${viewing.vendor || categoryLabel(viewing.category, lang)} · ${money(viewing.amount)}` : ""}>
        {viewing?.receipt ? (
          <div className="space-y-3">
            <img src={viewing.receipt} alt={L("Receipt", "קבלה")} className="mx-auto max-h-[65vh] rounded-lg border border-line object-contain" />
            <div className="flex gap-2">
              <a className="press inline-flex h-11 flex-1 items-center justify-center rounded-lg border border-line bg-surface-2 text-sm font-bold" href={viewing.receipt} download={`receipt-${viewing.date}-${viewing.id}.jpg`}>
                {L("Download", "הורד")}
              </a>
              <Btn
                className="flex-1"
                onClick={() => {
                  const e = viewing;
                  setViewing(null);
                  onEdit(e);
                }}
              >
                {L("Edit expense", "ערוך הוצאה")}
              </Btn>
            </div>
          </div>
        ) : null}
      </Sheet>
    </div>
  );
}

/** Month-over-month change of a month's spend, shown beside its total. */
function MonthDelta({ now, before }: { now: number; before: number | undefined }) {
  const L = useTx();
  if (!before || before <= 0) return null;
  const pct = Math.round(((now - before) / before) * 100);
  if (pct === 0) return null;
  return (
    <span className={cn("font-mono text-[11px] font-bold", pct > 0 ? "text-warn" : "text-ok")} title={L("vs the month before", "לעומת החודש הקודם")}>
      <span dir="ltr">{pct > 0 ? `+${pct}%` : `−${Math.abs(pct)}%`}</span>
    </span>
  );
}
