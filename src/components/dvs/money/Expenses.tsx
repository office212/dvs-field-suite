import { Car, Paperclip, Plus, Receipt, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { formatMonthYear, money, todayISO, uid } from "@/lib/dvs/calc";
import { categoryLabel, EXPENSE_CATEGORIES, expensesByMonth } from "@/lib/dvs/ledger";
import { useDvs } from "@/lib/dvs/store";
import { localeOf, useTx } from "@/lib/dvs/tx";
import type { Expense, ExpenseCategory } from "@/lib/dvs/types";
import { Btn, EmptyState, Section, SelectField, controlClass } from "../ui";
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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return expenses.filter(
      (e) =>
        (category === "all" || e.category === category) &&
        (!q || `${e.vendor} ${e.note} ${categoryLabel(e.category, lang)} ${e.amount}`.toLowerCase().includes(q)),
    );
  }, [expenses, query, category, lang]);
  const months = useMemo(() => expensesByMonth(filtered), [filtered]);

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
              <span dir="ltr" className="font-mono text-sm font-bold">
                {money(group.total)}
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
                <li key={e.id}>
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
                    {e.receipt ? <Paperclip className="size-4 shrink-0 text-faint" aria-label={L("Has receipt", "יש קבלה")} /> : null}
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
    </div>
  );
}
