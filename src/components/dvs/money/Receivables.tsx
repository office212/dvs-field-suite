import { Check, ChevronLeft, ChevronRight, FileDown, FolderOpen, HandCoins, MessageSquare, Phone, Search, Send, Undo2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { clientKey, daysBetweenISO, formatISODate, money, moneyShort, todayISO, totals } from "@/lib/dvs/calc";
import { download } from "@/lib/dvs/exporters";
import {
  AGING_BUCKETS,
  PAY_METHODS,
  REMINDER_LOG,
  averageDaysToPay,
  collections,
  dunningBody,
  dunningStep,
  lastReminder,
  methodLabel,
  receivables,
  receivablesCsv,
  refundsFor,
  type AgingBucket,
  type DunningStep,
  type Receivable,
} from "@/lib/dvs/ledger";
import { smsUrl, whatsappUrl } from "@/lib/dvs/share";
import { useDvs } from "@/lib/dvs/store";
import { fillTemplate, jobVars } from "@/lib/dvs/templates";
import { localeOf, useTx } from "@/lib/dvs/tx";
import type { Job, PayMethod, ReportLang } from "@/lib/dvs/types";
import { templateBody } from "../clients/ClientSheet";
import { openPaymentRequest } from "../payments/state";
import { Badge, Btn, EmptyState, Section, Segment, Sheet, StatCard, WhatsAppIcon, controlClass } from "../ui";
import { PartPaymentSheet, RefundSheet } from "./PaymentSheets";

// "Invoice" is how a job was billed, not how money arrived, so it is not offered here.
const METHODS = PAY_METHODS.filter((m) => m.id !== "invoice");

const BUCKET_TONE: Record<AgingBucket, "plain" | "warn" | "danger"> = {
  "0-30": "plain",
  "31-60": "warn",
  "61-90": "danger",
  "90+": "danger",
};

const BUCKET_FILL: Record<AgingBucket, string> = {
  "0-30": "bg-accent",
  "31-60": "bg-warn",
  "61-90": "bg-danger/70",
  "90+": "bg-danger",
};

type Sort = "oldest" | "largest" | "name";

function bucketLabel(bucket: AgingBucket, L: ReturnType<typeof useTx>) {
  return bucket === "90+" ? L("90+ days", "90+ ימים") : L("{b} days", "{b} ימים", { b: bucket.replace("-", "–") });
}

function stepLabel(step: DunningStep, L: ReturnType<typeof useTx>) {
  return step === 1 ? L("Friendly", "ידידותית") : step === 2 ? L("Firm", "תקיפה") : L("Final notice", "התראה אחרונה");
}

function useDunning() {
  const settings = useDvs((state) => state.settings);
  return (job: Job, step: DunningStep, lang: ReportLang) => fillTemplate(dunningBody(step, lang, templateBody("tpl-pay")), jobVars(job, settings));
}

/** Write "reminder sent" to the job log so the ladder knows where it stands. */
function logReminder(job: Job, step: DunningStep) {
  const fresh = useDvs.getState().archive.find((entry) => entry.job.id === job.id)?.job ?? job;
  useDvs.getState().patchArchived(job.id, { log: [...(fresh.log ?? []), { at: new Date().toISOString(), text: `${REMINDER_LOG} (step ${step})` }] });
}

export function ReceivablesTab({ jobs }: { jobs: Job[] }) {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang);
  const reportLang = useDvs((state) => state.reportLang);
  const locale = localeOf(lang);
  const notes = useDvs((state) => state.clientNotes);
  const expenses = useDvs((state) => state.expenses);
  const markArchivedPaid = useDvs((state) => state.markArchivedPaid);
  const setConfirm = useDvs((state) => state.setConfirm);
  const [bucket, setBucket] = useState<AgingBucket | "all">("all");
  const [paying, setPaying] = useState<string | null>(null);
  const [partial, setPartial] = useState<Job | null>(null);
  const [refund, setRefund] = useState<Job | null>(null);
  const [walking, setWalking] = useState(false);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("oldest");
  const [msgLang, setMsgLang] = useState<ReportLang>(reportLang);
  const message = useDunning();
  const today = todayISO();

  const data = useMemo(() => receivables(jobs), [jobs]);
  const dso = useMemo(() => averageDaysToPay(jobs), [jobs]);
  const recent = useMemo(
    () =>
      collections(jobs, { from: daysAgo(today, 60), to: today })
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 8),
    [jobs, today],
  );
  const needle = query.trim().toLowerCase();
  const rows = useMemo(() => {
    const list = (bucket === "all" ? data.rows : data.rows.filter((r) => r.bucket === bucket)).filter(
      (r) => !needle || `${r.job.clientName} ${r.job.clientAddress} ${r.job.clientPhone} ${r.job.id}`.toLowerCase().includes(needle),
    );
    if (sort === "largest") return [...list].sort((a, b) => b.balance - a.balance);
    if (sort === "name") return [...list].sort((a, b) => (a.job.clientName || a.job.clientAddress).localeCompare(b.job.clientName || b.job.clientAddress));
    return list;
  }, [data.rows, bucket, needle, sort]);
  const blocked = useMemo(() => new Set(notes.filter((n) => n.doNotContact).map((n) => n.key)), [notes]);
  const reachable = (job: Job) => job.clientPhone.replace(/\D/g, "").length >= 7 && !blocked.has(clientKey(job));
  const queue = rows.filter((r) => reachable(r.job));
  const shownTotal = rows.reduce((sum, r) => sum + r.balance, 0);

  const markPaid = (row: Receivable, method: PayMethod) => {
    const before = { payStatus: row.job.payStatus, payMethod: row.job.payMethod, paidAt: row.job.paidAt, docKind: row.job.docKind, stage: row.job.stage };
    markArchivedPaid(row.job.id, method);
    setPaying(null);
    toast.success(L("{c} marked paid ({m})", "{c} סומן כשולם ({m})", { c: row.job.clientName || row.job.id, m: money(row.balance) }), {
      action: { label: L("Undo", "בטל"), onClick: () => useDvs.getState().patchArchived(row.job.id, before) },
    });
  };

  const recentSection = recent.length ? (
    <Section title={L("Payments in, last 60 days", "תשלומים שנכנסו, 60 יום")}>
      <ul className="divide-y divide-line">
        {recent.map((row, index) => {
          const refunded = refundsFor(expenses, row.job.id);
          return (
            <li key={`${row.job.id}-${row.date}-${index}`} className="flex items-center gap-3 py-2">
              <span className="w-14 shrink-0 text-xs text-faint">{new Date(`${row.date}T12:00:00`).toLocaleDateString(locale, { month: "short", day: "numeric" })}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{row.job.clientName || row.job.clientAddress || row.job.id}</span>
                <span className="block truncate text-xs text-muted">
                  {methodLabel(row.method, lang)}
                  {refunded > 0 ? ` · ${L("refunded {a}", "הוחזר {a}", { a: money(refunded) })}` : ""}
                </span>
              </span>
              <span dir="ltr" className="font-mono text-sm font-bold">
                {money(row.amount)}
              </span>
              <Btn size="sm" tone="ghost" title={L("Refund", "החזר")} onClick={() => setRefund(row.job)}>
                <Undo2 className="size-3.5" />
                <span className="sr-only">{L("Refund", "החזר")}</span>
              </Btn>
            </li>
          );
        })}
      </ul>
    </Section>
  ) : null;

  if (data.rows.length === 0) {
    return (
      <div className="space-y-4">
        <EmptyState icon={<Check className="size-8" />} title={L("Nothing outstanding", "אין חובות פתוחים")} body={L("Every saved job is paid.", "כל העבודות השמורות שולמו.")} />
        {recentSection}
        <RefundSheet job={refund} onClose={() => setRefund(null)} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 [&>*:last-child]:col-span-2 sm:[&>*:last-child]:col-span-1">
        <StatCard label={L("Open balances", "יתרות פתוחות")} value={<span dir="ltr">{moneyShort(data.total)}</span>} hint={L("{n} jobs", "{n} עבודות", { n: data.rows.length })} tone="warn" />
        <StatCard
          label={L("Days to get paid", "ימים עד תשלום")}
          value={dso ? dso.days : "—"}
          hint={dso ? L("avg over {n} paid jobs", "ממוצע של {n} עבודות", { n: dso.jobs }) : L("no paid jobs yet", "אין עדיין עבודות ששולמו")}
          tone={dso && dso.days > 14 ? "warn" : "ok"}
        />
        <StatCard
          label={L("Over 30 days", "מעל 30 יום")}
          value={<span dir="ltr">{moneyShort(data.total - data.buckets["0-30"].amount)}</span>}
          hint={data.total > 0 ? L("{p}% of open", "{p}% מהפתוח", { p: Math.round(((data.total - data.buckets["0-30"].amount) / data.total) * 100) }) : undefined}
          tone={data.total - data.buckets["0-30"].amount > 0 ? "danger" : "plain"}
        />
      </div>

      {/* Aging at a glance: one bar split by bucket. */}
      <div className="rounded-xl border border-line bg-surface p-3">
        <div className="flex h-3 overflow-hidden rounded-full bg-surface-3" role="img" aria-label={AGING_BUCKETS.map((id) => `${bucketLabel(id, L)}: ${money(data.buckets[id].amount)}`).join(", ")}>
          {AGING_BUCKETS.map((id) =>
            data.buckets[id].amount > 0 ? (
              <span key={id} className={cn("h-full border-e-2 border-surface last:border-e-0", BUCKET_FILL[id])} style={{ width: `${(data.buckets[id].amount / Math.max(1, data.total)) * 100}%` }} />
            ) : null,
          )}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {AGING_BUCKETS.map((id) => {
            const b = data.buckets[id];
            const on = bucket === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={on}
                onClick={() => setBucket(on ? "all" : id)}
                className={cn("press rounded-lg border px-3 py-2 text-start transition-colors", on ? "border-accent bg-accent-soft" : "border-line bg-bg hover:border-accent")}
              >
                <p className="flex items-center gap-1.5 text-[11px] font-bold tracking-widest text-faint uppercase">
                  <span aria-hidden="true" className={cn("size-2 rounded-full", BUCKET_FILL[id])} />
                  {bucketLabel(id, L)}
                </p>
                <p
                  dir="ltr"
                  className={cn(
                    "mt-0.5 text-start font-mono text-lg font-bold",
                    b.amount > 0 && BUCKET_TONE[id] === "danger" ? "text-danger" : b.amount > 0 && BUCKET_TONE[id] === "warn" ? "text-warn" : "text-fg",
                  )}
                >
                  {money(b.amount)}
                </p>
                <p className="text-xs text-muted">{L("{n} jobs", "{n} עבודות", { n: b.count })}</p>
              </button>
            );
          })}
        </div>
      </div>

      <Section
        title={L("Open · {t}", "פתוח · {t}", { t: moneyShort(shownTotal) })}
        action={
          <div className="flex gap-1.5">
            <Btn size="sm" tone="ghost" title={L("Aging report CSV", "דוח גיול CSV")} onClick={() => download(`dvs-receivables-${today}.csv`, receivablesCsv(data.rows), "text/csv")}>
              <FileDown className="size-3.5" />
              <span className="sr-only sm:not-sr-only">CSV</span>
            </Btn>
            {queue.length > 0 ? (
              <Btn size="sm" tone="outline" onClick={() => setWalking(true)}>
                <Send className="size-3.5" /> {L("Remind ({n})", "תזכורות ({n})", { n: queue.length })}
              </Btn>
            ) : null}
          </div>
        }
      >
        <div className="mb-3 grid gap-2 sm:grid-cols-[1fr_auto_auto] sm:items-center">
          <label className="relative block">
            <span className="sr-only">{L("Search balances", "חיפוש יתרות")}</span>
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
            <input type="search" className={cn(controlClass, "ps-9")} value={query} onChange={(event) => setQuery(event.target.value)} placeholder={L("Client, address or job #", "לקוח, כתובת או מס׳ עבודה")} />
          </label>
          <Segment<Sort>
            label={L("Sort", "מיון")}
            value={sort}
            onChange={setSort}
            options={[
              { id: "oldest", label: L("Oldest", "הישנים") },
              { id: "largest", label: L("Largest", "הגדולים") },
              { id: "name", label: L("Name", "שם") },
            ]}
          />
          <Segment<ReportLang>
            label={L("Message language", "שפת ההודעה")}
            value={msgLang}
            onChange={setMsgLang}
            options={[
              { id: "en", label: "EN" },
              { id: "es", label: "ES" },
              { id: "he", label: "עב" },
            ]}
          />
        </div>
        {rows.length === 0 ? <p className="py-4 text-center text-sm text-muted">{L("Nothing matches.", "אין התאמות.")}</p> : null}
        <ul className="space-y-2">
          {rows.map((row) => {
            const step = dunningStep(row.days, row.job);
            const last = lastReminder(row.job);
            const text = message(row.job, step, msgLang);
            const sum = totals(row.job);
            return (
              <li key={row.job.id} className="rounded-lg border border-line bg-bg p-3">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold">{row.job.clientName || row.job.clientAddress || row.job.id}</p>
                    <p className="text-xs text-muted">
                      {formatISODate(row.job.serviceDate, locale)} ·{" "}
                      <span dir="ltr" className="font-mono">
                        {row.job.id}
                      </span>
                      {sum.deposit > 0 ? (
                        <>
                          {" · "}
                          {L("paid {a} so far", "שולם {a} עד כה", { a: money(sum.deposit) })}
                        </>
                      ) : null}
                    </p>
                    <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-faint">
                      <Badge tone={step === 3 ? "danger" : step === 2 ? "warn" : "navy"}>{L("Next: {s}", "הבאה: {s}", { s: stepLabel(step, L) })}</Badge>
                      {last ? L("reminded {n}d ago", "נשלחה תזכורת לפני {n} ימים", { n: Math.max(0, daysBetweenISO(last.at.slice(0, 10), today)) }) : L("never reminded", "לא נשלחה תזכורת")}
                    </p>
                  </div>
                  <div className="text-end">
                    <p dir="ltr" className="font-mono font-bold">
                      {money(row.balance)}
                    </p>
                    <Badge tone={BUCKET_TONE[row.bucket]}>{L("{n}d", "{n} ימים", { n: row.days })}</Badge>
                  </div>
                </div>
                {paying === row.job.id ? (
                  <div className="mt-3 flex flex-wrap items-center gap-1.5" role="group" aria-label={L("Paid by", "שולם ב")}>
                    {METHODS.map((m) => (
                      <Btn key={m.id} size="md" onClick={() => markPaid(row, m.id)}>
                        {lang === "he" ? m.he : m.en}
                      </Btn>
                    ))}
                    <Btn tone="ghost" onClick={() => setPaying(null)}>
                      {L("Cancel", "ביטול")}
                    </Btn>
                  </div>
                ) : (
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <Btn tone="accent" onClick={() => setPaying(row.job.id)}>
                      <Check className="size-4" /> {L("Paid in full", "שולם במלואו")}
                    </Btn>
                    <Btn onClick={() => setPartial(row.job)}>
                      <HandCoins className="size-4" /> {L("Part", "חלקי")}
                    </Btn>
                    <span className="flex flex-wrap items-center gap-1">
                      {reachable(row.job) ? (
                        <>
                          <a
                            className="press inline-flex h-11 items-center gap-1.5 rounded-lg border border-line bg-surface-2 px-3 text-sm font-bold"
                            href={whatsappUrl(row.job.clientPhone, text)}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => logReminder(row.job, step)}
                            title={L("Remind on WhatsApp", "תזכורת בוואטסאפ")}
                          >
                            <WhatsAppIcon className="size-4" />
                            <span className="hidden sm:inline">{L("Remind", "תזכורת")}</span>
                          </a>
                          <a
                            className="press inline-flex size-11 items-center justify-center rounded-lg border border-line bg-surface-2"
                            href={smsUrl(row.job.clientPhone, text)}
                            onClick={() => logReminder(row.job, step)}
                            title={L("Text message", "הודעת SMS")}
                          >
                            <MessageSquare className="size-4" />
                            <span className="sr-only">SMS</span>
                          </a>
                          <a className="press inline-flex size-11 items-center justify-center rounded-lg border border-line bg-surface-2" href={`tel:${row.job.clientPhone.replace(/[^\d+]/g, "")}`} title={L("Call", "התקשר")}>
                            <Phone className="size-4" />
                            <span className="sr-only">{L("Call", "התקשר")}</span>
                          </a>
                        </>
                      ) : null}
                      <Btn tone="ghost" onClick={() => openPaymentRequest({ jobId: row.job.id })} title={L("Payment request", "בקשת תשלום")}>
                        <Send className="size-4" />
                        <span className="sr-only sm:not-sr-only">{L("Request", "בקשה")}</span>
                      </Btn>
                      <Btn tone="ghost" onClick={() => setConfirm({ kind: "load", id: row.job.id })} title={L("Open job", "פתח עבודה")}>
                        <FolderOpen className="size-4" />
                        <span className="sr-only sm:not-sr-only">{L("Open", "פתח")}</span>
                      </Btn>
                    </span>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </Section>

      {recentSection}

      <ReminderWalk open={walking} rows={queue} message={(job, step) => message(job, step, msgLang)} onClose={() => setWalking(false)} />
      <PartPaymentSheet job={partial} onClose={() => setPartial(null)} />
      <RefundSheet job={refund} onClose={() => setRefund(null)} />
    </div>
  );
}

function daysAgo(iso: string, n: number) {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, m - 1, d - n);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

/** Step through every reachable open balance, one WhatsApp at a time, each at its rung of the ladder. */
function ReminderWalk({
  open,
  rows,
  message,
  onClose,
}: {
  open: boolean;
  rows: Receivable[];
  message: (job: Job, step: DunningStep) => string;
  onClose: () => void;
}) {
  const L = useTx();
  const [index, setIndex] = useState(0);
  const [sent, setSent] = useState<string[]>([]);
  const [override, setOverride] = useState<Record<string, DunningStep>>({});
  const close = () => {
    if (sent.length) toast.success(L("{n} reminders opened", "נפתחו {n} תזכורות", { n: sent.length }));
    setIndex(0);
    setSent([]);
    setOverride({});
    onClose();
  };
  const row = rows[Math.min(index, rows.length - 1)];
  if (!open || !row) return null;
  const step = override[row.job.id] ?? dunningStep(row.days, row.job);
  const text = message(row.job, step);
  const last = index >= rows.length - 1;
  return (
    <Sheet open onClose={close} title={L("Payment reminders · {i} of {n}", "תזכורות תשלום · {i} מתוך {n}", { i: index + 1, n: rows.length })}>
      <div className="space-y-3">
        <div className="flex items-baseline justify-between gap-3">
          <p className="truncate font-bold">{row.job.clientName || row.job.id}</p>
          <p dir="ltr" className="font-mono font-bold">
            {money(row.balance)}
          </p>
        </div>
        <Segment<string>
          label={L("Reminder tone", "טון התזכורת")}
          value={String(step)}
          onChange={(v) => setOverride((o) => ({ ...o, [row.job.id]: Number(v) as DunningStep }))}
          options={([1, 2, 3] as DunningStep[]).map((s) => ({ id: String(s), label: stepLabel(s, L) }))}
        />
        <p className="rounded-lg border border-line bg-bg p-3 text-sm whitespace-pre-wrap" dir="auto">
          {text}
        </p>
        {sent.includes(row.job.id) ? <Badge tone="ok">{L("Opened in WhatsApp", "נפתח בוואטסאפ")}</Badge> : null}
        <a
          className="press flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-accent text-sm font-bold text-ink"
          href={whatsappUrl(row.job.clientPhone, text)}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => {
            logReminder(row.job, step);
            setSent((list) => (list.includes(row.job.id) ? list : [...list, row.job.id]));
            if (!last) setIndex(index + 1);
          }}
        >
          <WhatsAppIcon className="size-5" /> {last ? L("Send", "שלח") : L("Send and next", "שלח והבא")}
        </a>
        <div className="flex gap-2">
          <Btn className="flex-1" disabled={index === 0} onClick={() => setIndex(index - 1)}>
            <ChevronLeft className="size-4 rtl:rotate-180" /> {L("Back", "הקודם")}
          </Btn>
          {last ? (
            <Btn className="flex-1" onClick={close}>
              {L("Done", "סיום")}
            </Btn>
          ) : (
            <Btn className="flex-1" onClick={() => setIndex(index + 1)}>
              {L("Skip", "דלג")} <ChevronRight className="size-4 rtl:rotate-180" />
            </Btn>
          )}
        </div>
      </div>
    </Sheet>
  );
}
