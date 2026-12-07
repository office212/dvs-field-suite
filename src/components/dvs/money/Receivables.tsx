import { Check, ChevronLeft, ChevronRight, FolderOpen, HandCoins, Send } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { clientKey, formatISODate, money } from "@/lib/dvs/calc";
import { AGING_BUCKETS, PAY_METHODS, receivables, type AgingBucket, type Receivable } from "@/lib/dvs/ledger";
import { whatsappUrl } from "@/lib/dvs/share";
import { useDvs } from "@/lib/dvs/store";
import { fillTemplate, jobVars } from "@/lib/dvs/templates";
import { localeOf, useTx } from "@/lib/dvs/tx";
import type { Job, PayMethod } from "@/lib/dvs/types";
import { templateBody } from "../clients/ClientSheet";
import { openPaymentRequest } from "../payments/state";
import { Badge, Btn, EmptyState, Section, Sheet, WhatsAppIcon } from "../ui";

// "Invoice" is how a job was billed, not how money arrived, so it is not offered here.
const METHODS = PAY_METHODS.filter((m) => m.id !== "invoice");

const BUCKET_TONE: Record<AgingBucket, "plain" | "warn" | "danger"> = {
  "0-30": "plain",
  "31-60": "warn",
  "61-90": "danger",
  "90+": "danger",
};

function bucketLabel(bucket: AgingBucket, L: ReturnType<typeof useTx>) {
  return bucket === "90+" ? L("90+ days", "90+ ימים") : L("{b} days", "{b} ימים", { b: bucket.replace("-", "–") });
}

export function ReceivablesTab({ jobs }: { jobs: Job[] }) {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang);
  const locale = localeOf(lang);
  const settings = useDvs((state) => state.settings);
  const notes = useDvs((state) => state.clientNotes);
  const markArchivedPaid = useDvs((state) => state.markArchivedPaid);
  const setConfirm = useDvs((state) => state.setConfirm);
  const [bucket, setBucket] = useState<AgingBucket | "all">("all");
  const [paying, setPaying] = useState<string | null>(null);
  const [walking, setWalking] = useState(false);

  const data = useMemo(() => receivables(jobs), [jobs]);
  const rows = bucket === "all" ? data.rows : data.rows.filter((r) => r.bucket === bucket);
  const blocked = useMemo(() => new Set(notes.filter((n) => n.doNotContact).map((n) => n.key)), [notes]);
  const reachable = (job: Job) => job.clientPhone.replace(/\D/g, "").length >= 7 && !blocked.has(clientKey(job));
  const message = (job: Job) => fillTemplate(templateBody("tpl-pay"), jobVars(job, settings));
  const queue = rows.filter((r) => reachable(r.job));

  const markPaid = (row: Receivable, method: PayMethod) => {
    markArchivedPaid(row.job.id, method);
    setPaying(null);
    toast.success(L("{c} marked paid ({m})", "{c} סומן כשולם ({m})", { c: row.job.clientName || row.job.id, m: money(row.balance) }));
  };

  if (data.rows.length === 0) {
    return <EmptyState icon={<Check className="size-8" />} title={L("Nothing outstanding", "אין חובות פתוחים")} body={L("Every saved job is paid.", "כל העבודות השמורות שולמו.")} />;
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {AGING_BUCKETS.map((id) => {
          const b = data.buckets[id];
          const on = bucket === id;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={on}
              onClick={() => setBucket(on ? "all" : id)}
              className={cn(
                "rounded-xl border bg-surface px-3 py-3 text-start transition-colors",
                on ? "border-accent" : "border-line hover:border-accent",
              )}
            >
              <p className="text-[11px] font-bold tracking-widest text-faint uppercase">{bucketLabel(id, L)}</p>
              <p
                dir="ltr"
                className={cn(
                  "mt-1 text-start font-mono text-xl font-bold",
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

      <Section
        title={L("Open balances · {t}", "יתרות פתוחות · {t}", { t: money(bucket === "all" ? data.total : data.buckets[bucket].amount) })}
        action={
          queue.length > 0 ? (
            <Btn size="sm" tone="outline" onClick={() => setWalking(true)}>
              <Send className="size-3.5" /> {L("Send reminders ({n})", "שלח תזכורות ({n})", { n: queue.length })}
            </Btn>
          ) : null
        }
      >
        <ul className="space-y-2">
          {rows.map((row) => (
            <li key={row.job.id} className="rounded-lg border border-line bg-bg p-3">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold">{row.job.clientName || row.job.clientAddress || row.job.id}</p>
                  <p className="text-xs text-muted">
                    {formatISODate(row.job.serviceDate, locale)} ·{" "}
                    <span dir="ltr" className="font-mono">
                      {row.job.id}
                    </span>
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
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <Btn tone="accent" onClick={() => setPaying(row.job.id)}>
                    <Check className="size-4" /> {L("Mark paid", "סמן כשולם")}
                  </Btn>
                  {reachable(row.job) ? (
                    <a
                      className="inline-flex h-11 items-center gap-2 rounded-lg border border-line bg-surface-2 px-4 text-sm font-bold"
                      href={whatsappUrl(row.job.clientPhone, message(row.job))}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <WhatsAppIcon className="size-4" /> {L("Remind", "תזכורת")}
                    </a>
                  ) : null}
                  <Btn onClick={() => openPaymentRequest({ jobId: row.job.id })}>
                    <HandCoins className="size-4" /> {L("Request", "בקשת תשלום")}
                  </Btn>
                  <Btn onClick={() => setConfirm({ kind: "load", id: row.job.id })}>
                    <FolderOpen className="size-4" /> {L("Open", "פתח")}
                  </Btn>
                </div>
              )}
            </li>
          ))}
        </ul>
      </Section>

      <ReminderWalk open={walking} rows={queue} message={message} onClose={() => setWalking(false)} />
    </div>
  );
}

/** Step through every reachable open balance, one WhatsApp at a time. */
function ReminderWalk({
  open,
  rows,
  message,
  onClose,
}: {
  open: boolean;
  rows: Receivable[];
  message: (job: Job) => string;
  onClose: () => void;
}) {
  const L = useTx();
  const [index, setIndex] = useState(0);
  const [sent, setSent] = useState<string[]>([]);
  const close = () => {
    if (sent.length) toast.success(L("{n} reminders opened", "נפתחו {n} תזכורות", { n: sent.length }));
    setIndex(0);
    setSent([]);
    onClose();
  };
  const row = rows[Math.min(index, rows.length - 1)];
  if (!open || !row) return null;
  const text = message(row.job);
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
        <p className="rounded-lg border border-line bg-bg p-3 text-sm whitespace-pre-wrap" dir="auto">
          {text}
        </p>
        {sent.includes(row.job.id) ? <Badge tone="ok">{L("Opened in WhatsApp", "נפתח בוואטסאפ")}</Badge> : null}
        <a
          className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-accent text-sm font-bold text-ink"
          href={whatsappUrl(row.job.clientPhone, text)}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => {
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
