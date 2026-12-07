import { AlertTriangle, CalendarClock, CalendarOff, Car, Copy, History, Minus, Plus, Repeat, Trash2, UserX } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { latestJobs } from "@/lib/dvs/book";
import { tagAddress, todayISO } from "@/lib/dvs/calc";
import { AREAS, TERMINATIONS } from "@/lib/dvs/content";
import {
  addDaysISO,
  APPT_STATUSES,
  attendanceFor,
  DURATION_PRESETS,
  endTime,
  findConflicts,
  matchClients,
  newAppointment,
  nextFreeSlot,
  prettyPhone,
  rebookDraft,
  seriesDates,
  slotOptions,
  tightNeighbours,
  timeOffConflicts,
  type ClientMatch,
  type RepeatUnit,
} from "@/lib/dvs/scheduling";
import { moveLead } from "@/lib/dvs/leads";
import { uid } from "@/lib/dvs/calc";
import { buzz, useDvs } from "@/lib/dvs/store";
import { useTx } from "@/lib/dvs/tx";
import type { Appointment } from "@/lib/dvs/types";
import { Badge, Btn, Field, SelectField, Sheet, controlClass } from "../ui";
import { apptMessage, dayLabel, openMessage, statusLabel, timeLabel } from "./common";
import { offLabel } from "./Planner";
import { useScheduleUi } from "./state";

export function ApptEditor() {
  const editing = useScheduleUi((s) => s.editing);
  if (!editing) return null;
  // Keyed by id so switching drafts (duplicate, rebook) resets the form.
  return <EditorForm key={editing.draft.id} initial={editing.draft} isNew={editing.isNew} />;
}

function EditorForm({ initial, isNew }: { initial: Appointment; isNew: boolean }) {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const settings = useDvs((s) => s.settings);
  const templates = useDvs((s) => s.templates);
  const appointments = useDvs((s) => s.appointments);
  const archive = useDvs((s) => s.archive);
  const upsert = useDvs((s) => s.upsert);
  const removeFrom = useDvs((s) => s.removeFrom);
  const close = useScheduleUi((s) => s.closeEditor);
  const edit = useScheduleUi((s) => s.edit);
  const showDay = useScheduleUi((s) => s.showDay);

  const [draft, setDraft] = useState<Appointment>(initial);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [repeat, setRepeat] = useState<{ every: number; unit: RepeatUnit } | null>(null);
  const [repeatCount, setRepeatCount] = useState(4);
  const set = (partial: Partial<Appointment>) => setDraft((current) => ({ ...current, ...partial }));

  const jobs = useMemo(() => latestJobs(archive), [archive]);
  const nameMatches = useMemo(() => matchClients(jobs, draft.clientName), [jobs, draft.clientName]);
  const phoneMatches = useMemo(() => matchClients(jobs, draft.clientPhone), [jobs, draft.clientPhone]);
  const suggestions = (nameMatches.length ? nameMatches : phoneMatches).filter(
    (match) => !(match.name === draft.clientName && match.phone === draft.clientPhone),
  );

  const conflicts = findConflicts(appointments, draft);
  const freeSlot = nextFreeSlot(appointments, draft.date, draft.durationMin, slotOptions(settings, draft.date, draft.id));
  const isPast = draft.date < todayISO();
  const offHits = timeOffConflicts(settings.timeOff, draft);
  const buffer = settings.travelBufferMin ?? 0;
  const tight = conflicts.length ? [] : tightNeighbours(appointments, draft, buffer);
  const attendance = useMemo(() => attendanceFor(appointments.filter((a) => a.id !== draft.id), draft), [appointments, draft]);
  const history = useMemo(() => {
    if (!draft.clientPhone.trim() && !draft.clientAddress.trim()) return null;
    const all = matchClients(jobs, draft.clientPhone.replace(/\D/g, "").length >= 7 ? draft.clientPhone : draft.clientName, 1);
    const hit = all[0];
    if (!hit) return null;
    const visits = jobs.filter((job) => job.clientPhone.replace(/\D/g, "").slice(-10) === hit.phone.replace(/\D/g, "").slice(-10) && hit.phone).length;
    return { lastDate: hit.lastDate, visits };
  }, [jobs, draft.clientPhone, draft.clientName, draft.clientAddress]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const today = todayISO();
  const dateChips = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => addDaysISO(today, n));
  const series = repeat && isNew ? seriesDates(draft.date, repeat.every, repeat.unit, repeatCount) : [];

  function tryClose() {
    if (dirty && (draft.clientName.trim() || draft.clientPhone.trim() || !isNew)) setConfirmDiscard(true);
    else close();
  }

  // Ctrl/Cmd + Enter books from anywhere in the form.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        event.preventDefault();
        document.getElementById("appt-save")?.click();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function pick(match: ClientMatch) {
    set({
      clientName: match.name,
      clientPhone: match.phone,
      clientAddress: match.address,
      termination: match.termination || draft.termination,
    });
    setSuggestOpen(false);
  }

  function save() {
    if (!draft.clientName.trim() && !draft.clientPhone.trim()) {
      toast.error(L("Add a name or a phone first.", "צריך שם או טלפון."));
      return;
    }
    if (!draft.date || !draft.time) {
      toast.error(L("Pick a date and time.", "בחר תאריך ושעה."));
      return;
    }
    const saved = { ...draft, clientName: draft.clientName.trim(), clientPhone: draft.clientPhone.trim(), clientAddress: draft.clientAddress.trim() };
    if (series.length > 1) {
      const seriesId = uid("sr");
      saved.seriesId = seriesId;
      upsert("appointments", saved);
      for (const date of series.slice(1)) upsert("appointments", { ...saved, id: uid("ap"), date, seriesId, status: "booked", jobId: null, createdAt: new Date().toISOString() });
      toast.success(L("{n} visits booked in the series", "{n} ביקורים נקבעו בסדרה", { n: series.length }));
    } else upsert("appointments", saved);
    // Booking a lead is a yes from the client.
    if (isNew && saved.leadId) {
      const lead = useDvs.getState().leads.find((item) => item.id === saved.leadId);
      if (lead && lead.status !== "won") upsert("leads", moveLead(lead, "won"));
    }
    buzz();
    close();
    showDay(saved.date);
    const when = `${dayLabel(lang, saved.date, "short")}, ${timeLabel(lang, saved.time)}`;
    if (isNew && saved.clientPhone) {
      toast.success(L("Booked: {when}", "נקבע: {when}", { when }), {
        action: {
          label: L("Send confirmation", "שלח אישור"),
          onClick: () => openMessage("whatsapp", saved.clientPhone, apptMessage(saved, "tpl-confirm", settings, templates)),
        },
      });
    } else {
      toast.success(isNew ? L("Booked: {when}", "נקבע: {when}", { when }) : L("Appointment updated", "התור עודכן"));
    }
  }

  function duplicate() {
    // The copy lands in the first free slot that day (the original still holds its own).
    const slot = nextFreeSlot(appointments, draft.date, draft.durationMin, slotOptions(settings, draft.date));
    edit(
      newAppointment({
        date: draft.date,
        time: slot ?? draft.time,
        durationMin: draft.durationMin,
        clientName: draft.clientName,
        clientPhone: draft.clientPhone,
        clientAddress: draft.clientAddress,
        termination: draft.termination,
        note: draft.note,
      }),
      true,
    );
  }

  function rebook() {
    edit(rebookDraft(draft, settings.reminderMonths || 12), true);
  }

  function remove() {
    removeFrom("appointments", draft.id);
    close();
    toast(L("Appointment deleted", "התור נמחק"));
  }

  const title = isNew ? L("New appointment", "תור חדש") : L("Edit appointment", "עריכת תור");

  const footer = confirmDiscard ? (
    <div className="pb-3">
      <p className="mb-2 text-sm font-semibold">{L("Discard your changes?", "לבטל את השינויים?")}</p>
      <div className="grid grid-cols-2 gap-2">
        <Btn onClick={() => setConfirmDiscard(false)}>{L("Keep editing", "המשך לערוך")}</Btn>
        <Btn tone="danger" onClick={close}>
          {L("Discard", "בטל שינויים")}
        </Btn>
      </div>
    </div>
  ) : confirmDelete ? (
    <div className="pb-3">
      <p className="mb-2 text-sm font-semibold">{L("Delete this appointment for good?", "למחוק את התור לגמרי?")}</p>
      <div className="grid grid-cols-2 gap-2">
        <Btn onClick={() => setConfirmDelete(false)}>{L("Keep it", "השאר")}</Btn>
        <Btn tone="danger" onClick={remove}>
          <Trash2 className="size-4" />
          {L("Delete", "מחק")}
        </Btn>
      </div>
    </div>
  ) : (
    <div className="flex flex-wrap gap-2 pb-3">
      <Btn tone="accent" size="lg" className="min-w-32 flex-1" onClick={save} title="Ctrl+Enter">
        <span id="appt-save" className="contents" />
        {isNew ? (series.length > 1 ? L("Book {n} visits", "קבע {n} ביקורים", { n: series.length }) : L("Book it", "קבע תור")) : L("Save", "שמור")}
      </Btn>
      {!isNew && (
        <>
          <Btn size="lg" onClick={duplicate} title={L("Duplicate", "שכפל")}>
            <Copy className="size-4" />
            <span className="hidden sm:inline">{L("Duplicate", "שכפל")}</span>
          </Btn>
          <Btn size="lg" onClick={rebook} title={L("Rebook", "קבע שוב")}>
            <Repeat className="size-4" />
            <span className="hidden sm:inline">{L("In {n} mo", "בעוד {n} ח׳", { n: settings.reminderMonths || 12 })}</span>
          </Btn>
          <Btn size="lg" tone="danger" onClick={() => setConfirmDelete(true)} title={L("Delete", "מחק")}>
            <Trash2 className="size-4" />
          </Btn>
        </>
      )}
    </div>
  );

  return (
    <Sheet open onClose={tryClose} title={title} footer={footer} wide>
      <div className="space-y-4">
        {/* Client, with suggestions from past jobs */}
        <div className="relative">
          <Field label={L("Client name", "שם הלקוח")}>
            <input
              className={controlClass}
              value={draft.clientName}
              autoComplete="off"
              placeholder={L("Type to search past clients", "הקלד לחיפוש לקוחות קודמים")}
              onFocus={() => setSuggestOpen(true)}
              onBlur={() => setSuggestOpen(false)}
              onChange={(event) => {
                set({ clientName: event.target.value });
                setSuggestOpen(true);
              }}
            />
          </Field>
          {suggestOpen && suggestions.length > 0 && (
            <ul className="absolute inset-x-0 top-full z-10 mt-1 overflow-hidden rounded-lg border border-line bg-surface shadow-lg">
              {suggestions.map((match) => (
                <li key={match.key}>
                  <button
                    type="button"
                    className="flex min-h-12 w-full flex-col items-start px-3 py-2 text-start hover:bg-surface-2"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => pick(match)}
                  >
                    <span className="text-sm font-semibold">{match.name || match.phone}</span>
                    <span className="w-full truncate text-xs text-muted">
                      {[match.phone, match.address].filter(Boolean).join(" · ")}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={L("Phone", "טלפון")}>
            <input
              dir="ltr"
              type="tel"
              inputMode="tel"
              className={controlClass}
              value={draft.clientPhone}
              onFocus={() => setSuggestOpen(true)}
              onBlur={() => {
                setSuggestOpen(false);
                set({ clientPhone: prettyPhone(draft.clientPhone) });
              }}
              onChange={(event) => {
                set({ clientPhone: event.target.value });
                setSuggestOpen(true);
              }}
            />
          </Field>
          <SelectField label={L("Vent exit", "יציאת הפתח")} value={draft.termination} onChange={(termination) => set({ termination })}>
            {TERMINATIONS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name[lang]}
              </option>
            ))}
          </SelectField>
        </div>

        {history || attendance.noShows || attendance.cancels ? (
          <div className="-mt-1 flex flex-wrap gap-1.5">
            {history ? (
              <Badge tone="navy">
                <History className="size-3" />
                {L("{n} past visits · last {d}", "{n} ביקורים · אחרון {d}", { n: history.visits, d: dayLabel(lang, history.lastDate, "short") })}
              </Badge>
            ) : null}
            {attendance.noShows ? (
              <Badge tone="danger">
                <UserX className="size-3" />
                {L("{n} no-shows", "{n} לא הגיעו", { n: attendance.noShows })}
              </Badge>
            ) : null}
            {attendance.cancels ? <Badge tone="warn">{L("{n} cancellations", "{n} ביטולים", { n: attendance.cancels })}</Badge> : null}
          </div>
        ) : null}

        <div>
          <Field label={L("Address", "כתובת")}>
            <input
              className={controlClass}
              value={draft.clientAddress}
              onFocus={() => setSuggestOpen(false)}
              onChange={(event) => set({ clientAddress: event.target.value })}
            />
          </Field>
          <div className="scroll-x mt-2 flex gap-1.5">
            {AREAS.map((area) => (
              <button
                key={area.id}
                type="button"
                className="min-h-11 shrink-0 rounded-lg border border-line bg-surface-2 px-3 text-xs font-semibold text-muted"
                onClick={() => set({ clientAddress: tagAddress(draft.clientAddress, area.text) })}
              >
                {lang === "he" ? area.he : area.en}
              </button>
            ))}
          </div>
        </div>

        {/* When */}
        <div className="grid grid-cols-2 gap-3">
          <Field label={L("Date", "תאריך")}>
            <input dir="ltr" type="date" className={controlClass} value={draft.date} onChange={(event) => set({ date: event.target.value })} />
          </Field>
          <Field label={L("Start", "שעת התחלה")}>
            <input
              dir="ltr"
              type="time"
              step={300}
              className={controlClass}
              value={draft.time}
              onChange={(event) => set({ time: event.target.value })}
            />
          </Field>
        </div>

        <div className="scroll-x -mt-2 flex gap-1.5">
          {dateChips.map((day, i) => (
            <button
              key={day}
              type="button"
              aria-pressed={draft.date === day}
              onClick={() => set({ date: day })}
              className={cn(
                "min-h-11 shrink-0 rounded-lg border px-3 text-xs font-semibold",
                draft.date === day ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface-2 text-muted",
              )}
            >
              {i === 0 ? L("Today", "היום") : i === 1 ? L("Tomorrow", "מחר") : dayLabel(lang, day, "short")}
            </button>
          ))}
        </div>

        <div>
          <span className="mb-1.5 block text-sm font-medium text-muted">
            {L("Length", "משך")} · <span dir="ltr">{timeLabel(lang, draft.time)} – {timeLabel(lang, endTime(draft))}</span>
          </span>
          <div dir="ltr" className="grid grid-cols-5 gap-1">
            {DURATION_PRESETS.map((minutes) => (
              <button
                key={minutes}
                type="button"
                aria-pressed={draft.durationMin === minutes}
                onClick={() => set({ durationMin: minutes })}
                className={cn(
                  "min-h-11 rounded-lg border font-mono text-sm font-semibold",
                  draft.durationMin === minutes ? "border-accent bg-accent text-ink" : "border-line bg-surface-2 text-muted",
                )}
              >
                {minutes < 60 ? `${minutes}m` : minutes % 60 ? `${Math.floor(minutes / 60)}h${minutes % 60}` : `${minutes / 60}h`}
              </button>
            ))}
          </div>
          <div className="mt-1.5 flex items-center gap-2">
            <button
              type="button"
              aria-label={L("15 minutes shorter", "קצר ב־15 דק׳")}
              disabled={draft.durationMin <= 15}
              onClick={() => set({ durationMin: Math.max(15, draft.durationMin - 15) })}
              className="grid size-11 place-items-center rounded-lg border border-line bg-surface-2 disabled:opacity-40"
            >
              <Minus className="size-4" />
            </button>
            <span dir="ltr" className="min-w-16 text-center font-mono text-sm font-bold">
              {Math.floor(draft.durationMin / 60)}:{String(draft.durationMin % 60).padStart(2, "0")}
            </span>
            <button
              type="button"
              aria-label={L("15 minutes longer", "ארוך ב־15 דק׳")}
              disabled={draft.durationMin >= 600}
              onClick={() => set({ durationMin: Math.min(600, draft.durationMin + 15) })}
              className="grid size-11 place-items-center rounded-lg border border-line bg-surface-2 disabled:opacity-40"
            >
              <Plus className="size-4" />
            </button>
            {!(DURATION_PRESETS as readonly number[]).includes(draft.durationMin) ? <Badge tone="accent">{L("custom", "מותאם")}</Badge> : null}
          </div>
        </div>

        {offHits.length > 0 ? (
          <div className="flex items-start gap-2 rounded-lg border border-warn bg-warn-soft p-3 text-sm text-warn">
            <CalendarOff className="mt-0.5 size-4 shrink-0" />
            <span>
              <span className="font-bold">{L("This is in your time off", "זה בזמן החופש שלך")}: </span>
              {offHits.map((b) => offLabel(lang, b)).join(", ")}
            </span>
          </div>
        ) : null}
        {tight.length > 0 ? (
          <div className="flex items-start gap-2 rounded-lg border border-line bg-surface-2 p-3 text-sm text-muted">
            <Car className="mt-0.5 size-4 shrink-0 text-warn" />
            <span>
              {L("Less than {n} min to drive to or from", "פחות מ־{n} דק׳ נסיעה אל או מ־", { n: buffer })}{" "}
              <span className="font-semibold text-fg">{tight.map((t) => t.clientName || timeLabel(lang, t.time)).join(", ")}</span>
            </span>
          </div>
        ) : null}

        {/* Conflicts and the next free slot */}
        {conflicts.length > 0 ? (
          <div className="rounded-lg border border-warn bg-warn-soft p-3 text-sm">
            <p className="flex items-center gap-2 font-bold text-warn">
              <AlertTriangle className="size-4 shrink-0" />
              {L("Overlaps with", "חופף ל־")}
            </p>
            <ul className="mt-1 space-y-0.5">
              {conflicts.map((other) => (
                <li key={other.id}>
                  <span dir="ltr" className="font-mono">
                    {timeLabel(lang, other.time)}–{timeLabel(lang, endTime(other))}
                  </span>{" "}
                  {other.clientName || other.clientAddress}
                </li>
              ))}
            </ul>
            {freeSlot ? (
              <Btn size="sm" tone="outline" className="mt-2" onClick={() => set({ time: freeSlot })}>
                {L("Move to {t}", "העבר ל־{t}", { t: timeLabel(lang, freeSlot) })}
              </Btn>
            ) : (
              <p className="mt-2 text-xs text-muted">{L("No free slot left that day.", "אין עוד חלון פנוי באותו יום.")}</p>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
            <CalendarClock className="size-4" />
            {freeSlot ? (
              <>
                <span>{L("Next free slot:", "החלון הפנוי הבא:")}</span>
                <button
                  type="button"
                  className="min-h-11 rounded-lg px-2 font-mono font-bold text-accent"
                  onClick={() => set({ time: freeSlot })}
                  disabled={freeSlot === draft.time}
                >
                  {timeLabel(lang, freeSlot)}
                </button>
              </>
            ) : (
              <span>{isPast ? L("This date has passed.", "התאריך כבר עבר.") : L("That day is full.", "היום הזה מלא.")}</span>
            )}
          </div>
        )}

        {isNew ? (
          <div>
            <span className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-muted">
              <Repeat className="size-4" />
              {L("Repeat", "חזרה")}
            </span>
            <div className="scroll-x flex gap-1.5">
              {(
                [
                  [null, L("Once", "פעם אחת")],
                  [{ every: 2, unit: "week" }, L("Every 2 weeks", "כל שבועיים")],
                  [{ every: 1, unit: "month" }, L("Monthly", "חודשי")],
                  [{ every: 3, unit: "month" }, L("Every 3 months", "כל 3 חודשים")],
                  [{ every: 6, unit: "month" }, L("Every 6 months", "כל חצי שנה")],
                  [{ every: 12, unit: "month" }, L("Yearly", "שנתי")],
                ] as [{ every: number; unit: RepeatUnit } | null, string][]
              ).map(([opt, label]) => {
                const on = JSON.stringify(opt) === JSON.stringify(repeat);
                return (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setRepeat(opt)}
                    className={cn(
                      "min-h-11 shrink-0 rounded-lg border px-3 text-xs font-semibold",
                      on ? "border-accent bg-accent text-ink" : "border-line bg-surface-2 text-muted",
                    )}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            {repeat ? (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                <span className="text-muted">{L("Visits in total", "סך ביקורים")}</span>
                <div dir="ltr" className="flex gap-1">
                  {[2, 3, 4, 6, 8, 12].map((n) => (
                    <button
                      key={n}
                      type="button"
                      aria-pressed={repeatCount === n}
                      onClick={() => setRepeatCount(n)}
                      className={cn(
                        "grid size-10 place-items-center rounded-lg border font-mono text-sm font-semibold",
                        repeatCount === n ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface-2 text-muted",
                      )}
                    >
                      {n}
                    </button>
                  ))}
                </div>
                <span className="w-full text-xs text-faint">
                  {L("Last visit {d}", "ביקור אחרון {d}", { d: dayLabel(lang, series[series.length - 1] ?? draft.date, "short") })}
                </span>
              </div>
            ) : null}
          </div>
        ) : null}

        <Field label={L("Note", "הערה")}>
          <textarea
            rows={2}
            className={cn(controlClass, "h-auto py-2")}
            value={draft.note}
            placeholder={L("Gate code, parking, pets…", "קוד שער, חניה, חיות…")}
            onChange={(event) => set({ note: event.target.value })}
          />
        </Field>

        <div>
          <span className="mb-1.5 block text-sm font-medium text-muted">{L("Status", "סטטוס")}</span>
          <div className="grid grid-cols-3 gap-1">
            {APPT_STATUSES.map((status) => (
              <button
                key={status}
                type="button"
                aria-pressed={draft.status === status}
                onClick={() => set({ status })}
                className={cn(
                  "min-h-11 rounded-lg border px-2 text-xs font-semibold",
                  draft.status === status ? "border-accent bg-accent text-ink" : "border-line bg-surface-2 text-muted",
                )}
              >
                {statusLabel(lang, status)}
              </button>
            ))}
          </div>
        </div>
      </div>
    </Sheet>
  );
}
