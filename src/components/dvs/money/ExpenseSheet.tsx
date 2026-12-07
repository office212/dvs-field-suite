import { Camera, Trash2, X } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { money, todayISO, uid } from "@/lib/dvs/calc";
import { EXPENSE_CATEGORIES, mileageExpense } from "@/lib/dvs/ledger";
import { compressImage } from "@/lib/dvs/photos";
import { useDvs } from "@/lib/dvs/store";
import { useTx } from "@/lib/dvs/tx";
import type { Expense, ExpenseCategory } from "@/lib/dvs/types";
import { Btn, Field, SelectField, Sheet, controlClass } from "../ui";

export type ExpenseDraft = Partial<Expense> | null;

function parseAmount(text: string) {
  const n = Number(text.replace(/[^\d.]/g, ""));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

/** Add or edit one expense. `draft` with an id edits; without one it starts a new expense. */
export function ExpenseSheet({ draft, onClose }: { draft: ExpenseDraft; onClose: () => void }) {
  const L = useTx();
  const editing = Boolean(draft?.id);
  return (
    <Sheet open={draft !== null} onClose={onClose} title={editing ? L("Edit expense", "עריכת הוצאה") : L("New expense", "הוצאה חדשה")}>
      {draft ? <ExpenseForm key={draft.id ?? "new"} draft={draft} onClose={onClose} /> : null}
    </Sheet>
  );
}

function ExpenseForm({ draft, onClose }: { draft: Partial<Expense>; onClose: () => void }) {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang);
  const upsert = useDvs((state) => state.upsert);
  const removeFrom = useDvs((state) => state.removeFrom);
  const [date, setDate] = useState(draft.date ?? todayISO());
  const [category, setCategory] = useState<ExpenseCategory>(draft.category ?? "fuel");
  const [amount, setAmount] = useState(draft.amount ? String(draft.amount) : "");
  const [vendor, setVendor] = useState(draft.vendor ?? "");
  const [note, setNote] = useState(draft.note ?? "");
  const [receipt, setReceipt] = useState<string | null>(draft.receipt ?? null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const value = parseAmount(amount);
  const valid = value > 0 && /^\d{4}-\d{2}-\d{2}$/.test(date);

  const save = () => {
    if (!valid) return;
    upsert("expenses", {
      id: draft.id ?? uid("ex"),
      date,
      category,
      amount: value,
      vendor: vendor.trim(),
      note: note.trim(),
      receipt,
    });
    toast.success(draft.id ? L("Expense updated", "ההוצאה עודכנה") : L("Expense added", "ההוצאה נוספה"));
    onClose();
  };

  const remove = () => {
    if (!draft.id) return;
    const snapshot = useDvs.getState().expenses.find((e) => e.id === draft.id);
    removeFrom("expenses", draft.id);
    onClose();
    toast(L("Expense deleted", "ההוצאה נמחקה"), {
      action: snapshot ? { label: L("Undo", "בטל"), onClick: () => useDvs.getState().upsert("expenses", snapshot) } : undefined,
    });
  };

  const pickReceipt = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      setReceipt(await compressImage(file, 1000, 0.6));
    } catch {
      toast.error(L("Could not read that photo", "לא ניתן לקרוא את התמונה"));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label={L("Amount", "סכום")}>
          <input
            dir="ltr"
            inputMode="decimal"
            autoFocus={!draft.id}
            className={cn(controlClass, "font-mono text-lg font-bold")}
            value={amount}
            placeholder="0.00"
            onChange={(event) => setAmount(event.target.value)}
          />
        </Field>
        <Field label={L("Date", "תאריך")}>
          <input dir="ltr" type="date" className={controlClass} value={date} onChange={(event) => setDate(event.target.value)} />
        </Field>
      </div>
      <SelectField label={L("Category", "קטגוריה")} value={category} onChange={(v) => setCategory(v as ExpenseCategory)}>
        {EXPENSE_CATEGORIES.map((c) => (
          <option key={c.id} value={c.id}>
            {c[lang]}
          </option>
        ))}
      </SelectField>
      <Field label={L("Vendor", "ספק")}>
        <input className={controlClass} value={vendor} onChange={(event) => setVendor(event.target.value)} placeholder={L("Shell, Home Depot…", "Shell, Home Depot…")} />
      </Field>
      <Field label={L("Note", "הערה")}>
        <input className={controlClass} value={note} onChange={(event) => setNote(event.target.value)} />
      </Field>

      <div>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(event) => void pickReceipt(event.target.files?.[0])} />
        {receipt ? (
          <div className="flex items-center gap-3">
            <a href={receipt} target="_blank" rel="noopener noreferrer" className="block">
              <img src={receipt} alt={L("Receipt", "קבלה")} className="h-20 w-16 rounded-lg border border-line object-cover" />
            </a>
            <Btn tone="ghost" onClick={() => setReceipt(null)}>
              <X className="size-4" /> {L("Remove receipt", "הסר קבלה")}
            </Btn>
          </div>
        ) : (
          <Btn onClick={() => fileRef.current?.click()} disabled={busy}>
            <Camera className="size-4" /> {busy ? L("Reading photo…", "קורא תמונה…") : L("Receipt photo", "צילום קבלה")}
          </Btn>
        )}
      </div>

      <div className="flex gap-2 pt-2">
        {draft.id ? (
          <Btn tone="danger" size="lg" onClick={remove}>
            <Trash2 className="size-4" />
            <span className="sr-only sm:not-sr-only">{L("Delete", "מחק")}</span>
          </Btn>
        ) : null}
        <Btn type="submit" tone="accent" size="lg" className="flex-1" disabled={!valid || busy}>
          {L("Save", "שמור")} {value > 0 ? <span dir="ltr">{money(value)}</span> : null}
        </Btn>
      </div>
    </form>
  );
}

/** Miles × the per-mile rate from Settings, stored as a vehicle expense. */
export function MileageSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const L = useTx();
  return (
    <Sheet open={open} onClose={onClose} title={L("Log mileage", "רישום קילומטראז׳")}>
      {open ? <MileageForm onDone={onClose} /> : null}
    </Sheet>
  );
}

export function MileageForm({ onDone }: { onDone?: () => void }) {
  const L = useTx();
  const rate = useDvs((state) => state.settings.mileageRate);
  const upsert = useDvs((state) => state.upsert);
  const [miles, setMiles] = useState("");
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState("");
  const n = parseAmount(miles);
  const amount = Math.round(n * Math.max(0, rate) * 100) / 100;

  const log = () => {
    if (!(n > 0)) return;
    upsert("expenses", mileageExpense(n, rate, date, note));
    toast.success(L("Logged {m} mi ({a})", "נרשמו {m} מייל ({a})", { m: n, a: money(amount) }));
    setMiles("");
    setNote("");
    onDone?.();
  };

  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        log();
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label={L("Miles driven", "מיילים")}>
          <input dir="ltr" inputMode="decimal" className={cn(controlClass, "font-mono text-lg font-bold")} value={miles} placeholder="0" onChange={(event) => setMiles(event.target.value)} />
        </Field>
        <Field label={L("Date", "תאריך")}>
          <input dir="ltr" type="date" className={controlClass} value={date} onChange={(event) => setDate(event.target.value)} />
        </Field>
      </div>
      <Field label={L("Trip note", "הערת נסיעה")}>
        <input className={controlClass} value={note} onChange={(event) => setNote(event.target.value)} placeholder={L("Brooklyn → Staten Island jobs", "עבודות ברוקלין ← סטטן איילנד")} />
      </Field>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted">
          <span dir="ltr" className="font-mono">
            {n || 0} mi × ${rate}
          </span>{" "}
          = <span dir="ltr" className="font-mono font-bold text-fg">{money(amount)}</span>
        </p>
        <Btn type="submit" tone="accent" size="lg" disabled={!(n > 0)}>
          {L("Log", "רשום")}
        </Btn>
      </div>
      {!(rate > 0) ? <p className="text-xs text-warn">{L("Set a per-mile rate in Settings first.", "הגדר תעריף למייל בהגדרות.")}</p> : null}
    </form>
  );
}
