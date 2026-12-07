import { CalendarPlus, ClipboardPaste, Inbox, TriangleAlert } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { latestJobs } from "@/lib/dvs/book";
import { formatISODate, todayISO } from "@/lib/dvs/calc";
import { catalogItem } from "@/lib/dvs/content";
import { fullAddress, parseBookingRequest, slotInWindow, windowLabel, type ParsedRequest } from "@/lib/dvs/booking";
import { duplicateLead, knownClientFor, LEAD_SOURCES, moveLead, newLead, phoneIndex } from "@/lib/dvs/leads";
import { addDaysISO, findConflicts, hasUpcoming, newAppointment, nextFreeSlot } from "@/lib/dvs/scheduling";
import { whatsappUrl } from "@/lib/dvs/share";
import { useDvs } from "@/lib/dvs/store";
import { localeOf, tx, useTx } from "@/lib/dvs/tx";
import type { Lead, LeadSource, UiLang } from "@/lib/dvs/types";
import { sourceLabel } from "../leads/labels";
import { useScheduleUi } from "../schedule/state";
import { Badge, Btn, controlClass, EmptyState, Field, SelectField, Sheet, Toggle } from "../ui";
import { useBookingUi } from "./state";

export function PasteSheet() {
  const L = useTx();
  const open = useBookingUi((s) => s.sheet === "paste");
  const nonce = useBookingUi((s) => s.nonce);
  const pasted = useBookingUi((s) => s.pasted);
  const close = useBookingUi((s) => s.close);
  const [text, setText] = useState(pasted);

  useEffect(() => {
    setText(pasted);
  }, [nonce, pasted]);

  const parsed = useMemo(() => parseBookingRequest(text), [text]);

  if (!open) return null;

  const fromClipboard = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip.trim()) setText(clip);
      else toast.error(L("The clipboard is empty", "הלוח ריק"));
    } catch {
      toast.error(
        L("Couldn't read the clipboard — long-press the box and paste", "לא הצלחתי לקרוא מהלוח — לחיצה ארוכה על התיבה והדבקה"),
      );
    }
  };

  return (
    <Sheet open wide onClose={close} title={L("Paste a booking request", "הדבקת בקשת הזמנה")}>
      <div className="space-y-4">
        <Field label={L("Customer's message", "ההודעה מהלקוח")}>
          <textarea
            className={cn(controlClass, "h-32 py-2 font-mono text-sm")}
            dir="auto"
            placeholder={L(
              "Paste the WhatsApp or text message here. It ends with #DVS-REQ:…",
              "הדבק כאן את הודעת הוואטסאפ או ה-SMS. היא מסתיימת ב-#DVS-REQ:…",
            )}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        </Field>
        <div className="flex flex-wrap gap-2">
          <Btn onClick={fromClipboard}>
            <ClipboardPaste className="size-4" />
            {L("Paste from clipboard", "הדבק מהלוח")}
          </Btn>
          {text ? (
            <Btn tone="ghost" onClick={() => setText("")}>
              {L("Clear", "נקה")}
            </Btn>
          ) : null}
        </div>

        {!text.trim() ? null : parsed ? (
          <RequestForm key={`${nonce}:${text}`} parsed={parsed} onDone={close} />
        ) : (
          <EmptyState
            icon={<Inbox className="size-8" />}
            title={L("Nothing to read in that message", "לא מצאתי פרטים בהודעה")}
            body={L(
              "Paste the whole message, including the last line with the booking code.",
              "הדבק את כל ההודעה, כולל השורה האחרונה עם קוד ההזמנה.",
            )}
          />
        )}
      </div>
    </Sheet>
  );
}

function needText(parsed: ParsedRequest, lang: UiLang) {
  const { request } = parsed;
  const names = request.s.map(([id, fallback]) => {
    const item = catalogItem(id);
    return (item && (lang === "he" ? item.name.he : item.name.en)) || fallback;
  });
  const dryer = request.g
    ? tx(lang, request.g === "gas" ? "gas dryer" : "electric dryer", request.g === "gas" ? "מייבש גז" : "מייבש חשמלי")
    : "";
  return [names.join(", "), dryer].filter(Boolean).join(" · ");
}

function RequestForm({ parsed, onDone }: { parsed: ParsedRequest; onDone: () => void }) {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const settings = useDvs((s) => s.settings);
  const leads = useDvs((s) => s.leads);
  const archive = useDvs((s) => s.archive);
  const appointments = useDvs((s) => s.appointments);
  const upsert = useDvs((s) => s.upsert);
  const locale = localeOf(lang);
  const { request } = parsed;
  const today = todayISO();

  const [initial] = useState(() => {
    const duration = 60;
    let date = request.w?.d && request.w.d >= today ? request.w.d : addDaysISO(today, 1);
    let time = "";
    if (request.w && request.w.d >= today) {
      time = slotInWindow(appointments, request.w.d, request.w.t, request.w.l, duration);
    } else {
      time =
        nextFreeSlot(appointments, date, duration, { dayStart: settings.dayStart, slotMinutes: settings.slotMinutes }) ??
        settings.dayStart;
      if (!time) date = addDaysISO(today, 1);
    }
    return { date, time: time || "09:00", duration };
  });

  const [name, setName] = useState(request.n);
  const [phone, setPhone] = useState(request.p);
  const [address, setAddress] = useState(fullAddress(request));
  const [need, setNeed] = useState(() => needText(parsed, lang));
  const [note, setNote] = useState(request.o ?? "");
  const [source, setSource] = useState<LeadSource>(request.h ?? "other");
  const [book, setBook] = useState(Boolean(request.w && request.w.d >= today));
  const [date, setDate] = useState(initial.date);
  const [time, setTime] = useState(initial.time);
  const [duration, setDuration] = useState(initial.duration);

  const index = useMemo(() => phoneIndex(latestJobs(archive)), [archive]);
  const known = knownClientFor(phone, index);
  const twin = duplicateLead(phone, leads);
  const [mergeInto, setMergeInto] = useState(Boolean(twin));
  const upcoming = hasUpcoming(appointments, { clientPhone: phone, clientAddress: address, clientName: name });

  const draftAppt = newAppointment({
    date,
    time,
    durationMin: duration,
    clientName: name.trim(),
    clientPhone: phone.trim(),
    clientAddress: address.trim(),
    note: need.trim(),
  });
  const conflicts = book ? findConflicts(appointments, draftAppt) : [];
  const windowText = request.w
    ? `${formatISODate(request.w.d, locale)} · ${windowLabel(request.w.t, request.w.l, locale)}`
    : L("Any time — wants a call", "כל זמן — מבקש שיתקשרו");
  const pastWindow = request.w && request.w.d < today;

  const save = () => {
    if (!name.trim() && !phone.trim()) {
      toast.error(L("Add at least a name or a phone", "צריך לפחות שם או טלפון"));
      return;
    }
    const noteLines = [
      L("Booking request ({via})", "בקשת הזמנה ({via})", {
        via: parsed.via === "code" ? L("link", "קישור") : L("message", "הודעה"),
      }),
      `${L("Asked for", "ביקש")}: ${windowText}`,
      request.l && request.l !== "en" ? `${L("Language", "שפה")}: ${request.l === "es" ? "Español" : "עברית"}` : "",
      note.trim(),
    ].filter(Boolean);
    const base: Lead =
      mergeInto && twin
        ? {
            ...twin,
            name: name.trim() || twin.name,
            address: address.trim() || twin.address,
            need: need.trim() || twin.need,
            note: [twin.note.trim(), ...noteLines].filter(Boolean).join("\n"),
          }
        : newLead({
            name: name.trim(),
            phone: phone.trim(),
            address: address.trim(),
            source,
            need: need.trim(),
            note: noteLines.join("\n"),
            // An "any time" request wants a call back today.
            followUpOn: book ? null : today,
          });

    if (book) {
      upsert("appointments", draftAppt);
      // A booked visit is a yes, same as booking from the lead card.
      upsert("leads", moveLead(base, "won"));
      const first = name.trim().split(/\s+/)[0] || "";
      const confirm = tx(
        request.l === "he" ? "he" : "en",
        `Hi ${first}, you're booked with ${settings.businessName || "Dryer Vent Services"} on ${formatISODate(date, "en-US")} at ${time}. We'll text when we're on the way.`,
        `שלום ${first}, נקבע לך ביקור עם ${settings.businessName || "Dryer Vent Services"} ב-${formatISODate(date, "he-IL")} בשעה ${time}. נשלח הודעה כשנהיה בדרך.`,
      );
      const confirmText =
        request.l === "es"
          ? `Hola ${first}, su visita con ${settings.businessName || "Dryer Vent Services"} quedó para el ${formatISODate(date, "es-US")} a las ${time}. Le avisamos cuando estemos en camino.`
          : confirm;
      toast.success(
        L("Lead saved and booked {date} at {time}", "הליד נשמר ונקבע ל-{date} בשעה {time}", {
          date: formatISODate(date, locale),
          time,
        }),
        phone.trim()
          ? {
              action: {
                label: L("Confirm on WhatsApp", "אישור בוואטסאפ"),
                onClick: () => window.open(whatsappUrl(phone, confirmText), "_blank", "noopener"),
              },
            }
          : undefined,
      );
      useScheduleUi.getState().showDay(date);
      onDone();
      useDvs.getState().setScreen("schedule");
      return;
    }

    upsert("leads", base);
    toast.success(
      mergeInto && twin ? L("Lead updated", "הליד עודכן") : L("Lead saved — call them back today", "הליד נשמר — לחזור אליו היום"),
    );
    onDone();
    useDvs.getState().setScreen("leads");
  };

  return (
    <div className="space-y-4 border-t border-line pt-4">
      <div className="flex flex-wrap items-center gap-2">
        {parsed.via === "code" ? (
          <Badge tone="ok">{L("Booking code read", "קוד ההזמנה נקרא")}</Badge>
        ) : (
          <Badge tone="warn">{L("No code — read from the text, check the fields", "אין קוד — נקרא מהטקסט, כדאי לבדוק")}</Badge>
        )}
        <Badge tone={request.w ? "accent" : "plain"}>{windowText}</Badge>
      </div>

      {known ? (
        <p className="flex items-start gap-2 rounded-lg bg-accent-soft px-3 py-2 text-sm">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-accent" />
          {L("Past client: {name}, {n} visits, last on {date}.", "לקוח קיים: {name}, {n} ביקורים, אחרון ב-{date}.", {
            name: known.name || "—",
            n: known.visits,
            date: formatISODate(known.lastDate, locale),
          })}
        </p>
      ) : null}
      {upcoming ? (
        <p className="flex items-start gap-2 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          {L("This client already has an upcoming appointment.", "ללקוח הזה כבר יש תור קרוב ביומן.")}
        </p>
      ) : null}
      {twin ? (
        <div className="rounded-lg border border-warn px-3 py-2">
          <p className="text-sm font-semibold text-warn">
            {L("An open lead already has this phone: {name}", "יש כבר ליד פתוח עם הטלפון הזה: {name}", {
              name: twin.name || twin.phone,
            })}
          </p>
          <Toggle
            on={mergeInto}
            onChange={setMergeInto}
            label={L("Update that lead instead of adding another", "לעדכן את הליד הקיים במקום ליצור חדש")}
          />
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={L("Name", "שם")}>
          <input className={controlClass} dir="auto" value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        <Field label={L("Phone", "טלפון")}>
          <input
            className={cn(controlClass, "font-mono")}
            dir="ltr"
            type="tel"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
          />
        </Field>
      </div>
      <Field label={L("Address", "כתובת")}>
        <input className={controlClass} dir="auto" value={address} onChange={(event) => setAddress(event.target.value)} />
      </Field>
      <Field label={L("Need", "מה צריך")}>
        <input className={controlClass} dir="auto" value={need} onChange={(event) => setNeed(event.target.value)} />
      </Field>
      <Field label={L("Customer notes", "הערות הלקוח")}>
        <textarea
          className={cn(controlClass, "h-20 py-2")}
          dir="auto"
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      {!(mergeInto && twin) ? (
        <SelectField label={L("Source", "מקור")} value={source} onChange={(value) => setSource(value as LeadSource)}>
          {LEAD_SOURCES.map((id) => (
            <option key={id} value={id}>
              {sourceLabel(lang, id)}
            </option>
          ))}
        </SelectField>
      ) : null}

      <div className="rounded-xl border border-line bg-surface-2 p-3">
        <Toggle
          on={book}
          onChange={setBook}
          label={L("Also book the appointment", "לקבוע גם תור ביומן")}
          hint={
            pastWindow
              ? L("The window they picked has passed; pick a new time.", "החלון שבחרו כבר עבר; בחר מועד חדש.")
              : request.w
                ? L("First free start inside the window they picked.", "ההתחלה הפנויה הראשונה בתוך החלון שבחרו.")
                : undefined
          }
        />
        {book ? (
          <div className="mt-3 grid grid-cols-3 gap-2">
            <Field label={L("Date", "תאריך")}>
              <input
                type="date"
                dir="ltr"
                className={cn(controlClass, "px-2")}
                value={date}
                min={today}
                onChange={(event) => event.target.value && setDate(event.target.value)}
              />
            </Field>
            <Field label={L("Time", "שעה")}>
              <input
                type="time"
                dir="ltr"
                className={cn(controlClass, "px-2")}
                value={time}
                step={300}
                onChange={(event) => event.target.value && setTime(event.target.value)}
              />
            </Field>
            <Field label={L("Minutes", "דקות")}>
              <select
                dir="ltr"
                className={cn(controlClass, "px-2")}
                value={duration}
                onChange={(event) => setDuration(Number(event.target.value))}
              >
                {[30, 45, 60, 90, 120].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        ) : null}
        {conflicts.length ? (
          <p className="mt-2 text-sm font-semibold text-danger">
            {L("Overlaps with {names}", "חופף ל-{names}", {
              names: conflicts.map((appt) => `${appt.time} ${appt.clientName || "—"}`).join(", "),
            })}
          </p>
        ) : null}
      </div>

      <div className="flex justify-end gap-2 pb-2">
        <Btn tone="ghost" onClick={onDone}>
          {L("Cancel", "ביטול")}
        </Btn>
        <Btn tone="accent" onClick={save}>
          {book ? <CalendarPlus className="size-4" /> : <Inbox className="size-4" />}
          {book
            ? L("Save lead and book", "שמור ליד וקבע תור")
            : mergeInto && twin
              ? L("Update lead", "עדכן ליד")
              : L("Save lead", "שמור ליד")}
        </Btn>
      </div>
    </div>
  );
}
