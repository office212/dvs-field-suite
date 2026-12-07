import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { copyText } from "@/lib/dvs/share";
import { money } from "@/lib/dvs/calc";
import { bestQrOption, cardFeePct, channelName, payMemo, paymentMethodsFor, type PayOption } from "@/lib/dvs/payments";
import { useDvs } from "@/lib/dvs/store";
import type { ReportLang, Settings } from "@/lib/dvs/types";
import { QrCode } from "../extras";

const COPY = {
  en: {
    title: "How to pay",
    due: "Amount due",
    scan: "Scan to pay",
    zelle: "Send to",
    check: "Payable to",
    fee: "incl. {pct}% card fee",
    memo: "Please add {job} to the memo.",
    open: "Pay",
    copy: "Copy",
    copied: "Copied",
  },
  es: {
    title: "Cómo pagar",
    due: "Monto a pagar",
    scan: "Escanee para pagar",
    zelle: "Enviar a",
    check: "A nombre de",
    fee: "incl. {pct}% de cargo por tarjeta",
    memo: "Incluya {job} en la nota del pago, por favor.",
    open: "Pagar",
    copy: "Copiar",
    copied: "Copiado",
  },
  he: {
    title: "איך משלמים",
    due: "סכום לתשלום",
    scan: "סרקו לתשלום",
    zelle: "שליחה אל",
    check: "לפקודת",
    fee: "כולל {pct}% עמלת כרטיס",
    memo: "נא לציין {job} בהערה.",
    open: "לתשלום",
    copy: "העתקה",
    copied: "הועתק",
  },
} satisfies Record<ReportLang, Record<string, string>>;

/**
 * Read-only list of the ways to pay, priced for `amount`. Made for paper
 * (invoice, statement) and for the customer link page: pass `settings` there
 * when the page does not run inside the app's store.
 */
export function PayOptionsBlock({
  amount,
  jobId,
  lang = "en",
  settings,
  variant = "screen",
  showQr = true,
  title,
  className,
}: {
  amount: number;
  jobId?: string | null;
  lang?: ReportLang;
  settings?: Settings;
  variant?: "screen" | "paper";
  showQr?: boolean;
  title?: string;
  className?: string;
}) {
  const stored = useDvs((state) => state.settings);
  const s = settings ?? stored;
  const c = COPY[lang] ?? COPY.en;
  const options = paymentMethodsFor(s, amount, payMemo(jobId, s));
  if (options.length === 0) return null;
  const qr = showQr && amount > 0 ? bestQrOption(options) : null;
  const paper = variant === "paper";
  const tone = paper
    ? { box: "border-paper-line bg-paper-soft text-paper-ink", muted: "text-paper-muted", line: "border-paper-line" }
    : { box: "border-line bg-surface text-fg", muted: "text-muted", line: "border-line" };

  return (
    <section dir={lang === "he" ? "rtl" : "ltr"} className={cn("break-inside-avoid rounded-xl border p-4", tone.box, className)}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className={cn("text-xs font-bold tracking-widest uppercase", tone.muted)}>{title ?? c.title}</h3>
        {amount > 0 ? (
          <p className="text-sm">
            <span className={tone.muted}>{c.due}: </span>
            <span dir="ltr" className="font-mono font-bold">
              {money(amount)}
            </span>
          </p>
        ) : null}
      </div>
      <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-start">
        <ul className={cn("min-w-0 flex-1 divide-y", paper ? "divide-paper-line" : "divide-line")}>
          {options.map((o) => (
            <OptionRow key={o.id} option={o} lang={lang} c={c} muted={tone.muted} paper={paper} pct={cardFeePct(s)} />
          ))}
        </ul>
        {qr?.url ? (
          <div className="flex shrink-0 flex-col items-center gap-1 self-center sm:self-start">
            <QrCode text={qr.url} size={112} className="rounded-md" />
            <p className={cn("text-[11px] font-semibold", tone.muted)}>
              {c.scan} · {channelName(qr.id, lang)}
            </p>
          </div>
        ) : null}
      </div>
      {jobId ? <p className={cn("mt-3 text-xs", tone.muted)}>{c.memo.replace("{job}", jobId)}</p> : null}
    </section>
  );
}

function OptionRow({
  option,
  lang,
  c,
  muted,
  paper,
  pct,
}: {
  option: PayOption;
  lang: ReportLang;
  c: (typeof COPY)["en"];
  muted: string;
  paper: boolean;
  pct: number;
}) {
  const prefix = option.id === "zelle" ? `${c.zelle} ` : option.id === "check" ? `${c.check} ` : "";
  const [copied, setCopied] = useState(false);
  // On screen, Zelle has no deep link: a copy button saves retyping the handle.
  const copyable = !paper && option.id === "zelle";
  return (
    <li className="flex min-w-0 items-baseline justify-between gap-3 py-2 text-sm">
      <div className="min-w-0">
        <p className="font-bold">{channelName(option.id, lang)}</p>
        <p className={cn("truncate text-xs", muted)}>
          {prefix}
          {option.url && !paper ? (
            <a href={option.url} target="_blank" rel="noopener noreferrer" dir="ltr" className="font-mono underline underline-offset-2">
              {option.handle}
            </a>
          ) : (
            <span dir="ltr" className="font-mono">
              {option.id === "card" && paper && option.url ? option.url.replace(/^https:\/\//, "") : option.handle}
            </span>
          )}
        </p>
      </div>
      {copyable ? (
        <button
          type="button"
          onClick={async () => {
            if (await copyText(option.handle)) {
              setCopied(true);
              setTimeout(() => setCopied(false), 1800);
            }
          }}
          className="inline-flex min-h-9 shrink-0 items-center gap-1 self-center rounded-md border border-line px-2 text-xs font-bold"
        >
          {copied ? <Check className="size-3.5" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
          {copied ? c.copied : c.copy}
        </button>
      ) : null}
      {option.amount > 0 ? (
        <div className="shrink-0 text-end">
          <p dir="ltr" className="font-mono font-bold">
            {money(option.amount)}
          </p>
          {option.fee > 0 ? <p className={cn("text-[11px]", muted)}>{c.fee.replace("{pct}", String(pct))}</p> : null}
        </div>
      ) : null}
    </li>
  );
}
