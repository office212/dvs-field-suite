import { CalendarOff, ChevronLeft, ChevronRight, Clock, ListPlus, Phone, Trash2, UserPlus } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { formatMonthYear, todayISO, uid } from "@/lib/dvs/calc";
import {
  addMonthsClamped,
  BUFFER_PRESETS,
  dayLoad,
  DEFAULT_DAY_END,
  holdsSlot,
  isAllDay,
  isDayOff,
  monthGrid,
  sameMonth,
  telUrl,
  timeOffOn,
  toMinutes,
} from "@/lib/dvs/scheduling";
import { useDvs } from "@/lib/dvs/store";
import { localeOf, useTx } from "@/lib/dvs/tx";
import type { Appointment, TimeOff, UiLang, WaitItem } from "@/lib/dvs/types";
import { Badge, Btn, EmptyState, Field, Section, Segment, Sheet, controlClass } from "../ui";
import { dayLabel, draftOn, timeLabel } from "./common";
import { useScheduleUi } from "./state";

/* ------------------------------------------------------------------ */
/* Mini month picker                                                   */
/* ------------------------------------------------------------------ */

/** Small month calendar for the side column: dots for booked days, a line through days off. */
export function MiniMonth({ cursor, onPick }: { cursor: string; onPick: (iso: string) => void }) {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const appointments = useDvs((s) => s.appointments);
  const timeOff = useDvs((s) => s.settings.timeOff);
  const dayStart = useDvs((s) => s.settings.dayStart);
  const dayEnd = useDvs((s) => s.settings.dayEnd);
  const [month, setMonth] = useState(cursor);
  // Follow the main view when it moves to another month.
  const [seen, setSeen] = useState(cursor);
  if (seen !== cursor) {
    setSeen(cursor);
    if (!sameMonth(cursor, month)) setMonth(cursor);
  }
  const cells = useMemo(() => monthGrid(month), [month]);
  const today = todayISO();
  const locale = localeOf(lang);

  return (
    <Section
      title={formatMonthYear(month, locale)}
      action={
        <div className="flex gap-1">
          <button
            type="button"
            aria-label={L("Previous month", "החודש הקודם")}
            className="grid size-9 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-fg"
            onClick={() => setMonth(addMonthsClamped(month, -1))}
          >
            <ChevronLeft className="size-4 rtl:rotate-180" />
          </button>
          <button
            type="button"
            aria-label={L("Next month", "החודש הבא")}
            className="grid size-9 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-fg"
            onClick={() => setMonth(addMonthsClamped(month, 1))}
          >
            <ChevronRight className="size-4 rtl:rotate-180" />
          </button>
        </div>
      }
    >
      <div className="grid grid-cols-7 text-center text-[10px] font-bold text-faint uppercase">
        {cells.slice(0, 7).map((day) => (
          <span key={day}>{new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8))).toLocaleDateString(locale, { weekday: "narrow" })}</span>
        ))}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-0.5">
        {cells.map((day) => {
          const load = dayLoad(appointments, day, dayStart, dayEnd || DEFAULT_DAY_END);
          const off = isDayOff(timeOff, day);
          return (
            <button
              key={day}
              type="button"
              onClick={() => onPick(day)}
              aria-label={dayLabel(lang, day)}
              aria-current={day === cursor ? "date" : undefined}
              className={cn(
                "relative grid h-9 place-items-center rounded-md font-mono text-xs",
                !sameMonth(day, month) && "opacity-35",
                day === cursor ? "bg-navy text-surface" : day === today ? "bg-accent-soft font-bold text-accent" : "hover:bg-surface-2",
                off && day !== cursor && "text-faint line-through",
              )}
            >
              {Number(day.slice(8))}
              {load.minutes > 0 ? (
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute bottom-1 h-1 rounded-full",
                    day === cursor ? "bg-surface" : load.ratio >= 0.85 ? "bg-danger" : load.ratio >= 0.5 ? "bg-accent" : "bg-ok",
                  )}
                  style={{ width: `${Math.max(4, Math.min(1, load.ratio) * 22)}px` }}
                />
              ) : null}
            </button>
          );
        })}
      </div>
      <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-faint">
        <span className="inline-flex items-center gap-1">
          <span className="h-1 w-3 rounded-full bg-ok" /> {L("light", "קל")}
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-1 w-3 rounded-full bg-accent" /> {L("busy", "עמוס")}
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-1 w-3 rounded-full bg-danger" /> {L("full", "מלא")}
        </span>
      </p>
    </Section>
  );
}

/* ------------------------------------------------------------------ */
/* Working hours + travel padding                                      */
/* ------------------------------------------------------------------ */

export function HoursCard() {
  const L = useTx();
  const settings = useDvs((s) => s.settings);
  const patchSettings = useDvs((s) => s.patchSettings);
  const openPanel = useScheduleUi((s) => s.openPanel);
  const buffer = settings.travelBufferMin ?? 0;
  const offCount = (settings.timeOff ?? []).filter((b) => (b.to || b.from) >= todayISO()).length;
  const waiting = (settings.waitlist ?? []).length;

  return (
    <Section title={L("Hours & padding", "שעות ומרווחים")} icon={<Clock />}>
      <div className="grid gap-2">
        <Field label={L("Day starts", "תחילת יום")}>
          <input
            dir="ltr"
            type="time"
            step={900}
            className={controlClass}
            value={settings.dayStart || "08:00"}
            onChange={(event) => event.target.value && patchSettings({ dayStart: event.target.value })}
          />
        </Field>
        <Field label={L("Last booking ends", "סיום אחרון")}>
          <input
            dir="ltr"
            type="time"
            step={900}
            className={controlClass}
            value={settings.dayEnd || DEFAULT_DAY_END}
            onChange={(event) => {
              const v = event.target.value;
              if (!v) return;
              if (toMinutes(v) <= toMinutes(settings.dayStart || "08:00")) {
                toast.error(L("The day has to end after it starts.", "סוף היום צריך להיות אחרי ההתחלה."));
                return;
              }
              patchSettings({ dayEnd: v });
            }}
          />
        </Field>
      </div>
      <p className="mt-3 mb-1.5 text-sm font-medium text-muted">{L("Travel padding between visits", "זמן נסיעה בין ביקורים")}</p>
      <div dir="ltr" className="grid grid-cols-5 gap-1">
        {BUFFER_PRESETS.map((minutes) => (
          <button
            key={minutes}
            type="button"
            aria-pressed={buffer === minutes}
            onClick={() => patchSettings({ travelBufferMin: minutes })}
            className={cn(
              "min-h-10 rounded-lg border font-mono text-xs font-semibold",
              buffer === minutes ? "border-accent bg-accent text-ink" : "border-line bg-surface-2 text-muted",
            )}
          >
            {minutes ? `${minutes}m` : L("off", "אין")}
          </button>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Btn size="sm" className="h-11" onClick={() => openPanel("timeoff")}>
          <CalendarOff className="size-4" />
          {L("Time off", "חופש")}
          {offCount ? <span className="font-mono text-xs text-muted">{offCount}</span> : null}
        </Btn>
        <Btn size="sm" className="h-11" onClick={() => openPanel("waitlist")}>
          <ListPlus className="size-4" />
          {L("Waitlist", "המתנה")}
          {waiting ? <Badge tone="accent">{waiting}</Badge> : null}
        </Btn>
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------------ */
/* Time off                                                            */
/* ------------------------------------------------------------------ */

const OFF_PRESETS: { en: string; he: string; start: string; end: string }[] = [
  { en: "Day off", he: "יום חופש", start: "", end: "" },
  { en: "Lunch", he: "צהריים", start: "12:30", end: "13:15" },
  { en: "Supply run", he: "איסוף ציוד", start: "07:00", end: "08:30" },
  { en: "Vacation", he: "חופשה", start: "", end: "" },
];

export function offLabel(lang: UiLang, block: TimeOff) {
  if (isAllDay(block)) return block.label || (lang === "he" ? "חופש" : "Off");
  return `${block.label || (lang === "he" ? "חסום" : "Blocked")} · ${timeLabel(lang, block.start)}–${timeLabel(lang, block.end)}`;
}

export function TimeOffSheet({ date }: { date: string }) {
  const panel = useScheduleUi((s) => s.panel);
  if (panel !== "timeoff") return null;
  return <TimeOffBody date={date} />;
}

function TimeOffBody({ date }: { date: string }) {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const timeOff = useDvs((s) => s.settings.timeOff) ?? [];
  const appointments = useDvs((s) => s.appointments);
  const patchSettings = useDvs((s) => s.patchSettings);
  const openPanel = useScheduleUi((s) => s.openPanel);
  const [draft, setDraft] = useState<TimeOff>(() => ({ id: uid("off"), from: date < todayISO() ? todayISO() : date, to: "", start: "", end: "", label: "" }));
  const [allDay, setAllDay] = useState(true);
  const today = todayISO();
  const upcoming = [...timeOff].filter((b) => (b.to || b.from) >= today).sort((a, b) => a.from.localeCompare(b.from));
  const past = timeOff.length - upcoming.length;

  const clash = useMemo(() => {
    const to = draft.to || draft.from;
    return appointments.filter((appt) => {
      if (!holdsSlot(appt) || appt.status === "done" || appt.date < draft.from || appt.date > to) return false;
      if (allDay || !draft.start || !draft.end) return true;
      const s = toMinutes(appt.time);
      return s < toMinutes(draft.end) && toMinutes(draft.start) < s + (appt.durationMin || 60);
    });
  }, [appointments, draft, allDay]);

  function add() {
    if (!draft.from) return;
    const to = draft.to && draft.to >= draft.from ? draft.to : draft.from;
    if (!allDay && (!draft.start || !draft.end || toMinutes(draft.end) <= toMinutes(draft.start))) {
      toast.error(L("Pick a start and an end time.", "בחר שעת התחלה וסיום."));
      return;
    }
    const block: TimeOff = { ...draft, to, start: allDay ? "" : draft.start, end: allDay ? "" : draft.end, label: draft.label.trim() };
    patchSettings({ timeOff: [...timeOff, block] });
    toast.success(L("Blocked: {d}", "נחסם: {d}", { d: dayLabel(lang, block.from, "short") }));
    setDraft({ id: uid("off"), from: block.from, to: "", start: "", end: "", label: "" });
  }

  function remove(id: string) {
    patchSettings({ timeOff: timeOff.filter((b) => b.id !== id) });
  }

  return (
    <Sheet open onClose={() => openPanel(null)} title={L("Time off & blocked hours", "חופש ושעות חסומות")} wide>
      <div className="space-y-4">
        <p className="text-sm text-muted">
          {L(
            "Blocked time is skipped by free-slot suggestions and the booking link, and shows on the calendar.",
            "זמן חסום לא מוצע כחלון פנוי ולא בקישור ההזמנה, ומופיע ביומן.",
          )}
        </p>
        <div className="flex flex-wrap gap-1.5">
          {OFF_PRESETS.map((p) => (
            <button
              key={p.en}
              type="button"
              onClick={() => {
                setAllDay(!p.start);
                setDraft((d) => ({ ...d, label: lang === "he" ? p.he : p.en, start: p.start, end: p.end }));
              }}
              className="min-h-11 rounded-lg border border-line bg-surface-2 px-3 text-xs font-semibold text-muted hover:text-fg"
            >
              {lang === "he" ? p.he : p.en}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={L("From", "מתאריך")}>
            <input dir="ltr" type="date" className={controlClass} value={draft.from} min={today} onChange={(e) => setDraft({ ...draft, from: e.target.value })} />
          </Field>
          <Field label={L("To (optional)", "עד (לא חובה)")}>
            <input dir="ltr" type="date" className={controlClass} value={draft.to} min={draft.from} onChange={(e) => setDraft({ ...draft, to: e.target.value })} />
          </Field>
        </div>
        <Segment
          label={L("Length", "משך")}
          value={allDay ? "all" : "hours"}
          onChange={(v) => setAllDay(v === "all")}
          options={[
            { id: "all", label: L("All day", "כל היום") },
            { id: "hours", label: L("Some hours", "כמה שעות") },
          ]}
        />
        {!allDay ? (
          <div className="grid grid-cols-2 gap-3">
            <Field label={L("Start", "התחלה")}>
              <input dir="ltr" type="time" step={300} className={controlClass} value={draft.start} onChange={(e) => setDraft({ ...draft, start: e.target.value })} />
            </Field>
            <Field label={L("End", "סיום")}>
              <input dir="ltr" type="time" step={300} className={controlClass} value={draft.end} onChange={(e) => setDraft({ ...draft, end: e.target.value })} />
            </Field>
          </div>
        ) : null}
        <Field label={L("Label", "תיאור")}>
          <input className={controlClass} value={draft.label} placeholder={L("Dentist, kid's game, vacation…", "רופא, משחק של הילד, חופשה…")} onChange={(e) => setDraft({ ...draft, label: e.target.value })} />
        </Field>
        {clash.length > 0 ? (
          <p className="rounded-lg border border-warn bg-warn-soft px-3 py-2 text-sm text-warn">
            {L("{n} booked visits fall in this time. They stay booked; move them first.", "{n} ביקורים קבועים בזמן הזה. הם נשארים; כדאי להזיז אותם קודם.", { n: clash.length })}
          </p>
        ) : null}
        <Btn tone="accent" size="lg" className="w-full" onClick={add}>
          <CalendarOff className="size-4" />
          {L("Block this time", "חסום את הזמן")}
        </Btn>

        <div>
          <p className="mb-1.5 text-xs font-bold tracking-widest text-faint uppercase">{L("Coming up", "בקרוב")}</p>
          {upcoming.length === 0 ? (
            <p className="text-sm text-muted">{L("Nothing blocked ahead.", "אין זמן חסום קדימה.")}</p>
          ) : (
            <ul className="space-y-1.5">
              {upcoming.map((block) => (
                <li key={block.id} className="flex items-center gap-2 rounded-lg bg-surface-2 px-3 py-1.5">
                  <CalendarOff className="size-4 shrink-0 text-faint" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold">{offLabel(lang, block)}</span>
                    <span className="block text-xs text-muted">
                      {dayLabel(lang, block.from, "short")}
                      {block.to && block.to !== block.from ? ` – ${dayLabel(lang, block.to, "short")}` : ""}
                    </span>
                  </span>
                  <button
                    type="button"
                    aria-label={L("Remove", "הסר")}
                    className="grid size-11 place-items-center rounded-lg text-muted hover:text-danger"
                    onClick={() => remove(block.id)}
                  >
                    <Trash2 className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {past > 0 ? (
            <button
              type="button"
              className="mt-2 min-h-11 text-sm font-semibold text-muted hover:text-fg"
              onClick={() => patchSettings({ timeOff: upcoming })}
            >
              {L("Clear {n} past entries", "נקה {n} רשומות שעברו", { n: past })}
            </button>
          ) : null}
        </div>
      </div>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ */
/* Waitlist                                                            */
/* ------------------------------------------------------------------ */

export function waitMatches(item: WaitItem, date: string, time: string) {
  if (item.after && date < item.after) return false;
  const m = toMinutes(time);
  if (item.when === "morning") return m < 12 * 60;
  if (item.when === "afternoon") return m >= 12 * 60;
  return true;
}

/** Book a waitlist client into a slot that opened up, then drop them off the list. */
export function bookFromWaitlist(item: WaitItem, date: string, time?: string) {
  const ui = useScheduleUi.getState();
  ui.openPanel(null);
  ui.edit(
    {
      ...draftOn(date, { clientName: item.name, clientPhone: item.phone, clientAddress: item.address, note: item.note, ...(time ? { time } : {}) }),
    },
    true,
  );
  const s = useDvs.getState();
  s.patchSettings({ waitlist: (s.settings.waitlist ?? []).filter((w) => w.id !== item.id) });
}

/** After a cancellation: tell the tech who on the waitlist could take the freed slot. */
export function offerWaitlist(appt: Appointment, lang: UiLang) {
  const list = (useDvs.getState().settings.waitlist ?? []).filter((w) => waitMatches(w, appt.date, appt.time));
  if (appt.date < todayISO() || list.length === 0) return;
  const first = list[0];
  toast(lang === "he" ? `${list.length} בהמתנה יכולים לקחת את השעה` : `${list.length} on the waitlist could take this slot`, {
    description: first.name || first.phone,
    action: {
      label: lang === "he" ? "קבע" : "Book them",
      onClick: () => bookFromWaitlist(first, appt.date, appt.time),
    },
    duration: 9000,
  });
}

export function WaitlistSheet({ date }: { date: string }) {
  const panel = useScheduleUi((s) => s.panel);
  if (panel !== "waitlist") return null;
  return <WaitlistBody date={date} />;
}

function WaitlistBody({ date }: { date: string }) {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const waitlist = useDvs((s) => s.settings.waitlist) ?? [];
  const patchSettings = useDvs((s) => s.patchSettings);
  const openPanel = useScheduleUi((s) => s.openPanel);
  const blank = (): WaitItem => ({ id: uid("wl"), createdAt: new Date().toISOString(), name: "", phone: "", address: "", when: "any", after: "", note: "" });
  const [draft, setDraft] = useState<WaitItem>(blank);
  const [adding, setAdding] = useState(waitlist.length === 0);

  function add() {
    if (!draft.name.trim() && draft.phone.replace(/\D/g, "").length < 7) {
      toast.error(L("Add a name or a phone first.", "צריך שם או טלפון."));
      return;
    }
    patchSettings({ waitlist: [...waitlist, { ...draft, name: draft.name.trim(), phone: draft.phone.trim(), address: draft.address.trim() }] });
    setDraft(blank());
    setAdding(false);
    toast.success(L("Added to the waitlist", "נוסף לרשימת ההמתנה"));
  }

  const whenLabel = (w: WaitItem["when"]) => (w === "morning" ? L("Mornings", "בקרים") : w === "afternoon" ? L("Afternoons", "אחר הצהריים") : L("Any time", "כל שעה"));

  return (
    <Sheet open onClose={() => openPanel(null)} title={L("Waitlist", "רשימת המתנה")} wide>
      <div className="space-y-4">
        <p className="text-sm text-muted">
          {L(
            "Clients who want an earlier visit. When you cancel a booking, the app offers the slot to the first match.",
            "לקוחות שרוצים ביקור מוקדם יותר. כשמבטלים תור, האפליקציה מציעה את השעה למתאים הראשון.",
          )}
        </p>
        {waitlist.length === 0 && !adding ? (
          <EmptyState title={L("No one waiting", "אין ממתינים")} />
        ) : (
          <ol className="space-y-1.5">
            {waitlist.map((item, i) => {
              const tel = telUrl(item.phone);
              return (
                <li key={item.id} className="flex items-center gap-2 rounded-lg border border-line bg-surface-2 px-3 py-2">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-navy font-mono text-xs font-bold text-surface">{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold">{item.name || item.phone}</span>
                    <span className="block truncate text-xs text-muted">
                      {whenLabel(item.when)}
                      {item.after ? ` · ${L("from {d}", "מ־{d}", { d: dayLabel(lang, item.after, "short") })}` : ""}
                      {item.address ? ` · ${item.address}` : ""}
                    </span>
                  </span>
                  {tel ? (
                    <a href={tel} aria-label={L("Call", "התקשר")} className="grid size-11 place-items-center rounded-lg text-muted hover:text-fg">
                      <Phone className="size-4" />
                    </a>
                  ) : null}
                  <Btn size="sm" tone="outline" className="h-11" onClick={() => bookFromWaitlist(item, date < todayISO() ? todayISO() : date)}>
                    {L("Book", "קבע")}
                  </Btn>
                  <button
                    type="button"
                    aria-label={L("Remove", "הסר")}
                    className="grid size-11 place-items-center rounded-lg text-muted hover:text-danger"
                    onClick={() => patchSettings({ waitlist: waitlist.filter((w) => w.id !== item.id) })}
                  >
                    <Trash2 className="size-4" />
                  </button>
                </li>
              );
            })}
          </ol>
        )}

        {adding ? (
          <div className="space-y-3 rounded-xl border border-line p-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={L("Name", "שם")}>
                <input className={controlClass} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              </Field>
              <Field label={L("Phone", "טלפון")}>
                <input dir="ltr" type="tel" inputMode="tel" className={controlClass} value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} />
              </Field>
            </div>
            <Field label={L("Address", "כתובת")}>
              <input className={controlClass} value={draft.address} onChange={(e) => setDraft({ ...draft, address: e.target.value })} />
            </Field>
            <Segment
              label={L("Best time", "זמן מועדף")}
              value={draft.when}
              onChange={(when) => setDraft({ ...draft, when })}
              options={[
                { id: "any", label: whenLabel("any") },
                { id: "morning", label: whenLabel("morning") },
                { id: "afternoon", label: whenLabel("afternoon") },
              ]}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={L("Not before", "לא לפני")}>
                <input dir="ltr" type="date" className={controlClass} value={draft.after} onChange={(e) => setDraft({ ...draft, after: e.target.value })} />
              </Field>
              <Field label={L("Note", "הערה")}>
                <input className={controlClass} value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} />
              </Field>
            </div>
            <Btn tone="accent" className="w-full" onClick={add}>
              <UserPlus className="size-4" />
              {L("Add to waitlist", "הוסף לרשימה")}
            </Btn>
          </div>
        ) : (
          <Btn className="w-full" onClick={() => setAdding(true)}>
            <UserPlus className="size-4" />
            {L("Add someone", "הוסף ממתין")}
          </Btn>
        )}
      </div>
    </Sheet>
  );
}

/** Time-off chips for a day header. */
export function OffChips({ date }: { date: string }) {
  const lang = useDvs((s) => s.settings.uiLang);
  const timeOff = useDvs((s) => s.settings.timeOff);
  const blocks = timeOffOn(timeOff, date);
  if (blocks.length === 0) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {blocks.map((block) => (
        <span key={block.id} className="inline-flex items-center gap-1 rounded-full bg-surface-3 px-2 py-0.5 text-[11px] font-bold text-muted">
          <CalendarOff className="size-3" />
          {offLabel(lang, block)}
        </span>
      ))}
    </span>
  );
}
