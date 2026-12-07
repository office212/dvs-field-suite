import { CalendarPlus, Download, MapPin, Navigation, Pencil, Phone, Play, Send } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { googleCalendarUrl } from "@/lib/dvs/ics";
import { APPT_STATUSES, ETA_PRESETS, endTime, mapsSearchUrl, telUrl, wazeUrl } from "@/lib/dvs/scheduling";
import { buzz, useDvs } from "@/lib/dvs/store";
import { useTx } from "@/lib/dvs/tx";
import type { Appointment, ApptStatus } from "@/lib/dvs/types";
import { Badge, Btn, Segment, Sheet, WhatsAppIcon } from "../ui";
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
import { useScheduleUi } from "./state";

const linkCls =
  "inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-line bg-surface-2 px-3 text-sm font-bold text-fg";

export function ApptSheet() {
  const openId = useScheduleUi((s) => s.openId);
  const appt = useDvs((s) => s.appointments.find((item) => item.id === openId));
  if (!openId || !appt) return null;
  return <ApptActions appt={appt} />;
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

  const tel = telUrl(appt.clientPhone);
  const hasPhone = Boolean(tel);
  const address = appt.clientAddress.trim();

  function setStatus(status: ApptStatus) {
    if (status === appt.status) return;
    upsert("appointments", { ...appt, status });
    buzz();
  }

  function send(id: TemplateId) {
    openMessage(channel, appt.clientPhone, apptMessage(appt, id, settings, templates, eta));
    // Telling the client you're on the way is the moment the visit is en route.
    if (id === "tpl-onway" && (appt.status === "booked" || appt.status === "confirmed")) setStatus("enroute");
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
          </div>
          <p className="text-sm text-muted">{dayLabel(lang, appt.date)}</p>
          {address && <p className="text-sm">{address}</p>}
          {appt.clientPhone && (
            <p dir="ltr" className="text-start font-mono text-sm text-muted">
              {appt.clientPhone}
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
        </div>
      </div>
    </Sheet>
  );
}
