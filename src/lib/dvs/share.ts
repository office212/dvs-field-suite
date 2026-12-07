import { digitsPhone } from "./calc";

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "true");
      area.style.position = "fixed";
      area.style.left = "-9999px";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

export function whatsappUrl(phone: string, text: string) {
  const n = digitsPhone(phone);
  const base = n ? `https://wa.me/${n}` : "https://wa.me/";
  return `${base}?text=${encodeURIComponent(text)}`;
}

export function smsUrl(phone: string, text: string) {
  const n = digitsPhone(phone);
  return `sms:${n}?body=${encodeURIComponent(text)}`;
}

export async function shareText(title: string, text: string) {
  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      await navigator.share({ title, text });
      return "shared" as const;
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "aborted" as const;
    }
  }
  const ok = await copyText(text);
  return ok ? ("copied" as const) : ("failed" as const);
}

/** Share a link (with a lead-in text) through the system sheet, else copy both. */
export async function shareLink(title: string, text: string, url: string) {
  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      await navigator.share({ title, text, url });
      return "shared" as const;
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "aborted" as const;
    }
  }
  const ok = await copyText(`${text} ${url}`.trim());
  return ok ? ("copied" as const) : ("failed" as const);
}

/** mailto: link with subject and body; the address may be empty. */
export function mailtoUrl(to: string, subject: string, body: string) {
  return `mailto:${encodeURIComponent(to.trim())}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/* ------------------------------------------------------------------ */
/* Calendar links (no server: an .ics file or a Google template URL)   */
/* ------------------------------------------------------------------ */

export type CalendarEvent = {
  title: string;
  details: string;
  /** YYYY-MM-DD. */
  date: string;
  /** "HH:MM" start for a timed event; all-day when missing. */
  start?: string;
  /** Minutes, for timed events. */
  minutes?: number;
  location?: string;
};

const compactDate = (iso: string) => iso.replace(/-/g, "");

function localStamp(date: string, time: string, addMinutes = 0) {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const at = new Date(y || 2026, (m || 1) - 1, d || 1, hh || 0, (mm || 0) + addMinutes);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${at.getFullYear()}${pad(at.getMonth() + 1)}${pad(at.getDate())}T${pad(at.getHours())}${pad(at.getMinutes())}00`;
}

function nextDayISO(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  const at = new Date(y || 2026, (m || 1) - 1, (d || 1) + 1);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
}

function eventRange(event: CalendarEvent) {
  if (event.start) return [localStamp(event.date, event.start), localStamp(event.date, event.start, event.minutes ?? 60)];
  return [compactDate(event.date), compactDate(nextDayISO(event.date))];
}

/** Google Calendar "add event" link, prefilled. */
export function googleCalendarUrl(event: CalendarEvent) {
  const [from, to] = eventRange(event);
  const params = new URLSearchParams({ action: "TEMPLATE", text: event.title, details: event.details, dates: `${from}/${to}` });
  if (event.location) params.set("location", event.location);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

const icsText = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** A one-event iCalendar file (Apple Calendar, Outlook), with a reminder the day before. */
export function icsFile(event: CalendarEvent) {
  const [from, to] = eventRange(event);
  const timed = Boolean(event.start);
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//DVS Field Suite//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${stamp}-${Math.random().toString(36).slice(2, 10)}@dvs`,
    `DTSTAMP:${stamp}`,
    timed ? `DTSTART:${from}` : `DTSTART;VALUE=DATE:${from}`,
    timed ? `DTEND:${to}` : `DTEND;VALUE=DATE:${to}`,
    `SUMMARY:${icsText(event.title)}`,
    `DESCRIPTION:${icsText(event.details)}`,
    ...(event.location ? [`LOCATION:${icsText(event.location)}`] : []),
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${icsText(event.title)}`,
    "TRIGGER:-P1D",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.join("\r\n");
}

/** Save the event as an .ics file the phone hands to its calendar app. */
export function downloadIcs(event: CalendarEvent, filename = "reminder.ics") {
  const blob = new Blob([icsFile(event)], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** SMS segments a text needs (GSM-7 160/153, Unicode 70/67), for a cost hint. */
export function smsSegments(text: string) {
  if (!text) return 0;
  // eslint-disable-next-line no-control-regex
  const gsm = /^[\u0000-\u007F£¥èéùìòÇØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ¤¡ÄÖÑÜ§¿äöñüà€]*$/.test(text);
  const single = gsm ? 160 : 70;
  const multi = gsm ? 153 : 67;
  const length = [...text].length;
  return length <= single ? 1 : Math.ceil(length / multi);
}
