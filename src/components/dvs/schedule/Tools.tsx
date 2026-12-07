import { Check, CheckCheck, ChevronLeft, ClipboardCopy, MapPinned, Printer, Send, Share2, SkipForward } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { comingDue } from "@/lib/dvs/book";
import { clientKey, todayISO } from "@/lib/dvs/calc";
import {
  apptsOn,
  daySheetText,
  hasUpcoming,
  holdsSlot,
  MAX_ROUTE_WAYPOINTS,
  routeUrl,
  tomorrowISO,
} from "@/lib/dvs/scheduling";
import { copyText, shareText } from "@/lib/dvs/share";
import { useDvs } from "@/lib/dvs/store";
import { useTx } from "@/lib/dvs/tx";
import type { Appointment, UiLang } from "@/lib/dvs/types";
import { Badge, Btn, Section, Sheet, Toggle, WhatsAppIcon } from "../ui";
import { apptMessage, dayLabel, draftOn, openMessage, statusLabel, terminationName, timeLabel } from "./common";
import { useScheduleUi } from "./state";

export function buildDaySheet(lang: UiLang, date: string, appts: Appointment[], techName: string) {
  const L = (en: string, he: string) => (lang === "he" ? he : en);
  const heading = `${dayLabel(lang, date)}${techName ? ` — ${techName}` : ""}`;
  return daySheetText(heading, appts, {
    time: (hhmm) => timeLabel(lang, hhmm),
    termination: (id) => terminationName(lang, id),
    status: (status) => statusLabel(lang, status),
    empty: L("No appointments.", "אין תורים."),
    phone: L("Phone", "טלפון"),
    note: L("Note", "הערה"),
  });
}

/** Print plain text in a clean window (falls back to a toast if pop-ups are blocked). */
function printText(text: string, title: string, lang: UiLang) {
  const win = window.open("", "_blank", "noopener=no,width=720,height=900");
  if (!win) {
    toast.error(lang === "he" ? "הדפדפן חסם את החלון" : "The browser blocked the print window");
    return;
  }
  const doc = win.document;
  doc.title = title;
  doc.documentElement.dir = lang === "he" ? "rtl" : "ltr";
  const pre = doc.createElement("pre");
  pre.textContent = text;
  pre.style.cssText = "font: 14px/1.5 ui-monospace, Menlo, monospace; white-space: pre-wrap; margin: 24px;";
  doc.body.appendChild(pre);
  win.focus();
  win.print();
}

/* ------------------------------------------------------------------ */
/* Day route + day sheet                                               */
/* ------------------------------------------------------------------ */

export function RouteSheet({ date }: { date: string }) {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const techName = useDvs((s) => s.settings.techName);
  const appointments = useDvs((s) => s.appointments);
  const panel = useScheduleUi((s) => s.panel);
  const openPanel = useScheduleUi((s) => s.openPanel);
  const [fromHere, setFromHere] = useState(true);

  // Finished visits drop off so a mid-day reroute only covers what's left.
  const stops = useMemo(
    () => apptsOn(appointments, date).filter((appt) => holdsSlot(appt) && appt.status !== "done"),
    [appointments, date],
  );
  const routable = stops.filter((appt) => appt.clientAddress.trim());
  const url = routeUrl(
    routable.map((appt) => appt.clientAddress),
    fromHere,
  );
  const tooMany = routable.length - 1 > MAX_ROUTE_WAYPOINTS;
  const sheet = buildDaySheet(lang, date, apptsOn(appointments, date).filter(holdsSlot), techName);

  return (
    <Sheet open={panel === "route"} onClose={() => openPanel(null)} title={L("Day route", "מסלול היום")} wide>
      <div className="space-y-4">
        <p className="text-sm font-semibold">{dayLabel(lang, date)}</p>
        {stops.length === 0 ? (
          <p className="text-sm text-muted">{L("No stops left on this day.", "אין עוד עצירות ביום הזה.")}</p>
        ) : (
          <ol className="space-y-1.5">
            {stops.map((appt, index) => (
              <li key={appt.id} className="flex items-start gap-3 rounded-lg bg-surface-2 px-3 py-2">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent font-mono text-xs font-bold text-ink">{index + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 text-sm font-bold">
                    <span dir="ltr" className="font-mono text-xs text-muted">
                      {timeLabel(lang, appt.time)}
                    </span>
                    <span className="truncate">{appt.clientName || "—"}</span>
                  </span>
                  <span className={cn("block truncate text-xs", appt.clientAddress ? "text-muted" : "text-warn")}>
                    {appt.clientAddress || L("No address — left out of the route", "אין כתובת — לא נכלל במסלול")}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        )}

        <div className="rounded-lg border border-line px-3">
          <Toggle
            on={fromHere}
            onChange={setFromHere}
            label={L("Start from my location", "התחל מהמיקום שלי")}
            hint={fromHere ? undefined : L("Route starts at the first stop", "המסלול מתחיל בעצירה הראשונה")}
          />
        </div>
        {tooMany && (
          <p className="text-xs text-warn">
            {L("Google Maps may drop stops past {n} waypoints on a phone.", "גוגל מפות עלול לדלג על עצירות מעבר ל־{n} בטלפון.", { n: MAX_ROUTE_WAYPOINTS })}
          </p>
        )}

        <div className="grid gap-2 sm:grid-cols-3">
          {url ? (
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-accent px-4 text-sm font-bold text-ink"
            >
              <MapPinned className="size-4" />
              {L("Open route", "פתח מסלול")}
            </a>
          ) : (
            <Btn size="lg" disabled>
              <MapPinned className="size-4" />
              {L("Open route", "פתח מסלול")}
            </Btn>
          )}
          <Btn
            size="lg"
            onClick={async () => {
              const ok = await copyText(sheet);
              toast[ok ? "success" : "error"](ok ? L("Day sheet copied", "דף היום הועתק") : L("Couldn't copy", "ההעתקה נכשלה"));
            }}
          >
            <ClipboardCopy className="size-4" />
            {L("Copy day sheet", "העתק דף יום")}
          </Btn>
          <Btn size="lg" onClick={() => void shareText(L("Day sheet", "דף יום"), sheet)}>
            <Share2 className="size-4" />
            {L("Share", "שתף")}
          </Btn>
        </div>
        <Btn tone="ghost" className="w-full" onClick={() => printText(sheet, L("Day sheet", "דף יום"), lang)}>
          <Printer className="size-4" />
          {L("Print day sheet", "הדפס דף יום")}
        </Btn>

        <pre className="max-h-56 overflow-auto rounded-lg bg-surface-2 p-3 text-xs whitespace-pre-wrap">{sheet}</pre>
      </div>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ */
/* Tomorrow's reminders, one client at a time                          */
/* ------------------------------------------------------------------ */

/** Tomorrow's live visits with a phone, minus anyone already reminded or marked do-not-contact. */
export function remindersQueue(appointments: Appointment[]) {
  const dnc = new Set(useDvs.getState().clientNotes.filter((n) => n.doNotContact).map((n) => n.key));
  return apptsOn(appointments, tomorrowISO()).filter(
    (appt) =>
      (appt.status === "booked" || appt.status === "confirmed") &&
      appt.clientPhone.replace(/\D/g, "").length >= 7 &&
      !appt.remindedAt &&
      !dnc.has(clientKey(appt)),
  );
}

export function RemindersSheet() {
  const panel = useScheduleUi((s) => s.panel);
  if (panel !== "reminders") return null;
  return <RemindersWalk />;
}

function RemindersWalk() {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const settings = useDvs((s) => s.settings);
  const templates = useDvs((s) => s.templates);
  const appointments = useDvs((s) => s.appointments);
  const openPanel = useScheduleUi((s) => s.openPanel);
  // Snapshot the queue when the walk starts so it doesn't shift under the thumb.
  const [queue] = useState(() => remindersQueue(appointments));
  const [index, setIndex] = useState(0);
  const [sent, setSent] = useState<string[]>([]);
  const close = () => openPanel(null);

  const current = queue[index];
  const message = current ? apptMessage(current, "tpl-remind", settings, templates) : "";

  const upsert = useDvs((s) => s.upsert);
  const live = useDvs((s) => s.appointments.find((a) => a.id === current?.id));

  function send(channel: "whatsapp" | "sms") {
    if (!current) return;
    openMessage(channel, current.clientPhone, message);
    const fresh = useDvs.getState().appointments.find((a) => a.id === current.id) ?? current;
    upsert("appointments", { ...fresh, remindedAt: new Date().toISOString() });
    setSent((list) => [...list, current.id]);
    setIndex((n) => n + 1);
  }

  async function copyAll() {
    const text = queue
      .map((appt) => `${appt.clientName || appt.clientPhone} · ${appt.clientPhone}\n${apptMessage(appt, "tpl-remind", settings, templates)}`)
      .join("\n\n");
    const ok = await copyText(text);
    toast[ok ? "success" : "error"](ok ? L("All {n} reminders copied", "כל {n} התזכורות הועתקו", { n: queue.length }) : L("Couldn't copy", "ההעתקה נכשלה"));
  }

  return (
    <Sheet open onClose={close} title={L("Tomorrow's reminders", "תזכורות למחר")}>
      {queue.length === 0 ? (
        <p className="text-sm text-muted">
          {L("No one to remind for {d}.", "אין למי להזכיר ל־{d}.", { d: dayLabel(lang, tomorrowISO()) })}
        </p>
      ) : current ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <Badge tone="accent">{L("{i} of {n}", "{i} מתוך {n}", { i: index + 1, n: queue.length })}</Badge>
            <span className="flex items-center gap-1">
              <Btn size="sm" tone="ghost" className="h-9" onClick={() => void copyAll()}>
                <ClipboardCopy className="size-4" />
                {L("Copy all", "העתק הכל")}
              </Btn>
              <span className="text-xs text-muted">{dayLabel(lang, tomorrowISO(), "short")}</span>
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-surface-3">
            <div className="h-full bg-accent transition-all" style={{ width: `${(index / queue.length) * 100}%` }} />
          </div>
          <div>
            <p className="text-lg font-extrabold">{current.clientName || current.clientPhone}</p>
            <p className="text-sm text-muted">
              <span dir="ltr" className="font-mono">
                {timeLabel(lang, current.time)}
              </span>{" "}
              · {current.clientAddress}
            </p>
          </div>
          <p className="rounded-lg bg-surface-2 p-3 text-sm whitespace-pre-wrap" dir="ltr">
            {message}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Btn tone="accent" size="lg" className="col-span-2" onClick={() => send("whatsapp")}>
              <WhatsAppIcon className="size-5" />
              {L("Send on WhatsApp", "שלח בוואטסאפ")}
            </Btn>
            <Btn size="lg" onClick={() => send("sms")}>
              <Send className="size-4" />
              SMS
            </Btn>
            <Btn size="lg" onClick={() => setIndex((n) => n + 1)}>
              <SkipForward className="size-4" />
              {L("Skip", "דלג")}
            </Btn>
            <Btn size="sm" tone="ghost" className="h-11" disabled={index === 0} onClick={() => setIndex((n) => Math.max(0, n - 1))}>
              <ChevronLeft className="size-4 rtl:rotate-180" />
              {L("Back", "חזרה")}
            </Btn>
            <Btn
              size="sm"
              tone="ghost"
              className="h-11"
              disabled={!live || live.status === "confirmed"}
              onClick={() => live && upsert("appointments", { ...live, status: "confirmed" })}
            >
              <CheckCheck className="size-4" />
              {live?.status === "confirmed" ? L("Confirmed", "אושר") : L("They confirmed", "הם אישרו")}
            </Btn>
          </div>
        </div>
      ) : (
        <div className="space-y-4 text-center">
          <div className="mx-auto grid size-12 place-items-center rounded-full bg-ok-soft text-ok">
            <Check className="size-6" />
          </div>
          <p className="font-bold">{L("Reminders done: {s} of {n} sent", "סיימנו: נשלחו {s} מתוך {n}", { s: sent.length, n: queue.length })}</p>
          <Btn tone="accent" className="w-full" onClick={close}>
            {L("Done", "סיום")}
          </Btn>
        </div>
      )}
    </Sheet>
  );
}

/* ------------------------------------------------------------------ */
/* Due for annual cleaning                                             */
/* ------------------------------------------------------------------ */

export function DueList() {
  const L = useTx();
  const archive = useDvs((s) => s.archive);
  const appointments = useDvs((s) => s.appointments);
  const months = useDvs((s) => s.settings.reminderMonths) || 12;
  const edit = useScheduleUi((s) => s.edit);
  const [all, setAll] = useState(false);

  // Clients who already have a visit on the books don't need chasing.
  const rows = useMemo(
    () => comingDue(archive, months).filter((row) => !hasUpcoming(appointments, row.job)),
    [archive, appointments, months],
  );
  const shown = all ? rows : rows.slice(0, 6);
  const today = todayISO();

  function book(row: (typeof rows)[number]) {
    const date = row.due > today ? row.due : tomorrowISO();
    edit(
      draftOn(date, {
        clientName: row.job.clientName,
        clientPhone: row.job.clientPhone,
        clientAddress: row.job.clientAddress,
        termination: row.job.termination,
        note: L("Annual cleaning (last visit {d})", "ניקוי שנתי (ביקור אחרון {d})", { d: row.job.serviceDate }),
      }),
      true,
    );
  }

  return (
    <Section title={L("Due for cleaning", "הגיע זמן לניקוי")} action={rows.length ? <Badge tone="warn">{rows.length}</Badge> : undefined}>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">{L("No one coming due in the next two months.", "אין לקוחות שמגיע זמנם בחודשיים הקרובים.")}</p>
      ) : (
        <ul className="space-y-1.5">
          {shown.map((row) => (
            <li key={row.job.id} className="flex items-center gap-2 rounded-lg bg-surface-2 px-2.5 py-1.5">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold">{row.job.clientName || row.job.clientPhone || "—"}</span>
                <span className={cn("block truncate text-xs", row.days < 0 ? "text-danger" : "text-muted")}>
                  {row.days < 0
                    ? L("{n} days overdue", "באיחור {n} ימים", { n: -row.days })
                    : row.days === 0
                      ? L("Due today", "היום")
                      : L("Due in {n} days", "בעוד {n} ימים", { n: row.days })}
                  {row.job.clientAddress ? ` · ${row.job.clientAddress}` : ""}
                </span>
              </span>
              <Btn size="sm" tone="outline" className="h-11" onClick={() => book(row)}>
                {L("Book", "קבע")}
              </Btn>
            </li>
          ))}
        </ul>
      )}
      {rows.length > shown.length && (
        <button type="button" onClick={() => setAll(true)} className="mt-2 min-h-11 w-full text-sm font-semibold text-accent">
          {L("Show all {n}", "הצג את כל ה־{n}", { n: rows.length })}
        </button>
      )}
    </Section>
  );
}
