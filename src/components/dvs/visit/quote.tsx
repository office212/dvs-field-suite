import { Copy, Eye, EyeOff, History, Lightbulb, Plus, Receipt, TrendingUp, X } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { formatDuration, formatISODate, money, pricedLines, roundedDiscount, totals } from "@/lib/dvs/calc";
import { catalogVisible } from "@/lib/dvs/content";
import { t } from "@/lib/dvs/i18n";
import { explainPrice, explainPriceText } from "@/lib/dvs/report";
import { copyText, whatsappUrl } from "@/lib/dvs/share";
import { useDvs } from "@/lib/dvs/store";
import { useTx } from "@/lib/dvs/tx";
import type { Job, PayMethod, PayStatus, ReportLang } from "@/lib/dvs/types";
import { controlClass, Section, Segment, Sheet, Toggle, WhatsAppIcon } from "../ui";
import { samePriceAs } from "./intake";
import { DISCOUNT_PRESETS, jobMargin, lastPricedVisit, tierHistory } from "./logic";
import { DraftInput, LinePrice, Note, useLang } from "./shared";

const MARGIN_KEY = "dvs-visit-show-margin";

export function QuotePanel() {
  const lang = useLang();
  const L = useTx();
  const job = useDvs((state) => state.job);
  const patch = useDvs((state) => state.patch);
  const toggleCatalog = useDvs((state) => state.toggleCatalog);
  const setPrice = useDvs((state) => state.setPrice);
  const addCustom = useDvs((state) => state.addCustom);
  const removeLine = useDvs((state) => state.removeLine);
  const setDiscount = useDvs((state) => state.setDiscount);
  const setPayStatus = useDvs((state) => state.setPayStatus);
  const setPayMethod = useDvs((state) => state.setPayMethod);
  const setTermination = useDvs((state) => state.setTermination);
  const defaultTax = useDvs((state) => state.settings.defaultTax);
  const [customName, setCustomName] = useState("");
  const [customPrice, setCustomPrice] = useState("");
  const [tried, setTried] = useState(false);
  const [explain, setExplain] = useState(false);
  const lines = pricedLines(job, lang);
  const sum = totals(job);
  const pays: PayStatus[] = ["paid", "due", "estimate"];
  const methods: PayMethod[] = ["zelle", "cash", "card", "check", "venmo", "cashapp", "paypal", "invoice", "other"];
  const tipLabel = lang === "he" ? "טיפ" : "Tip";
  const priceNum = Number(customPrice.replace(",", "."));
  const customValid = customName.trim().length > 0 && Number.isFinite(priceNum) && priceNum >= 0 && customPrice.trim() !== "";
  const discountPct = sum.subtotal > 0 ? Math.round((sum.discount / sum.subtotal) * 100) : 0;

  function submitCustom() {
    setTried(true);
    if (!customValid) return;
    addCustom(customName.trim(), Math.round(priceNum * 100) / 100);
    setCustomName("");
    setCustomPrice("");
    setTried(false);
  }

  function round(step: number) {
    const next = roundedDiscount(job, step);
    if (next === null) return void toast(L("Already a round number", "כבר מספר עגול"));
    patch({ discountMode: "usd", discount: next });
    const after = totals({ ...job, discountMode: "usd", discount: next });
    toast.success(L("Total rounded to {total}", "הסכום עוגל ל-{total}", { total: money(after.total) }));
  }

  return (
    <Section
      title={t(lang, "pricing")}
      action={
        <button type="button" className="press inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-accent disabled:opacity-40" disabled={lines.length === 0} onClick={() => setExplain(true)}>
          <Lightbulb className="size-4" /> {L("Explain the price", "הסבר את המחיר")}
        </button>
      }
    >
      <div className="mb-3 rounded-lg border border-line bg-bg px-3">
        <Toggle
          on={job.autoPrice}
          label={t(lang, "autoPrice")}
          onChange={(next) => {
            patch({ autoPrice: next });
            if (next) setTermination(job.termination);
          }}
        />
      </div>
      <PriceHistory job={job} />
      <p className="mb-2 text-xs font-bold tracking-widest text-faint uppercase">{t(lang, "catalog")}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {catalogVisible()
          .filter((item) => item.group === "clean")
          .map((item) => (
            <CatalogButton key={item.id} name={item.name[lang]} price={job.priceOverrides[item.id] ?? item.price} on={job.catalogOn.includes(item.id)} onClick={() => toggleCatalog(item.id)} />
          ))}
      </div>
      <p className="mt-4 mb-2 text-xs font-bold tracking-widest text-faint uppercase">{t(lang, "addons")}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {catalogVisible()
          .filter((item) => item.group === "addon")
          .map((item) => (
            <CatalogButton key={item.id} name={item.name[lang]} price={job.priceOverrides[item.id] ?? item.price} on={job.catalogOn.includes(item.id)} onClick={() => toggleCatalog(item.id)} />
          ))}
      </div>

      <div className="mt-4 space-y-2">
        {lines.length === 0 ? (
          <div className="rounded-lg border border-dashed border-line bg-bg px-3 py-4 text-center">
            <Receipt className="mx-auto mb-1 size-5 text-faint" />
            <p className="text-sm text-muted">{t(lang, "noLines")}</p>
            <p className="text-xs text-faint">{L("Tap a cleaning above, or add a custom line below.", "בחר ניקוי למעלה, או הוסף שורה מותאמת למטה.")}</p>
          </div>
        ) : null}
        {lines.map((line) => (
          <div key={line.id} className="flex items-center gap-2 rounded-lg border border-line bg-bg ps-3 py-1">
            <span className="min-w-0 flex-1 text-sm">{line.name}</span>
            <LinePrice label={`${line.name} · ${L("price", "מחיר")}`} value={line.price} onChange={(price) => setPrice(line.id, price)} />
            <button type="button" className="grid size-11 shrink-0 place-items-center text-faint hover:text-danger" onClick={() => removeLine(line.id)} aria-label={`${t(lang, "remove")}: ${line.name}`}>
              <X className="size-4" />
            </button>
          </div>
        ))}
      </div>

      <form
        className="mt-3 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          submitCustom();
        }}
      >
        <input
          className={cn(controlClass, "min-w-0 flex-1", tried && !customName.trim() && "border-warn")}
          placeholder={t(lang, "customName")}
          aria-label={t(lang, "customName")}
          maxLength={80}
          enterKeyHint="next"
          value={customName}
          onChange={(event) => setCustomName(event.target.value)}
        />
        <input
          dir="ltr"
          inputMode="decimal"
          enterKeyHint="done"
          aria-label={t(lang, "customPrice")}
          className={cn(controlClass, "w-24 font-mono", tried && !(customPrice.trim() !== "" && priceNum >= 0) && "border-warn")}
          placeholder={t(lang, "customPrice")}
          value={customPrice}
          onChange={(event) => {
            const raw = event.target.value.replace(/[^\d.,]/g, "");
            setCustomPrice(raw);
          }}
        />
        <button type="submit" className="press grid h-12 shrink-0 place-items-center rounded-lg bg-accent px-3 text-sm font-bold text-ink" aria-label={t(lang, "add")}>
          <span className="hidden sm:inline">{t(lang, "add")}</span>
          <Plus className="size-5 sm:hidden" />
        </button>
      </form>
      {tried && !customValid ? <Note tone="warn">{L("Give the line a name and a price.", "תן לשורה שם ומחיר.")}</Note> : null}

      <div className="mt-4 grid gap-3 sm:grid-cols-2 [&>*]:min-w-0">
        <div>
          <p className="mb-1.5 text-sm font-medium text-muted">{t(lang, "discount")}</p>
          <div className="mb-2 flex gap-2">
            {(["usd", "pct"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                aria-pressed={job.discountMode === mode}
                aria-label={mode === "usd" ? L("Discount in dollars", "הנחה בדולרים") : L("Discount in percent", "הנחה באחוזים")}
                className={cn("press min-h-11 w-14 rounded-lg border text-sm font-bold", job.discountMode === mode ? "border-accent bg-accent text-ink" : "border-line bg-surface-2 text-fg")}
                onClick={() => patch({ discountMode: mode, discount: 0 })}
              >
                {mode === "usd" ? "$" : "%"}
              </button>
            ))}
            <DraftInput ariaLabel={t(lang, "discount")} className={cn(controlClass, "min-w-0 flex-1 font-mono")} value={job.discount} onChange={(n) => setDiscount(n)} />
          </div>
          <div className="mb-2 flex gap-2">
            {(job.discountMode === "pct" ? [0, 5, 10] : [0, 25, 50]).map((amount) => (
              <button
                key={amount}
                type="button"
                aria-pressed={job.discount === amount}
                className={cn("press min-h-11 flex-1 rounded-lg border text-sm font-semibold", job.discount === amount ? "border-accent bg-accent text-ink" : "border-line bg-surface-2 text-fg")}
                onClick={() => setDiscount(amount)}
              >
                {job.discountMode === "pct" ? `${amount}%` : money(amount).replace(".00", "")}
              </button>
            ))}
          </div>
          <div className="scroll-x -mx-1 flex gap-1.5 px-1 pb-1 sm:flex-wrap">
            {DISCOUNT_PRESETS.map((preset) => {
              const on = job.discountMode === preset.mode && job.discount === preset.amount;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={on}
                  className={cn("press h-10 shrink-0 rounded-full border px-3 text-xs font-bold whitespace-nowrap", on ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface-2 text-muted")}
                  onClick={() => {
                    patch({ discountMode: preset.mode, discount: on ? 0 : preset.amount });
                    if (!on && !job.tags.includes(preset.id)) useDvs.getState().toggleTag(preset.id);
                  }}
                >
                  {L(preset.label.en, preset.label.he)}
                </button>
              );
            })}
          </div>
          {discountPct >= 30 ? <Note tone="warn">{L("That's {pct}% off. Sure?", "זו הנחה של {pct}%. בטוח?", { pct: discountPct })}</Note> : null}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted">{L("Round total down to", "עגל את הסכום כלפי מטה ל-")}</span>
            {[5, 10, 25].map((step) => (
              <button key={step} type="button" disabled={sum.total <= 0} className="press h-10 rounded-lg border border-line bg-surface-2 px-3 font-mono text-xs font-bold disabled:opacity-40" onClick={() => round(step)}>
                ${step}
              </button>
            ))}
          </div>
          <div className="mt-3 mb-1.5 flex items-center justify-between gap-2">
            <p className="text-sm font-medium text-muted">{t(lang, "taxRate")}</p>
            {job.taxRate !== defaultTax ? (
              <button type="button" className="min-h-9 text-xs font-semibold text-accent" onClick={() => patch({ taxRate: defaultTax })}>
                {L("Reset to {n}%", "אפס ל-{n}%", { n: defaultTax })}
              </button>
            ) : null}
          </div>
          <DraftInput ariaLabel={t(lang, "taxRate")} className={cn(controlClass, "font-mono")} value={job.taxRate} onChange={(n) => patch({ taxRate: Math.max(0, Math.min(30, n)) })} />
          <p className="mt-3 mb-1.5 text-sm font-medium text-muted">{t(lang, "deposit")}</p>
          <div className="flex gap-2">
            {[25, 50].map((pct) => {
              const amount = Math.round(sum.total * pct) / 100;
              return (
                <button
                  key={pct}
                  type="button"
                  disabled={sum.total <= 0}
                  aria-pressed={sum.total > 0 && job.deposit === amount}
                  className={cn("press min-h-11 w-16 shrink-0 rounded-lg border text-sm font-semibold disabled:opacity-40", sum.total > 0 && job.deposit === amount ? "border-accent bg-accent text-ink" : "border-line bg-surface-2 text-fg")}
                  onClick={() => patch({ deposit: amount })}
                >
                  {pct}%
                </button>
              );
            })}
            <DraftInput ariaLabel={t(lang, "deposit")} className={cn(controlClass, "min-w-0 flex-1 font-mono")} value={job.deposit} onChange={(n) => patch({ deposit: Math.max(0, n) })} />
          </div>
          <p className="mt-3 mb-1.5 text-sm font-medium text-muted">{tipLabel}</p>
          <div className="flex gap-2">
            {[0, 10, 20].map((amount) => (
              <button
                key={amount}
                type="button"
                aria-pressed={job.tip === amount}
                className={cn("press min-h-11 w-16 rounded-lg border text-sm font-semibold", job.tip === amount ? "border-accent bg-accent text-ink" : "border-line bg-surface-2 text-fg")}
                onClick={() => patch({ tip: amount })}
              >
                {money(amount).replace(".00", "")}
              </button>
            ))}
            <DraftInput ariaLabel={tipLabel} className={cn(controlClass, "min-w-0 flex-1 font-mono")} value={job.tip} onChange={(n) => patch({ tip: Math.max(0, n) })} />
          </div>
        </div>
        <div className="flex flex-col gap-3">
          <div className="rounded-xl border border-accent bg-accent-soft p-4 text-end" aria-live="polite">
            <p className="text-xs font-bold tracking-widest text-muted uppercase">{t(lang, "subtotal")}</p>
            <p className="tabular font-mono text-sm text-muted">{money(sum.subtotal)}</p>
            {sum.discount > 0 ? (
              <>
                <p className="mt-2 text-xs font-bold tracking-widest text-muted uppercase">{t(lang, "discount")}</p>
                <p className="tabular font-mono text-sm text-ok">−{money(sum.discount)}</p>
              </>
            ) : null}
            {sum.tax > 0 ? (
              <>
                <p className="mt-2 text-xs font-bold tracking-widest text-muted uppercase">
                  {t(lang, "tax")} · {sum.taxRate}%
                </p>
                <p className="tabular font-mono text-sm text-muted">{money(sum.tax)}</p>
              </>
            ) : null}
            {sum.tip > 0 ? (
              <>
                <p className="mt-2 text-xs font-bold tracking-widest text-muted uppercase">{tipLabel}</p>
                <p className="tabular font-mono text-sm text-muted">{money(sum.tip)}</p>
              </>
            ) : null}
            <p className="mt-2 text-xs font-bold tracking-widest text-muted uppercase">{t(lang, "total")}</p>
            <p className="tabular font-mono text-3xl font-bold text-accent">
              {money(sum.total)}
            </p>
            {sum.deposit > 0 ? (
              <>
                <p className="mt-2 text-xs font-bold tracking-widest text-muted uppercase">{t(lang, "balance")}</p>
                <p className="tabular font-mono text-lg font-bold text-fg">{money(sum.balance)}</p>
              </>
            ) : null}
          </div>
          <MarginView job={job} />
        </div>
      </div>

      <div className="mt-4">
        <p className="mb-1.5 text-sm font-medium text-muted">{t(lang, "payStatus")}</p>
        <Segment label={t(lang, "payStatus")} value={job.payStatus} onChange={setPayStatus} options={pays.map((id) => ({ id, label: t(lang, id) }))} />
      </div>
      <div className="mt-3">
        <p className="mb-1.5 text-sm font-medium text-muted">{t(lang, "payMethod")}</p>
        <Segment label={t(lang, "payMethod")} value={job.payMethod} onChange={setPayMethod} options={methods.map((id) => ({ id, label: t(lang, id) }))} />
      </div>
      <div className="mt-4 rounded-lg border border-line bg-bg px-3">
        <Toggle on={job.showPricing} onChange={(on) => patch({ showPricing: on })} label={t(lang, "showOnReport")} />
      </div>
      <ExplainSheet open={explain} onClose={() => setExplain(false)} job={job} />
    </Section>
  );
}

/** Last time for this client, and what this tier went for over the past year. */
function PriceHistory({ job }: { job: Job }) {
  const L = useTx();
  const lang = useLang();
  const archive = useDvs((state) => state.archive);
  const patch = useDvs((state) => state.patch);
  const last = useMemo(() => lastPricedVisit(job, archive), [job, archive]);
  const tier = useMemo(() => tierHistory(job, archive), [job, archive]);
  if (!last && !tier) return null;
  const now = totals(job).total;
  const locale = lang === "he" ? "he-IL" : "en-US";
  return (
    <div className="mb-4 space-y-2">
      {last ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-bg px-3 py-2">
          <History className="size-4 shrink-0 text-accent" />
          <p className="min-w-0 flex-1 text-sm">
            {last.aboutAYear ? L("Same job last year", "אותה עבודה בשנה שעברה") : L("Last time", "בפעם הקודמת")}:{" "}
            <span className="font-mono font-bold">{money(last.total)}</span>{" "}
            <span className="text-xs text-faint">· {formatISODate(last.job.serviceDate, locale)}</span>
            {now > 0 && Math.abs(now - last.total) >= 1 ? (
              <span className={cn("ms-1 text-xs font-semibold", now > last.total ? "text-warn" : "text-ok")}>
                ({now > last.total ? "+" : "−"}
                {money(Math.abs(now - last.total))})
              </span>
            ) : null}
          </p>
          <button
            type="button"
            className="press min-h-10 rounded-lg border border-accent px-3 text-xs font-bold text-accent"
            onClick={() => {
              patch(samePriceAs(last.job));
              toast.success(L("Same as last time", "כמו בפעם הקודמת"));
            }}
          >
            {L("Same as last time", "כמו בפעם הקודמת")}
          </button>
        </div>
      ) : null}
      {tier ? (
        <p className="px-1 text-xs text-muted">
          {L("This cleaning, past year: {n} jobs, median {median} (range {low}–{high})", "הניקוי הזה, בשנה האחרונה: {n} עבודות, חציון {median} (טווח \u2066{low}–{high}\u2069)", {
            n: tier.count,
            median: money(tier.median),
            low: money(tier.low),
            high: money(tier.high),
          })}
        </p>
      ) : null}
    </div>
  );
}

/** Owner-only: what the job leaves after parts and labor. Hidden by default so customers don't see it over the shoulder. */
function MarginView({ job }: { job: Job }) {
  const L = useTx();
  const lang = useLang();
  const stock = useDvs((state) => state.stock);
  const settings = useDvs((state) => state.settings);
  const patchSettings = useDvs((state) => state.patchSettings);
  const [show, setShow] = useState(() => {
    try {
      return localStorage.getItem(MARGIN_KEY) === "1";
    } catch {
      return false;
    }
  });
  const m = jobMargin(job, stock, settings);
  function toggle() {
    const next = !show;
    setShow(next);
    try {
      localStorage.setItem(MARGIN_KEY, next ? "1" : "0");
    } catch {
      /* private mode */
    }
  }
  return (
    <div className="rounded-xl border border-line bg-bg p-3">
      <button type="button" aria-expanded={show} className="flex min-h-11 w-full items-center justify-between gap-2 text-start" onClick={toggle}>
        <span className="flex items-center gap-1.5 text-sm font-semibold">
          <TrendingUp className="size-4 text-navy" /> {L("Owner margin", "רווח לבעלים")}
        </span>
        <span className="flex items-center gap-1 text-xs text-faint">
          {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          {show ? L("Hide", "הסתר") : L("Show", "הצג")}
        </span>
      </button>
      {show ? (
        <div className="mt-2 space-y-1 text-sm">
          <Row label={L("Revenue (before tax and tip)", "הכנסה (לפני מס וטיפ)")} value={money(m.revenue)} />
          <Row label={L("Parts", "חלקים")} value={`−${money(m.parts)}`} />
          <Row label={L("Labor {time} at {rate}/h", "עבודה {time} ב-{rate}/שעה", { time: formatDuration(m.minutes, lang), rate: money(m.rate).replace(".00", "") })} value={`−${money(m.labor)}`} />
          <div className="mt-1 flex items-center justify-between border-t border-line pt-1.5 font-bold">
            <span>{L("Profit", "רווח")}</span>
            <span className={cn("font-mono", m.profit < 0 ? "text-danger" : m.pct < 40 ? "text-warn" : "text-ok")}>
              {money(m.profit)} · {m.pct}%
            </span>
          </div>
          {m.minutes === 0 ? <p className="text-xs text-faint">{L("Start the job clock or log task times to count labor.", "הפעל את שעון העבודה או רשום זמני משימות כדי לחשב עבודה.")}</p> : null}
          <label className="mt-2 flex items-center justify-between gap-2 text-xs text-muted">
            {L("Labor cost per hour", "עלות עבודה לשעה")}
            <DraftInput ariaLabel={L("Labor cost per hour", "עלות עבודה לשעה")} className="h-10 w-20 rounded-md border border-line bg-surface px-2 text-end font-mono text-sm" value={m.rate} onChange={(n) => patchSettings({ laborCostHr: Math.max(0, Math.min(500, n)) })} />
          </label>
        </div>
      ) : null}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-muted">{label}</span>
      <span className="font-mono">{value}</span>
    </div>
  );
}

/** Customer-facing breakdown in the customer's language: every line with its reason. */
function ExplainSheet({ open, onClose, job }: { open: boolean; onClose: () => void; job: Job }) {
  const L = useTx();
  const lang = useLang();
  const reportLang = useDvs((state) => state.reportLang);
  const [view, setView] = useState<ReportLang>(job.customerLang ?? reportLang);
  const data = explainPrice(job, view);
  const text = explainPriceText(job, view);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={L("Explain the price", "הסבר את המחיר")}
      footer={
        <div className="grid grid-cols-2 gap-2 pb-3">
          <button
            type="button"
            className="press flex h-12 items-center justify-center gap-2 rounded-xl border border-line bg-surface-2 text-sm font-bold"
            onClick={() => void copyText(text).then((ok) => toast[ok ? "success" : "error"](t(lang, ok ? "copied" : "copyFail")))}
          >
            <Copy className="size-4" /> {t(lang, "copy")}
          </button>
          <button
            type="button"
            disabled={!job.clientPhone.trim()}
            className="press flex h-12 items-center justify-center gap-2 rounded-xl bg-accent text-sm font-bold text-ink disabled:opacity-40"
            onClick={() => window.open(whatsappUrl(job.clientPhone, text), "_blank", "noopener,noreferrer")}
          >
            <WhatsAppIcon className="size-5" /> {t(lang, "whatsapp")}
          </button>
        </div>
      }
    >
      <Segment label={L("Language", "שפה")} value={view} onChange={setView} options={(["en", "es", "he"] as const).map((id) => ({ id, label: id === "en" ? "English" : id === "es" ? "Español" : "עברית" }))} />
      <div dir={view === "he" ? "rtl" : "ltr"} className="mt-4 rounded-xl border border-paper-line bg-paper p-4 text-paper-ink">
        <p className="text-xs font-bold tracking-[0.14em] text-paper-muted uppercase">{data.labels.head}</p>
        <ul className="mt-2 divide-y divide-paper-line">
          {data.lines.map((line, i) => (
            <li key={i} className="py-2">
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-semibold">{line.name}</span>
                <span className="tabular font-mono font-bold">{money(line.price)}</span>
              </div>
              {line.why ? <p className="mt-0.5 text-sm text-paper-muted">{line.why}</p> : null}
            </li>
          ))}
        </ul>
        <div className="mt-2 space-y-0.5 border-t border-paper-line pt-2 text-sm">
          {data.sum.discount > 0 ? (
            <div className="flex justify-between">
              <span>{data.labels.discount}</span>
              <span className="font-mono text-paper-ok-ink">−{money(data.sum.discount)}</span>
            </div>
          ) : null}
          {data.sum.tax > 0 ? (
            <div className="flex justify-between">
              <span>
                {data.labels.tax} ({data.sum.taxRate}%)
              </span>
              <span className="font-mono">{money(data.sum.tax)}</span>
            </div>
          ) : null}
          {data.sum.tip > 0 ? (
            <div className="flex justify-between">
              <span>{data.labels.tip}</span>
              <span className="font-mono">{money(data.sum.tip)}</span>
            </div>
          ) : null}
          <div className="flex justify-between pt-1 text-lg font-extrabold">
            <span>{data.labels.total}</span>
            <span className="font-mono">{money(data.sum.total)}</span>
          </div>
        </div>
        <p className="mt-3 text-xs text-paper-muted">{data.labels.includes}</p>
      </div>
    </Sheet>
  );
}

function CatalogButton({ name, price, on, onClick }: { name: string; price: number; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cn(
        "press flex min-h-12 items-center justify-between gap-2 rounded-lg border px-3 py-2 text-start text-sm font-semibold",
        on ? "border-accent bg-accent text-ink" : "border-line bg-surface-2 text-fg hover:border-faint",
      )}
    >
      <span className="min-w-0">{name}</span>
      <span className={cn("shrink-0 font-mono", on ? "text-ink" : "text-accent")}>{money(price)}</span>
    </button>
  );
}
