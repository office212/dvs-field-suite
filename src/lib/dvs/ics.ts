import { durationOf, parseISO, toMinutes } from "./scheduling";
import type { Appointment } from "./types";

/*
 * iCalendar (RFC 5545) export for appointments. Times are written as
 * floating local time (no TZID, no Z): a 9:00 visit shows at 9:00 in whatever
 * calendar the file is opened in, which is what a local field business wants.
 */

export type CalendarText = {
  title: (appt: Appointment) => string;
  details: (appt: Appointment) => string;
};

const pad = (n: number, width = 2) => String(n).padStart(width, "0");

function compactLocal(d: Date) {
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
}

/** Start and end as local Date objects; the end may roll past midnight. */
export function apptSpan(appt: Appointment) {
  const start = parseISO(appt.date);
  start.setMinutes(toMinutes(appt.time));
  const end = new Date(start.getTime() + durationOf(appt) * 60_000);
  return { start, end };
}

/** YYYYMMDDTHHMMSS, floating local time. */
export function icsLocal(d: Date) {
  return compactLocal(d);
}

/** YYYYMMDDTHHMMSSZ, UTC (DTSTAMP must be UTC). */
export function icsUtc(d: Date) {
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

/** TEXT value escaping: backslash, semicolon, comma, and newlines. */
export function icsEscape(text: string) {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

const encoder = new TextEncoder();

/**
 * Fold a content line at 75 octets. Continuation lines start with one space,
 * which counts toward their 75. Splits only between code points so Hebrew
 * and other multi-byte text never breaks mid-character.
 */
export function foldLine(line: string) {
  if (encoder.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let current = "";
  let size = 0;
  let limit = 75;
  for (const ch of line) {
    const bytes = encoder.encode(ch).length;
    if (size + bytes > limit) {
      parts.push(current);
      current = "";
      size = 0;
      limit = 74;
    }
    current += ch;
    size += bytes;
  }
  parts.push(current);
  return parts.join("\r\n ");
}

function statusOf(appt: Appointment) {
  if (appt.status === "cancelled" || appt.status === "noshow") return "CANCELLED";
  if (appt.status === "booked") return "TENTATIVE";
  return "CONFIRMED";
}

function eventLines(appt: Appointment, text: CalendarText, stamp: string) {
  const { start, end } = apptSpan(appt);
  const lines = [
    "BEGIN:VEVENT",
    `UID:${appt.id}@dvs-field-suite`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${icsLocal(start)}`,
    `DTEND:${icsLocal(end)}`,
    `SUMMARY:${icsEscape(text.title(appt))}`,
  ];
  if (appt.clientAddress.trim()) lines.push(`LOCATION:${icsEscape(appt.clientAddress.trim())}`);
  const details = text.details(appt);
  if (details) lines.push(`DESCRIPTION:${icsEscape(details)}`);
  lines.push(`STATUS:${statusOf(appt)}`, "END:VEVENT");
  return lines;
}

/** A full VCALENDAR with one VEVENT per appointment, CRLF line endings. */
export function buildCalendar(appts: Appointment[], text: CalendarText, calendarName = "DVS Schedule") {
  const stamp = icsUtc(new Date());
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//DVS Field Suite//Schedule//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${icsEscape(calendarName)}`,
    ...appts.flatMap((appt) => eventLines(appt, text, stamp)),
    "END:VCALENDAR",
  ];
  return lines.map(foldLine).join("\r\n") + "\r\n";
}

/** File-name-safe slug for downloads. */
export function icsFileName(base: string) {
  const slug = base
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .toLowerCase();
  return `${slug || "appointment"}.ics`;
}

/** "Add to Google Calendar" link with the same floating local times. */
export function googleCalendarUrl(appt: Appointment, text: CalendarText) {
  const { start, end } = apptSpan(appt);
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: text.title(appt),
    dates: `${icsLocal(start)}/${icsLocal(end)}`,
    details: text.details(appt),
    location: appt.clientAddress.trim(),
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
