import { toast } from "sonner";
import { TERMINATIONS } from "@/lib/dvs/content";
import { download } from "@/lib/dvs/exporters";
import { buildCalendar, icsFileName, parseCalendar, type CalendarText } from "@/lib/dvs/ics";
import { formatTime, newAppointment, nextFreeSlot, slotOptions } from "@/lib/dvs/scheduling";
import { smsUrl, whatsappUrl } from "@/lib/dvs/share";
import { DEFAULT_TEMPLATES, useDvs } from "@/lib/dvs/store";
import { apptVars, fillTemplate } from "@/lib/dvs/templates";
import { localeOf, tx } from "@/lib/dvs/tx";
import type { Appointment, ApptStatus, MessageTemplate, Settings, UiLang } from "@/lib/dvs/types";

export type Tone = "plain" | "accent" | "ok" | "danger" | "warn" | "navy";

const STATUS_COPY: Record<ApptStatus, [string, string]> = {
  booked: ["Booked", "נקבע"],
  confirmed: ["Confirmed", "אושר"],
  enroute: ["On the way", "בדרך"],
  done: ["Done", "בוצע"],
  cancelled: ["Cancelled", "בוטל"],
  noshow: ["No-show", "לא הגיע"],
};

export function statusLabel(lang: UiLang, status: ApptStatus) {
  const [en, he] = STATUS_COPY[status];
  return tx(lang, en, he);
}

export const STATUS_TONE: Record<ApptStatus, Tone> = {
  booked: "plain",
  confirmed: "ok",
  enroute: "accent",
  done: "navy",
  cancelled: "danger",
  noshow: "warn",
};

/** Left edge + fill for appointment blocks and cards. */
export const STATUS_BLOCK: Record<ApptStatus, string> = {
  booked: "border-s-faint bg-surface-2",
  confirmed: "border-s-ok bg-ok-soft",
  enroute: "border-s-accent bg-accent-soft",
  done: "border-s-navy bg-surface-2 opacity-70",
  cancelled: "border-s-danger bg-danger-soft opacity-60 line-through",
  noshow: "border-s-warn bg-warn-soft opacity-70",
};

export const STATUS_DOT: Record<ApptStatus, string> = {
  booked: "bg-faint",
  confirmed: "bg-ok",
  enroute: "bg-accent",
  done: "bg-navy",
  cancelled: "bg-danger",
  noshow: "bg-warn",
};

export function terminationName(lang: UiLang, id: string) {
  return TERMINATIONS.find((item) => item.id === id)?.name[lang] ?? id;
}

export function timeLabel(lang: UiLang, hhmm: string) {
  return formatTime(hhmm, localeOf(lang));
}

export function dayLabel(lang: UiLang, iso: string, style: "long" | "short" = "long") {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString(
    localeOf(lang),
    style === "long" ? { weekday: "long", month: "long", day: "numeric" } : { weekday: "short", month: "short", day: "numeric" },
  );
}

/* ------------------------------------------------------------------ */
/* Messages                                                            */
/* ------------------------------------------------------------------ */

export type TemplateId = "tpl-confirm" | "tpl-remind" | "tpl-onway";
export type Channel = "whatsapp" | "sms";

function templateBody(templates: MessageTemplate[], id: TemplateId) {
  return (templates.find((tpl) => tpl.id === id) ?? DEFAULT_TEMPLATES.find((tpl) => tpl.id === id))?.body ?? "";
}

/** Customer-facing text is English, so times go out as "2:30 PM". */
export function apptMessage(appt: Appointment, id: TemplateId, settings: Settings, templates: MessageTemplate[], eta = 20) {
  return fillTemplate(templateBody(templates, id), {
    ...apptVars(appt, settings),
    time: formatTime(appt.time, "en-US"),
    eta: String(eta),
  });
}

export function openMessage(channel: Channel, phone: string, text: string) {
  if (channel === "whatsapp") window.open(whatsappUrl(phone, text), "_blank", "noopener");
  else window.location.href = smsUrl(phone, text);
}

/* ------------------------------------------------------------------ */
/* Calendar export                                                     */
/* ------------------------------------------------------------------ */

/** Reads an .ics file into appointments; ones exported from this app update in place. */
export async function importIcs(file: File, lang: UiLang) {
  const text = await file.text();
  const found = parseCalendar(text);
  if (found.length === 0) {
    toast.error(tx(lang, "No events found in that file.", "לא נמצאו אירועים בקובץ."));
    return 0;
  }
  const state = useDvs.getState();
  let added = 0;
  let updated = 0;
  for (const appt of found) {
    const existing = state.appointments.find((a) => a.id === appt.id);
    if (existing) {
      state.upsert("appointments", { ...existing, date: appt.date, time: appt.time, durationMin: appt.durationMin });
      updated += 1;
    } else if (!state.appointments.some((a) => a.date === appt.date && a.time === appt.time && a.clientName === appt.clientName)) {
      state.upsert("appointments", appt);
      added += 1;
    }
  }
  toast.success(tx(lang, "{a} added, {u} updated", "{a} נוספו, {u} עודכנו", { a: added, u: updated }));
  return added + updated;
}

export function calendarText(lang: UiLang): CalendarText {
  return {
    title: (appt) => `${tx(lang, "Dryer vent", "ניקוי פתח מייבש")}: ${appt.clientName.trim() || tx(lang, "Client", "לקוח")}`,
    details: (appt) =>
      [
        appt.clientPhone.trim() ? `${tx(lang, "Phone", "טלפון")}: ${appt.clientPhone.trim()}` : "",
        appt.termination ? `${tx(lang, "Vent", "יציאה")}: ${terminationName(lang, appt.termination)}` : "",
        appt.note.trim(),
      ]
        .filter(Boolean)
        .join("\n"),
  };
}

export function exportIcs(appts: Appointment[], lang: UiLang, fileBase: string) {
  if (appts.length === 0) {
    toast(tx(lang, "Nothing to export in this range.", "אין מה לייצא בטווח הזה."));
    return;
  }
  const settings = useDvs.getState().settings;
  download(icsFileName(fileBase), buildCalendar(appts, calendarText(lang), settings.businessName || "DVS Schedule", 60), "text/calendar");
  toast.success(tx(lang, "{n} appointments exported", "{n} תורים יוצאו", { n: appts.length }));
}

/** A blank booking on `date`, placed in the first open slot that day. */
export function draftOn(date: string, prefill: Partial<Appointment> = {}) {
  const state = useDvs.getState();
  const duration = prefill.durationMin ?? Math.max(30, state.settings.slotMinutes || 60);
  const time =
    prefill.time ??
    nextFreeSlot(state.appointments, date, duration, slotOptions(state.settings, date)) ??
    state.settings.dayStart ??
    "09:00";
  return newAppointment({ durationMin: duration, ...prefill, date, time });
}
