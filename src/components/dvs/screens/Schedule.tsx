import { BellRing, CalendarDays, ChevronLeft, ChevronRight, Download, Map as MapIcon, MapPinned, Plus } from "lucide-react";
import { useMemo } from "react";
import { formatMonthYear, todayISO } from "@/lib/dvs/calc";
import {
  addDaysISO,
  addMonthsClamped,
  apptsBetween,
  holdsSlot,
  rangeStats,
  weekDays,
} from "@/lib/dvs/scheduling";
import { useDvs } from "@/lib/dvs/store";
import { localeOf, useTx } from "@/lib/dvs/tx";
import type { UiLang } from "@/lib/dvs/types";
import { BookingButtons, BookingSheets } from "../booking/BookingSheets";
import { DayMapCard, openRoute, RouteSheets } from "../route";
import { ApptEditor } from "../schedule/Editor";
import { ApptSheet } from "../schedule/ApptSheet";
import { upcomingAppointments } from "../schedule/commands";
import { dayLabel, draftOn, exportIcs } from "../schedule/common";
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
  const onCursorDay = appointments.filter((appt) => appt.date === cursor && holdsSlot(appt)).length;
  const isCurrent = from <= today && today <= to;

  const hours = Math.round((stats.bookedMinutes / 60) * 10) / 10;
  const views: { id: ScheduleView; label: string }[] = [
    { id: "day", label: L("Day", "יום") },
    { id: "week", label: L("Week", "שבוע") },
    { id: "month", label: L("Month", "חודש") },
    { id: "agenda", label: L("Agenda", "רשימה") },
  ];

  const side = (
    <div className="space-y-3">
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
        </div>
      </Section>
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
        <StatCard label={L("No-shows", "לא הגיעו")} value={stats.noShows} tone={stats.noShows ? "danger" : "plain"} />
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
          {view === "day" && (
            <>
              {onCursorDay > 0 && (
                <p className="mb-2 text-sm text-muted">{L("{n} on the books", "{n} ביומן", { n: onCursorDay })}</p>
              )}
              <DayView date={cursor} />
            </>
          )}
          {view === "week" && <WeekView date={cursor} />}
          {view === "month" && <MonthView date={cursor} />}
          {view === "agenda" && <AgendaView date={cursor} />}
        </div>
        {side}
      </div>

      <ApptEditor />
      <ApptSheet />
      <RouteSheet date={cursor} />
      <RemindersSheet />
      <BookingSheets />
      <RouteSheets />
    </div>
  );
}
