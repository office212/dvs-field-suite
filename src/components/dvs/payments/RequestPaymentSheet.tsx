import { Check, Copy, MessageSquare, Settings2, Share2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { money, totals } from "@/lib/dvs/calc";
import {
  balanceDue,
  bestQrOption,
  cardFeePct,
  channelName,
  findPayJob,
  payMemo,
  paymentMethodsFor,
  paymentRequestText,
  presetAmount,
  RECEIVED_BY,
  receivedFromChannel,
  receivedLabel,
  toJobMethod,
  type PayChannel,
  type ReceivedBy,
} from "@/lib/dvs/payments";
import { copyText, shareText, smsUrl, whatsappUrl } from "@/lib/dvs/share";
import { buildShareLink } from "@/lib/dvs/sharelink";
import { todayISO } from "@/lib/dvs/calc";
import { addDaysISO } from "../docs/documents";
import { useDvs } from "@/lib/dvs/store";
import { tx, useTx } from "@/lib/dvs/tx";
import type { Job, ReportLang } from "@/lib/dvs/types";
import { QrCode } from "../extras";
import { Badge, Btn, EmptyState, NumberInput, Segment, Sheet, WhatsAppIcon } from "../ui";
import { openPaymentSettings, usePaymentSheets } from "./state";

const cents = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
const PRESETS = [25, 50, 100] as const;

/** Add a line to a job's history, wherever the job lives (screen, archive or both). */
function appendLog(job: Job, text: string, extra: Partial<Job> = {}) {
  const st = useDvs.getState();
  const log = [...job.log, { at: new Date().toISOString(), text }].slice(-80);
  const partial = { ...extra, log };
  if (st.archive.some((entry) => entry.job.id === job.id)) st.patchArchived(job.id, partial);
  else if (st.job.id === job.id) st.patch(partial);
}

/**
 * Record money received. A payment that covers the open balance closes the
 * job as paid (the store's markArchivedPaid for saved jobs); a smaller one is
 * added to the deposit, so the balance and the ledger follow.
 */
export function recordPayment(job: Job, amount: number, by: ReceivedBy) {
  const st = useDvs.getState();
  const lang = st.settings.uiLang;
  const info = balanceDue(job);
  const paid = cents(Math.max(0, amount));
  const full = paid >= info.balance - 0.005;
  const method = toJobMethod(by);
  const name = receivedLabel(by, "en");
  const inArchive = st.archive.some((entry) => entry.job.id === job.id);
  if (full) {
    const text = tx(lang, "Paid in full by {m}: {a}", "שולם במלואו ב{m}: {a}", { m: receivedLabel(by, lang), a: money(paid || info.balance) });
    if (inArchive) {
      st.markArchivedPaid(job.id, method);
      const fresh = useDvs.getState().archive.find((entry) => entry.job.id === job.id)?.job ?? job;
      appendLog(fresh, text);
    } else {
      appendLog(job, text, {
        payStatus: "paid",
        payMethod: method,
        paidAt: new Date().toISOString(),
        docKind: job.docKind === "estimate" ? "certificate" : job.docKind,
      });
    }
    return { full: true as const, method: name };
  }
  const deposit = cents(totals(job).deposit + paid);
  const text = tx(lang, "Payment received by {m}: {a}", "התקבל תשלום ב{m}: {a}", { m: receivedLabel(by, lang), a: money(paid) });
  appendLog(job, text, {
    deposit,
    payMethod: method,
    payStatus: job.payStatus === "estimate" ? "due" : job.payStatus,
    docKind: job.docKind === "estimate" ? "certificate" : job.docKind,
  });
  return { full: false as const, method: name };
}

export function RequestPaymentSheet() {
  const request = usePaymentSheets((state) => state.request);
  const nonce = usePaymentSheets((state) => state.nonce);
  const close = usePaymentSheets((state) => state.closeRequest);
  if (!request) return null;
  return <RequestBody key={nonce} jobId={request.jobId} initialAmount={request.amount} onClose={close} />;
}

function RequestBody({ jobId, initialAmount, onClose }: { jobId: string | null; initialAmount: number | null; onClose: () => void }) {
  const L = useTx();
  const uiLang = useDvs((state) => state.settings.uiLang);
  const settings = useDvs((state) => state.settings);
  const current = useDvs((state) => state.job);
  const archive = useDvs((state) => state.archive);
  const reportLang = useDvs((state) => state.reportLang);
  const job = useMemo(() => findPayJob(jobId, current, archive), [jobId, current, archive]);
  const info = job ? balanceDue(job) : null;
  const base = info ? (info.paid ? 0 : info.balance) : 0;

  const [amount, setAmount] = useState<number>(() => cents(initialAmount ?? base));
  const [lang, setLang] = useState<ReportLang>(reportLang);
  const [off, setOff] = useState<PayChannel[]>([]);
  const [qrPick, setQrPick] = useState<PayChannel | null>(null);
  const [marking, setMarking] = useState(false);
  const [by, setBy] = useState<ReceivedBy | null>(null);
  const [dueIn, setDueIn] = useState<0 | 3 | 7>(0);
  const [withLink, setWithLink] = useState(false);
  const [link, setLink] = useState("");

  const memo = payMemo(job?.id, settings);
  const all = useMemo(() => paymentMethodsFor(settings, amount, memo), [settings, amount, memo]);
  const included = all.filter((o) => !off.includes(o.id));
  const linkable = included.filter((o) => o.url);
  const qr = (qrPick ? linkable.find((o) => o.id === qrPick) : null) ?? bestQrOption(included);
  const zelle = included.find((o) => o.id === "zelle");
  const partial = base > 0 && amount > 0 && amount < base - 0.005;

  // The customer's digital record doubles as a pay page; build it only when asked.
  useEffect(() => {
    if (!withLink || !job) return;
    let cancelled = false;
    void buildShareLink(job, settings, lang).then((url) => {
      if (!cancelled) setLink(url);
    });
    return () => {
      cancelled = true;
    };
  }, [withLink, job, settings, lang]);

  if (!job || !info) {
    return (
      <Sheet open onClose={onClose} title={L("Request payment", "בקשת תשלום")}>
        <EmptyState title={L("Job not found", "העבודה לא נמצאה")} body={L("It may have been deleted.", "ייתכן שנמחקה.")} />
      </Sheet>
    );
  }

  const text = paymentRequestText({
    lang,
    settings,
    clientName: job.clientName,
    jobId: job.id,
    amount,
    deposit: partial,
    channels: included.map((o) => o.id),
    dueBy: dueIn ? addDaysISO(todayISO(), dueIn) : undefined,
    link: withLink && link ? link : undefined,
  });
  const phoneOk = job.clientPhone.replace(/\D/g, "").length >= 7;

  const logSent = (via: string) => {
    const fresh = findPayJob(job.id, useDvs.getState().job, useDvs.getState().archive);
    if (fresh) appendLog(fresh, tx(uiLang, "Payment request sent by {v}: {a}", "בקשת תשלום נשלחה ב{v}: {a}", { v: via, a: money(amount) }));
  };

  const copy = async () => {
    const ok = await copyText(text);
    toast[ok ? "success" : "error"](ok ? L("Copied", "הועתק") : L("Could not copy", "ההעתקה נכשלה"));
  };

  const markPaid = () => {
    const method = by ?? receivedFromChannel(qr?.id ?? null);
    const result = recordPayment(job, amount > 0 ? amount : base, method);
    toast.success(
      result.full
        ? L("{c} marked paid ({m})", "{c} סומן כשולם ({m})", { c: job.clientName || job.id, m: receivedLabel(method, uiLang) })
        : L("{a} recorded. {r} still open.", "נרשמו {a}. נותרו {r} פתוחים.", { a: money(amount), r: money(cents(base - amount)) }),
    );
    onClose();
  };

  const toggle = (id: PayChannel) => setOff((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
  const anchorCls = "flex h-12 items-center justify-center gap-2 rounded-xl text-sm font-bold";

  return (
    <Sheet
      open
      onClose={onClose}
      title={L("Request payment", "בקשת תשלום")}
      footer={
        marking ? (
          <div className="space-y-2 pb-3">
            <p className="text-sm font-semibold">{L("Paid by", "שולם ב")}</p>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={L("Paid by", "שולם ב")}>
              {RECEIVED_BY.map((m) => {
                const on = (by ?? receivedFromChannel(qr?.id ?? null)) === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setBy(m.id)}
                    className={cn(
                      "min-h-10 rounded-lg border px-3 text-sm font-semibold",
                      on ? "border-accent bg-accent text-ink" : "border-line bg-surface-2 text-fg",
                    )}
                  >
                    {uiLang === "he" ? m.he : m.en}
                  </button>
                );
              })}
            </div>
            <div className="flex gap-2">
              <Btn tone="ghost" onClick={() => setMarking(false)}>
                {L("Back", "חזרה")}
              </Btn>
              <Btn tone="accent" size="lg" className="flex-1" onClick={markPaid}>
                <Check className="size-4" />
                {partial ? L("Record {a}", "רשום {a}", { a: money(amount) }) : L("Mark paid", "סמן כשולם")}
              </Btn>
            </div>
          </div>
        ) : (
          <div className="pb-3">
            <Btn tone="outline" size="lg" className="w-full" onClick={() => setMarking(true)} disabled={info.paid}>
              <Check className="size-4" /> {info.paid ? L("Already paid", "כבר שולם") : L("Mark paid…", "סמן כשולם…")}
            </Btn>
          </div>
        )
      }
    >
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate font-bold">{job.clientName || job.clientAddress || L("Client", "לקוח")}</p>
            <p className="truncate text-xs text-muted">
              <span dir="ltr" className="font-mono">
                {job.id}
              </span>
              {job.clientPhone ? (
                <>
                  {" · "}
                  <span dir="ltr">{job.clientPhone}</span>
                </>
              ) : null}
            </p>
          </div>
          <div className="shrink-0 text-end">
            {info.paid ? (
              <Badge tone="ok">{L("Paid", "שולם")}</Badge>
            ) : info.estimate ? (
              <Badge tone="warn">{L("Estimate", "הצעת מחיר")}</Badge>
            ) : (
              <Badge tone="accent">{L("Due", "לתשלום")}</Badge>
            )}
            <p className="mt-1 text-xs text-muted">
              {L("Total", "סה״כ")}{" "}
              <span dir="ltr" className="font-mono">
                {money(info.total)}
              </span>
              {info.received > 0 && !info.paid ? (
                <>
                  {" · "}
                  {L("received", "התקבל")}{" "}
                  <span dir="ltr" className="font-mono">
                    {money(info.received)}
                  </span>
                </>
              ) : null}
            </p>
          </div>
        </div>

        <div>
          <p className="mb-1.5 text-sm font-medium text-muted">{partial ? L("Asking for (deposit)", "מבקשים (מקדמה)") : L("Amount due", "סכום לתשלום")}</p>
          <NumberInput value={amount} onChange={(v) => setAmount(cents(Math.max(0, v)))} className="text-xl font-bold" ariaLabel={L("Amount", "סכום")} />
          {base > 0 ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {PRESETS.map((pct) => {
                const v = presetAmount(base, pct);
                const on = Math.abs(v - amount) < 0.005;
                return (
                  <button
                    key={pct}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setAmount(v)}
                    className={cn(
                      "min-h-10 rounded-lg border px-3 text-sm font-semibold",
                      on ? "border-accent bg-accent text-ink" : "border-line bg-surface-2 text-muted",
                    )}
                  >
                    {pct}%{" "}
                    <span dir="ltr" className="font-mono text-xs">
                      {money(v)}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <p className="mb-1.5 text-sm font-medium text-muted">{L("Pay by", "לתשלום עד")}</p>
            <Segment
              value={String(dueIn) as "0" | "3" | "7"}
              options={[
                { id: "0", label: L("No date", "בלי תאריך") },
                { id: "3", label: L("3 days", "3 ימים") },
                { id: "7", label: L("A week", "שבוע") },
              ]}
              onChange={(value) => setDueIn(Number(value) as 0 | 3 | 7)}
            />
          </div>
          <button
            type="button"
            aria-pressed={withLink}
            onClick={() => setWithLink((on) => !on)}
            className={cn(
              "flex min-h-12 items-center gap-2 self-end rounded-lg border px-3 text-start text-sm font-semibold",
              withLink ? "border-accent bg-accent-soft text-fg" : "border-line bg-surface-2 text-muted",
            )}
          >
            <Check className={cn("size-4 shrink-0", withLink ? "opacity-100" : "opacity-30")} />
            {L("Add the online pay page link", "להוסיף קישור לדף התשלום")}
          </button>
        </div>

        {all.length === 0 ? (
          <div className="rounded-lg border border-dashed border-line p-3 text-sm text-muted">
            <p>{L("No payment methods set up yet. The message will ask the client to reply for details.", "עוד לא הוגדרו אמצעי תשלום. ההודעה תבקש מהלקוח להשיב לקבלת פרטים.")}</p>
            <Btn size="sm" tone="outline" className="mt-2" onClick={openPaymentSettings}>
              <Settings2 className="size-3.5" /> {L("Set up payment methods", "הגדרת אמצעי תשלום")}
            </Btn>
          </div>
        ) : (
          <div>
            <p className="mb-1.5 text-sm font-medium text-muted">{L("Include", "לכלול")}</p>
            <div className="flex flex-wrap gap-1.5">
              {all.map((o) => {
                const on = !off.includes(o.id);
                return (
                  <button
                    key={o.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(o.id)}
                    className={cn(
                      "min-h-10 rounded-lg border px-3 text-sm font-semibold",
                      on ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface-2 text-faint line-through",
                    )}
                  >
                    {channelName(o.id, uiLang)}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {qr?.url && amount > 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-line bg-bg p-4">
            <QrCode text={qr.url} size={220} className="max-w-full rounded-lg" />
            <p className="text-center text-sm font-semibold">
              {L("Scan to pay with {m}", "סרקו לתשלום ב-{m}", { m: channelName(qr.id, uiLang) })}{" "}
              <span dir="ltr" className="font-mono">
                {money(qr.amount)}
              </span>
            </p>
            {qr.id === "card" && qr.fee > 0 ? (
              <p className="text-xs text-muted">{L("Includes {p}% card fee", "כולל {p}% עמלת כרטיס", { p: cardFeePct(settings) })}</p>
            ) : null}
            {qr.id === "card" ? (
              <p className="text-center text-xs text-faint">{L("The client types the amount on the card page.", "הלקוח מקליד את הסכום בדף התשלום.")}</p>
            ) : null}
            {linkable.length > 1 ? (
              <Segment
                value={qr.id}
                onChange={(id) => setQrPick(id)}
                label={L("QR for", "QR עבור")}
                options={linkable.map((o) => ({ id: o.id, label: channelName(o.id, uiLang) }))}
              />
            ) : null}
          </div>
        ) : null}

        {zelle ? (
          <button
            type="button"
            className="flex w-full items-center justify-between gap-3 rounded-lg border border-line bg-surface-2 px-3 py-2 text-start"
            onClick={() => void copyText(zelle.handle).then((ok) => toast[ok ? "success" : "error"](ok ? L("Copied", "הועתק") : L("Could not copy", "ההעתקה נכשלה")))}
          >
            <span className="min-w-0">
              <span className="block text-xs text-muted">Zelle</span>
              <span dir="ltr" className="block truncate font-mono text-sm font-bold">
                {zelle.handle}
              </span>
            </span>
            <Copy className="size-4 shrink-0 text-muted" />
          </button>
        ) : null}

        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <p className="text-sm font-medium text-muted">{L("Message", "הודעה")}</p>
            <Segment
              value={lang}
              onChange={setLang}
              label={L("Message language", "שפת ההודעה")}
              options={[
                { id: "en", label: "EN" },
                { id: "es", label: "ES" },
                { id: "he", label: "עב" },
              ]}
            />
          </div>
          <pre
            dir={lang === "he" ? "rtl" : "ltr"}
            className="max-h-48 overflow-auto rounded-lg border border-line bg-bg p-3 font-sans text-xs leading-relaxed whitespace-pre-wrap text-fg"
          >
            {text}
          </pre>
        </div>

        {!phoneOk ? <p className="text-xs text-faint">{L("No phone on this job. Copy or share the message instead.", "אין טלפון בעבודה הזו. אפשר להעתיק או לשתף את ההודעה.")}</p> : null}
        <div className="grid grid-cols-2 gap-2">
          <a
            className={cn(anchorCls, "col-span-2 bg-accent text-ink", !phoneOk && "pointer-events-none opacity-40")}
            href={whatsappUrl(job.clientPhone, text)}
            target="_blank"
            rel="noopener noreferrer"
            aria-disabled={!phoneOk}
            onClick={() => logSent("WhatsApp")}
          >
            <WhatsAppIcon className="size-5" /> {L("Send by WhatsApp", "שליחה בוואטסאפ")}
          </a>
          <a
            className={cn(anchorCls, "border border-line bg-surface-2", !phoneOk && "pointer-events-none opacity-40")}
            href={smsUrl(job.clientPhone, text)}
            aria-disabled={!phoneOk}
            onClick={() => logSent("SMS")}
          >
            <MessageSquare className="size-4" /> SMS
          </a>
          <button type="button" className={cn(anchorCls, "border border-line bg-surface-2")} onClick={() => void copy()}>
            <Copy className="size-4" /> {L("Copy", "העתק")}
          </button>
          <button
            type="button"
            className={cn(anchorCls, "col-span-2 border border-line bg-surface-2")}
            onClick={() =>
              void shareText(settings.businessName || "Dryer Vent Services", text).then((r) => {
                if (r === "shared") logSent(L("share", "שיתוף"));
                if (r === "copied") toast.success(L("Copied", "הועתק"));
                if (r === "failed") toast.error(L("Could not copy", "ההעתקה נכשלה"));
              })
            }
          >
            <Share2 className="size-4" /> {L("Share…", "שיתוף…")}
          </button>
        </div>
      </div>
    </Sheet>
  );
}
