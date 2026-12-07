import { Plus } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import { todayISO } from "@/lib/dvs/calc";
import {
  addDaysISO,
  apptsBetween,
  apptsOn,
  dayWindow,
  endMinutes,
  endTime,
  fromMinutes,
  holdsSlot,
  layoutColumns,
  monthGrid,
  nowMinutes,
  sameMonth,
  startMinutes,
  weekDays,
} from "@/lib/dvs/scheduling";
import { useDvs } from "@/lib/dvs/store";
import { localeOf, useTx } from "@/lib/dvs/tx";
import type { Appointment } from "@/lib/dvs/types";
import { Badge, EmptyState, Toggle } from "../ui";
import { dayLabel, draftOn, STATUS_BLOCK, STATUS_DOT, STATUS_TONE, statusLabel, timeLabel } from "./common";
import { useScheduleUi } from "./state";

/** Re-render once a minute so the now-line and "today" stay current. */
function useMinuteTick() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 60_000);
    return () => clearInterval(id);
  }, []);
}

/* ------------------------------------------------------------------ */
/* Day: a timeline from settings.dayStart on the slot grid             */
/* ------------------------------------------------------------------ */

const GUTTER = "3.75rem";

export function DayView({ date }: { date: string }) {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const dayStart = useDvs((s) => s.settings.dayStart);
  const slotSetting = useDvs((s) => s.settings.slotMinutes);
  const slotMinutes = Math.max(15, slotSetting || 60);
  const appointments = useDvs((s) => s.appointments);
  const edit = useScheduleUi((s) => s.edit);
  const openAppt = useScheduleUi((s) => s.openAppt);
  useMinuteTick();

  const all = useMemo(() => apptsOn(appointments, date), [appointments, date]);
  const live = useMemo(() => all.filter(holdsSlot), [all]);
  const off = all.filter((appt) => !holdsSlot(appt));
  const columns = useMemo(() => layoutColumns(live), [live]);
  const { start, end } = dayWindow(dayStart, live);

  // Every slot row stays a comfortable tap target, however short the slot.
  const pxPerMin = Math.max(1.2, 48 / slotMinutes);
  const height = (end - start) * pxPerMin;
  const slots: number[] = [];
  for (let t = start; t < end; t += slotMinutes) slots.push(t);
  const hours: number[] = [];
  for (let t = Math.ceil(start / 60) * 60; t < end; t += 60) hours.push(t);

  const isToday = date === todayISO();
  const now = nowMinutes();
  const showNow = isToday && now >= start && now <= end;

  return (
    <div className="space-y-3">
      <div className="relative overflow-hidden rounded-xl border border-line bg-surface" style={{ height }}>
        {/* Tap an empty slot to book it */}
        {slots.map((t) => (
          <button
            key={t}
            type="button"
            aria-label={L("Book {t}", "קבע ב־{t}", { t: timeLabel(lang, fromMinutes(t)) })}
            onClick={() => edit(draftOn(date, { time: fromMinutes(t) }), true)}
            className="group absolute inset-x-0 border-t border-line/60 hover:bg-surface-2"
            style={{ top: (t - start) * pxPerMin, height: slotMinutes * pxPerMin }}
          >
            <Plus className="absolute end-2 top-1 size-4 text-faint opacity-0 group-hover:opacity-100" />
          </button>
        ))}
        {hours.map((t) => (
          <span
            key={t}
            dir="ltr"
            className="pointer-events-none absolute start-1.5 font-mono text-[11px] text-faint"
            style={{ top: (t - start) * pxPerMin + 2 }}
          >
            {timeLabel(lang, fromMinutes(t))}
          </span>
        ))}

        {live.map((appt) => {
          const place = columns.get(appt.id) ?? { col: 0, cols: 1 };
          const top = (startMinutes(appt) - start) * pxPerMin;
          const blockHeight = Math.max(28, (endMinutes(appt) - startMinutes(appt)) * pxPerMin - 2);
          return (
            <button
              key={appt.id}
              type="button"
              onClick={() => openAppt(appt.id)}
              className={cn(
                "absolute overflow-hidden rounded-lg border border-line border-s-4 px-2 py-1 text-start shadow-sm",
                STATUS_BLOCK[appt.status],
              )}
              style={{
                top: top + 1,
                height: blockHeight,
                insetInlineStart: `calc(${GUTTER} + (100% - ${GUTTER} - 0.5rem) * ${place.col / place.cols})`,
                width: `calc((100% - ${GUTTER} - 0.5rem) / ${place.cols} - 2px)`,
              }}
            >
              <span dir="ltr" className="block font-mono text-[11px] text-muted">
                {timeLabel(lang, appt.time)}–{timeLabel(lang, endTime(appt))}
              </span>
              <span className="block truncate text-sm font-bold">{appt.clientName || appt.clientPhone || "—"}</span>
              {blockHeight > 64 && <span className="block truncate text-xs text-muted">{appt.clientAddress}</span>}
            </button>
          );
        })}

        {showNow && (
          <div className="pointer-events-none absolute inset-x-0 z-10 flex items-center" style={{ top: (now - start) * pxPerMin }}>
            <span className="ms-12 size-2.5 rounded-full bg-danger" />
            <span className="h-0.5 flex-1 bg-danger" />
          </div>
        )}
      </div>

      {all.length === 0 && (
        <p className="text-center text-sm text-muted">{L("Nothing booked. Tap a time to add one.", "אין תורים. הקש על שעה כדי להוסיף.")}</p>
      )}

      {off.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {off.map((appt) => (
            <button
              key={appt.id}
              type="button"
              onClick={() => openAppt(appt.id)}
              className="flex min-h-11 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm"
            >
              <Badge tone={STATUS_TONE[appt.status]}>{statusLabel(lang, appt.status)}</Badge>
              <span dir="ltr" className="font-mono text-xs text-muted">
                {timeLabel(lang, appt.time)}
              </span>
              <span className="font-semibold">{appt.clientName || "—"}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Shared compact card                                                 */
/* ------------------------------------------------------------------ */

function ApptRow({ appt, compact }: { appt: Appointment; compact?: boolean }) {
  const lang = useDvs((s) => s.settings.uiLang);
  const openAppt = useScheduleUi((s) => s.openAppt);
  return (
    <button
      type="button"
      onClick={() => openAppt(appt.id)}
      className={cn(
        "flex min-h-11 w-full flex-col items-start rounded-lg border border-line border-s-4 px-2.5 py-1.5 text-start",
        STATUS_BLOCK[appt.status],
      )}
    >
      <span className="flex w-full items-center gap-2">
        <span dir="ltr" className="font-mono text-xs font-semibold text-muted">
          {timeLabel(lang, appt.time)}
        </span>
        {!compact && appt.status !== "booked" && <Badge tone={STATUS_TONE[appt.status]}>{statusLabel(lang, appt.status)}</Badge>}
      </span>
      <span className="w-full truncate text-sm font-bold">{appt.clientName || appt.clientPhone || "—"}</span>
      {!compact && appt.clientAddress && <span className="w-full truncate text-xs text-muted">{appt.clientAddress}</span>}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Week: seven columns on wide screens, stacked days on a phone        */
/* ------------------------------------------------------------------ */

export function WeekView({ date }: { date: string }) {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const appointments = useDvs((s) => s.appointments);
  const showDay = useScheduleUi((s) => s.showDay);
  const edit = useScheduleUi((s) => s.edit);
  useMinuteTick();
  const today = todayISO();
  const days = weekDays(date);

  return (
    <div className="grid gap-2 lg:grid-cols-7">
      {days.map((day) => {
        const list = apptsOn(appointments, day);
        const d = Number(day.slice(8));
        return (
          <div
            key={day}
            className={cn(
              "rounded-xl border bg-surface p-2 lg:min-h-48",
              day === today ? "border-accent" : "border-line",
              day < today && "opacity-80",
            )}
          >
            <div className="mb-1.5 flex items-center justify-between gap-1">
              <button type="button" onClick={() => showDay(day)} className="flex min-h-11 items-center gap-2 text-start">
                <span className={cn("grid size-8 place-items-center rounded-full font-mono text-sm font-bold", day === today ? "bg-accent text-ink" : "bg-surface-2")}>
                  {d}
                </span>
                <span className="text-sm font-semibold lg:hidden">{dayLabel(lang, day)}</span>
                <span className="hidden text-xs font-semibold text-muted lg:inline">
                  {new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, d).toLocaleDateString(localeOf(lang), { weekday: "short" })}
                </span>
              </button>
              <button
                type="button"
                aria-label={L("New appointment", "תור חדש")}
                onClick={() => edit(draftOn(day), true)}
                className="grid size-11 place-items-center rounded-lg text-muted hover:text-accent"
              >
                <Plus className="size-4" />
              </button>
            </div>
            {list.length > 0 ? (
              <div className="space-y-1.5">
                {list.map((appt) => (
                  <ApptRow key={appt.id} appt={appt} compact />
                ))}
              </div>
            ) : (
              <p className="px-1 pb-1 text-xs text-faint">{L("Free", "פנוי")}</p>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Month: a calendar grid with counts; tap a day to open it            */
/* ------------------------------------------------------------------ */

export function MonthView({ date }: { date: string }) {
  const lang = useDvs((s) => s.settings.uiLang);
  const appointments = useDvs((s) => s.appointments);
  const showDay = useScheduleUi((s) => s.showDay);
  const today = todayISO();
  const cells = useMemo(() => monthGrid(date), [date]);
  const byDay = useMemo(() => {
    const map = new Map<string, Appointment[]>();
    for (const appt of apptsBetween(appointments, cells[0], cells[cells.length - 1])) {
      const list = map.get(appt.date) ?? [];
      list.push(appt);
      map.set(appt.date, list);
    }
    return map;
  }, [appointments, cells]);

  return (
    <div className="rounded-xl border border-line bg-surface p-2">
      <div className="mb-1 grid grid-cols-7 text-center text-[11px] font-bold tracking-wide text-faint uppercase">
        {cells.slice(0, 7).map((day) => (
          <span key={day}>{new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8))).toLocaleDateString(localeOf(lang), { weekday: "narrow" })}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((day) => {
          const list = byDay.get(day) ?? [];
          const live = list.filter(holdsSlot);
          return (
            <button
              key={day}
              type="button"
              onClick={() => showDay(day)}
              className={cn(
                "flex min-h-14 flex-col items-center justify-start gap-1 rounded-lg border p-1 sm:min-h-20",
                day === date ? "border-accent" : "border-transparent",
                day === today ? "bg-accent-soft" : "bg-surface-2",
                !sameMonth(day, date) && "opacity-40",
              )}
            >
              <span className={cn("font-mono text-sm", day === today ? "font-extrabold text-accent" : "font-semibold")}>{Number(day.slice(8))}</span>
              {live.length > 0 && (
                <>
                  <span className="flex flex-wrap justify-center gap-0.5">
                    {list.slice(0, 4).map((appt) => (
                      <span key={appt.id} className={cn("size-1.5 rounded-full", STATUS_DOT[appt.status])} />
                    ))}
                  </span>
                  <span className="hidden font-mono text-[11px] text-muted sm:block">{live.length}</span>
                </>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Agenda: what's coming, grouped by day                               */
/* ------------------------------------------------------------------ */

export function AgendaView({ date }: { date: string }) {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const appointments = useDvs((s) => s.appointments);
  const showDay = useScheduleUi((s) => s.showDay);
  const [days, setDays] = useState(60);
  const [showOff, setShowOff] = useState(false);
  const to = addDaysISO(date, days - 1);

  const groups = useMemo(() => {
    const list = apptsBetween(appointments, date, to).filter((appt) => showOff || holdsSlot(appt));
    const map = new Map<string, Appointment[]>();
    for (const appt of list) map.set(appt.date, [...(map.get(appt.date) ?? []), appt]);
    return [...map.entries()];
  }, [appointments, date, to, showOff]);

  const later = appointments.filter((appt) => appt.date > to && holdsSlot(appt)).length;

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-line bg-surface px-3">
        <Toggle on={showOff} onChange={setShowOff} label={L("Show cancelled and no-shows", "הצג מבוטלים ולא הגיעו")} />
      </div>
      {groups.length === 0 ? (
        <EmptyState title={L("Nothing booked ahead", "אין תורים קדימה")} body={L("Due clients on the side are a good place to start.", "לקוחות שהגיע זמנם הם מקום טוב להתחיל.")} />
      ) : (
        groups.map(([day, list]) => (
          <section key={day}>
            <button type="button" onClick={() => showDay(day)} className="mb-1.5 flex min-h-11 items-center gap-2 text-start">
              <span className="text-sm font-extrabold">{dayLabel(lang, day)}</span>
              {day === todayISO() && <Badge tone="accent">{L("Today", "היום")}</Badge>}
              <span className="text-xs text-faint">· {list.length}</span>
            </button>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {list.map((appt) => (
                <ApptRow key={appt.id} appt={appt} />
              ))}
            </div>
          </section>
        ))
      )}
      {later > 0 && (
        <button type="button" onClick={() => setDays((n) => n + 60)} className="min-h-11 w-full rounded-lg border border-dashed border-line text-sm font-semibold text-muted">
          {L("{n} more after {d}", "עוד {n} אחרי {d}", { n: later, d: dayLabel(lang, to, "short") })}
        </button>
      )}
    </div>
  );
}
