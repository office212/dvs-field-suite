import { Copy, Eye, Link2, MessageCircle, QrCode as QrIcon, Share2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { money } from "@/lib/dvs/calc";
import { bookingLinkFor, buildBookingPayload } from "@/lib/dvs/booking";
import { catalogVisible } from "@/lib/dvs/content";
import { copyText, shareText, whatsappUrl } from "@/lib/dvs/share";
import { useDvs } from "@/lib/dvs/store";
import { useTx } from "@/lib/dvs/tx";
import type { ReportLang } from "@/lib/dvs/types";
import { QrCode } from "../extras";
import { Btn, controlClass, Field, Section, Segment, Sheet, Toggle } from "../ui";
import { BookingCard } from "./BookingView";
import { LANG_NAMES } from "./strings";
import { useBookingUi } from "./state";

type LinkOptions = {
  daysAhead: number;
  windowMinutes: number;
  durationMin: number;
  saturdays: boolean;
  sundays: boolean;
  serviceIds: string[] | null;
  showPrices: boolean;
  note: string;
  lang: ReportLang;
};

/** Remembered for the session, so the second link of the day is one tap. */
let lastOptions: LinkOptions | null = null;

function defaultServiceIds() {
  const catalog = catalogVisible();
  const picked = catalog.filter((item) => item.group === "clean" || item.id === "c8").map((item) => item.id);
  return picked.length ? picked : catalog.slice(0, 4).map((item) => item.id);
}

export function LinkSheet() {
  const L = useTx();
  const open = useBookingUi((s) => s.sheet === "link");
  const nonce = useBookingUi((s) => s.nonce);
  const close = useBookingUi((s) => s.close);
  const settings = useDvs((s) => s.settings);
  const appointments = useDvs((s) => s.appointments);
  const uiLang = settings.uiLang;

  const [opts, setOpts] = useState<LinkOptions>(
    () =>
      lastOptions ?? {
        daysAhead: 7,
        windowMinutes: 120,
        durationMin: 60,
        saturdays: true,
        sundays: false,
        serviceIds: null,
        showPrices: true,
        note: "",
        lang: "en",
      },
  );
  const [link, setLink] = useState("");
  const [showQr, setShowQr] = useState(false);
  const [showPreview, setShowPreview] = useState(true);

  useEffect(() => {
    lastOptions = opts;
  }, [opts]);
  useEffect(() => {
    setShowQr(false);
  }, [nonce]);

  // The price book can change in Settings; re-read it whenever the sheet opens.
  const catalog = useMemo(() => catalogVisible(), [nonce, settings.priceBook, settings.customCatalog, settings.hiddenCatalog]);
  const serviceKey = (opts.serviceIds ?? defaultServiceIds()).filter((id) => catalog.some((item) => item.id === id)).join(",");
  const serviceIds = serviceKey ? serviceKey.split(",") : [];
  const set = <K extends keyof LinkOptions>(key: K, value: LinkOptions[K]) => setOpts((prev) => ({ ...prev, [key]: value }));

  const payload = useMemo(
    () =>
      buildBookingPayload({
        settings,
        appointments,
        lang: opts.lang,
        daysAhead: opts.daysAhead,
        serviceIds: serviceKey ? serviceKey.split(",") : [],
        showPrices: opts.showPrices,
        note: opts.note,
        windowMinutes: opts.windowMinutes,
        durationMin: opts.durationMin,
        saturdays: opts.saturdays,
        sundays: opts.sundays,
      }),
    [settings, appointments, opts, serviceKey, nonce],
  );

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    bookingLinkFor(payload)
      .then((url) => !cancelled && setLink(url))
      .catch(() => !cancelled && setLink(""));
    return () => {
      cancelled = true;
    };
  }, [open, payload]);

  if (!open) return null;

  const windowCount = payload.w.reduce((sum, [, starts]) => sum + starts.length, 0);
  const toggleService = (id: string) =>
    set("serviceIds", serviceIds.includes(id) ? serviceIds.filter((x) => x !== id) : [...serviceIds, id]);
  const shareMessage = (url: string) =>
    opts.lang === "es"
      ? `Reserve su visita con ${payload.b.n} aquí: ${url}`
      : opts.lang === "he"
        ? `לקביעת ביקור עם ${payload.b.n}: ${url}`
        : `Book a visit with ${payload.b.n} here: ${url}`;

  const copy = async () => {
    if (!link) return;
    if (await copyText(link)) toast.success(L("Booking link copied", "קישור ההזמנה הועתק"));
    else toast.error(L("Couldn't copy the link", "לא הצלחתי להעתיק את הקישור"));
  };
  const share = async () => {
    if (!link) return;
    const result = await shareText(payload.b.n, shareMessage(link));
    if (result === "copied") toast.success(L("Copied — paste it anywhere", "הועתק — אפשר להדביק בכל מקום"));
    if (result === "failed") toast.error(L("Couldn't share or copy the link", "לא הצלחתי לשתף או להעתיק את הקישור"));
  };

  return (
    <Sheet
      open
      wide
      onClose={close}
      title={L("Booking link", "קישור להזמנת ביקור")}
      footer={
        <div className="grid grid-cols-3 gap-2 pb-3">
          <Btn onClick={copy} disabled={!link}>
            <Copy className="size-4" />
            {L("Copy", "העתק")}
          </Btn>
          <Btn onClick={() => setShowQr((v) => !v)} disabled={!link} tone={showQr ? "outline" : "plain"}>
            <QrIcon className="size-4" />
            QR
          </Btn>
          <Btn tone="accent" onClick={share} disabled={!link}>
            <Share2 className="size-4" />
            {L("Share", "שתף")}
          </Btn>
        </div>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-muted">
          {L(
            "Customers pick a service and an open window, then send the request to you by WhatsApp or text. Paste their message back here to make the lead.",
            "הלקוח בוחר שירות וחלון פנוי, ושולח לך את הבקשה בוואטסאפ או SMS. מדביקים את ההודעה כאן ונוצר ליד.",
          )}
        </p>

        {!settings.phone.trim() ? (
          <p className="rounded-lg bg-warn-soft px-3 py-2 text-sm font-semibold text-warn">
            {L(
              "Add your business phone in Setup first: customers send their request to that number.",
              "קודם הוסף את טלפון העסק בהגדרות: הלקוחות שולחים את הבקשה למספר הזה.",
            )}
          </p>
        ) : null}

        {showQr && link ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-line bg-white p-4">
            <QrCode text={link} size={220} />
            <p className="text-center text-xs text-neutral-600">
              {L("Point a phone camera here to open the booking page.", "מכוונים מצלמת טלפון כדי לפתוח את דף ההזמנה.")}
            </p>
          </div>
        ) : null}

        <Section title={L("Times offered", "מועדים מוצעים")}>
          <div className="space-y-3">
            <Field label={L("Days ahead", "ימים קדימה")}>
              <Segment
                value={String(opts.daysAhead)}
                options={[3, 5, 7, 14].map((n) => ({ id: String(n), label: String(n) }))}
                onChange={(id) => set("daysAhead", Number(id))}
              />
            </Field>
            <Field label={L("Arrival window", "חלון הגעה")}>
              <Segment
                value={String(opts.windowMinutes)}
                options={[60, 120, 180].map((n) => ({ id: String(n), label: L("{n} h", "{n} ש׳", { n: n / 60 }) }))}
                onChange={(id) => set("windowMinutes", Number(id))}
              />
            </Field>
            <Field label={L("Visit length", "משך ביקור")}>
              <Segment
                value={String(opts.durationMin)}
                options={[45, 60, 90].map((n) => ({ id: String(n), label: L("{n} min", "{n} דק׳", { n }) }))}
                onChange={(id) => set("durationMin", Number(id))}
              />
            </Field>
            <Toggle on={opts.saturdays} onChange={(on) => set("saturdays", on)} label={L("Offer Saturdays", "להציע שבת")} />
            <Toggle on={opts.sundays} onChange={(on) => set("sundays", on)} label={L("Offer Sundays", "להציע יום ראשון")} />
            <p className="text-xs text-muted">
              {windowCount
                ? L(
                    "{n} open windows over {d} days, from your schedule and a {start} day start.",
                    "{n} חלונות פנויים ב-{d} ימים, לפי היומן ותחילת יום ב-{start}.",
                    { n: windowCount, d: payload.w.length, start: settings.dayStart },
                  )
                : L(
                    'No open windows in that range. Customers can still choose "call me".',
                    'אין חלונות פנויים בטווח הזה. הלקוח עדיין יכול לבחור "תתקשרו אליי".',
                  )}
            </p>
          </div>
        </Section>

        <Section
          title={L("Services", "שירותים")}
          action={<Toggle on={opts.showPrices} onChange={(on) => set("showPrices", on)} label={L("Prices", "מחירים")} />}
        >
          <div className="grid gap-1.5">
            {catalog.map((item) => {
              const on = serviceIds.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleService(item.id)}
                  className={cn(
                    "flex min-h-11 items-center gap-3 rounded-lg border px-3 py-2 text-start text-sm",
                    on ? "border-accent bg-accent-soft" : "border-line bg-surface-2 text-muted",
                  )}
                >
                  <span
                    className={cn(
                      "grid size-5 shrink-0 place-items-center rounded border text-[10px] font-black",
                      on ? "border-accent bg-accent text-ink" : "border-line",
                    )}
                  >
                    {on ? "✓" : ""}
                  </span>
                  <span className="min-w-0 flex-1 font-semibold">{item.name[uiLang === "he" ? "he" : "en"] || item.name.en}</span>
                  {opts.showPrices ? (
                    <span className="shrink-0 font-mono text-xs" dir="ltr">
                      {money(item.price)}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </Section>

        <Section title={L("Page", "דף")}>
          <div className="space-y-3">
            <Field label={L("Language customers see first", "השפה שהלקוח רואה קודם")}>
              <Segment
                value={opts.lang}
                options={(["en", "es", "he"] as const).map((id) => ({ id, label: LANG_NAMES[id] }))}
                onChange={(id) => set("lang", id)}
              />
            </Field>
            <Field label={L("Note on top (optional)", "הערה בראש הדף (רשות)")}>
              <textarea
                className={cn(controlClass, "h-20 py-2")}
                dir="auto"
                maxLength={500}
                placeholder={L("e.g. 10% off this week for Staten Island", "למשל: 10% הנחה השבוע בסטטן איילנד")}
                value={opts.note}
                onChange={(event) => set("note", event.target.value)}
              />
            </Field>
          </div>
        </Section>

        <div className="flex items-center gap-2 rounded-lg border border-line bg-surface-2 px-3 py-2">
          <Link2 className="size-4 shrink-0 text-muted" />
          <p className="min-w-0 flex-1 truncate font-mono text-xs text-muted" dir="ltr">
            {link || "…"}
          </p>
          {link ? (
            <a
              href={whatsappUrl("", shareMessage(link))}
              target="_blank"
              rel="noopener noreferrer"
              className="grid size-9 shrink-0 place-items-center rounded-lg text-muted hover:text-fg"
              title={L("Send in WhatsApp", "שלח בוואטסאפ")}
              aria-label={L("Send in WhatsApp", "שלח בוואטסאפ")}
            >
              <MessageCircle className="size-4" />
            </a>
          ) : null}
        </div>

        <div>
          <button
            type="button"
            onClick={() => setShowPreview((v) => !v)}
            className="mb-2 flex items-center gap-2 text-xs font-bold tracking-widest text-muted uppercase"
          >
            <Eye className="size-4" />
            {showPreview ? L("Preview · hide", "תצוגה מקדימה · הסתר") : L("Preview · show", "תצוגה מקדימה · הצג")}
          </button>
          {showPreview ? <BookingCard data={payload} preview /> : null}
        </div>
      </div>
    </Sheet>
  );
}
