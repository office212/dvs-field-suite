import { BellRing, Check, ChevronRight, CircleDashed, Copy, FileText, HandCoins, MessageSquare, PartyPopper, Printer, Save, Share2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { money, totals } from "@/lib/dvs/calc";
import { download } from "@/lib/dvs/exporters";
import { t } from "@/lib/dvs/i18n";
import { buildFollowUp, buildHcpNote, buildReport } from "@/lib/dvs/report";
import { copyText, shareText, smsUrl, whatsappUrl } from "@/lib/dvs/share";
import { useDvs } from "@/lib/dvs/store";
import { fillTemplate, jobVars } from "@/lib/dvs/templates";
import { useTx } from "@/lib/dvs/tx";
import type { ReportLang } from "@/lib/dvs/types";
import { Certificate } from "../Certificate";
import { openPaymentRequest } from "../payments/state";
import { ReelButton } from "../studio/reel/ReelSheet";
import { ShareCardButton } from "../studio/ShareCard";
import { Section, Segment, WhatsAppIcon } from "../ui";
import { plainText, preSendChecklist, reviewReminderIcs, smsSegments } from "./logic";
import { Confetti, Meter, useLang } from "./shared";

const LANG_LABEL: Record<ReportLang, string> = { en: "English", es: "Español", he: "עברית" };

export function DispatchPanel() {
  const lang = useLang();
  const L = useTx();
  const job = useDvs((state) => state.job);
  const settings = useDvs((state) => state.settings);
  const reportLang = useDvs((state) => state.reportLang);
  const setReportLang = useDvs((state) => state.setReportLang);
  const setDocKind = useDvs((state) => state.setDocKind);
  const setScreen = useDvs((state) => state.setScreen);
  const patch = useDvs((state) => state.patch);
  const saveJob = useDvs((state) => state.saveJob);
  const [preview, setPreview] = useState<"bubble" | "raw">("bubble");
  const [party, setParty] = useState(0);
  const [showDone, setShowDone] = useState(false);
  const items = preSendChecklist(job, settings);
  const required = items.filter((item) => !item.optional);
  const score = Math.round((required.filter((item) => item.ok).length / required.length) * 100);
  const ready = required.every((item) => item.ok);
  const text = buildReport(job, reportLang, settings);
  const hcpNote = buildHcpNote(job, settings);
  const hasPhone = job.clientPhone.trim() !== "";
  const sms = smsSegments(text);

  // The customer's language follows them from visit to visit.
  useEffect(() => {
    if (job.customerLang && job.customerLang !== useDvs.getState().reportLang) setReportLang(job.customerLang);
  }, [job.id, job.customerLang, setReportLang]);

  async function copy(value: string) {
    const ok = await copyText(value);
    toast[ok ? "success" : "error"](t(lang, ok ? "copied" : "copyFail"));
  }

  function save() {
    const first = ready && !job.completedAt;
    if (first) patch({ completedAt: new Date().toISOString() });
    saveJob();
    if (first) {
      setParty((n) => n + 1);
      if (settings.haptics && "vibrate" in navigator) navigator.vibrate?.([30, 40, 60]);
      toast.success(L("Visit complete. Nice work!", "הביקור הושלם. עבודה יפה!"), {
        description: `${job.clientName || job.id} · ${money(totals(job).total)}`,
        icon: <PartyPopper className="size-4 text-accent" />,
      });
    } else toast.success(t(lang, "jobSaved"));
  }

  const btn = "press flex h-12 items-center justify-center gap-2 rounded-xl border border-line bg-surface-2 text-sm font-bold disabled:opacity-40";

  return (
    <div className="space-y-4">
      <Confetti fire={party} />
      <Section title={t(lang, "readiness")}>
        <div className="flex items-end justify-between gap-3">
          <p className={cn("tabular font-mono text-4xl font-bold", ready ? "text-ok" : "text-accent")}>{score}%</p>
          <p className="text-sm text-muted">{ready ? L("Ready to send", "מוכן לשליחה") : t(lang, "openItems")}</p>
        </div>
        <div className="mt-2">
          <Meter pct={score} tone={ready ? "ok" : "accent"} label={t(lang, "readiness")} />
        </div>
        <ul className="mt-3 grid gap-1 sm:grid-cols-2" aria-label={L("Before you send", "לפני השליחה")}>
          {items.filter((item) => showDone || !item.ok).map((item) => (
            <li key={item.id}>
              <button
                type="button"
                disabled={item.ok}
                onClick={() => setScreen(item.step)}
                className={cn(
                  "flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-start text-sm",
                  item.ok ? "text-muted" : "bg-surface-2 font-semibold text-fg hover:bg-surface-3",
                )}
              >
                {item.ok ? (
                  <Check className="size-4 shrink-0 text-ok" />
                ) : (
                  <CircleDashed className={cn("size-4 shrink-0", item.optional ? "text-faint" : "text-warn")} />
                )}
                <span className={cn("flex-1", item.ok && "line-through decoration-faint/50")}>{L(item.label.en, item.label.he)}</span>
                {!item.ok && item.optional ? <span className="text-[10px] font-bold text-faint uppercase">{L("optional", "רשות")}</span> : null}
                {!item.ok ? <ChevronRight className="size-4 shrink-0 text-faint rtl:rotate-180" /> : null}
              </button>
            </li>
          ))}
        </ul>
        {items.some((item) => item.ok) ? (
          <button type="button" aria-expanded={showDone} className="mt-1 min-h-10 px-2 text-xs font-semibold text-muted hover:text-fg" onClick={() => setShowDone((v) => !v)}>
            {showDone ? L("Hide finished items", "הסתר פריטים שהושלמו") : L("Show {n} finished items", "הצג {n} פריטים שהושלמו", { n: items.filter((item) => item.ok).length })}
          </button>
        ) : null}
        <div className="mt-4">
          <p className="mb-1.5 text-sm font-medium text-muted">{t(lang, "reportLang")}</p>
          <Segment
            label={t(lang, "reportLang")}
            value={reportLang}
            onChange={(id) => {
              setReportLang(id);
              patch({ customerLang: id });
            }}
            options={(["en", "es", "he"] as const).map((id) => ({ id, label: LANG_LABEL[id] }))}
          />
          {job.customerLang ? <p className="mt-1 text-xs text-faint">{L("Remembered for this client's next visit.", "יישמר לביקור הבא של הלקוח.")}</p> : null}
        </div>
        <div className="mt-3">
          <Segment
            label={L("Document", "מסמך")}
            value={job.docKind}
            onChange={setDocKind}
            options={[
              { id: "certificate" as const, label: t(lang, "docCertificate") },
              { id: "estimate" as const, label: t(lang, "docEstimate") },
            ]}
          />
        </div>
        {!hasPhone ? <p className="mt-3 text-xs text-faint">{t(lang, "noPhone")}</p> : null}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={!hasPhone}
            className="press col-span-2 flex h-12 items-center justify-center gap-2 rounded-xl bg-accent text-sm font-bold text-ink disabled:opacity-40"
            onClick={() => window.open(whatsappUrl(job.clientPhone, text), "_blank", "noopener,noreferrer")}
          >
            <WhatsAppIcon className="size-5" />
            {t(lang, "whatsapp")} · {LANG_LABEL[reportLang]}
          </button>
          <button type="button" className={btn} onClick={() => void copy(text)}>
            <Copy className="size-4" />
            {t(lang, "copy")}
          </button>
          <button type="button" className={btn} onClick={() => void copy(plainText(text))} title={L("No WhatsApp bold markers, for email and other apps", "בלי סימוני הדגשה של וואטסאפ, למייל ואפליקציות אחרות")}>
            <FileText className="size-4" />
            {L("Plain text (email)", "טקסט פשוט (מייל)")}
          </button>
          <button type="button" disabled={!hasPhone} className={btn} onClick={() => window.open(smsUrl(job.clientPhone, plainText(text)), "_self")}>
            <MessageSquare className="size-4" />
            {t(lang, "sms")}
          </button>
          <button
            type="button"
            className={btn}
            onClick={() => {
              void shareText(settings.businessName || "Dryer Vent Services", text).then((result) => {
                if (result === "copied") toast.message(t(lang, "shareFail"));
                if (result === "failed") toast.error(t(lang, "copyFail"));
              });
            }}
          >
            <Share2 className="size-4" />
            {t(lang, "share")}
          </button>
          <button type="button" className={btn} onClick={() => window.print()}>
            <Printer className="size-4" />
            {t(lang, "print")}
          </button>
          <button type="button" className={btn} onClick={() => void copy(hcpNote)}>
            <Copy className="size-4" />
            {t(lang, "hcpCopy")}
          </button>
        </div>
        {job.payStatus !== "paid" ? (
          <button type="button" className={cn(btn, "mt-2 w-full")} onClick={() => openPaymentRequest({ jobId: job.id })}>
            <HandCoins className="size-4" />
            {L("Request payment", "בקשת תשלום")} · {money(totals(job).balance)}
          </button>
        ) : null}
        <button
          type="button"
          className={cn(
            "press mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-xl text-sm font-bold",
            ready ? "bg-ok text-surface" : "border border-accent text-accent",
          )}
          onClick={save}
        >
          {ready ? <PartyPopper className="size-4" /> : <Save className="size-4" />}
          {ready && !job.completedAt ? L("Save and complete the visit", "שמור וסיים את הביקור") : t(lang, "saveJob")}
        </button>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <ShareCardButton block />
          <ReelButton block />
        </div>
      </Section>

      <Section
        title={t(lang, "preview")}
        action={
          <Segment
            label={L("Preview style", "סגנון תצוגה")}
            value={preview}
            onChange={setPreview}
            options={[
              { id: "bubble" as const, label: L("Phone", "טלפון") },
              { id: "raw" as const, label: L("Text", "טקסט") },
            ]}
          />
        }
      >
        {preview === "bubble" ? (
          <div className="rounded-xl bg-surface-3 p-3">
            <div dir={reportLang === "he" ? "rtl" : "ltr"} className="ms-auto max-h-96 max-w-[34rem] overflow-auto rounded-2xl rounded-ee-sm bg-ok-soft p-3 text-sm leading-relaxed whitespace-pre-wrap text-fg shadow-card">
              <WhatsAppText text={text} />
            </div>
          </div>
        ) : (
          <pre dir={reportLang === "he" ? "rtl" : "ltr"} className="max-h-80 overflow-auto rounded-lg border border-line bg-bg p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap text-fg">
            {text}
          </pre>
        )}
        <p className="mt-2 font-mono text-xs text-faint" dir="ltr">
          {sms.chars} chars · {sms.segments} SMS{sms.unicode ? " (unicode)" : ""}
        </p>
      </Section>

      <FollowUp />
      <TemplateSender />

      <div>
        <h2 className="mb-2 text-xs font-bold tracking-widest text-muted uppercase">{t(lang, "liveDoc")}</h2>
        <Certificate job={job} settings={settings} lang={reportLang} />
      </div>
    </div>
  );
}

/** Renders WhatsApp's *bold* the way the customer will see it. */
function WhatsAppText({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*[^*\n]+\*)/g).map((part, i) =>
        part.startsWith("*") && part.endsWith("*") && part.length > 2 ? <strong key={i}>{part.slice(1, -1)}</strong> : <span key={i}>{part}</span>,
      )}
    </>
  );
}

/** The review ask: send now, or get reminded later (tomorrow is when it lands best). */
function FollowUp() {
  const lang = useLang();
  const L = useTx();
  const job = useDvs((state) => state.job);
  const settings = useDvs((state) => state.settings);
  const reportLang = useDvs((state) => state.reportLang);
  const patch = useDvs((state) => state.patch);
  const followUp = buildFollowUp(job, reportLang, settings);
  const locale = lang === "he" ? "he-IL" : "en-US";
  const when = job.reviewRemindAt ? new Date(job.reviewRemindAt) : null;

  function remind(days: number) {
    const d = new Date();
    d.setDate(d.getDate() + days);
    d.setHours(10, 0, 0, 0);
    patch({ reviewRemindAt: d.toISOString() });
    useDvs.getState().saveJob();
    toast.success(L("Reminder set for {when}", "התזכורת נקבעה ל-{when}", { when: d.toLocaleString(locale, { weekday: "short", hour: "numeric", minute: "2-digit" }) }), {
      action: {
        label: L("Add to calendar", "הוסף ליומן"),
        onClick: () =>
          download(
            `review-${job.id}.ics`,
            reviewReminderIcs(job, d, L("Ask {name} for a review", "לבקש ביקורת מ-{name}", { name: job.clientName || job.id }), followUp),
            "text/calendar",
          ),
      },
    });
  }

  return (
    <Section title={t(lang, "followUpTitle")}>
      <pre dir={reportLang === "he" ? "rtl" : "ltr"} className="max-h-60 overflow-auto rounded-lg border border-line bg-bg p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap text-fg">
        {followUp}
      </pre>
      {!settings.reviewLink.trim() ? (
        <p className="mt-2 text-xs text-warn">{L("No review link yet. Add your Google review link in Setup so this message has one.", "אין עדיין קישור לביקורת. הוסף קישור לביקורות גוגל בהגדרות.")}</p>
      ) : null}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          className="press flex h-12 items-center justify-center gap-2 rounded-xl border border-line bg-surface-2 text-sm font-bold"
          onClick={() => void copyText(followUp).then((ok) => toast[ok ? "success" : "error"](t(lang, ok ? "copied" : "copyFail")))}
        >
          <Copy className="size-4" />
          {t(lang, "copy")}
        </button>
        <button
          type="button"
          disabled={!job.clientPhone.trim()}
          className="press flex h-12 items-center justify-center gap-2 rounded-xl bg-accent text-sm font-bold text-ink disabled:opacity-40"
          onClick={() => {
            window.open(whatsappUrl(job.clientPhone, followUp), "_blank", "noopener,noreferrer");
            patch({ reviewAskedAt: new Date().toISOString(), reviewRemindAt: null });
          }}
        >
          <WhatsAppIcon className="size-5" />
          {t(lang, "whatsapp")}
        </button>
      </div>
      {job.reviewAskedAt ? (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-ok">
          <Check className="size-3.5" />
          {L("Review ask sent", "בקשת ביקורת נשלחה")} · {new Date(job.reviewAskedAt).toLocaleString(locale)}
        </p>
      ) : (
        <div className="mt-3 rounded-lg border border-line bg-bg p-3">
          <p className="flex items-center gap-1.5 text-sm font-semibold">
            <BellRing className="size-4 text-accent" />
            {when ? L("Reminder: {when}", "תזכורת: {when}", { when: when.toLocaleString(locale, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) }) : L("Send it later", "לשלוח מאוחר יותר")}
          </p>
          <p className="mt-0.5 text-xs text-faint">{L("Asks sent the next morning get the most reviews. Due ones show in Saved jobs.", "בקשות שנשלחות למחרת בבוקר מקבלות הכי הרבה ביקורות. תזכורות שהגיע זמנן מופיעות בעבודות השמורות.")}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {[
              { days: 1, label: L("Tomorrow 10am", "מחר ב-10") },
              { days: 3, label: L("In 3 days", "בעוד 3 ימים") },
              { days: 7, label: L("Next week", "בשבוע הבא") },
            ].map((option) => (
              <button key={option.days} type="button" className="press min-h-11 rounded-lg border border-line bg-surface-2 px-3 text-xs font-bold" onClick={() => remind(option.days)}>
                {option.label}
              </button>
            ))}
            {when ? (
              <button type="button" className="min-h-11 px-2 text-xs font-semibold text-danger" onClick={() => patch({ reviewRemindAt: null })}>
                {L("Cancel reminder", "בטל תזכורת")}
              </button>
            ) : null}
          </div>
        </div>
      )}
    </Section>
  );
}

/** Any saved message template, filled with this visit's details, one tap to send. */
function TemplateSender() {
  const L = useTx();
  const job = useDvs((state) => state.job);
  const settings = useDvs((state) => state.settings);
  const templates = useDvs((state) => state.templates);
  const [picked, setPicked] = useState(templates[0]?.id ?? "");
  const [eta, setEta] = useState("20");
  const template = templates.find((item) => item.id === picked) ?? templates[0];
  if (!template) return null;
  const text = fillTemplate(template.body, { ...jobVars(job, settings), eta, time: "" });
  return (
    <Section title={L("Quick messages", "הודעות מהירות")}>
      <div className="scroll-x -mx-1 flex gap-1.5 px-1" role="group" aria-label={L("Quick messages", "הודעות מהירות")}>
        {templates.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={item.id === template.id}
            onClick={() => setPicked(item.id)}
            className={cn("press h-11 shrink-0 rounded-lg border px-3 text-xs font-bold whitespace-nowrap", item.id === template.id ? "border-accent bg-accent text-ink" : "border-line bg-surface-2 text-muted")}
          >
            {item.name}
          </button>
        ))}
      </div>
      {template.body.includes("{eta}") ? (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-muted">{L("ETA (min)", "זמן הגעה (דק׳)")}</span>
          {["10", "15", "20", "30", "45"].map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={eta === value}
              onClick={() => setEta(value)}
              className={cn("h-11 w-11 rounded-md border font-mono text-xs font-bold", eta === value ? "border-accent text-accent" : "border-line text-muted")}
            >
              {value}
            </button>
          ))}
        </div>
      ) : null}
      <p className="mt-3 rounded-lg border border-line bg-bg p-3 text-sm whitespace-pre-wrap" dir="auto">
        {text}
      </p>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <button
          type="button"
          disabled={!job.clientPhone.trim()}
          className="press flex h-11 items-center justify-center gap-1.5 rounded-lg bg-accent text-sm font-bold text-ink disabled:opacity-40"
          onClick={() => window.open(whatsappUrl(job.clientPhone, text), "_blank", "noopener,noreferrer")}
        >
          <WhatsAppIcon className="size-4" /> {L("WhatsApp", "וואטסאפ")}
        </button>
        <button type="button" disabled={!job.clientPhone.trim()} className="press flex h-11 items-center justify-center gap-1.5 rounded-lg border border-line bg-surface-2 text-sm font-bold disabled:opacity-40" onClick={() => window.open(smsUrl(job.clientPhone, text), "_self")}>
          <MessageSquare className="size-4" /> SMS
        </button>
        <button
          type="button"
          className="press flex h-11 items-center justify-center gap-1.5 rounded-lg border border-line bg-surface-2 text-sm font-bold"
          onClick={() => void copyText(text).then((ok) => toast[ok ? "success" : "error"](L(ok ? "Copied" : "Copy failed", ok ? "הועתק" : "ההעתקה נכשלה")))}
        >
          <Copy className="size-4" /> {L("Copy", "העתק")}
        </button>
      </div>
    </Section>
  );
}
