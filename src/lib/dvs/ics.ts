import { durationOf, newAppointment, parseISO, toMinutes } from "./scheduling";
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

function eventLines(appt: Appointment, text: CalendarText, stamp: string, alarmMinutes = 0) {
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
  lines.push(`STATUS:${statusOf(appt)}`);
  if (appt.clientPhone.trim()) lines.push(`CONTACT:${icsEscape(appt.clientPhone.trim())}`);
  lines.push(`CATEGORIES:${icsEscape(appt.status.toUpperCase())}`);
  // A heads-up on the phone before every live visit.
  if (statusOf(appt) !== "CANCELLED" && alarmMinutes > 0) {
    lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsEscape(text.title(appt))}`, `TRIGGER:-PT${Math.round(alarmMinutes)}M`, "END:VALARM");
  }
  lines.push("END:VEVENT");
  return lines;
}


/** A full VCALENDAR with one VEVENT per appointment, CRLF line endings. */
export function buildCalendar(appts: Appointment[], text: CalendarText, calendarName = "DVS Schedule", alarm = 0) {
  const stamp = icsUtc(new Date());
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//DVS Field Suite//Schedule//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${icsEscape(calendarName)}`,
    ...appts.flatMap((appt) => eventLines(appt, text, stamp, alarm)),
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


/* ------------------------------------------------------------------ */
/* Import                                                              */
/* ------------------------------------------------------------------ */

function unescapeText(value: string) {
  return value.replace(/\\n/gi, "\n").replace(/\\([,;\\])/g, "$1");
}

/** "20261208T093000" (local or Z) or "20261208" → [YYYY-MM-DD, HH:MM, allDay]. */
function parseIcsDate(value: string): [string, string, boolean] | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(value.trim());
  if (!m) return null;
  if (!m[4]) return [`${m[1]}-${m[2]}-${m[3]}`, "09:00", true];
  if (m[7]) {
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]));
    const pad2 = (n: number) => String(n).padStart(2, "0");
    return [`${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`, `${pad2(d.getHours())}:${pad2(d.getMinutes())}`, false];
  }
  return [`${m[1]}-${m[2]}-${m[3]}`, `${m[4]}:${m[5]}`, false];
}

/**
 * Reads VEVENTs out of an .ics file (Google, Apple, Outlook exports) as
 * draft appointments. Times with a TZID are taken as written (local), UTC
 * times are converted to this device's zone. All-day events become 9:00.
 */
export function parseCalendar(ics: string, prefix = ""): Appointment[] {
  const unfolded = ics.replace(/\r\n[ \t]|\n[ \t]/g, "");
  const out: Appointment[] = [];
  const blocks = unfolded.split(/BEGIN:VEVENT/i).slice(1);
  for (const block of blocks.slice(0, 500)) {
    const body = block.split(/END:VEVENT/i)[0];
    const props = new Map<string, string>();
    for (const line of body.split(/\r?\n/)) {
      const at = line.indexOf(":");
      if (at < 0) continue;
      const name = line.slice(0, at).split(";")[0].toUpperCase();
      if (!props.has(name)) props.set(name, line.slice(at + 1));
    }
    const start = parseIcsDate(props.get("DTSTART") ?? "");
    if (!start) continue;
    const end = parseIcsDate(props.get("DTEND") ?? "");
    let duration = 60;
    if (end && !start[2]) {
      const a = parseISO(start[0]).getTime() / 60000 + toMinutes(start[1]);
      const b = parseISO(end[0]).getTime() / 60000 + toMinutes(end[1]);
      if (b > a) duration = Math.min(600, Math.round(b - a));
    }
    const summary = unescapeText(props.get("SUMMARY") ?? "").trim();
    const status = (props.get("STATUS") ?? "").toUpperCase();
    const uidValue = props.get("UID") ?? "";
    // Our own export round-trips to the same id, so a re-import updates instead of doubling.
    const own = /^(ap-[\w-]+)@dvs-field-suite$/.exec(uidValue)?.[1];
    const name = summary.replace(/^[^:]*:\s*/, "").trim() || summary;
    const phone = unescapeText(props.get("CONTACT") ?? "").trim();
    out.push(
      newAppointment({
        ...(own ? { id: own } : {}),
        date: start[0],
        time: start[1],
        durationMin: duration,
        clientName: (summary.includes(":") ? name : summary).slice(0, 80),
        clientPhone: phone.slice(0, 30),
        clientAddress: unescapeText(props.get("LOCATION") ?? "").trim().slice(0, 200),
        note: [prefix, unescapeText(props.get("DESCRIPTION") ?? "").trim()].filter(Boolean).join(" ").slice(0, 600),
        status: status === "CANCELLED" ? "cancelled" : status === "CONFIRMED" ? "confirmed" : "booked",
      }),
    );
  }
  return out;
}
