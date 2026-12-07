import { HandCoins, Undo2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { money, todayISO, totals } from "@/lib/dvs/calc";
import { PAY_METHODS, paymentsOf, recordPayment, refundExpense, refundsFor } from "@/lib/dvs/ledger";
import { useDvs } from "@/lib/dvs/store";
import { localeOf, useTx } from "@/lib/dvs/tx";
import type { Job, PayMethod } from "@/lib/dvs/types";
import { Btn, Field, Sheet, controlClass } from "../ui";

// "Invoice" is how a job was billed, not how money arrived.
const METHODS = PAY_METHODS.filter((m) => m.id !== "invoice");

function parseMoney(text: string) {
  const n = Number(text.replace(/,/g, ".").replace(/[^\d.]/g, ""));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

function MethodPicker({ value, onChange }: { value: PayMethod; onChange: (m: PayMethod) => void }) {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang);
  return (
    <div role="radiogroup" aria-label={L("Paid by", "שולם ב")} className="flex flex-wrap gap-1.5">
      {METHODS.map((m) => (
        <button
          key={m.id}
          type="button"
          role="radio"
          aria-checked={value === m.id}
          onClick={() => onChange(m.id)}
          className={cn(
            "press h-10 rounded-lg border px-3 text-sm font-bold",
            value === m.id ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface-2 text-fg",
          )}
        >
          {lang === "he" ? m.he : m.en}
        </button>
      ))}
    </div>
  );
}

/** Take part (or all) of an open balance. Closes the job as paid when nothing is left. */
export function PartPaymentSheet({ job, onClose }: { job: Job | null; onClose: () => void }) {
  const L = useTx();
  return (
    <Sheet open={job !== null} onClose={onClose} title={L("Record a payment", "רישום תשלום")}>
      {job ? <PartPaymentForm key={job.id} job={job} onClose={onClose} /> : null}
    </Sheet>
  );
}

function PartPaymentForm({ job, onClose }: { job: Job; onClose: () => void }) {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang);
  const patchArchived = useDvs((state) => state.patchArchived);
  const sum = totals(job);
  const [amount, setAmount] = useState(sum.balance.toFixed(2));
  const [method, setMethod] = useState<PayMethod>(job.payMethod === "invoice" ? "zelle" : job.payMethod);
  const [date, setDate] = useState(todayISO());
  const value = parseMoney(amount);
  const over = value > sum.balance + 0.004;
  const valid = value > 0 && !over;
  const left = Math.max(0, Math.round((sum.balance - value) * 100) / 100);
  const history = paymentsOf(job);

  const save = () => {
    if (!valid) return;
    // Noon on the chosen day, so the payment lands on that date in every timezone math.
    const at = date === todayISO() ? new Date().toISOString() : new Date(`${date}T12:00:00`).toISOString();
    const before = { deposit: job.deposit, payments: job.payments, log: job.log, payStatus: job.payStatus, paidAt: job.paidAt, payMethod: job.payMethod, stage: job.stage, docKind: job.docKind };
    patchArchived(job.id, recordPayment(job, value, method, at));
    toast.success(
      left > 0
        ? L("{a} recorded · {b} still open", "נרשם {a} · נשארו {b}", { a: money(value), b: money(left) })
        : L("{a} recorded · paid in full", "נרשם {a} · שולם במלואו", { a: money(value) }),
      { action: { label: L("Undo", "בטל"), onClick: () => useDvs.getState().patchArchived(job.id, before) } },
    );
    onClose();
  };

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <div className="flex items-baseline justify-between gap-3 rounded-lg border border-line bg-bg p-3">
        <div className="min-w-0">
          <p className="truncate font-bold">{job.clientName || job.clientAddress || job.id}</p>
          <p className="text-xs text-muted" dir="ltr">
            {job.id} · {L("total", "סה״כ")} {money(sum.total)}
          </p>
        </div>
        <p className="text-end">
          <span className="block text-[11px] font-bold tracking-widest text-faint uppercase">{L("Open", "פתוח")}</span>
          <span dir="ltr" className="font-mono text-lg font-bold">
            {money(sum.balance)}
          </span>
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label={L("Amount received", "סכום שהתקבל")}>
          <input
            dir="ltr"
            inputMode="decimal"
            autoFocus
            className={cn(controlClass, "font-mono text-lg font-bold", over && "border-danger")}
            value={amount}
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) => setAmount(event.target.value)}
          />
        </Field>
        <Field label={L("Date", "תאריך")}>
          <input dir="ltr" type="date" max={todayISO()} className={controlClass} value={date} onChange={(event) => setDate(event.target.value || todayISO())} />
        </Field>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {[0.25, 0.5, 1].map((share) => (
          <Btn key={share} size="sm" onClick={() => setAmount((Math.round(sum.balance * share * 100) / 100).toFixed(2))}>
            {share === 1 ? L("Full balance", "כל היתרה") : `${share * 100}%`}
          </Btn>
        ))}
      </div>
      {over ? <p className="text-sm text-danger">{L("That's more than the open balance.", "זה יותר מהיתרה הפתוחה.")}</p> : null}
      <div>
        <span className="mb-1.5 block text-sm font-medium text-muted">{L("Paid by", "שולם ב")}</span>
        <MethodPicker value={method} onChange={setMethod} />
      </div>
      {history.length ? (
        <div>
          <p className="mb-1 text-[11px] font-bold tracking-widest text-faint uppercase">{L("Earlier payments", "תשלומים קודמים")}</p>
          <ul className="divide-y divide-line text-sm">
            {history.map((p, i) => (
              <li key={`${p.at}-${i}`} className="flex justify-between gap-3 py-1.5">
                <span className="text-muted">
                  {new Date(p.at).toLocaleDateString(localeOf(lang), { month: "short", day: "numeric" })} · {METHODS.find((m) => m.id === p.method)?.[lang] ?? p.method}
                </span>
                <span dir="ltr" className="font-mono font-bold">
                  {money(p.amount)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <Btn type="submit" tone="accent" size="lg" className="w-full" disabled={!valid}>
        <HandCoins className="size-4" />
        {left > 0 && valid
          ? L("Record {a} · {b} left", "רשום {a} · נשאר {b}", { a: money(value), b: money(left) })
          : L("Record {a} · paid in full", "רשום {a} · שולם במלואו", { a: money(value) })}
      </Btn>
    </form>
  );
}

/** Give money back on a job. Stored as a refund line that comes off sales in the P&L. */
export function RefundSheet({ job, onClose }: { job: Job | null; onClose: () => void }) {
  const L = useTx();
  return (
    <Sheet open={job !== null} onClose={onClose} title={L("Refund", "החזר כספי")}>
      {job ? <RefundForm key={job.id} job={job} onClose={onClose} /> : null}
    </Sheet>
  );
}

function RefundForm({ job, onClose }: { job: Job; onClose: () => void }) {
  const L = useTx();
  const expenses = useDvs((state) => state.expenses);
  const upsert = useDvs((state) => state.upsert);
  const removeFrom = useDvs((state) => state.removeFrom);
  const patchArchived = useDvs((state) => state.patchArchived);
  const sum = totals(job);
  const paid = job.payStatus === "paid" ? sum.total : sum.deposit;
  const already = refundsFor(expenses, job.id);
  const room = Math.max(0, Math.round((paid - already) * 100) / 100);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PayMethod>(job.payMethod === "invoice" ? "zelle" : job.payMethod);
  const [reason, setReason] = useState("");
  const value = parseMoney(amount);
  const valid = value > 0 && value <= room + 0.004;

  const save = () => {
    if (!valid) return;
    const refund = refundExpense(job, value, method, reason);
    upsert("expenses", refund);
    patchArchived(job.id, { log: [...(job.log ?? []), { at: new Date().toISOString(), text: `Refund given: ${money(value)} (${method})${reason.trim() ? ` — ${reason.trim()}` : ""}` }] });
    toast.success(L("Refund of {a} recorded", "נרשם החזר של {a}", { a: money(value) }), {
      action: { label: L("Undo", "בטל"), onClick: () => removeFrom("expenses", refund.id) },
    });
    onClose();
  };

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <div className="rounded-lg border border-line bg-bg p-3 text-sm">
        <p className="truncate font-bold">{job.clientName || job.clientAddress || job.id}</p>
        <p className="text-muted">
          {L("Paid", "שולם")} <span dir="ltr" className="font-mono font-bold text-fg">{money(paid)}</span>
          {already > 0 ? (
            <>
              {" · "}
              {L("already refunded", "כבר הוחזר")} <span dir="ltr" className="font-mono">{money(already)}</span>
            </>
          ) : null}
        </p>
      </div>
      <Field label={L("Refund amount (up to {a})", "סכום ההחזר (עד {a})", { a: money(room) })}>
        <input
          dir="ltr"
          inputMode="decimal"
          autoFocus
          className={cn(controlClass, "font-mono text-lg font-bold")}
          value={amount}
          placeholder="0.00"
          onChange={(event) => setAmount(event.target.value)}
        />
      </Field>
      <div>
        <span className="mb-1.5 block text-sm font-medium text-muted">{L("Refunded by", "הוחזר ב")}</span>
        <MethodPicker value={method} onChange={setMethod} />
      </div>
      <Field label={L("Reason", "סיבה")}>
        <input className={controlClass} value={reason} onChange={(event) => setReason(event.target.value)} placeholder={L("Goodwill, overcharge, cancelled add-on…", "מחווה, חיוב יתר, תוספת שבוטלה…")} />
      </Field>
      {room <= 0 ? <p className="text-sm text-muted">{L("Nothing left to refund on this job.", "לא נשאר מה להחזיר בעבודה הזו.")}</p> : null}
      <Btn type="submit" tone="danger" size="lg" className="w-full" disabled={!valid}>
        <Undo2 className="size-4" />
        {L("Refund {a}", "החזר {a}", { a: money(value) })}
      </Btn>
    </form>
  );
}
