import {
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  History,
  MessageCircle,
  MessageSquareText,
  Moon,
  Phone,
  PhoneCall,
  Sun,
  Sunrise,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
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
import { copyText, downloadIcs, googleCalendarUrl, smsUrl, whatsappUrl } from "@/lib/dvs/share";
import { d, type DocKey } from "../docs/strings";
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

/* ------------------------------------------------------------------ */
/* Address hints without a server: known towns and ZIPs we serve, plus */
/* addresses this phone typed before.                                  */
/* ------------------------------------------------------------------ */

const TOWNS: [string, string][] = [
  ["Staten Island, NY", "10301"],
  ["Staten Island, NY", "10302"],
  ["Staten Island, NY", "10303"],
  ["Staten Island, NY", "10304"],
  ["Staten Island, NY", "10305"],
  ["Staten Island, NY", "10306"],
  ["Staten Island, NY", "10307"],
  ["Staten Island, NY", "10308"],
  ["Staten Island, NY", "10309"],
  ["Staten Island, NY", "10310"],
  ["Staten Island, NY", "10312"],
  ["Staten Island, NY", "10314"],
  ["Brooklyn, NY", "11209"],
  ["Brooklyn, NY", "11214"],
  ["Brooklyn, NY", "11223"],
  ["Brooklyn, NY", "11229"],
  ["Brooklyn, NY", "11230"],
  ["Brooklyn, NY", "11235"],
  ["Bronx, NY", "10461"],
  ["Bronx, NY", "10463"],
  ["Queens, NY", "11375"],
  ["Manhattan, NY", "10025"],
  ["Bayonne, NJ", "07002"],
  ["Jersey City, NJ", "07302"],
  ["Hoboken, NJ", "07030"],
  ["Elizabeth, NJ", "07201"],
  ["Linden, NJ", "07036"],
  ["Perth Amboy, NJ", "08861"],
  ["Woodbridge, NJ", "07095"],
  ["Edison, NJ", "08817"],
  ["Union, NJ", "07083"],
  ["Newark, NJ", "07102"],
];

const CONTACT_KEY = "dvs-booking-contact";
const LANG_KEY = "dvs-booking-lang";

function readLang(): ReportLang | null {
  try {
    const value = localStorage.getItem(LANG_KEY);
    return value === "en" || value === "es" || value === "he" ? value : null;
  } catch {
    return null;
  }
}

type SavedContact = { name: string; phone: string; address: string; unit: string };

function readContact(): SavedContact | null {
  try {
    const raw = localStorage.getItem(CONTACT_KEY);
    if (!raw) return null;
    const c = JSON.parse(raw) as Partial<SavedContact>;
    const s = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
    const out = { name: s(c.name, 80), phone: s(c.phone, 30), address: s(c.address, 200), unit: s(c.unit, 60) };
    return out.name || out.phone || out.address ? out : null;
  } catch {
    return null;
  }
}

function saveContact(contact: SavedContact) {
  try {
    localStorage.setItem(CONTACT_KEY, JSON.stringify(contact));
  } catch {
    /* private mode */
  }
}

/** "12 Oak St, stat" → "12 Oak St, Staten Island, NY 10301"…; a bare ZIP finds its town. */
export function addressSuggestions(input: string, remembered: string[] = []) {
  const text = input.trim();
  if (text.length < 2) return remembered.slice(0, 3);
  const comma = text.lastIndexOf(",");
  const street = comma >= 0 ? text.slice(0, comma).trim() : "";
  const query = (comma >= 0 ? text.slice(comma + 1) : text).trim().toLowerCase();
  const out = remembered.filter((a) => a.toLowerCase().startsWith(text.toLowerCase()) && a !== text);
  if (!street && !/^\d{3,5}$/.test(query)) {
    // Still typing the street: offer to finish it with a town once a comma is typed.
    return out.slice(0, 5);
  }
  for (const [town, zip] of TOWNS) {
    if (!query || town.toLowerCase().startsWith(query) || zip.startsWith(query)) {
      const full = `${street ? `${street}, ` : ""}${town} ${zip}`;
      if (!out.includes(full)) out.push(full);
    }
    if (out.length >= 8) break;
  }
  return out;
}

/** US numbers read better as (718) 555-1234; anything else is left as typed. */
export function formatUsPhone(raw: string) {
  const digits = raw.replace(/\D/g, "");
  const local = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  if (local.length !== 10 || /[^\d\s()+.-]/.test(raw)) return raw;
  return `(${local.slice(0, 3)}) ${local.slice(3, 6)}-${local.slice(6)}`;
}

function dayPart(start: number): DocKey {
  return start < 12 * 60 ? "bkMorning" : start < 17 * 60 ? "bkAfternoon" : "bkEvening";
}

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
  // A returning customer gets the language they picked last time on this phone.
  const [lang, setLang] = useState<ReportLang>(initial?.lang ?? (preview ? null : readLang()) ?? data.l);
  const [step, setStep] = useState(initial?.step ?? 0);
  const [form, setForm] = useState<Form>(initial?.form ?? EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [invalid, setInvalid] = useState<("name" | "phone" | "address")[]>([]);
  const [lastContact] = useState(() => (preview ? null : readContact()));
  const [filledFromLast, setFilledFromLast] = useState(false);
  const [copied, setCopied] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const D = (key: DocKey, vars?: Record<string, string | number>) => d(lang, key, vars);

  // The preview follows the tech's language choice.
  useEffect(() => {
    if (preview) setLang(data.l);
  }, [preview, data.l]);

  useEffect(() => {
    onLang?.(lang);
    if (preview) return;
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch {
      /* private mode */
    }
  }, [lang, onLang, preview]);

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
      const missing = [
        ...(!form.name.trim() ? (["name"] as const) : []),
        ...(!phoneDigits || phoneDigits.length < 7 || phoneDigits.length > 15 ? (["phone"] as const) : []),
        ...(!form.address.trim() ? (["address"] as const) : []),
      ];
      setInvalid(missing);
      if (missing.length) {
        setError(
          missing.length > 1
            ? L("required")
            : missing[0] === "name"
              ? D("bkNameMissing")
              : missing[0] === "address"
                ? D("bkAddressMissing")
                : phoneDigits
                  ? L("phoneInvalid")
                  : D("bkPhoneMissing"),
        );
        // Put the cursor in the first field that needs attention.
        if (!preview) document.getElementById(`bk-${missing[0]}`)?.focus();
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
    if (preview) return;
    window.scrollTo({ top: 0, behavior: "smooth" });
    // Screen readers hear the new step's title.
    requestAnimationFrame(() => headingRef.current?.focus({ preventScroll: true }));
  };
  const remembered = useMemo(() => (lastContact?.address ? [lastContact.address] : []), [lastContact]);
  const suggestions = useMemo(() => addressSuggestions(form.address, remembered), [form.address, remembered]);
  const markSent = () => {
    setSent(true);
    if (!preview) saveContact({ name: form.name.trim(), phone: form.phone.trim(), address: form.address.trim(), unit: form.unit.trim() });
  };
  const estimate = data.sv.filter((svc) => form.services.includes(svc.i) && svc.p !== undefined).reduce((sum, svc) => sum + (svc.p ?? 0), 0);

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
              <span className={cn("block h-1.5 rounded-full", index <= step ? "bg-accent" : "bg-paper-line")} />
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
      <p className="px-5 pt-1 text-xs font-semibold text-paper-muted" aria-live="polite">
        {D("bkStepOf", { n: step + 1, total: STEPS.length })}
      </p>

      <div className="space-y-4 px-5 py-5">
        {step === 0 && data.m ? <p className="rounded-xl bg-paper-soft px-4 py-3 text-sm whitespace-pre-line">{data.m}</p> : null}

        {step === 0 ? (
          <StepBlock headingRef={headingRef} title={L("servicesTitle")} hint={data.sv.length ? L("servicesHint") : undefined}>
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
                      on ? "border-navy bg-navy/5" : "border-paper-line",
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
            {form.services.length ? (
              <p className="mt-3 flex flex-wrap items-baseline justify-between gap-2 text-sm" aria-live="polite">
                <span className="font-semibold">{D("bkSelected", { n: form.services.length })}</span>
                {estimate > 0 ? (
                  <span className="font-bold">
                    <bdi>{D("bkFromTotal", { price: money(estimate) })}</bdi>
                  </span>
                ) : null}
              </p>
            ) : null}
          </StepBlock>
        ) : null}

        {step === 1 ? (
          <StepBlock headingRef={headingRef} title={L("whenTitle")} hint={days.length ? L("whenHint") : L("noWindows")}>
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
                          aria-label={`${dayLabel(date)}, ${D(dayPart(start))}, ${windowLabel(start, data.wl, locale)}`}
                          className={cn(
                            "flex min-h-14 flex-col items-center justify-center rounded-xl border-2 px-2 py-1.5 text-sm font-bold transition-colors",
                            on ? "border-navy bg-navy text-white" : "border-paper-line",
                          )}
                        >
                          <span className={cn("flex items-center gap-1 text-[11px] font-semibold", on ? "text-white/80" : "text-paper-muted")}>
                            <DayPartIcon start={start} />
                            {D(dayPart(start))}
                          </span>
                          <span dir="ltr" className="whitespace-nowrap">
                            {compactWindow(start, data.wl, locale)}
                          </span>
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
                  when === "any" ? "border-navy bg-navy/5" : "border-dashed border-paper-line",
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
          <StepBlock headingRef={headingRef} title={L("detailsTitle")}>
            <form
              className="space-y-3"
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                next();
              }}
            >
              {lastContact && !filledFromLast && !form.name && !form.phone && !form.address ? (
                <button
                  type="button"
                  onClick={() => {
                    setForm((prev) => ({ ...prev, ...lastContact }));
                    setFilledFromLast(true);
                    setInvalid([]);
                  }}
                  className="flex min-h-12 w-full items-center gap-2 rounded-xl border-2 border-dashed border-navy/40 px-4 text-start text-sm font-bold text-navy"
                >
                  <History className="size-4 shrink-0" aria-hidden="true" />
                  {D("bkUseLast")}
                </button>
              ) : null}
              {filledFromLast ? <p className="text-xs font-semibold text-paper-ok-ink">{D("bkFilled")}</p> : null}
              <PaperField label={L("name")} required={D("bkRequired")}>
                <input
                  id="bk-name"
                  required
                  aria-invalid={invalid.includes("name") || undefined}
                  className={cn(paperControl, invalid.includes("name") && "border-paper-danger-ink")}
                  value={form.name}
                  maxLength={80}
                  autoComplete="name"
                  onChange={(event) => set("name", event.target.value)}
                />
              </PaperField>
              <PaperField label={L("phone")} required={D("bkRequired")}>
                <input
                  id="bk-phone"
                  required
                  aria-invalid={invalid.includes("phone") || undefined}
                  onBlur={() => set("phone", formatUsPhone(form.phone))}
                  className={cn(paperControl, "font-mono", invalid.includes("phone") && "border-paper-danger-ink")}
                  dir="ltr"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  maxLength={30}
                  value={form.phone}
                  onChange={(event) => set("phone", event.target.value)}
                />
              </PaperField>
              <PaperField label={L("address")} required={D("bkRequired")} hint={D("bkAddressHint")} hintId="bk-address-hint">
                <input
                  id="bk-address"
                  required
                  aria-invalid={invalid.includes("address") || undefined}
                  aria-describedby="bk-address-hint"
                  list="bk-address-list"
                  className={cn(paperControl, invalid.includes("address") && "border-paper-danger-ink")}
                  dir="auto"
                  autoComplete="street-address"
                  maxLength={200}
                  placeholder={L("addressPlaceholder")}
                  value={form.address}
                  onChange={(event) => set("address", event.target.value)}
                />
                <datalist id="bk-address-list">
                  {suggestions.map((option) => (
                    <option key={option} value={option} />
                  ))}
                </datalist>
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
                        form.dryer === id ? "border-navy bg-navy text-white" : "border-paper-line",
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
              <button type="submit" className="sr-only" tabIndex={-1}>
                {L("next")}
              </button>
            </form>
          </StepBlock>
        ) : null}

        {step === 3 ? (
          <StepBlock headingRef={headingRef} title={L("reviewTitle")} hint={L("reviewHint")}>
            <dl className="divide-y divide-paper-line rounded-xl border border-paper-line text-sm">
              <ReviewRow label={L("services")} onEdit={() => goTo(0)} editLabel={L("edit")}>
                {pickedServices.length ? pickedServices.map((svc) => serviceName(svc, lang)).join(", ") : "—"}
              </ReviewRow>
              {estimate > 0 ? (
                <div className="px-4 py-3">
                  <dt className="sr-only">{D("bkFromTotal", { price: "" })}</dt>
                  <dd>
                    <span className="font-bold">
                      <bdi>{D("bkFromTotal", { price: money(estimate) })}</bdi>
                    </span>
                    <span className="block text-xs text-paper-muted">{D("bkPriceNote")}</span>
                  </dd>
                </div>
              ) : null}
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
                onSent={markSent}
                className="bg-[#1F8F4E] text-white"
                icon={<MessageCircle className="size-5" />}
              >
                {L("sendWhatsapp")}
              </SendButton>
              <SendButton
                href={smsUrl(data.b.p, message)}
                disabled={preview || !data.b.p}
                onSent={markSent}
                className="bg-navy text-white"
                icon={<MessageSquareText className="size-5" />}
                external={false}
              >
                {L("sendSms")}
              </SendButton>
            </div>
            {!preview ? (
              <button
                type="button"
                onClick={async () => {
                  if (await copyText(message)) {
                    setCopied(true);
                    markSent();
                  }
                }}
                className="mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-paper-line text-sm font-bold"
              >
                {copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
                {copied ? D("bkCopied") : D("bkCopy")}
              </button>
            ) : null}
            {preview ? <p className="mt-2 text-center text-xs text-paper-muted">{L("preview")}</p> : null}
            {sent ? (
              <div className="mt-4 rounded-xl border-2 border-paper-ok-ink/30 bg-paper-ok px-4 py-4 text-paper-ink" role="status">
                <p className="flex items-center gap-2 text-base font-extrabold text-paper-ok-ink">
                  <Check className="size-5" aria-hidden="true" />
                  {D("bkDoneTitle")}
                </p>
                <p className="mt-1 text-sm">{L("sentBody")}</p>
                <p className="mt-3 text-xs font-bold tracking-widest text-paper-muted uppercase">{D("bkNextTitle")}</p>
                <ol className="mt-1 list-decimal space-y-1 ps-5 text-sm">
                  <li>{D("bkNext1")}</li>
                  <li>{D("bkNext2")}</li>
                  <li>{D("bkNext3")}</li>
                </ol>
                {request.w ? (
                  <div className="mt-3">
                    <p className="mb-1.5 flex items-center gap-1.5 text-xs font-bold">
                      <CalendarPlus className="size-4 text-accent" aria-hidden="true" />
                      {D("bkHold")}
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {(() => {
                        const w = request.w;
                        const hh = String(Math.floor(w.t / 60)).padStart(2, "0");
                        const mm = String(w.t % 60).padStart(2, "0");
                        const event = {
                          title: D("bkHoldTitle", { biz: data.b.n }),
                          details: message,
                          date: w.d,
                          start: `${hh}:${mm}`,
                          minutes: w.l,
                          location: [form.address, form.unit].filter((x) => x.trim()).join(", "),
                        };
                        return (
                          <>
                            <a
                              href={googleCalendarUrl(event)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex min-h-11 items-center justify-center rounded-lg border border-paper-line bg-paper text-sm font-bold"
                            >
                              {D("calGoogle")}
                            </a>
                            <button
                              type="button"
                              onClick={() => downloadIcs(event, `dryer-vent-visit-${w.d}.ics`)}
                              className="flex min-h-11 items-center justify-center rounded-lg border border-paper-line bg-paper text-sm font-bold"
                            >
                              {D("calIcs")}
                            </button>
                          </>
                        );
                      })()}
                    </div>
                  </div>
                ) : null}
                <p className="mt-3 text-xs text-paper-muted">{D("bkNotSent")} ↑</p>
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
  "h-12 w-full rounded-lg border border-paper-line bg-paper px-3 text-base text-paper-ink placeholder:text-paper-muted/70 focus:border-navy focus:outline-none";

function BrandHeader({ data, lang, onLang }: { data: BookingPayload; lang: ReportLang; onLang?: (lang: ReportLang) => void }) {
  const phone = data.b.p.replace(/[^\d+]/g, "");
  return (
    <>
      {/dryer\s*vent/i.test(data.b.n) ? (
        <div className="flex justify-center bg-paper px-5 pt-5 pb-4">
          <img src={BRAND.logo} alt={data.b.n} className="h-20 w-auto object-contain" />
        </div>
      ) : null}
      <header className="border-t-4 border-[#C2570B] bg-navy px-5 py-5 text-white">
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
                    lang === id ? "bg-white text-navy" : "text-white/80",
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

function StepBlock({
  title,
  hint,
  children,
  headingRef,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
  headingRef?: React.Ref<HTMLHeadingElement>;
}) {
  return (
    <section>
      <h2 ref={headingRef} tabIndex={-1} className="text-lg font-extrabold outline-none">
        {title}
      </h2>
      {hint ? <p className="mt-0.5 mb-3 text-sm text-paper-muted">{hint}</p> : <div className="mb-3" />}
      {children}
    </section>
  );
}

function PaperField({
  label,
  children,
  required,
  hint,
  hintId,
}: {
  label: string;
  children: ReactNode;
  /** Word for "required", shown next to the label. */
  required?: string;
  hint?: string;
  hintId?: string;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-paper-muted">
        {label}
        {required ? (
          <span className="ms-1 text-paper-danger-ink" aria-hidden="true" title={required}>
            *
          </span>
        ) : null}
      </span>
      {children}
      {hint ? (
        <span id={hintId} className="mt-1 block text-xs text-paper-muted">
          {hint}
        </span>
      ) : null}
    </label>
  );
}

/** "8 – 10 AM" instead of "8:00 AM – 10:00 AM", so a window fits on one line of a half-width button. */
export function compactWindow(start: number, length: number, locale: string) {
  const at = (minutes: number) => new Date(2000, 0, 1, Math.floor(minutes / 60), minutes % 60);
  const onHour = start % 60 === 0 && (start + length) % 60 === 0;
  try {
    const format = new Intl.DateTimeFormat(locale, { hour: "numeric", ...(onHour ? {} : { minute: "2-digit" }) });
    return format.formatRange(at(start), at(Math.min(24 * 60 - 1, start + length)));
  } catch {
    return windowLabel(start, length, locale);
  }
}

function DayPartIcon({ start }: { start: number }) {
  const Icon = start < 12 * 60 ? Sunrise : start < 17 * 60 ? Sun : Moon;
  return <Icon className="size-3.5" aria-hidden="true" />;
}

function CheckBox({ on, round }: { on: boolean; round?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-6 shrink-0 place-items-center border-2",
        round ? "rounded-full" : "rounded-md",
        on ? "border-navy bg-navy text-white" : "border-paper-line",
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
