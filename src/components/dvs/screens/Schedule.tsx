import { BellRing, CalendarDays, ChevronLeft, ChevronRight, Download, Keyboard, Map as MapIcon, MapPinned, Plus, Upload } from "lucide-react";
import { useCallback, useMemo, useRef } from "react";
import { formatMonthYear, todayISO } from "@/lib/dvs/calc";
import {
  addDaysISO,
  addMonthsClamped,
  apptsBetween,
  holdsSlot,
  APPT_STATUSES,
  rangeStats,
  weekDays,
} from "@/lib/dvs/scheduling";
import { useDvs } from "@/lib/dvs/store";
import { localeOf, useTx } from "@/lib/dvs/tx";
import type { UiLang } from "@/lib/dvs/types";
import { BookingButtons, BookingSheets } from "../booking/BookingSheets";
import { DayMapCard, openRoute, RouteSheets } from "../route";
import { ApptEditor } from "../schedule/Editor";
import { ApptSheet, ReasonSheet } from "../schedule/ApptSheet";
import { HoursCard, MiniMonth, TimeOffSheet, WaitlistSheet } from "../schedule/Planner";
import { useScheduleKeys } from "../schedule/keys";
import { upcomingAppointments } from "../schedule/commands";
import { dayLabel, draftOn, exportIcs, importIcs, STATUS_DOT, statusLabel } from "../schedule/common";
import { useScheduleUi, type ScheduleView } from "../schedule/state";
import { DueList, remindersQueue, RemindersSheet, RouteSheet } from "../schedule/Tools";
import { AgendaView, DayView, MonthView, WeekView } from "../schedule/Views";
import { Btn, PageTitle, Section, Segment, StatCard, controlClass } from "../ui";

const AGENDA_STEP_DAYS = 7;
const AGENDA_SPAN_DAYS = 60;

/** First and last day the current view covers, for export and the header. */
function viewRange(view: ScheduleView, cursor: string): [string, string] {
  switch (view) {
    case "day":
      return [cursor, cursor];
    case "week": {
      const days = weekDays(cursor);
      return [days[0], days[6]];
    }
    case "month": {
      const first = `${cursor.slice(0, 7)}-01`;
      return [first, addDaysISO(addMonthsClamped(first, 1), -1)];
    }
    case "agenda":
      return [cursor, addDaysISO(cursor, AGENDA_SPAN_DAYS - 1)];
  }
}

function shiftCursor(view: ScheduleView, cursor: string, dir: -1 | 1) {
  switch (view) {
    case "day":
      return addDaysISO(cursor, dir);
    case "week":
      return addDaysISO(cursor, dir * 7);
    case "month":
      return addMonthsClamped(cursor, dir);
    case "agenda":
      return addDaysISO(cursor, dir * AGENDA_STEP_DAYS);
  }
}

function rangeTitle(lang: UiLang, view: ScheduleView, cursor: string) {
  const locale = localeOf(lang);
  if (view === "day") return dayLabel(lang, cursor);
  if (view === "month") return formatMonthYear(cursor, locale);
  const [from, to] = viewRange(view, cursor);
  const fmt = (iso: string) =>
    new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8))).toLocaleDateString(locale, {
      month: "short",
      day: "numeric",
    });
  return `${fmt(from)} – ${fmt(to)}`;
}

export function ScheduleScreen() {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const appointments = useDvs((s) => s.appointments);
  const view = useScheduleUi((s) => s.view);
  const cursor = useScheduleUi((s) => s.cursor);
  const setView = useScheduleUi((s) => s.setView);
  const setCursor = useScheduleUi((s) => s.setCursor);
  const edit = useScheduleUi((s) => s.edit);
  const openPanel = useScheduleUi((s) => s.openPanel);

  const today = todayISO();
  const [from, to] = viewRange(view, cursor);
  const weekFrom = weekDays(cursor)[0];
  const stats = useMemo(() => rangeStats(appointments, weekFrom, addDaysISO(weekFrom, 6)), [appointments, weekFrom]);
  const reminders = useMemo(() => remindersQueue(appointments).length, [appointments]);
  const isCurrent = from <= today && today <= to;

  const hours = Math.round((stats.bookedMinutes / 60) * 10) / 10;
  const fileRef = useRef<HTMLInputElement>(null);
  const shift = useCallback((dir: -1 | 1) => setCursor(shiftCursor(view, cursor, dir)), [view, cursor, setCursor]);
  useScheduleKeys(shift);
  const waitlist = useDvs((s) => s.settings.waitlist?.length ?? 0);
  const noShowRate = useMemo(() => {
    const from = addDaysISO(today, -90);
    const past = apptsBetween(appointments, from, addDaysISO(today, -1)).filter((a) => a.status === "done" || a.status === "noshow");
    return past.length >= 5 ? Math.round((past.filter((a) => a.status === "noshow").length / past.length) * 100) : null;
  }, [appointments, today]);
  const views: { id: ScheduleView; label: string }[] = [
    { id: "day", label: L("Day", "יום") },
    { id: "week", label: L("Week", "שבוע") },
    { id: "month", label: L("Month", "חודש") },
    { id: "agenda", label: L("Agenda", "רשימה") },
  ];

  const side = (
    <div className="space-y-3">
      {view !== "month" ? <MiniMonth cursor={cursor} onPick={(iso) => setCursor(iso)} /> : null}
      <DayMapCard date={cursor} />
      <Section title={L("Day tools", "כלים ליום")}>
        <div className="grid gap-2">
          <Btn className="justify-start" onClick={() => openPanel("route")}>
            <MapPinned className="size-4" />
            <span className="flex-1 text-start">{L("Route & day sheet", "מסלול ודף יום")}</span>
            <span className="text-xs font-semibold text-muted">{dayLabel(lang, cursor, "short")}</span>
          </Btn>
          <Btn className="justify-start" onClick={() => openPanel("reminders")} disabled={reminders === 0}>
            <BellRing className="size-4" />
            <span className="flex-1 text-start">{L("Send tomorrow's reminders", "שלח תזכורות למחר")}</span>
            <span className="font-mono text-xs">{reminders}</span>
          </Btn>
          <div className="grid grid-cols-2 gap-2">
            <Btn
              size="sm"
              className="h-11"
              onClick={() => exportIcs(apptsBetween(appointments, from, to).filter(holdsSlot), lang, `dvs-${from}-${to}`)}
            >
              <Download className="size-4" />
              {L("This view", "התצוגה")} .ics
            </Btn>
            <Btn size="sm" className="h-11" onClick={() => exportIcs(upcomingAppointments(), lang, "dvs-upcoming")}>
              <Download className="size-4" />
              {L("All upcoming", "כל הבאים")}
            </Btn>
          </div>
          <Btn size="sm" className="h-11" tone="ghost" onClick={() => fileRef.current?.click()}>
            <Upload className="size-4" />
            {L("Import calendar (.ics)", "ייבוא יומן (.ics)")}
          </Btn>
          <input
            ref={fileRef}
            type="file"
            accept=".ics,text/calendar"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void importIcs(file, lang);
            }}
          />
        </div>
      </Section>
      <HoursCard />
      <DueList />
    </div>
  );

  return (
    <div className="screen-in space-y-4">
      <PageTitle
        title={L("Schedule", "יומן")}
        sub={rangeTitle(lang, view, cursor)}
        action={
          <div className="flex gap-2">
            <BookingButtons paste={false} />
            <Btn onClick={() => openRoute(cursor)} title={L("Day map", "מפת היום")}>
              <MapIcon className="size-4" />
              <span className="hidden sm:inline">{L("Map", "מפה")}</span>
            </Btn>
            <Btn tone="accent" onClick={() => edit(draftOn(cursor < today ? today : cursor), true)}>
              <Plus className="size-4" />
              {L("New", "חדש")}
            </Btn>
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatCard label={L("This week", "השבוע")} value={stats.count} hint={L("appointments", "תורים")} />
        <StatCard label={L("Booked", "שעות")} value={`${hours}h`} hint={L("hours on the books", "שעות ביומן")} tone="accent" />
        <StatCard
          label={L("Confirmed", "אושרו")}
          value={stats.confirmedPct === null ? "—" : `${stats.confirmedPct}%`}
          tone={stats.confirmedPct !== null && stats.confirmedPct < 50 ? "warn" : "ok"}
        />
        <StatCard
          label={L("No-shows", "לא הגיעו")}
          value={stats.noShows}
          tone={stats.noShows ? "danger" : "plain"}
          hint={
            noShowRate !== null
              ? L("{n}% over 90 days", "{n}% ב־90 יום", { n: noShowRate })
              : waitlist
                ? L("{n} on the waitlist", "{n} בהמתנה", { n: waitlist })
                : undefined
          }
          onClick={waitlist ? () => openPanel("waitlist") : undefined}
        />
      </div>

      {/* View switch + date navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segment value={view} options={views} onChange={setView} label={L("View", "תצוגה")} />
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label={L("Previous", "הקודם")}
            onClick={() => setCursor(shiftCursor(view, cursor, -1))}
            className="grid size-11 place-items-center rounded-lg border border-line bg-surface-2"
          >
            <ChevronLeft className="size-4 rtl:rotate-180" />
          </button>
          <Btn tone={isCurrent ? "plain" : "outline"} onClick={() => setCursor(today)}>
            {L("Today", "היום")}
          </Btn>
          <button
            type="button"
            aria-label={L("Next", "הבא")}
            onClick={() => setCursor(shiftCursor(view, cursor, 1))}
            className="grid size-11 place-items-center rounded-lg border border-line bg-surface-2"
          >
            <ChevronRight className="size-4 rtl:rotate-180" />
          </button>
          <label className="relative grid size-11 place-items-center rounded-lg border border-line bg-surface-2" title={L("Jump to date", "קפוץ לתאריך")}>
            <CalendarDays className="size-4" />
            <input
              type="date"
              aria-label={L("Jump to date", "קפוץ לתאריך")}
              className={`${controlClass} absolute inset-0 h-full cursor-pointer opacity-0`}
              value={cursor}
              onChange={(event) => event.target.value && setCursor(event.target.value)}
            />
          </label>
        </div>
      </div>

      <div className={view === "week" ? "space-y-4" : "grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]"}>
        <div className="min-w-0">
          {view === "day" && <DayView date={cursor} />}
          {view === "week" && <WeekView date={cursor} />}
          {view === "month" && <MonthView date={cursor} />}
          {view === "agenda" && <AgendaView date={cursor} />}
          {/* Colour key, and the keyboard keys on wide screens */}
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
            {APPT_STATUSES.map((status) => (
              <span key={status} className="inline-flex items-center gap-1">
                <span className={`size-2 rounded-full ${STATUS_DOT[status]}`} aria-hidden="true" />
                {statusLabel(lang, status)}
              </span>
            ))}
            <span className="hidden w-full flex-wrap items-center gap-x-2 text-faint lg:flex">
              <Keyboard className="size-3.5" />
              <span className="whitespace-nowrap">
                <kbd dir="ltr" className="font-mono">← →</kbd> {L("move", "הזזה")}
              </span>
              <span className="whitespace-nowrap">
                <kbd className="font-mono">T</kbd> {L("today", "היום")}
              </span>
              <span className="whitespace-nowrap">
                <kbd className="font-mono">D W M</kbd> {L("views", "תצוגות")}
              </span>
              <span className="whitespace-nowrap">
                <kbd className="font-mono">B</kbd> {L("block time", "חסימה")}
              </span>
            </span>
          </div>
        </div>
        {side}
      </div>

      <ApptEditor />
      <ApptSheet />
      <RouteSheet date={cursor} />
      <RemindersSheet />
      <ReasonSheet />
      <TimeOffSheet date={cursor} />
      <WaitlistSheet date={cursor} />
      <BookingSheets />
      <RouteSheets />
    </div>
  );
}
