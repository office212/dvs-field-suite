import { Check, ChevronLeft, ChevronRight, Clock, MessageCircle, MessageSquareText, Phone, PhoneCall } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { formatISODate, money, todayISO } from "@/lib/dvs/calc";
import {
  bookingPayloadFromHash,
  decodeBookingPayload,
  HEARD_OPTIONS,
  isExpired,
  liveDays,
  requestMessage,
  serviceName,
  windowLabel,
  type BookingPayload,
  type BookingRequest,
  type DryerType,
  type RequestLabels,
} from "@/lib/dvs/booking";
import { BRAND } from "@/lib/dvs/brand";
import { addDaysISO } from "@/lib/dvs/scheduling";
import { smsUrl, whatsappUrl } from "@/lib/dvs/share";
import type { LeadSource, ReportLang } from "@/lib/dvs/types";
import { BOOKING_LOCALES, bt, heardLabel, type BookingKey } from "./strings";

/**
 * Public "request a visit" page opened from a #b= booking link. main.tsx
 * renders it instead of the app: no store, no service worker, only a draft in
 * sessionStorage so a customer who flips to WhatsApp and back keeps their form.
 */
export function BookingView() {
  const [state, setState] = useState<{ status: "loading" } | { status: "ok"; data: BookingPayload } | { status: "error" }>({
    status: "loading",
  });
  const [lang, setLang] = useState<ReportLang>("en");

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      const encoded = bookingPayloadFromHash(location.hash);
      if (!encoded) {
        setState({ status: "error" });
        return;
      }
      decodeBookingPayload(encoded)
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

  const data = state.status === "ok" ? state.data : null;
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = "light";
    if (!data) return;
    root.lang = lang;
    root.dir = lang === "he" ? "rtl" : "ltr";
    document.title = `${data.b.n} · ${bt(lang, "pageTitle")}`;
  }, [data, lang]);

  if (state.status === "loading") return <div className="min-h-dvh bg-bg" aria-busy="true" />;
  if (state.status === "error") return <InvalidLink />;

  return (
    <main className="min-h-dvh bg-bg px-3 py-4 sm:py-8">
      <div className="mx-auto max-w-lg">
        {isExpired(state.data) ? <ExpiredCard data={state.data} /> : <BookingCard data={state.data} onLang={setLang} />}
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
            <h1 className="text-lg font-extrabold text-fg">{bt(lang, "invalidTitle")}</h1>
            <p className="mt-1 text-sm text-muted">{bt(lang, "invalidBody")}</p>
          </div>
        ))}
      </div>
    </main>
  );
}

function ExpiredCard({ data }: { data: BookingPayload }) {
  const [lang, setLang] = useState<ReportLang>(data.l);
  return (
    <article
      dir={lang === "he" ? "rtl" : "ltr"}
      lang={lang}
      className={cn(
        "overflow-hidden rounded-2xl border border-paper-line bg-paper text-paper-ink shadow-sm",
        lang === "he" && "font-he",
      )}
    >
      <BrandHeader data={data} lang={lang} onLang={setLang} />
      <div className="space-y-4 px-5 py-6 text-center">
        <Clock className="mx-auto size-10 text-[#C2570B]" />
        <h2 className="text-xl font-extrabold">{bt(lang, "expiredTitle")}</h2>
        <p className="text-sm text-paper-muted">{bt(lang, "expiredBody")}</p>
        <ContactButtons data={data} lang={lang} />
      </div>
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* The booking flow                                                    */
/* ------------------------------------------------------------------ */

type Form = {
  services: string[];
  when: { d: string; t: number } | "any" | null;
  name: string;
  phone: string;
  address: string;
  unit: string;
  dryer: DryerType;
  notes: string;
  heard: LeadSource | "";
};

const EMPTY_FORM: Form = {
  services: [],
  when: null,
  name: "",
  phone: "",
  address: "",
  unit: "",
  dryer: "",
  notes: "",
  heard: "",
};

type Draft = { lang: ReportLang; step: number; form: Form };

const draftKey = (data: BookingPayload) => `dvs-booking-draft:${data.c}:${data.b.p.replace(/\D/g, "")}`;

function readDraft(data: BookingPayload): Draft | null {
  try {
    const raw = sessionStorage.getItem(draftKey(data));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Draft>;
    if (!parsed || typeof parsed !== "object" || !parsed.form || typeof parsed.form !== "object") return null;
    const f = parsed.form as Partial<Form>;
    const s = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : "");
    const ids = new Set(data.sv.map((svc) => svc.i));
    const when =
      f.when === "any"
        ? "any"
        : f.when && typeof f.when === "object" && typeof f.when.d === "string" && typeof f.when.t === "number"
          ? { d: f.when.d, t: f.when.t }
          : null;
    return {
      lang: parsed.lang === "es" || parsed.lang === "he" || parsed.lang === "en" ? parsed.lang : data.l,
      step: typeof parsed.step === "number" ? Math.max(0, Math.min(3, Math.round(parsed.step))) : 0,
      form: {
        services: Array.isArray(f.services) ? f.services.filter((id): id is string => typeof id === "string" && ids.has(id)) : [],
        when,
        name: s(f.name, 80),
        phone: s(f.phone, 30),
        address: s(f.address, 200),
        unit: s(f.unit, 60),
        dryer: f.dryer === "gas" || f.dryer === "electric" ? f.dryer : "",
        notes: s(f.notes, 600),
        heard: typeof f.heard === "string" && (HEARD_OPTIONS as string[]).includes(f.heard) ? (f.heard as LeadSource) : "",
      },
    };
  } catch {
    return null;
  }
}

const STEPS: BookingKey[] = ["stepServices", "stepWhen", "stepDetails", "stepReview"];

/**
 * The booking page itself, fed directly with a payload. The tech's "Booking
 * link" sheet renders this too, as a live preview (`preview` turns off the
 * send buttons and the draft).
 */
export function BookingCard({
  data,
  preview,
  onLang,
}: {
  data: BookingPayload;
  preview?: boolean;
  onLang?: (lang: ReportLang) => void;
}) {
  const [initial] = useState(() => (preview ? null : readDraft(data)));
  const [lang, setLang] = useState<ReportLang>(initial?.lang ?? data.l);
  const [step, setStep] = useState(initial?.step ?? 0);
  const [form, setForm] = useState<Form>(initial?.form ?? EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  // The preview follows the tech's language choice.
  useEffect(() => {
    if (preview) setLang(data.l);
  }, [preview, data.l]);

  useEffect(() => {
    onLang?.(lang);
  }, [lang, onLang]);

  useEffect(() => {
    if (preview) return;
    try {
      sessionStorage.setItem(draftKey(data), JSON.stringify({ lang, step, form } satisfies Draft));
    } catch {
      /* private mode: no draft */
    }
  }, [preview, data, lang, step, form]);

  const L = (key: BookingKey, vars?: Record<string, string | number>) => bt(lang, key, vars);
  const locale = BOOKING_LOCALES[lang];
  const days = useMemo(() => liveDays(data), [data]);
  const set = <K extends keyof Form>(key: K, value: Form[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setError(null);
  };

  // A window that has passed since the draft was saved is dropped.
  const when = form.when;
  const whenValid =
    when === "any" || (when !== null && days.some(([date, starts]) => date === when.d && starts.includes(when.t)));

  const phoneDigits = form.phone.replace(/\D/g, "");
  const canNext = () => {
    if (step === 1 && !whenValid) return false;
    return true;
  };
  const next = () => {
    if (step === 2) {
      if (!form.name.trim() || !phoneDigits || !form.address.trim()) {
        setError(L("required"));
        return;
      }
      if (phoneDigits.length < 7 || phoneDigits.length > 15) {
        setError(L("phoneInvalid"));
        return;
      }
    }
    setError(null);
    setStep((s) => Math.min(3, s + 1));
    scrollTop();
  };
  const back = () => {
    setError(null);
    setStep((s) => Math.max(0, s - 1));
    scrollTop();
  };
  const goTo = (target: number) => {
    setError(null);
    setStep(target);
    scrollTop();
  };
  const scrollTop = () => {
    if (!preview) window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const dayLabel = (date: string) => {
    const today = todayISO();
    if (date === today) return L("today");
    if (date === addDaysISO(today, 1)) return L("tomorrow");
    return new Date(`${date}T12:00:00`).toLocaleDateString(locale, { weekday: "short", month: "short", day: "numeric" });
  };
  const longDay = (date: string) =>
    new Date(`${date}T12:00:00`).toLocaleDateString(locale, { weekday: "long", month: "long", day: "numeric" });

  const pickedServices = data.sv.filter((svc) => form.services.includes(svc.i));

  const request: BookingRequest = {
    v: 1,
    n: form.name.trim(),
    p: form.phone.trim(),
    a: form.address.trim(),
    s: pickedServices.map((svc) => [svc.i, svc.n[0]]),
    l: lang,
  };
  if (form.unit.trim()) request.u = form.unit.trim();
  if (when && when !== "any" && whenValid) request.w = { d: when.d, t: when.t, l: data.wl };
  if (form.dryer) request.g = form.dryer;
  if (form.notes.trim()) request.o = form.notes.trim();
  if (form.heard) request.h = form.heard;

  const labels: RequestLabels = {
    intro: L("msgIntro"),
    name: L("msgName"),
    phone: L("msgPhone"),
    address: L("msgAddress"),
    unit: L("msgUnit"),
    services: L("msgServices"),
    when: L("msgWhen"),
    anyTime: L("msgAnyTime"),
    dryer: L("msgDryer"),
    gas: L("gas"),
    electric: L("electric"),
    notes: L("msgNotes"),
    heard: L("msgHeard"),
    heardName: (source) => heardLabel(lang, source),
    windowText: (date, start, length) => `${longDay(date)}, ${windowLabel(start, length, locale)}`,
    footer: L("msgFooter"),
  };
  const message =
    step === 3
      ? requestMessage(
          request,
          labels,
          pickedServices.map((svc) => serviceName(svc, lang)),
        )
      : "";

  return (
    <article
      dir={lang === "he" ? "rtl" : "ltr"}
      lang={lang}
      className={cn(
        "overflow-hidden rounded-2xl border border-paper-line bg-paper text-paper-ink shadow-sm",
        lang === "he" && "font-he",
      )}
    >
      <BrandHeader data={data} lang={lang} onLang={preview ? undefined : setLang} />

      {/* Progress */}
      <ol className="flex gap-1.5 px-5 pt-4" aria-label={L("pageTitle")}>
        {STEPS.map((key, index) => (
          <li key={key} className="min-w-0 flex-1">
            <button
              type="button"
              disabled={index > step}
              onClick={() => goTo(index)}
              aria-current={index === step ? "step" : undefined}
              className="block w-full text-start disabled:cursor-default"
            >
              <span className={cn("block h-1.5 rounded-full", index <= step ? "bg-[#C2570B]" : "bg-paper-line")} />
              <span
                className={cn(
                  "mt-1 block truncate text-[11px] font-bold",
                  index === step ? "text-paper-ink" : "text-paper-muted",
                )}
              >
                {L(key)}
              </span>
            </button>
          </li>
        ))}
      </ol>

      <div className="space-y-4 px-5 py-5">
        {step === 0 && data.m ? <p className="rounded-xl bg-paper-soft px-4 py-3 text-sm whitespace-pre-line">{data.m}</p> : null}

        {step === 0 ? (
          <StepBlock title={L("servicesTitle")} hint={data.sv.length ? L("servicesHint") : undefined}>
            <div className="grid gap-2">
              {data.sv.map((svc) => {
                const on = form.services.includes(svc.i);
                return (
                  <button
                    key={svc.i}
                    type="button"
                    aria-pressed={on}
                    onClick={() => set("services", on ? form.services.filter((id) => id !== svc.i) : [...form.services, svc.i])}
                    className={cn(
                      "flex min-h-14 w-full items-center gap-3 rounded-xl border-2 px-4 py-3 text-start transition-colors",
                      on ? "border-[#1B365D] bg-[#1B365D]/5" : "border-paper-line",
                    )}
                  >
                    <CheckBox on={on} />
                    <span className="min-w-0 flex-1 text-sm font-semibold">{serviceName(svc, lang)}</span>
                    {svc.p !== undefined ? (
                      <span className="shrink-0 text-xs font-bold text-paper-muted" dir="ltr">
                        {L("from", { price: money(svc.p) })}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </StepBlock>
        ) : null}

        {step === 1 ? (
          <StepBlock title={L("whenTitle")} hint={days.length ? L("whenHint") : L("noWindows")}>
            <div className="space-y-4">
              {days.map(([date, starts]) => (
                <div key={date}>
                  <p className="mb-2 text-sm font-bold">{dayLabel(date)}</p>
                  <div className="grid grid-cols-2 gap-2">
                    {starts.map((start) => {
                      const on = when !== null && when !== "any" && when.d === date && when.t === start;
                      return (
                        <button
                          key={start}
                          type="button"
                          aria-pressed={on}
                          onClick={() => set("when", { d: date, t: start })}
                          className={cn(
                            "min-h-12 rounded-xl border-2 px-2 text-sm font-bold transition-colors",
                            on ? "border-[#1B365D] bg-[#1B365D] text-white" : "border-paper-line",
                          )}
                        >
                          <span dir="ltr">{windowLabel(start, data.wl, locale)}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
              <button
                type="button"
                aria-pressed={when === "any"}
                onClick={() => set("when", "any")}
                className={cn(
                  "flex min-h-14 w-full items-center gap-3 rounded-xl border-2 px-4 py-3 text-start",
                  when === "any" ? "border-[#1B365D] bg-[#1B365D]/5" : "border-dashed border-paper-line",
                )}
              >
                <PhoneCall className="size-5 shrink-0 text-[#C2570B]" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold">{L("anyTime")}</span>
                  <span className="block text-xs text-paper-muted">{L("anyTimeHint")}</span>
                </span>
                <CheckBox on={when === "any"} round />
              </button>
              {days.length ? (
                <p className="text-xs text-paper-muted">
                  {L("validUntil", { date: formatISODate(addDaysISO(data.x, -1), locale) })}
                </p>
              ) : null}
            </div>
          </StepBlock>
        ) : null}

        {step === 2 ? (
          <StepBlock title={L("detailsTitle")}>
            <div className="space-y-3">
              <PaperField label={L("name")}>
                <input
                  className={paperControl}
                  value={form.name}
                  maxLength={80}
                  autoComplete="name"
                  onChange={(event) => set("name", event.target.value)}
                />
              </PaperField>
              <PaperField label={L("phone")}>
                <input
                  className={cn(paperControl, "font-mono")}
                  dir="ltr"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  maxLength={30}
                  value={form.phone}
                  onChange={(event) => set("phone", event.target.value)}
                />
              </PaperField>
              <PaperField label={L("address")}>
                <input
                  className={paperControl}
                  dir="auto"
                  autoComplete="street-address"
                  maxLength={200}
                  placeholder={L("addressPlaceholder")}
                  value={form.address}
                  onChange={(event) => set("address", event.target.value)}
                />
              </PaperField>
              <PaperField label={L("unit")}>
                <input
                  className={paperControl}
                  dir="auto"
                  maxLength={60}
                  placeholder={L("unitPlaceholder")}
                  value={form.unit}
                  onChange={(event) => set("unit", event.target.value)}
                />
              </PaperField>
              <div>
                <p className="mb-1.5 text-sm font-medium text-paper-muted">{L("dryer")}</p>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ["gas", L("gas")],
                      ["electric", L("electric")],
                      ["", L("notSure")],
                    ] as [DryerType, string][]
                  ).map(([id, label]) => (
                    <button
                      key={id || "unsure"}
                      type="button"
                      aria-pressed={form.dryer === id}
                      onClick={() => set("dryer", id)}
                      className={cn(
                        "min-h-11 rounded-lg border-2 px-2 text-sm font-bold",
                        form.dryer === id ? "border-[#1B365D] bg-[#1B365D] text-white" : "border-paper-line",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <PaperField label={L("notes")}>
                <textarea
                  className={cn(paperControl, "h-24 py-2")}
                  dir="auto"
                  maxLength={600}
                  placeholder={L("notesPlaceholder")}
                  value={form.notes}
                  onChange={(event) => set("notes", event.target.value)}
                />
              </PaperField>
              <PaperField label={L("heard")}>
                <select
                  className={paperControl}
                  value={form.heard}
                  onChange={(event) => set("heard", event.target.value as LeadSource | "")}
                >
                  <option value="">{L("heardPick")}</option>
                  {HEARD_OPTIONS.map((source) => (
                    <option key={source} value={source}>
                      {heardLabel(lang, source)}
                    </option>
                  ))}
                </select>
              </PaperField>
            </div>
          </StepBlock>
        ) : null}

        {step === 3 ? (
          <StepBlock title={L("reviewTitle")} hint={L("reviewHint")}>
            <dl className="divide-y divide-paper-line rounded-xl border border-paper-line text-sm">
              <ReviewRow label={L("services")} onEdit={() => goTo(0)} editLabel={L("edit")}>
                {pickedServices.length ? pickedServices.map((svc) => serviceName(svc, lang)).join(", ") : "—"}
              </ReviewRow>
              <ReviewRow label={L("when")} onEdit={() => goTo(1)} editLabel={L("edit")}>
                {request.w ? (
                  <>
                    {longDay(request.w.d)}
                    <br />
                    <span dir="ltr">{windowLabel(request.w.t, request.w.l, locale)}</span>
                  </>
                ) : (
                  L("anyTime")
                )}
              </ReviewRow>
              <ReviewRow label={L("detailsTitle")} onEdit={() => goTo(2)} editLabel={L("edit")}>
                {form.name}
                <br />
                <span dir="ltr">{form.phone}</span>
                <br />
                {[form.address, form.unit].filter((s) => s.trim()).join(", ")}
                {form.dryer ? (
                  <>
                    <br />
                    {L("dryer")}: {form.dryer === "gas" ? L("gas") : L("electric")}
                  </>
                ) : null}
                {form.notes.trim() ? (
                  <>
                    <br />
                    <span className="text-paper-muted">{form.notes}</span>
                  </>
                ) : null}
              </ReviewRow>
            </dl>

            <div className="mt-4 grid gap-2">
              <SendButton
                href={whatsappUrl(data.b.p, message)}
                disabled={preview || !data.b.p}
                onSent={() => setSent(true)}
                className="bg-[#1F8F4E] text-white"
                icon={<MessageCircle className="size-5" />}
              >
                {L("sendWhatsapp")}
              </SendButton>
              <SendButton
                href={smsUrl(data.b.p, message)}
                disabled={preview || !data.b.p}
                onSent={() => setSent(true)}
                className="bg-[#1B365D] text-white"
                icon={<MessageSquareText className="size-5" />}
                external={false}
              >
                {L("sendSms")}
              </SendButton>
            </div>
            {preview ? <p className="mt-2 text-center text-xs text-paper-muted">{L("preview")}</p> : null}
            {sent ? (
              <div className="mt-4 rounded-xl bg-paper-ok px-4 py-3 text-paper-ok-ink">
                <p className="flex items-center gap-2 font-bold">
                  <Check className="size-4" />
                  {L("sentTitle")}
                </p>
                <p className="mt-1 text-sm">{L("sentBody")}</p>
                <button
                  type="button"
                  className="mt-2 text-sm font-bold underline"
                  onClick={() => {
                    setForm(EMPTY_FORM);
                    setSent(false);
                    goTo(0);
                  }}
                >
                  {L("startOver")}
                </button>
              </div>
            ) : null}
          </StepBlock>
        ) : null}

        {error ? (
          <p role="alert" className="rounded-lg bg-paper-danger px-3 py-2 text-sm font-semibold text-paper-danger-ink">
            {error}
          </p>
        ) : null}
      </div>

      <div className="sticky bottom-0 flex gap-2 border-t border-paper-line bg-paper px-5 py-3">
        {step > 0 ? (
          <button
            type="button"
            onClick={back}
            className="flex min-h-12 items-center justify-center gap-1 rounded-xl border border-paper-line px-4 text-sm font-bold"
          >
            <ChevronLeft className="size-4 rtl:rotate-180" />
            {L("back")}
          </button>
        ) : null}
        {step < 3 ? (
          <button
            type="button"
            onClick={next}
            disabled={!canNext()}
            className="flex min-h-12 flex-1 items-center justify-center gap-1 rounded-xl bg-[#C2570B] px-4 text-base font-bold text-white disabled:opacity-40"
          >
            {L("next")}
            <ChevronRight className="size-4 rtl:rotate-180" />
          </button>
        ) : null}
      </div>

      <footer className="border-t border-paper-line px-5 py-3 text-xs text-paper-muted">
        <p dir="ltr" className={lang === "he" ? "text-end" : ""}>
          {[data.b.n, data.b.p, data.b.s?.replace(/^https?:\/\//, "").replace(/\/$/, "")].filter(Boolean).join(" · ")}
        </p>
      </footer>
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Pieces                                                              */
/* ------------------------------------------------------------------ */

const paperControl =
  "h-12 w-full rounded-lg border border-paper-line bg-paper px-3 text-base text-paper-ink placeholder:text-paper-muted/70 focus:border-[#1B365D] focus:outline-none";

function BrandHeader({ data, lang, onLang }: { data: BookingPayload; lang: ReportLang; onLang?: (lang: ReportLang) => void }) {
  const phone = data.b.p.replace(/[^\d+]/g, "");
  return (
    <>
      {/dryer\s*vent/i.test(data.b.n) ? (
        <div className="flex justify-center bg-paper px-5 pt-5 pb-4">
          <img src={BRAND.logo} alt={data.b.n} className="h-20 w-auto object-contain" />
        </div>
      ) : null}
      <header className="border-t-4 border-[#C2570B] bg-[#1B365D] px-5 py-5 text-white">
        <div className="flex items-start justify-between gap-3">
          <p className="pt-1 text-xs font-bold tracking-widest text-[#F0A25E] uppercase">{bt(lang, "pageTitle")}</p>
          {onLang ? (
            <div role="group" aria-label={bt(lang, "language")} className="flex shrink-0 rounded-lg bg-white/10 p-0.5" dir="ltr">
              {(["en", "es", "he"] as const).map((id) => (
                <button
                  key={id}
                  type="button"
                  lang={id}
                  aria-pressed={lang === id}
                  onClick={() => onLang(id)}
                  className={cn(
                    "min-h-9 min-w-10 rounded-md px-2 text-xs font-bold",
                    lang === id ? "bg-white text-[#1B365D]" : "text-white/80",
                  )}
                >
                  {id === "he" ? "עב" : id.toUpperCase()}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight">{data.b.n}</h1>
        <p className="mt-1 text-sm opacity-85">{bt(lang, "intro")}</p>
        {phone ? (
          <a href={`tel:${phone}`} className="mt-3 inline-flex items-center gap-1.5 text-sm font-bold text-[#F0A25E]">
            <Phone className="size-4" />
            <span dir="ltr">{data.b.p}</span>
          </a>
        ) : null}
      </header>
    </>
  );
}

function ContactButtons({ data, lang }: { data: BookingPayload; lang: ReportLang }) {
  const phone = data.b.p.replace(/[^\d+]/g, "");
  if (!phone) return null;
  return (
    <div className="grid grid-cols-2 gap-2">
      <a
        href={`tel:${phone}`}
        className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#C2570B] text-sm font-bold text-white"
      >
        <Phone className="size-4" />
        {bt(lang, "call")}
      </a>
      <a
        href={whatsappUrl(data.b.p, "")}
        target="_blank"
        rel="noopener noreferrer"
        className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-paper-line text-sm font-bold"
      >
        <MessageCircle className="size-4" />
        WhatsApp
      </a>
    </div>
  );
}

function StepBlock({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="text-lg font-extrabold">{title}</h2>
      {hint ? <p className="mt-0.5 mb-3 text-sm text-paper-muted">{hint}</p> : <div className="mb-3" />}
      {children}
    </section>
  );
}

function PaperField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-paper-muted">{label}</span>
      {children}
    </label>
  );
}

function CheckBox({ on, round }: { on: boolean; round?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-6 shrink-0 place-items-center border-2",
        round ? "rounded-full" : "rounded-md",
        on ? "border-[#1B365D] bg-[#1B365D] text-white" : "border-paper-line",
      )}
    >
      {on ? <Check className="size-4" /> : null}
    </span>
  );
}

function ReviewRow({
  label,
  children,
  onEdit,
  editLabel,
}: {
  label: string;
  children: ReactNode;
  onEdit: () => void;
  editLabel: string;
}) {
  return (
    <div className="flex items-start gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <dt className="text-xs font-bold tracking-wide text-paper-muted uppercase">{label}</dt>
        <dd className="mt-0.5 break-words">{children}</dd>
      </div>
      <button type="button" onClick={onEdit} className="shrink-0 text-sm font-bold text-[#C2570B]">
        {editLabel}
      </button>
    </div>
  );
}

function SendButton({
  href,
  disabled,
  onSent,
  className,
  icon,
  children,
  external = true,
}: {
  href: string;
  disabled?: boolean;
  onSent: () => void;
  className: string;
  icon: ReactNode;
  children: ReactNode;
  external?: boolean;
}) {
  const cls = cn("flex min-h-13 items-center justify-center gap-2 rounded-xl px-4 text-base font-bold", className);
  if (disabled) {
    return (
      <span className={cn(cls, "cursor-not-allowed opacity-50")} aria-disabled="true">
        {icon}
        {children}
      </span>
    );
  }
  return (
    <a href={href} onClick={onSent} className={cls} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
      {icon}
      {children}
    </a>
  );
}
