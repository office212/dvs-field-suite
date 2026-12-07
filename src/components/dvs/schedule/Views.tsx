import { AlertTriangle, BellRing, GripVertical, Plus, Repeat, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { cn } from "@/lib/cn";
import { todayISO } from "@/lib/dvs/calc";
import {
  addDaysISO,
  apptsBetween,
  apptsOn,
  dayWindow,
  blockedWindows,
  dayLoad,
  DEFAULT_DAY_END,
  durationOf,
  endMinutes,
  endTime,
  findConflicts,
  freeGaps,
  fromMinutes,
  holdsSlot,
  isAllDay,
  isDayOff,
  layoutColumns,
  monthGrid,
  nowMinutes,
  sameMonth,
  snapTo,
  startMinutes,
  timeOffOn,
  toMinutes,
  weekDays,
} from "@/lib/dvs/scheduling";
import { useDvs } from "@/lib/dvs/store";
import { localeOf, useTx } from "@/lib/dvs/tx";
import type { Appointment } from "@/lib/dvs/types";
import { Badge, EmptyState, Toggle, controlClass } from "../ui";
import { moveAppointment } from "./ApptSheet";
import { OffChips, offLabel } from "./Planner";
import { dayLabel, draftOn, STATUS_BLOCK, STATUS_DOT, STATUS_TONE, statusLabel, timeLabel } from "./common";

/** Hatched fill for blocked time, drawn with theme tokens. */
const HATCH = {
  backgroundImage: "repeating-linear-gradient(135deg, var(--color-surface-3) 0 6px, transparent 6px 12px)",
} as const;

const DRAG_STEP = 15;

function hoursText(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? (m ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`) : `${m}m`;
}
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
  const density = useScheduleUi((s) => s.density);
  const timeOff = useDvs((s) => s.settings.timeOff);
  const dayEnd = useDvs((s) => s.settings.dayEnd) || DEFAULT_DAY_END;
  const blocks = timeOffOn(timeOff, date);
  const blocked = blockedWindows(timeOff, date);
  const gaps = useMemo(
    () => (date < todayISO() ? [] : freeGaps(appointments, date, Math.max(toMinutes(dayStart || "08:00"), date === todayISO() ? Math.ceil(nowMinutes() / 15) * 15 : 0), toMinutes(dayEnd), blocked, 45)),
    [appointments, date, dayStart, dayEnd, blocked.join("|")],
  );
  const booked = live.reduce((sum, appt) => sum + durationOf(appt), 0);

  // Drag a block (mouse anywhere on it, touch by its grip) to move it; drag its bottom edge to change the length.
  const [drag, setDrag] = useState<{ id: string; mode: "move" | "size"; dy: number } | null>(null);
  const dragRef = useRef<{ id: string; mode: "move" | "size"; y0: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);

  // Every slot row stays a comfortable tap target, however short the slot.
  const pxPerMin = Math.max(1.2, 48 / slotMinutes) * (density === "compact" ? 0.6 : 1);
  const dragMinutes = (dy: number) => snapTo(dy / pxPerMin, DRAG_STEP);

  function beginDrag(event: ReactPointerEvent, appt: Appointment, mode: "move" | "size") {
    if (event.button !== 0) return;
    event.stopPropagation();
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
    dragRef.current = { id: appt.id, mode, y0: event.clientY, moved: false };
  }
  function onDragMove(event: ReactPointerEvent) {
    const d = dragRef.current;
    if (!d) return;
    const dy = event.clientY - d.y0;
    if (!d.moved && Math.abs(dy) < 6) return;
    d.moved = true;
    setDrag({ id: d.id, mode: d.mode, dy });
  }
  function endDrag(event: ReactPointerEvent) {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d || !d.moved) {
      setDrag(null);
      return;
    }
    suppressClick.current = true;
    setTimeout(() => (suppressClick.current = false), 0);
    const appt = live.find((a) => a.id === d.id);
    const delta = dragMinutes(event.clientY - d.y0);
    setDrag(null);
    if (!appt || delta === 0) return;
    if (d.mode === "move") {
      const next = Math.max(0, Math.min(24 * 60 - durationOf(appt), startMinutes(appt) + delta));
      moveAppointment(appt, date, fromMinutes(next), lang);
    } else {
      const length = Math.max(15, Math.min(600, durationOf(appt) + delta));
      useDvs.getState().upsert("appointments", { ...appt, durationMin: length });
    }
  }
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
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
        {live.length > 0 ? (
          <span>
            <span className="font-bold text-fg">{L("{n} visits", "{n} ביקורים", { n: live.length })}</span> · {hoursText(booked)} ·{" "}
            <span dir="ltr">
              {timeLabel(lang, live[0].time)}–{timeLabel(lang, endTime(live[live.length - 1]))}
            </span>
          </span>
        ) : null}
        <OffChips date={date} />
        <span className="flex-1" />
        <button
          type="button"
          className="min-h-9 rounded-lg px-2 font-semibold text-muted hover:bg-surface-2 hover:text-fg"
          onClick={() => useScheduleUi.getState().setDensity(density === "compact" ? "comfy" : "compact")}
        >
          {density === "compact" ? L("Roomy view", "תצוגה מרווחת") : L("Compact view", "תצוגה צפופה")}
        </button>
      </div>
      <div
        className="relative overflow-hidden rounded-xl border border-line bg-surface"
        style={{ height }}
        onPointerMove={onDragMove}
        onPointerUp={endDrag}
        onPointerCancel={() => {
          dragRef.current = null;
          setDrag(null);
        }}
      >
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

        {blocks.map((block) => {
          const from = isAllDay(block) ? start : Math.max(start, toMinutes(block.start));
          const to = isAllDay(block) ? end : Math.min(end, toMinutes(block.end));
          if (to <= from) return null;
          return (
            <div
              key={block.id}
              className="absolute end-1 flex items-start rounded-lg border border-dashed border-line px-2 py-1 text-xs font-bold text-muted"
              style={{ ...HATCH, top: (from - start) * pxPerMin + 1, height: (to - from) * pxPerMin - 2, insetInlineStart: GUTTER }}
            >
              <span className="rounded bg-surface px-1">{offLabel(lang, block)}</span>
            </div>
          );
        })}

        {live.map((appt) => {
          const place = columns.get(appt.id) ?? { col: 0, cols: 1 };
          const dragging = drag?.id === appt.id ? drag : null;
          const shift = dragging?.mode === "move" ? dragMinutes(dragging.dy) : 0;
          const grow = dragging?.mode === "size" ? dragMinutes(dragging.dy) : 0;
          const length = Math.max(15, durationOf(appt) + grow);
          const top = (startMinutes(appt) + shift - start) * pxPerMin;
          const blockHeight = Math.max(28, length * pxPerMin - 2);
          const clash = findConflicts(live, appt).length > 0;
          return (
            <div
              key={appt.id}
              className={cn("absolute", dragging && "z-20 opacity-90 shadow-pop")}
              style={{
                top: top + 1,
                height: blockHeight,
                insetInlineStart: `calc(${GUTTER} + (100% - ${GUTTER} - 0.5rem) * ${place.col / place.cols})`,
                width: `calc((100% - ${GUTTER} - 0.5rem) / ${place.cols} - 2px)`,
              }}
            >
              <button
                type="button"
                onClick={() => {
                  if (!suppressClick.current) openAppt(appt.id);
                }}
                onPointerDown={(event) => event.pointerType === "mouse" && beginDrag(event, appt, "move")}
                className={cn(
                  "size-full cursor-grab overflow-hidden rounded-lg border border-line border-s-4 px-2 py-1 pe-8 text-start shadow-sm active:cursor-grabbing",
                  STATUS_BLOCK[appt.status],
                )}
              >
                <span dir="ltr" className="flex items-center gap-1 font-mono text-[11px] text-muted">
                  {dragging
                    ? `${timeLabel(lang, fromMinutes(startMinutes(appt) + shift))}–${timeLabel(lang, fromMinutes(startMinutes(appt) + shift + length))}`
                    : `${timeLabel(lang, appt.time)}–${timeLabel(lang, endTime(appt))}`}
                  {clash ? <AlertTriangle className="size-3 text-warn" aria-label={L("Overlaps", "חופף")} /> : null}
                  {appt.seriesId ? <Repeat className="size-3" aria-label={L("Repeats", "חוזר")} /> : null}
                  {appt.remindedAt ? <BellRing className="size-3" aria-label={L("Reminded", "נשלחה תזכורת")} /> : null}
                </span>
                <span className="block truncate text-sm font-bold">{appt.clientName || appt.clientPhone || "—"}</span>
                {blockHeight > 64 && <span className="block truncate text-xs text-muted">{appt.clientAddress}</span>}
              </button>
              {/* Touch: drag by the grip, so the rest of the block still scrolls the page. */}
              <span
                role="presentation"
                className="absolute end-0.5 top-0.5 grid size-8 cursor-grab touch-none place-items-center rounded-md text-faint hover:bg-surface/70 hover:text-fg"
                onPointerDown={(event) => beginDrag(event, appt, "move")}
                title={L("Drag to move", "גרור כדי להזיז")}
              >
                <GripVertical className="size-4" />
              </span>
              <span
                role="presentation"
                className="absolute inset-x-2 bottom-0 h-2 cursor-ns-resize touch-none rounded-full hover:bg-accent/40"
                onPointerDown={(event) => beginDrag(event, appt, "size")}
                title={L("Drag to change the length", "גרור כדי לשנות משך")}
              />
            </div>
          );
        })}

        {showNow && (
          <div className="pointer-events-none absolute inset-x-0 z-10 flex items-center" style={{ top: (now - start) * pxPerMin }}>
            <span dir="ltr" className="ms-0.5 rounded bg-danger px-1 font-mono text-[10px] leading-4 font-bold text-surface">
              {timeLabel(lang, fromMinutes(now))}
            </span>
            <span className="size-2.5 rounded-full bg-danger" />
            <span className="h-0.5 flex-1 bg-danger" />
          </div>
        )}
      </div>

      {all.length === 0 && (
        <p className="text-center text-sm text-muted">{L("Nothing booked. Tap a time to add one.", "אין תורים. הקש על שעה כדי להוסיף.")}</p>
      )}

      {gaps.length > 0 && live.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-bold tracking-widest text-faint uppercase">{L("Open", "פנוי")}</span>
          {gaps.map(([a, b]) => (
            <button
              key={a}
              type="button"
              onClick={() => edit(draftOn(date, { time: fromMinutes(a) }), true)}
              className="inline-flex min-h-9 items-center gap-1 rounded-full border border-dashed border-ok/60 bg-ok-soft px-3 text-xs font-semibold text-ok"
            >
              <span dir="ltr">
                {timeLabel(lang, fromMinutes(a))}–{timeLabel(lang, fromMinutes(b))}
              </span>
              <span className="opacity-70">· {hoursText(b - a)}</span>
            </button>
          ))}
        </div>
      ) : null}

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
              {appt.cancelReason ? <span className="text-xs text-muted">· {appt.cancelReason}</span> : null}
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

function ApptRow({ appt, compact, clash }: { appt: Appointment; compact?: boolean; clash?: boolean }) {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const openAppt = useScheduleUi((s) => s.openAppt);
  return (
    <button
      type="button"
      draggable={appt.status !== "done"}
      onDragStart={(event) => {
        event.dataTransfer.setData("text/dvs-appt", appt.id);
        event.dataTransfer.effectAllowed = "move";
      }}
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
        {clash ? <AlertTriangle className="size-3.5 text-warn" aria-label={L("Overlaps", "חופף")} /> : null}
        {appt.seriesId ? <Repeat className="size-3 text-faint" aria-label={L("Repeats", "חוזר")} /> : null}
        {!compact && appt.status !== "booked" && <Badge tone={STATUS_TONE[appt.status]}>{statusLabel(lang, appt.status)}</Badge>}
      </span>
      <span className="w-full truncate text-sm font-bold">{appt.clientName || appt.clientPhone || "—"}</span>
      {!compact && appt.clientAddress && <span className="w-full truncate text-xs text-muted">{appt.clientAddress}</span>}
      {!holdsSlot(appt) && appt.cancelReason ? <span className="w-full truncate text-xs text-muted no-underline">{appt.cancelReason}</span> : null}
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
  const dayStart = useDvs((s) => s.settings.dayStart);
  const dayEnd = useDvs((s) => s.settings.dayEnd) || DEFAULT_DAY_END;
  const timeOff = useDvs((s) => s.settings.timeOff);
  const [over, setOver] = useState<string | null>(null);
  useMinuteTick();
  const today = todayISO();
  const days = weekDays(date);
  const now = nowMinutes();

  function drop(day: string, id: string) {
    const appt = useDvs.getState().appointments.find((a) => a.id === id);
    if (!appt || appt.date === day) return;
    moveAppointment(appt, day, appt.time, lang);
  }

  return (
    <div className="grid gap-2 lg:grid-cols-7">
      {days.map((day) => {
        const list = apptsOn(appointments, day);
        const live = list.filter(holdsSlot);
        const d = Number(day.slice(8));
        const load = dayLoad(appointments, day, dayStart, dayEnd);
        const off = isDayOff(timeOff, day);
        const nowAt = day === today ? live.findIndex((a) => startMinutes(a) >= now) : -2;
        return (
          <div
            key={day}
            onDragOver={(event) => {
              if (!event.dataTransfer.types.includes("text/dvs-appt")) return;
              event.preventDefault();
              setOver(day);
            }}
            onDragLeave={() => setOver((cur) => (cur === day ? null : cur))}
            onDrop={(event) => {
              event.preventDefault();
              setOver(null);
              drop(day, event.dataTransfer.getData("text/dvs-appt"));
            }}
            className={cn(
              "rounded-xl border bg-surface p-2 transition-colors lg:min-h-48",
              day === today ? "border-accent" : "border-line",
              day < today && "opacity-80",
              over === day && "border-dashed border-accent bg-accent-soft",
            )}
            style={off ? HATCH : undefined}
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
            {/* How full the day is */}
            <div className="mb-1.5 flex items-center gap-2 px-1" title={L("{h} booked", "{h} תפוס", { h: hoursText(load.minutes) })}>
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3">
                <span
                  className={cn("block h-full rounded-full", load.ratio >= 0.85 ? "bg-danger" : load.ratio >= 0.5 ? "bg-accent" : "bg-ok")}
                  style={{ width: `${Math.min(100, Math.round(load.ratio * 100))}%` }}
                />
              </span>
              <span className="font-mono text-[10px] text-faint">{load.minutes ? hoursText(load.minutes) : ""}</span>
            </div>
            <div className="mb-1">
              <OffChips date={day} />
            </div>
            {list.length > 0 ? (
              <div className="space-y-1.5">
                {list.map((appt) => {
                  const idx = live.indexOf(appt);
                  return (
                    <div key={appt.id}>
                      {idx >= 0 && idx === nowAt ? <NowDivider /> : null}
                      <ApptRow appt={appt} compact clash={findConflicts(live, appt).length > 0} />
                    </div>
                  );
                })}
                {day === today && nowAt === -1 && live.length > 0 ? <NowDivider /> : null}
              </div>
            ) : (
              <p className="px-1 pb-1 text-xs text-faint">{off ? L("Day off", "יום חופש") : L("Free", "פנוי")}</p>
            )}
          </div>
        );
      })}
    </div>
  );
}

function NowDivider() {
  const lang = useDvs((s) => s.settings.uiLang);
  return (
    <div className="my-1 flex items-center gap-1" aria-hidden="true">
      <span dir="ltr" className="rounded bg-danger px-1 font-mono text-[10px] font-bold text-surface">
        {timeLabel(lang, fromMinutes(nowMinutes()))}
      </span>
      <span className="h-0.5 flex-1 rounded-full bg-danger" />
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
  const timeOff = useDvs((s) => s.settings.timeOff);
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
          const off = isDayOff(timeOff, day);
          return (
            <button
              key={day}
              type="button"
              onClick={() => showDay(day)}
              aria-label={`${dayLabel(lang, day)}${live.length ? ` · ${live.length}` : ""}${off ? ` · ${offLabel(lang, timeOffOn(timeOff, day)[0])}` : ""}`}
              className={cn(
                "flex min-h-14 min-w-0 flex-col items-center justify-start gap-1 rounded-lg border p-1 sm:min-h-20",
                day === date ? "border-accent" : "border-transparent",
                day === today ? "bg-accent-soft" : "bg-surface-2",
                !sameMonth(day, date) && "opacity-40",
              )}
              style={off && day !== today ? HATCH : undefined}
            >
              <span className={cn("font-mono text-sm", day === today ? "font-extrabold text-accent" : "font-semibold")}>{Number(day.slice(8))}</span>
              {live.length > 0 && (
                <>
                  <span className="flex flex-wrap justify-center gap-0.5">
                    {list.slice(0, 4).map((appt) => (
                      <span key={appt.id} className={cn("size-1.5 rounded-full", STATUS_DOT[appt.status])} />
                    ))}
                  </span>
                  <span className="hidden w-full space-y-0.5 lg:block">
                    {live.slice(0, 2).map((appt) => (
                      <span key={appt.id} className="block truncate rounded bg-surface px-1 text-start text-[10px] font-semibold text-muted">
                        {appt.clientName.split(/\s+/)[0] || timeLabel(lang, appt.time)}
                      </span>
                    ))}
                  </span>
                  <span className="hidden font-mono text-[11px] text-muted sm:block lg:hidden">{live.length}</span>
                  {live.length > 2 ? <span className="hidden font-mono text-[10px] text-faint lg:block">+{live.length - 2}</span> : null}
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
  const [query, setQuery] = useState("");
  const to = addDaysISO(date, days - 1);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const digits = q.replace(/\D/g, "");
    const hit = (appt: Appointment) =>
      !q ||
      [appt.clientName, appt.clientAddress, appt.note].some((f) => f.toLowerCase().includes(q)) ||
      (digits.length >= 3 && appt.clientPhone.replace(/\D/g, "").includes(digits));
    const list = apptsBetween(appointments, date, to).filter((appt) => (showOff || holdsSlot(appt)) && hit(appt));
    const map = new Map<string, Appointment[]>();
    for (const appt of list) map.set(appt.date, [...(map.get(appt.date) ?? []), appt]);
    return [...map.entries()];
  }, [appointments, date, to, showOff, query]);

  const later = appointments.filter((appt) => appt.date > to && holdsSlot(appt)).length;

  return (
    <div className="space-y-3">
      <label className="relative block">
        <span className="sr-only">{L("Search appointments", "חיפוש תורים")}</span>
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
        <input
          type="search"
          className={cn(controlClass, "ps-9")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={L("Client, phone, address or note", "לקוח, טלפון, כתובת או הערה")}
        />
      </label>
      <div className="rounded-xl border border-line bg-surface px-3">
        <Toggle on={showOff} onChange={setShowOff} label={L("Show cancelled and no-shows", "הצג מבוטלים ולא הגיעו")} />
      </div>
      {groups.length === 0 && query.trim() ? (
        <EmptyState title={L("No matching appointments", "אין תורים מתאימים")} />
      ) : groups.length === 0 ? (
        <EmptyState title={L("Nothing booked ahead", "אין תורים קדימה")} body={L("Due clients on the side are a good place to start.", "לקוחות שהגיע זמנם הם מקום טוב להתחיל.")} />
      ) : (
        groups.map(([day, list]) => (
          <section key={day}>
            <button type="button" onClick={() => showDay(day)} className="mb-1.5 flex min-h-11 items-center gap-2 text-start">
              <span className="text-sm font-extrabold">{dayLabel(lang, day)}</span>
              {day === todayISO() && <Badge tone="accent">{L("Today", "היום")}</Badge>}
              <span className="text-xs text-faint">
                · {list.length} · {hoursText(list.filter(holdsSlot).reduce((sum, a) => sum + durationOf(a), 0))}
              </span>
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
