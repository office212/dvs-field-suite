import { BRAND } from "@/lib/dvs/brand";
import {
  AlertTriangle,
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Gift,
  Globe,
  HelpCircle,
  MessageCircle,
  MessageSquareText,
  Phone,
  Printer,
  Share2,
  ShieldCheck,
  Smartphone,
  Star,
  ThumbsUp,
  X,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { formatISODate, formatMonthYear, money, todayISO } from "@/lib/dvs/calc";
import { bestQrOption, channelName, payOptionsFromHandles } from "@/lib/dvs/payments";
import { copyText, downloadIcs, googleCalendarUrl, shareLink, smsUrl, whatsappUrl, type CalendarEvent } from "@/lib/dvs/share";
import { decodePayload, payloadFromHash, safeHttpUrl, safetyOf, type CertPayload } from "@/lib/dvs/sharelink";
import { d, DOC_LOCALES, type DocKey } from "./docs/strings";
import { QrCode } from "./extras";

/**
 * The read-only page a customer sees when they open a digital certificate
 * link. main.tsx renders this instead of the app whenever the URL hash
 * starts with "#c=": no store, no persistence, no service worker.
 */
export function CustomerView() {
  const [state, setState] = useState<{ status: "loading" } | { status: "ok"; data: CertPayload } | { status: "error" }>({
    status: "loading",
  });

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      const encoded = payloadFromHash(location.hash);
      if (!encoded) {
        setState({ status: "error" });
        return;
      }
      decodePayload(encoded)
        .then((data) => !cancelled && setState({ status: "ok", data }))
        .catch(() => !cancelled && setState({ status: "error" }));
    };
    load();
    window.addEventListener("hashchange", load);
    return () => {
      cancelled = true;
      window.removeEventListener("hashchange", load);
    };
  }, []);

  // Printing ("Save as PDF") goes through the generic document print rules.
  useEffect(() => {
    document.body.dataset.printing = "doc";
    return () => {
      delete document.body.dataset.printing;
    };
  }, []);

  const data = state.status === "ok" ? state.data : null;
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = "light";
    // The phone's status bar matches the navy header.
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "theme-color";
      document.head.appendChild(meta);
    }
    meta.content = BRAND.navy;
    if (!data) return;
    root.lang = data.l;
    root.dir = data.l === "he" ? "rtl" : "ltr";
    document.title = `${data.b.n} · ${d(data.l, data.k === "e" ? "estimateTitle" : "certTitle")}`;
  }, [data]);

  if (state.status === "loading") return <LoadingCard />;
  if (state.status === "error") return <InvalidLink />;

  return (
    <main className="doc-print-reset min-h-dvh bg-bg px-3 py-4 sm:py-8">
      <div id="print-doc" className="doc-print-reset mx-auto max-w-lg">
        <CustomerCard data={state.data} live />
      </div>
    </main>
  );
}

function LoadingCard() {
  return (
    <main className="min-h-dvh bg-bg px-3 py-4 sm:py-8" aria-busy="true">
      <div className="mx-auto max-w-lg overflow-hidden rounded-2xl border border-paper-line bg-paper shadow-sm">
        <div className="h-28 bg-navy/90 motion-safe:animate-pulse" />
        <div className="space-y-3 p-5">
          <div className="h-4 w-2/3 rounded bg-paper-soft motion-safe:animate-pulse" />
          <div className="h-32 rounded-xl bg-paper-soft motion-safe:animate-pulse" />
          <div className="h-20 rounded-xl bg-paper-soft motion-safe:animate-pulse" />
        </div>
        <p className="sr-only">{d("en", "loading")}</p>
      </div>
    </main>
  );
}

function InvalidLink() {
  return (
    <main className="grid min-h-dvh place-items-center bg-bg px-6 text-center">
      <div className="max-w-sm space-y-6">
        <img src={BRAND.logo} alt="" className="mx-auto h-20 w-auto object-contain" />
        {(["en", "es", "he"] as const).map((lang) => (
          <div key={lang} lang={lang} dir={lang === "he" ? "rtl" : "ltr"} className={lang === "he" ? "font-he" : ""}>
            <h1 className="text-lg font-extrabold text-fg">{d(lang, "invalidTitle")}</h1>
            <p className="mt-1 text-sm text-muted">{d(lang, "invalidBody")}</p>
          </div>
        ))}
      </div>
    </main>
  );
}

/** Whole months from today until a YYYY-MM month; 0 or less means due. */
function monthsUntil(month: string) {
  const [y, m] = month.split("-").map(Number);
  const [ty, tm] = todayISO().split("-").map(Number);
  return (y - ty) * 12 + (m - tm);
}

/**
 * The certificate itself, fed directly with a payload. The Documents center
 * renders this too, as the preview of the link it is about to send; `live`
 * turns on the parts that only make sense on the customer's own phone.
 */
export function CustomerCard({ data, live = false }: { data: CertPayload; live?: boolean }) {
  const lang = data.l;
  const L = (key: DocKey, vars?: Record<string, string | number>) => d(lang, key, vars);
  const locale = DOC_LOCALES[lang];
  const safety = safetyOf(data.s);
  const good = safety !== "restricted";
  const [before, after] = data.a;
  const [beforeCfm, afterCfm] = data.f;
  const scale = Math.max(200, beforeCfm, afterCfm);
  // Estimates are often sent before anything was measured.
  const measured = before > 0 || after > 0;
  const estimate = data.k === "e";
  const gain = data.g === null ? L("restored") : `${data.g > 0 ? "+" : ""}${data.g}%`;
  const site = safeHttpUrl(data.b.s);
  const review = safeHttpUrl(data.b.r);
  const phoneDigits = data.b.p.replace(/[^\d+]/g, "");
  const place = [data.tm, data.dr].filter(Boolean).join(" · ");
  const months = monthsUntil(data.nx);

  return (
    <article
      dir={lang === "he" ? "rtl" : "ltr"}
      lang={lang}
      className={`doc-paper overflow-hidden rounded-2xl border border-paper-line bg-paper text-paper-ink shadow-sm ${lang === "he" ? "font-he" : ""}`}
    >
      {/dryer\s*vent/i.test(data.b.n) ? (
        <div className="flex justify-center bg-paper px-5 pt-5 pb-4">
          <img src={BRAND.logo} alt={data.b.n} className="h-24 w-auto object-contain" />
        </div>
      ) : null}
      <header className="border-t-4 border-accent bg-navy px-5 py-5 text-paper">
        <p className="text-xs font-bold tracking-widest text-accent-soft uppercase">
          {L(estimate ? "estimateTitle" : "certTitle")}
        </p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-balance">{data.b.n}</h1>
        <p className="mt-1 font-mono text-xs opacity-80">
          {formatISODate(data.d, locale)} · <bdi>{data.i}</bdi>
        </p>
        {data.b.t ? <p className="mt-1 text-sm opacity-90">{L("servicedBy", { name: data.b.t })}</p> : null}
        {measured && !estimate ? (
          <p
            className={`mt-3 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${good ? "bg-paper-ok text-paper-ok-ink" : "bg-paper-danger text-paper-danger-ink"}`}
          >
            {good ? <ShieldCheck className="size-4" aria-hidden="true" /> : <AlertTriangle className="size-4" aria-hidden="true" />}
            {L(safety === "resolved" ? "safeResolved" : safety === "maintained" ? "safeMaintained" : "safeRestricted")}
          </p>
        ) : null}
      </header>

      <div className="space-y-4 px-5 py-5">
        <p className="text-sm">
          {data.c ? L("hello", { name: data.c }) : L("helloAnon")}
          {data.w ? <span className="text-paper-muted"> · {data.w}</span> : null}
        </p>

        {measured ? (
          <section aria-labelledby="cv-airflow" className="rounded-xl border border-paper-line p-4">
            <h2 id="cv-airflow" className="text-xs font-bold tracking-widest text-paper-muted uppercase">
              {L("airflowResult")}
            </h2>
            <div className="mt-2 flex items-end justify-between gap-3">
              <p className="font-mono leading-none" dir="ltr">
                <span className="text-5xl font-extrabold tabular-nums">{after}</span>
                <span className="ms-1.5 text-base font-bold">{data.u}</span>
              </p>
              <p className="rounded-lg bg-ink px-3 py-1.5 font-mono text-lg font-extrabold text-paper" dir="ltr">
                <span className="sr-only">{L("improvement")}: </span>
                {gain}
              </p>
            </div>
            <div className="mt-4 space-y-2 text-xs">
              <FlowBar label={L("before")} value={`${before} ${data.u}`} cfm={beforeCfm} scale={scale} tone="bg-paper-danger-ink" />
              <FlowBar label={L("after")} value={`${after} ${data.u}`} cfm={afterCfm} scale={scale} tone="bg-paper-ok-ink" />
            </div>
            {/* Certificates show the verdict in the header; estimates show it here. */}
            {estimate ? (
              <p
                className={`mt-4 rounded-lg px-3 py-2 text-sm font-bold ${good ? "bg-paper-ok text-paper-ok-ink" : "bg-paper-danger text-paper-danger-ink"}`}
              >
                {L(safety === "resolved" ? "safeResolved" : safety === "maintained" ? "safeMaintained" : "safeRestricted")}
              </p>
            ) : null}
            {place ? <p className="mt-3 text-xs text-paper-muted">{place}</p> : null}
            <Disclosure icon={<HelpCircle className="size-4" />} title={L("explainTitle")} className="no-print mt-3">
              <div className="space-y-2">
                <p>{L("explainAirflow")}</p>
                <p>{L("explainScale")}</p>
                <p>{L("explainGain")}</p>
                <p>{L("explainSafety")}</p>
              </div>
            </Disclosure>
          </section>
        ) : place ? (
          <p className="text-sm text-paper-muted">{place}</p>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <Bullets title={L("findings")} items={data.h} empty={L("routine")} />
          <Bullets title={L("work")} items={data.x} empty={L("workNone")} />
        </div>

        {data.n ? (
          <p className="rounded-xl bg-paper-soft px-4 py-3 text-sm whitespace-pre-line">
            <span className="font-bold">{L("notes")}: </span>
            {data.n}
          </p>
        ) : null}

        {data.m ? <Money data={data} /> : null}

        {data.m && data.p === "d" && data.m.b > 0 && data.py ? <PayBlock data={data} /> : null}

        {estimate ? <ApproveBlock data={data} /> : null}

        {!estimate ? (
          <section aria-labelledby="cv-next" className="rounded-xl border-2 border-accent px-4 py-3">
            <h2 id="cv-next" className="text-xs font-bold tracking-widest text-paper-muted uppercase">
              {L("nextDue")}
            </h2>
            <p className="mt-1 text-xl font-extrabold">{formatMonthYear(`${data.nx}-01`, locale)}</p>
            <p className="text-sm font-semibold text-paper-muted">{months > 0 ? L("nextIn", { n: months }) : L("nextNow")}</p>
            <p className="mt-1 text-xs text-paper-muted">{L("nextWhy")}</p>
            <CalendarButtons data={data} />
          </section>
        ) : null}

        {data.sg ? (
          <p className="flex items-center gap-1.5 text-xs font-semibold text-paper-ok-ink">
            <Check className="size-4" aria-hidden="true" />
            {L("signedOnSite")}
          </p>
        ) : null}

        <nav aria-label={L("contactUs")} className="no-print">
          <p className="mb-2 text-xs text-paper-muted">{L("contactUs")}</p>
          <div className="grid grid-cols-3 gap-2">
            {phoneDigits ? <ActionLink href={`tel:${phoneDigits}`} icon={<Phone className="size-5" />} label={L("call")} /> : null}
            {phoneDigits ? (
              <ActionLink href={whatsappUrl(data.b.p, "")} icon={<MessageCircle className="size-5" />} label={L("whatsapp")} external />
            ) : null}
            {site ? <ActionLink href={site} icon={<Globe className="size-5" />} label={L("website")} external /> : null}
          </div>
        </nav>

        {!estimate ? <RateBlock data={data} review={review} /> : null}

        {!estimate && phoneDigits ? <ReferBlock data={data} /> : null}

        <Faq lang={lang} />

        {live ? <HomeScreenHint lang={lang} /> : null}

        {live ? (
          <div className="hidden items-center gap-3 rounded-xl border border-paper-line p-3 print:flex">
            <QrCode text={location.href} size={128} className="shrink-0" />
            <p className="text-sm">{L("scanToReopen")}</p>
          </div>
        ) : null}

        <div className="no-print grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="flex min-h-11 items-center justify-center gap-2 rounded-lg border border-paper-line text-sm font-bold"
          >
            <Printer className="size-4" aria-hidden="true" />
            {L("savePdf")}
          </button>
          <ShareButton data={data} live={live} />
        </div>
      </div>

      <footer className="border-t border-paper-line px-5 py-3 text-xs text-paper-muted">
        <p dir="ltr" className={lang === "he" ? "text-end" : ""}>
          {[data.b.t, data.b.p, data.b.s].filter(Boolean).join(" · ")}
        </p>
        {data.b.c ? (
          <p className="font-mono">
            {L("license")} {data.b.c}
          </p>
        ) : null}
      </footer>
    </article>
  );
}

function FlowBar({ label, value, cfm, scale, tone }: { label: string; value: string; cfm: number; scale: number; tone: string }) {
  const pct = Math.max(2, Math.min(100, (cfm / scale) * 100));
  return (
    <div className="grid grid-cols-[4.5rem_1fr_auto] items-center gap-2" role="img" aria-label={`${label}: ${value}`}>
      <span className="font-bold" aria-hidden="true">
        {label}
      </span>
      <span className="h-2.5 overflow-hidden rounded-full bg-paper-soft" aria-hidden="true">
        <span className={`block h-full rounded-full ${tone}`} style={{ width: `${pct}%` }} />
      </span>
      <span className="font-mono" dir="ltr" aria-hidden="true">
        {value}
      </span>
    </div>
  );
}

function Bullets({ title, items, empty }: { title: string; items: string[]; empty: string }) {
  return (
    <section className="rounded-xl border border-paper-line p-4">
      <h2 className="mb-2 text-xs font-bold tracking-widest text-paper-muted uppercase">{title}</h2>
      <ul className="list-disc space-y-1 ps-4 text-sm">
        {(items.length ? items : [empty]).map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </section>
  );
}

function Money({ data }: { data: CertPayload }) {
  const m = data.m;
  if (!m) return null;
  const L = (key: DocKey) => d(data.l, key);
  const row = (label: string, value: string, className = "") => (
    <div className={`flex justify-between gap-3 ${className}`}>
      <span>{label}</span>
      <span className="font-mono tabular-nums" dir="ltr">
        {value}
      </span>
    </div>
  );
  const status = data.p === "p" ? "statusPaid" : data.p === "d" ? "statusDue" : "statusEstimate";
  return (
    <section className="rounded-xl border border-paper-line p-4 text-sm">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-xs font-bold tracking-widest text-paper-muted uppercase">{L("charges")}</h2>
        <span
          className={`rounded-md px-2 py-0.5 text-xs font-bold ${data.p === "p" ? "bg-paper-ok text-paper-ok-ink" : data.p === "d" && m.b > 0 ? "bg-paper-danger text-paper-danger-ink" : "bg-paper-soft text-paper-ink"}`}
        >
          {L(status)}
        </span>
      </div>
      <div className="space-y-1">
        {m.l.length === 0 ? <p className="text-paper-muted">{L("noLines")}</p> : null}
        {m.l.map(([name, price], index) => (
          <div key={index}>{row(name, money(price))}</div>
        ))}
        {m.dc ? row(L("discount"), `-${money(m.dc)}`, "text-paper-ok-ink") : null}
        {m.tx ? row(`${L("tax")}${m.tr ? ` (${m.tr}%)` : ""}`, money(m.tx)) : null}
        {m.tp ? row(L("tip"), money(m.tp)) : null}
      </div>
      <div className="mt-2 border-t border-paper-line pt-2 text-base font-extrabold">{row(L("total"), money(m.t))}</div>
      {m.dp ? <div className="mt-1">{row(L("paymentsReceived"), `-${money(m.dp)}`)}</div> : null}
      {data.p === "d" && m.b > 0 ? <div className="mt-1 font-bold text-paper-danger-ink">{row(L("balanceDue"), money(m.b))}</div> : null}
    </section>
  );
}

/** Pay the open balance from the link: deep links, a QR for a second phone, copyable Zelle. */
function PayBlock({ data }: { data: CertPayload }) {
  const L = (key: DocKey) => d(data.l, key);
  const amount = data.m?.b ?? 0;
  const options = data.py ? payOptionsFromHandles(data.py, amount, `${data.i} · ${data.b.n}`) : [];
  const [copied, setCopied] = useState<string | null>(null);
  if (options.length === 0) return null;
  const qr = bestQrOption(options);
  return (
    <section aria-labelledby="cv-pay" className="rounded-xl border-2 border-navy p-4 text-sm">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="cv-pay" className="text-xs font-bold tracking-widest text-paper-muted uppercase">
          {L("payBalance")}
        </h2>
        <p dir="ltr" className="font-mono text-lg font-extrabold">
          {money(amount)}
        </p>
      </div>
      <ul className="mt-2 divide-y divide-paper-line">
        {options.map((option) => (
          <li key={option.id} className="flex min-h-12 items-center justify-between gap-3 py-2">
            <div className="min-w-0">
              <p className="font-bold">{channelName(option.id, data.l)}</p>
              <p dir="ltr" className="truncate font-mono text-xs text-paper-muted">
                {option.handle}
              </p>
            </div>
            {option.url ? (
              <a
                href={option.url}
                target="_blank"
                rel="noopener noreferrer"
                className="no-print inline-flex min-h-11 shrink-0 items-center rounded-lg bg-navy px-4 font-bold text-paper"
              >
                <span dir="ltr">{money(option.amount)}</span>
              </a>
            ) : option.id === "zelle" ? (
              <button
                type="button"
                onClick={async () => {
                  if (await copyText(option.handle)) setCopied(option.id);
                }}
                className="no-print inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border border-paper-line px-3 font-bold"
              >
                {copied === option.id ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
                {copied === option.id ? L("copied") : L("copy")}
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {qr?.url ? (
        <div className="mt-3 flex items-center gap-3 rounded-lg bg-paper-soft p-3">
          <QrCode text={qr.url} size={88} className="shrink-0 rounded-md bg-paper" />
          <p className="text-xs text-paper-muted">
            {channelName(qr.id, data.l)} · <span dir="ltr">{money(qr.amount)}</span>
          </p>
        </div>
      ) : null}
      <p className="mt-2 text-xs text-paper-muted">{d(data.l, "payRef", { id: data.i })}</p>
    </section>
  );
}

/** Estimates: approve or ask by WhatsApp / text, with the estimate number already written. */
function ApproveBlock({ data }: { data: CertPayload }) {
  const L = (key: DocKey, vars?: Record<string, string | number>) => d(data.l, key, vars);
  if (!data.b.p.replace(/\D/g, "")) return null;
  const total = data.m ? money(data.m.t) : "—";
  const approve = L("approveText", { biz: data.b.n, id: data.i, total });
  const ask = L("questionText", { biz: data.b.n, id: data.i });
  return (
    <section aria-labelledby="cv-approve" className="no-print rounded-xl border-2 border-accent p-4">
      <h2 id="cv-approve" className="text-base font-extrabold">
        {L("approveEstimate")}
      </h2>
      <p className="mt-1 text-sm text-paper-muted">{L("estimateNextStep")}</p>
      <div className="mt-3 grid gap-2">
        <a
          href={whatsappUrl(data.b.p, approve)}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-accent px-4 font-bold text-ink"
        >
          <ThumbsUp className="size-5" aria-hidden="true" />
          {L("approveEstimate")}
        </a>
        <div className="grid grid-cols-2 gap-2">
          <a
            href={smsUrl(data.b.p, approve)}
            className="flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-paper-line text-sm font-bold"
          >
            <MessageSquareText className="size-4" aria-hidden="true" />
            SMS
          </a>
          <a
            href={whatsappUrl(data.b.p, ask)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-paper-line text-sm font-bold"
          >
            <HelpCircle className="size-4" aria-hidden="true" />
            {L("askQuestion")}
          </a>
        </div>
      </div>
    </section>
  );
}

function CalendarButtons({ data }: { data: CertPayload }) {
  const L = (key: DocKey, vars?: Record<string, string | number>) => d(data.l, key, vars);
  // Remind on the 1st of the due month, or in a week when it is already due.
  const due = monthsUntil(data.nx) > 0 ? `${data.nx}-01` : addDays(todayISO(), 7);
  const event: CalendarEvent = {
    title: L("calEvent", { biz: data.b.n }),
    details: L("calEventBody", { biz: data.b.n, phone: data.b.p }),
    date: due,
  };
  return (
    <div className="no-print mt-3">
      <p className="mb-1.5 flex items-center gap-1.5 text-xs font-bold">
        <CalendarPlus className="size-4 text-accent" aria-hidden="true" />
        {L("calTitle")}
      </p>
      <div className="grid grid-cols-2 gap-2">
        <a
          href={googleCalendarUrl(event)}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-11 items-center justify-center rounded-lg border border-paper-line px-2 text-sm font-bold"
        >
          {L("calGoogle")}
        </a>
        <button
          type="button"
          onClick={() => downloadIcs(event, `dryer-vent-${data.nx}.ics`)}
          className="flex min-h-11 items-center justify-center rounded-lg border border-paper-line px-2 text-sm font-bold"
        >
          {L("calIcs")}
        </button>
      </div>
    </div>
  );
}

function addDays(iso: string, days: number) {
  const [y, m, day] = iso.split("-").map(Number);
  const at = new Date(y, m - 1, day + days);
  return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}`;
}

/** Five stars first: happy customers go on to Google, unhappy ones reach the owner privately. */
function RateBlock({ data, review }: { data: CertPayload; review: string | null }) {
  const L = (key: DocKey, vars?: Record<string, string | number>) => d(data.l, key, vars);
  const [stars, setStars] = useState(0);
  const hasPhone = Boolean(data.b.p.replace(/\D/g, ""));
  if (!review && !hasPhone) return null;
  const happy = stars >= 4;
  return (
    <section aria-labelledby="cv-rate" className="no-print rounded-xl bg-paper-soft p-4">
      <h2 id="cv-rate" className="text-sm font-extrabold">
        {L("rateAsk")}
      </h2>
      <div role="radiogroup" aria-label={L("rateAsk")} className="mt-2 flex gap-1" dir="ltr">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={stars === n}
            aria-label={L("rateStars", { n })}
            onClick={() => setStars(n)}
            className="grid size-11 place-items-center rounded-lg"
          >
            <Star className={`size-8 ${n <= stars ? "fill-accent text-accent" : "text-paper-muted"}`} aria-hidden="true" />
          </button>
        ))}
      </div>
      {stars > 0 && happy && review ? (
        <div className="mt-3 flex items-center gap-4" aria-live="polite">
          <div className="min-w-0 flex-1">
            <p className="text-sm">{L("rateGreat")}</p>
            <a
              href={review}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-bold text-ink"
            >
              <Star className="size-4" aria-hidden="true" />
              {L("review")}
            </a>
          </div>
          <QrCode text={review} size={88} className="hidden shrink-0 rounded-md border border-paper-line sm:block" />
        </div>
      ) : null}
      {stars > 0 && (!happy || !review) && hasPhone ? (
        <div className="mt-3" aria-live="polite">
          <p className="text-sm">{happy ? L("thanksTitle") : L("rateSorry")}</p>
          {!happy ? (
            <a
              href={whatsappUrl(data.b.p, L("feedbackText", { id: data.i }))}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg bg-navy px-4 text-sm font-bold text-paper"
            >
              <MessageCircle className="size-4" aria-hidden="true" />
              {L("rateMessage")}
            </a>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function ReferBlock({ data }: { data: CertPayload }) {
  const L = (key: DocKey, vars?: Record<string, string | number>) => d(data.l, key, vars);
  const [note, setNote] = useState("");
  const site = safeHttpUrl(data.b.s);
  const text = L("referText", { biz: data.b.n, phone: data.b.p });
  return (
    <section aria-labelledby="cv-refer" className="no-print flex items-start gap-3 rounded-xl border border-paper-line p-4">
      <Gift className="mt-0.5 size-6 shrink-0 text-accent" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <h2 id="cv-refer" className="text-sm font-extrabold">
          {L("referTitle")}
        </h2>
        <p className="mt-0.5 text-sm text-paper-muted">{L("referBody")}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={async () => {
              const result = await shareLink(data.b.n, text, site ?? "");
              if (result === "copied") setNote(L("shared"));
            }}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-navy px-4 text-sm font-bold text-paper"
          >
            <Share2 className="size-4" aria-hidden="true" />
            {L("referShare")}
          </button>
          <a
            href={whatsappUrl("", `${text}${site ? ` ${site}` : ""}`)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-paper-line px-4 text-sm font-bold"
          >
            <MessageCircle className="size-4" aria-hidden="true" />
            WhatsApp
          </a>
        </div>
        {note ? (
          <p className="mt-2 text-xs font-semibold text-paper-ok-ink" aria-live="polite">
            {note}
          </p>
        ) : null}
      </div>
    </section>
  );
}

const FAQ_KEYS: [DocKey, DocKey][] = [
  ["faq1q", "faq1a"],
  ["faq2q", "faq2a"],
  ["faq3q", "faq3a"],
  ["faq4q", "faq4a"],
  ["faq5q", "faq5a"],
];

function Faq({ lang }: { lang: CertPayload["l"] }) {
  return (
    <section aria-labelledby="cv-faq" className="no-print">
      <h2 id="cv-faq" className="mb-2 text-xs font-bold tracking-widest text-paper-muted uppercase">
        {d(lang, "faqTitle")}
      </h2>
      <div className="divide-y divide-paper-line rounded-xl border border-paper-line">
        {FAQ_KEYS.map(([q, a]) => (
          <Disclosure key={q} title={d(lang, q)} className="px-4">
            <p>{d(lang, a)}</p>
          </Disclosure>
        ))}
      </div>
    </section>
  );
}

function Disclosure({ title, icon, children, className = "" }: { title: string; icon?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <details className={`group ${className}`}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 py-2 text-sm font-bold [&::-webkit-details-marker]:hidden">
        {icon ? <span className="text-accent">{icon}</span> : null}
        <span className="min-w-0 flex-1">{title}</span>
        <ChevronDown className="size-4 shrink-0 text-paper-muted transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="pb-3 text-sm text-paper-muted">{children}</div>
    </details>
  );
}

const HOME_HINT_KEY = "dvs-cert-home-hint";

/** A one-time "save to home screen" tip on phones, unless already installed or dismissed. */
function HomeScreenHint({ lang }: { lang: CertPayload["l"] }) {
  const [show, setShow] = useState(false);
  const ios = typeof navigator !== "undefined" && /iphone|ipad|ipod/i.test(navigator.userAgent);
  useEffect(() => {
    try {
      const standalone =
        window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone;
      const phone = window.matchMedia?.("(pointer: coarse)").matches;
      if (!standalone && phone && !localStorage.getItem(HOME_HINT_KEY)) setShow(true);
    } catch {
      /* private mode: no hint */
    }
  }, []);
  if (!show) return null;
  const dismiss = () => {
    setShow(false);
    try {
      localStorage.setItem(HOME_HINT_KEY, "1");
    } catch {
      /* ignore */
    }
  };
  return (
    <aside className="no-print flex items-start gap-3 rounded-xl border border-dashed border-navy/40 p-4" role="note">
      <Smartphone className="mt-0.5 size-5 shrink-0 text-navy" aria-hidden="true" />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-bold">{d(lang, "homeTitle")}</p>
        <p className="mt-0.5 text-paper-muted">{d(lang, ios ? "homeIos" : "homeAndroid")}</p>
        <button type="button" onClick={dismiss} className="mt-2 min-h-11 font-bold text-navy underline underline-offset-2">
          {d(lang, "gotIt")}
        </button>
      </div>
      <button type="button" onClick={dismiss} aria-label={d(lang, "gotIt")} className="grid size-11 shrink-0 place-items-center text-paper-muted">
        <X className="size-4" />
      </button>
    </aside>
  );
}

function ShareButton({ data, live }: { data: CertPayload; live: boolean }) {
  const L = (key: DocKey) => d(data.l, key);
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      disabled={!live}
      onClick={async () => {
        const title = `${data.b.n} · ${L(data.k === "e" ? "estimateTitle" : "certTitle")}`;
        const result = await shareLink(title, title, location.href);
        if (result === "copied") setDone(true);
      }}
      className="flex min-h-11 items-center justify-center gap-2 rounded-lg border border-paper-line text-sm font-bold disabled:opacity-50"
    >
      {done ? <CheckCircle2 className="size-4 text-paper-ok-ink" aria-hidden="true" /> : <Share2 className="size-4" aria-hidden="true" />}
      {done ? L("copied") : L("shareCert")}
    </button>
  );
}

function ActionLink({ href, icon, label, external }: { href: string; icon: ReactNode; label: string; external?: boolean }) {
  return (
    <a
      href={href}
      target={external ? "_blank" : undefined}
      rel={external ? "noopener noreferrer" : undefined}
      className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl border border-paper-line bg-paper text-xs font-bold"
    >
      <span aria-hidden="true">{icon}</span>
      {label}
    </a>
  );
}
