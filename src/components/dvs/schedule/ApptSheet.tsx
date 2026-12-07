import { CalendarClock, CalendarPlus, ChevronLeft, ChevronRight, ClipboardCopy, Clock3, Download, MapPin, Navigation, Pencil, Phone, Play, Repeat, Send, Timer, UserX } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { todayISO } from "@/lib/dvs/calc";
import { copyText } from "@/lib/dvs/share";
import { cn } from "@/lib/cn";
import { googleCalendarUrl } from "@/lib/dvs/ics";
import {
  addDaysISO,
  APPT_STATUSES,
  apptsOn,
  attendanceFor,
  CANCEL_REASONS,
  ETA_PRESETS,
  endTime,
  findConflicts,
  holdsSlot,
  mapsSearchUrl,
  NOSHOW_REASONS,
  nextFreeSlot,
  prettyPhone,
  slotOptions,
  telUrl,
  wazeUrl,
} from "@/lib/dvs/scheduling";
import { buzz, useDvs } from "@/lib/dvs/store";
import { useTx } from "@/lib/dvs/tx";
import type { Appointment, ApptStatus } from "@/lib/dvs/types";
import { Badge, Btn, Field, Segment, Sheet, WhatsAppIcon, controlClass } from "../ui";
import {
  apptMessage,
  calendarText,
  dayLabel,
  exportIcs,
  openMessage,
  STATUS_TONE,
  statusLabel,
  terminationName,
  timeLabel,
  type Channel,
  type TemplateId,
} from "./common";
import { offerWaitlist } from "./Planner";
import { useScheduleUi } from "./state";

const linkCls =
  "inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-line bg-surface-2 px-3 text-sm font-bold text-fg";

export function ApptSheet() {
  const openId = useScheduleUi((s) => s.openId);
  const appt = useDvs((s) => s.appointments.find((item) => item.id === openId));
  if (!openId || !appt) return null;
  return <ApptActions key={appt.id} appt={appt} />;
}

/** Plain-text summary of one visit, for pasting to a helper or into notes. */
function apptText(appt: Appointment, lang: "en" | "he") {
  return [
    `${dayLabel(lang, appt.date)} · ${timeLabel(lang, appt.time)}–${timeLabel(lang, endTime(appt))}`,
    appt.clientName.trim(),
    appt.clientPhone.trim(),
    appt.clientAddress.trim(),
    appt.note.trim(),
  ]
    .filter(Boolean)
    .join("\n");
}

/** Reschedule, undoably, with the toast offering to tell the client. */
export function moveAppointment(appt: Appointment, date: string, time: string, lang: "en" | "he") {
  const state = useDvs.getState();
  const moved = { ...appt, date, time, remindedAt: null };
  state.upsert("appointments", moved);
  buzz();
  const when = `${dayLabel(lang, date, "short")}, ${timeLabel(lang, time)}`;
  const clash = findConflicts(state.appointments, moved).length > 0;
  toast.success(lang === "he" ? `הועבר ל־${when}` : `Moved to ${when}`, {
    description: clash ? (lang === "he" ? "שים לב: חופף לתור אחר" : "Heads up: it overlaps another visit") : undefined,
    action: {
      label: lang === "he" ? "בטל" : "Undo",
      onClick: () => useDvs.getState().upsert("appointments", appt),
    },
  });
}

function ApptActions({ appt }: { appt: Appointment }) {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const settings = useDvs((s) => s.settings);
  const templates = useDvs((s) => s.templates);
  const upsert = useDvs((s) => s.upsert);
  const setConfirm = useDvs((s) => s.setConfirm);
  const close = () => useScheduleUi.getState().openAppt(null);
  const edit = useScheduleUi((s) => s.edit);

  const [channel, setChannel] = useState<Channel>("whatsapp");
  const [eta, setEta] = useState<number>(20);

  const appointments = useDvs((s) => s.appointments);
  const openAppt = useScheduleUi((s) => s.openAppt);
  const [moveOpen, setMoveOpen] = useState(false);
  const [moveDate, setMoveDate] = useState(appt.date);
  const [moveTime, setMoveTime] = useState(appt.time);
  const sameDay = useMemo(() => apptsOn(appointments, appt.date).filter(holdsSlot), [appointments, appt.date]);
  const here = sameDay.findIndex((a) => a.id === appt.id);
  const prevAppt = here > 0 ? sameDay[here - 1] : null;
  const nextAppt = here >= 0 && here < sameDay.length - 1 ? sameDay[here + 1] : null;
  const attendance = useMemo(() => attendanceFor(appointments, appt), [appointments, appt]);
  const series = appt.seriesId ? appointments.filter((a) => a.seriesId === appt.seriesId).sort((a, b) => a.date.localeCompare(b.date)) : [];
  const seriesLeft = series.filter((a) => a.date > appt.date && holdsSlot(a) && a.status !== "done");

  function quickMove(days: number) {
    const date = addDaysISO(appt.date < todayISO() ? todayISO() : appt.date, days);
    const free = nextFreeSlot(appointments, date, appt.durationMin, slotOptions(settings, date, appt.id));
    // Keep the same time if it's open that day; otherwise the first free slot.
    const sameTimeFree = !findConflicts(appointments, { ...appt, date }).length;
    moveAppointment(appt, date, sameTimeFree ? appt.time : (free ?? appt.time), lang);
  }

  function cancelRest() {
    for (const a of seriesLeft) upsert("appointments", { ...a, status: "cancelled", cancelReason: L("Series ended", "הסדרה הופסקה") });
    toast(L("{n} later visits cancelled", "{n} ביקורים הבאים בוטלו", { n: seriesLeft.length }));
  }

  const tel = telUrl(appt.clientPhone);
  const hasPhone = Boolean(tel);
  const address = appt.clientAddress.trim();

  function setStatus(status: ApptStatus) {
    if (status === appt.status) return;
    if (status === "cancelled" || status === "noshow") {
      useScheduleUi.getState().askReason({ id: appt.id, status });
      return;
    }
    upsert("appointments", { ...appt, status, cancelReason: undefined });
    buzz();
  }

  function send(id: TemplateId) {
    openMessage(channel, appt.clientPhone, apptMessage(appt, id, settings, templates, eta));
    // Telling the client you're on the way is the moment the visit is en route.
    if (id === "tpl-onway" && (appt.status === "booked" || appt.status === "confirmed")) setStatus("enroute");
    if (id === "tpl-remind") upsert("appointments", { ...appt, remindedAt: new Date().toISOString() });
  }

  function startVisit() {
    close();
    setConfirm({ kind: "fromAppt", id: appt.id });
  }

  return (
    <Sheet open onClose={close} title={appt.clientName || L("Appointment", "תור")} wide>
      <div className="space-y-5">
        {/* Summary */}
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span dir="ltr" className="font-mono text-lg font-bold">
              {timeLabel(lang, appt.time)} – {timeLabel(lang, endTime(appt))}
            </span>
            <Badge tone={STATUS_TONE[appt.status]}>{statusLabel(lang, appt.status)}</Badge>
            {appt.jobId && <Badge tone="accent">{appt.jobId}</Badge>}
            {appt.remindedAt ? <Badge tone="navy">{L("Reminded", "נשלחה תזכורת")}</Badge> : null}
            {series.length > 1 ? (
              <Badge tone="navy">
                <Repeat className="size-3" />
                {L("{i} of {n}", "{i} מתוך {n}", { i: series.findIndex((a) => a.id === appt.id) + 1, n: series.length })}
              </Badge>
            ) : null}
            {attendance.noShows > 0 ? (
              <Badge tone="danger">
                <UserX className="size-3" />
                {L("{n} no-shows before", "{n} לא הגיעו בעבר", { n: attendance.noShows })}
              </Badge>
            ) : null}
          </div>
          {appt.cancelReason && !holdsSlot(appt) ? (
            <p className="text-sm text-danger">
              {statusLabel(lang, appt.status)}: {appt.cancelReason}
            </p>
          ) : null}
          <p className="text-sm text-muted">{dayLabel(lang, appt.date)}</p>
          {address && <p className="text-sm">{address}</p>}
          {appt.clientPhone && (
            <p dir="ltr" className="text-start font-mono text-sm text-muted">
              {prettyPhone(appt.clientPhone)}
            </p>
          )}
          <p className="text-xs text-faint">{terminationName(lang, appt.termination)}</p>
          {appt.note && <p className="rounded-lg bg-surface-2 px-3 py-2 text-sm">{appt.note}</p>}
        </div>

        {/* Status in one tap */}
        <div>
          <p className="mb-1.5 text-xs font-bold tracking-widest text-faint uppercase">{L("Status", "סטטוס")}</p>
          <div className="grid grid-cols-3 gap-1">
            {APPT_STATUSES.map((status) => (
              <button
                key={status}
                type="button"
                aria-pressed={appt.status === status}
                onClick={() => setStatus(status)}
                className={cn(
                  "min-h-11 rounded-lg border px-2 text-xs font-semibold",
                  appt.status === status ? "border-accent bg-accent text-ink" : "border-line bg-surface-2 text-muted",
                )}
              >
                {statusLabel(lang, status)}
              </button>
            ))}
          </div>
        </div>

        {/* Reschedule */}
        {appt.status !== "done" ? (
          <div className="rounded-lg border border-line p-2">
            <p className="mb-1.5 flex items-center gap-1.5 text-xs font-bold tracking-widest text-faint uppercase">
              <CalendarClock className="size-3.5" />
              {L("Move", "הזזה")}
            </p>
            <div className="grid grid-cols-3 gap-1">
              <Btn size="sm" className="h-11" onClick={() => quickMove(1)}>
                {L("+1 day", "+יום")}
              </Btn>
              <Btn size="sm" className="h-11" onClick={() => quickMove(7)}>
                {L("+1 week", "+שבוע")}
              </Btn>
              <Btn size="sm" className="h-11" tone={moveOpen ? "outline" : "plain"} onClick={() => setMoveOpen((v) => !v)}>
                {L("Pick…", "בחר…")}
              </Btn>
            </div>
            {moveOpen ? (
              <div className="mt-2 grid grid-cols-[1fr_1fr_auto] items-end gap-2">
                <Field label={L("Date", "תאריך")}>
                  <input dir="ltr" type="date" className={controlClass} value={moveDate} onChange={(e) => setMoveDate(e.target.value)} />
                </Field>
                <Field label={L("Start", "שעה")}>
                  <input dir="ltr" type="time" step={300} className={controlClass} value={moveTime} onChange={(e) => setMoveTime(e.target.value)} />
                </Field>
                <Btn
                  tone="accent"
                  disabled={!moveDate || !moveTime || (moveDate === appt.date && moveTime === appt.time)}
                  onClick={() => {
                    moveAppointment(appt, moveDate, moveTime, lang);
                    setMoveOpen(false);
                  }}
                >
                  {L("Move", "הזז")}
                </Btn>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Primary actions */}
        <div className="grid grid-cols-2 gap-2">
          <Btn tone="accent" size="lg" onClick={startVisit} disabled={appt.status === "cancelled"}>
            <Play className="size-4" />
            {appt.jobId ? L("Open visit again", "פתח ביקור שוב") : L("Start visit", "התחל ביקור")}
          </Btn>
          {tel ? (
            <a href={tel} className={cn(linkCls, "h-12")}>
              <Phone className="size-4" />
              {L("Call", "התקשר")}
            </a>
          ) : (
            <Btn size="lg" disabled>
              <Phone className="size-4" />
              {L("No phone", "אין טלפון")}
            </Btn>
          )}
        </div>

        {/* Messages */}
        {hasPhone && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold tracking-widest text-faint uppercase">{L("Message", "הודעה")}</p>
              <Segment
                value={channel}
                onChange={setChannel}
                options={[
                  { id: "whatsapp", label: "WhatsApp" },
                  { id: "sms", label: "SMS" },
                ]}
              />
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <Btn onClick={() => send("tpl-confirm")}>
                {channel === "whatsapp" ? <WhatsAppIcon className="size-4" /> : <Send className="size-4" />}
                {L("Booking confirmation", "אישור תור")}
              </Btn>
              <Btn onClick={() => send("tpl-remind")}>
                {channel === "whatsapp" ? <WhatsAppIcon className="size-4" /> : <Send className="size-4" />}
                {L("Day-before reminder", "תזכורת ליום לפני")}
              </Btn>
            </div>
            <div className="rounded-lg border border-line p-2">
              <p className="mb-1.5 text-xs text-muted">{L("On my way — arriving in", "בדרך — מגיע בעוד")}</p>
              <div dir="ltr" className="grid grid-cols-5 gap-1">
                {ETA_PRESETS.map((minutes) => (
                  <button
                    key={minutes}
                    type="button"
                    aria-pressed={eta === minutes}
                    onClick={() => setEta(minutes)}
                    className={cn(
                      "min-h-11 rounded-lg border font-mono text-sm font-semibold",
                      eta === minutes ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface-2 text-muted",
                    )}
                  >
                    {minutes}m
                  </button>
                ))}
              </div>
              <Btn tone="outline" className="mt-2 w-full" onClick={() => send("tpl-onway")}>
                <Navigation className="size-4" />
                {L("Send “on my way” · {n} min", "שלח ״בדרך״ · {n} דק׳", { n: eta })}
              </Btn>
              <Btn
                tone="ghost"
                className="mt-1 w-full"
                onClick={() =>
                  openMessage(
                    channel,
                    appt.clientPhone,
                    `Hi${appt.clientName.trim() ? ` ${appt.clientName.trim().split(/\s+/)[0]}` : ""}, this is ${settings.techName || settings.businessName || "your technician"}. I'm running about ${eta} minutes behind today, sorry for the wait. See you soon!`,
                  )
                }
              >
                <Timer className="size-4" />
                {L("Running late · {n} min", "מאחר · {n} דק׳", { n: eta })}
              </Btn>
            </div>
          </div>
        )}

        {/* Navigation */}
        {address && (
          <div className="grid grid-cols-2 gap-2">
            <a className={linkCls} href={mapsSearchUrl(address)} target="_blank" rel="noopener noreferrer">
              <MapPin className="size-4" />
              Google Maps
            </a>
            <a className={linkCls} href={wazeUrl(address)} target="_blank" rel="noopener noreferrer">
              <Navigation className="size-4" />
              Waze
            </a>
          </div>
        )}

        {/* Calendar + edit */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Btn onClick={() => exportIcs([appt], lang, `${appt.date}-${appt.clientName || "appointment"}`)}>
            <Download className="size-4" />
            .ics
          </Btn>
          <a className={linkCls} href={googleCalendarUrl(appt, calendarText(lang))} target="_blank" rel="noopener noreferrer">
            <CalendarPlus className="size-4" />
            {L("Google Calendar", "יומן גוגל")}
          </a>
          <Btn
            className="col-span-2 sm:col-span-1"
            onClick={() => edit(appt, false)}
          >
            <Pencil className="size-4" />
            {L("Edit", "עריכה")}
          </Btn>
          <Btn
            className="col-span-2 sm:col-span-3"
            tone="ghost"
            onClick={async () => {
              const ok = await copyText(apptText(appt, lang));
              toast[ok ? "success" : "error"](ok ? L("Details copied", "הפרטים הועתקו") : L("Couldn't copy", "ההעתקה נכשלה"));
            }}
          >
            <ClipboardCopy className="size-4" />
            {L("Copy details", "העתק פרטים")}
          </Btn>
        </div>

        {seriesLeft.length > 0 ? (
          <Btn tone="danger" className="w-full" onClick={cancelRest}>
            <Repeat className="size-4" />
            {L("Cancel the {n} later visits in this series", "בטל את {n} הביקורים הבאים בסדרה", { n: seriesLeft.length })}
          </Btn>
        ) : null}

        {/* Walk the day without closing the sheet */}
        {sameDay.length > 1 && here >= 0 ? (
          <div className="flex items-center justify-between gap-2 border-t border-line pt-3">
            <Btn tone="ghost" size="sm" className="h-11" disabled={!prevAppt} onClick={() => prevAppt && openAppt(prevAppt.id)}>
              <ChevronLeft className="size-4 rtl:rotate-180" />
              {prevAppt ? timeLabel(lang, prevAppt.time) : ""}
            </Btn>
            <span className="flex items-center gap-1 text-xs text-muted">
              <Clock3 className="size-3.5" />
              {L("{i} of {n} today", "{i} מתוך {n} ביום", { i: here + 1, n: sameDay.length })}
            </span>
            <Btn tone="ghost" size="sm" className="h-11" disabled={!nextAppt} onClick={() => nextAppt && openAppt(nextAppt.id)}>
              {nextAppt ? timeLabel(lang, nextAppt.time) : ""}
              <ChevronRight className="size-4 rtl:rotate-180" />
            </Btn>
          </div>
        ) : null}
      </div>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ */
/* Why was it cancelled / missed?                                       */
/* ------------------------------------------------------------------ */

export function ReasonSheet() {
  const reasonFor = useScheduleUi((s) => s.reasonFor);
  const appt = useDvs((s) => s.appointments.find((a) => a.id === reasonFor?.id));
  if (!reasonFor || !appt) return null;
  return <ReasonBody key={appt.id + reasonFor.status} appt={appt} status={reasonFor.status} />;
}

function ReasonBody({ appt, status }: { appt: Appointment; status: "cancelled" | "noshow" }) {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const upsert = useDvs((s) => s.upsert);
  const close = () => useScheduleUi.getState().askReason(null);
  const [reason, setReason] = useState(appt.cancelReason ?? "");
  const picks = status === "cancelled" ? CANCEL_REASONS : NOSHOW_REASONS;

  function confirm() {
    upsert("appointments", { ...appt, status, cancelReason: reason.trim() || undefined });
    buzz();
    close();
    toast(status === "cancelled" ? L("Cancelled", "בוטל") : L("Marked as no-show", "סומן כלא הגיע"), {
      action: { label: L("Undo", "בטל"), onClick: () => useDvs.getState().upsert("appointments", appt) },
    });
    if (status === "cancelled") offerWaitlist(appt, lang);
  }

  return (
    <Sheet
      open
      onClose={close}
      title={status === "cancelled" ? L("Cancel this visit?", "לבטל את הביקור?") : L("Mark as no-show?", "לסמן כלא הגיע?")}
      footer={
        <div className="flex gap-2 pb-3">
          <Btn className="flex-1" onClick={close}>
            {L("Keep it", "השאר")}
          </Btn>
          <Btn className="flex-1" tone="danger" onClick={confirm}>
            {status === "cancelled" ? L("Cancel visit", "בטל ביקור") : L("No-show", "לא הגיע")}
          </Btn>
        </div>
      }
    >
      <p className="text-sm text-muted">
        {appt.clientName || appt.clientPhone} · {dayLabel(lang, appt.date, "short")}, {timeLabel(lang, appt.time)}
      </p>
      <p className="mt-3 mb-1.5 text-sm font-medium text-muted">{L("Reason (optional)", "סיבה (לא חובה)")}</p>
      <div className="flex flex-wrap gap-1.5">
        {picks.map((r) => (
          <button
            key={r.en}
            type="button"
            aria-pressed={reason === r.en}
            onClick={() => setReason(r.en)}
            className={cn(
              "min-h-11 rounded-lg border px-3 text-sm font-semibold",
              reason === r.en ? "border-accent bg-accent text-ink" : "border-line bg-surface-2 text-muted",
            )}
          >
            {lang === "he" ? r.he : r.en}
          </button>
        ))}
      </div>
      <input className={cn(controlClass, "mt-3")} placeholder={L("Or type a reason", "או כתוב סיבה")} value={reason} onChange={(e) => setReason(e.target.value)} />
    </Sheet>
  );
}
