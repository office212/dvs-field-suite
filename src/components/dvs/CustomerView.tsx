import { BRAND } from "@/lib/dvs/brand";
import { Check, Globe, MessageCircle, Phone, Printer, Star } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { formatISODate, formatMonthYear, money } from "@/lib/dvs/calc";
import { decodePayload, payloadFromHash, safeHttpUrl, safetyOf, type CertPayload } from "@/lib/dvs/sharelink";
import { whatsappUrl } from "@/lib/dvs/share";
import { d, DOC_LOCALES } from "./docs/strings";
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
    if (!data) return;
    root.lang = data.l;
    root.dir = data.l === "he" ? "rtl" : "ltr";
    document.title = `${data.b.n} · ${d(data.l, data.k === "e" ? "estimateTitle" : "certTitle")}`;
  }, [data]);

  if (state.status === "loading") {
    return <div className="min-h-dvh bg-bg" aria-busy="true" />;
  }
  if (state.status === "error") return <InvalidLink />;

  return (
    <main className="doc-print-reset min-h-dvh bg-bg px-3 py-4 sm:py-8">
      <div id="print-doc" className="doc-print-reset mx-auto max-w-lg">
        <CustomerCard data={state.data} />
      </div>
    </main>
  );
}

function InvalidLink() {
  return (
    <main className="grid min-h-dvh place-items-center bg-bg px-6 text-center">
      <div className="max-w-sm space-y-6">
        {(["en", "es"] as const).map((lang) => (
          <div key={lang} lang={lang}>
            <h1 className="text-lg font-extrabold text-fg">{d(lang, "invalidTitle")}</h1>
            <p className="mt-1 text-sm text-muted">{d(lang, "invalidBody")}</p>
          </div>
        ))}
        <div lang="he" dir="rtl" className="font-he">
          <h1 className="text-lg font-extrabold text-fg">{d("he", "invalidTitle")}</h1>
          <p className="mt-1 text-sm text-muted">{d("he", "invalidBody")}</p>
        </div>
      </div>
    </main>
  );
}

/**
 * The certificate itself, fed directly with a payload. The Documents center
 * renders this too, as the preview of the link it is about to send.
 */
export function CustomerCard({ data }: { data: CertPayload }) {
  const lang = data.l;
  const L = (key: Parameters<typeof d>[1], vars?: Record<string, string | number>) => d(lang, key, vars);
  const locale = DOC_LOCALES[lang];
  const safety = safetyOf(data.s);
  const good = safety !== "restricted";
  const [before, after] = data.a;
  const [beforeCfm, afterCfm] = data.f;
  const scale = Math.max(200, beforeCfm, afterCfm);
  // Estimates are often sent before anything was measured.
  const measured = before > 0 || after > 0;
  const gain = data.g === null ? L("restored") : `${data.g > 0 ? "+" : ""}${data.g}%`;
  const site = safeHttpUrl(data.b.s);
  const review = safeHttpUrl(data.b.r);
  const phoneDigits = data.b.p.replace(/[^\d+]/g, "");
  const place = [data.tm, data.dr].filter(Boolean).join(" · ");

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
      <header className="border-t-4 border-[#C2570B] bg-[#1B365D] px-5 py-5 text-paper">
        <p className="text-xs font-bold tracking-widest text-[#F0A25E] uppercase">
          {L(data.k === "e" ? "estimateTitle" : "certTitle")}
        </p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight">{data.b.n}</h1>
        <p className="mt-1 font-mono text-xs opacity-80">
          {formatISODate(data.d, locale)} · <bdi>{data.i}</bdi>
        </p>
      </header>

      <div className="space-y-4 px-5 py-5">
        <p className="text-sm">
          {data.c ? L("hello", { name: data.c }) : L("helloAnon")}
          {data.w ? <span className="text-paper-muted"> · {data.w}</span> : null}
        </p>

        {measured ? (
          <section aria-label={L("airflowResult")} className="rounded-xl border border-paper-line p-4">
            <p className="text-xs font-bold tracking-widest text-paper-muted uppercase">{L("airflowResult")}</p>
            <div className="mt-2 flex items-end justify-between gap-3">
              <p className="font-mono leading-none" dir="ltr">
                <span className="text-5xl font-extrabold">{after}</span>
                <span className="ms-1.5 text-base font-bold">{data.u}</span>
              </p>
              <p className="rounded-lg bg-ink px-3 py-1.5 font-mono text-lg font-extrabold text-paper" dir="ltr">
                {gain}
              </p>
            </div>
            <div className="mt-4 space-y-2 text-xs">
              <FlowBar
                label={L("before")}
                value={`${before} ${data.u}`}
                cfm={beforeCfm}
                scale={scale}
                tone="bg-paper-danger-ink"
              />
              <FlowBar label={L("after")} value={`${after} ${data.u}`} cfm={afterCfm} scale={scale} tone="bg-paper-ok-ink" />
            </div>
            <p
              className={`mt-4 rounded-lg px-3 py-2 text-sm font-bold ${good ? "bg-paper-ok text-paper-ok-ink" : "bg-paper-danger text-paper-danger-ink"}`}
            >
              {L(safety === "resolved" ? "safeResolved" : safety === "maintained" ? "safeMaintained" : "safeRestricted")}
            </p>
            {place ? <p className="mt-3 text-xs text-paper-muted">{place}</p> : null}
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

        <section className="rounded-xl border-2 border-accent px-4 py-3">
          <p className="text-xs font-bold tracking-widest text-paper-muted uppercase">{L("nextDue")}</p>
          <p className="mt-1 text-xl font-extrabold">{formatMonthYear(`${data.nx}-01`, locale)}</p>
          <p className="mt-1 text-xs text-paper-muted">{L("nextWhy")}</p>
        </section>

        {data.sg ? (
          <p className="flex items-center gap-1.5 text-xs font-semibold text-paper-ok-ink">
            <Check className="size-4" />
            {L("signedOnSite")}
          </p>
        ) : null}

        <div className="no-print grid grid-cols-3 gap-2">
          {phoneDigits ? <ActionLink href={`tel:${phoneDigits}`} icon={<Phone className="size-5" />} label={L("call")} /> : null}
          {phoneDigits ? (
            <ActionLink
              href={whatsappUrl(data.b.p, "")}
              icon={<MessageCircle className="size-5" />}
              label={L("whatsapp")}
              external
            />
          ) : null}
          {site ? <ActionLink href={site} icon={<Globe className="size-5" />} label={L("website")} external /> : null}
        </div>

        {review ? (
          <section className="flex items-center gap-4 rounded-xl bg-paper-soft p-4">
            <div className="min-w-0 flex-1">
              <p className="text-sm">{L("reviewAsk")}</p>
              <a
                href={review}
                target="_blank"
                rel="noopener noreferrer"
                className="no-print mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-bold text-ink"
              >
                <Star className="size-4" />
                {L("review")}
              </a>
            </div>
            <QrCode text={review} size={96} className="shrink-0 rounded-md border border-paper-line" />
          </section>
        ) : null}

        <button
          type="button"
          onClick={() => window.print()}
          className="no-print flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-paper-line text-sm font-bold"
        >
          <Printer className="size-4" />
          {L("savePdf")}
        </button>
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
    <div className="grid grid-cols-[4.5rem_1fr_auto] items-center gap-2">
      <span className="font-bold">{label}</span>
      <span className="h-2.5 overflow-hidden rounded-full bg-paper-soft">
        <span className={`block h-full rounded-full ${tone}`} style={{ width: `${pct}%` }} />
      </span>
      <span className="font-mono" dir="ltr">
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
  const L = (key: Parameters<typeof d>[1]) => d(data.l, key);
  const row = (label: string, value: string, className = "") => (
    <div className={`flex justify-between gap-3 ${className}`}>
      <span>{label}</span>
      <span className="font-mono" dir="ltr">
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
          className={`rounded-md px-2 py-0.5 text-xs font-bold ${data.p === "p" ? "bg-paper-ok text-paper-ok-ink" : "bg-paper-soft text-paper-ink"}`}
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
      {data.p === "d" && m.b > 0 ? <div className="mt-1 font-bold">{row(L("balanceDue"), money(m.b))}</div> : null}
    </section>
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
      {icon}
      {label}
    </a>
  );
}
