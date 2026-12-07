import { CalendarDays, Send } from "lucide-react";
import { useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import { useDvs } from "@/lib/dvs/store";
import { buildDayPack, dayPackAppointments, defaultDayRange, estimatePackSize, formatBytes, type DateRange } from "@/lib/dvs/sync";
import { useTx } from "@/lib/dvs/tx";
import { statusLabel } from "../schedule/common";
import { Badge, Btn, EmptyState, Toggle } from "../ui";
import { CountRow, RangePicker, sendPack } from "./common";
import { dayLabel } from "./labels";

export function SendDay({ onDone }: { onDone: () => void }) {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang);
  const appointments = useDvs((state) => state.appointments);
  const archive = useDvs((state) => state.archive);
  const settings = useDvs((state) => state.settings);
  const clientNotes = useDvs((state) => state.clientNotes);
  const templates = useDvs((state) => state.templates);

  const [range, setRange] = useState<DateRange>(() => defaultDayRange(useDvs.getState().appointments));
  const inRange = useMemo(() => dayPackAppointments(appointments, range), [appointments, range]);
  // null = the default pick (everything that isn't cancelled), reset whenever the range moves.
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [history, setHistory] = useState(true);
  const [business, setBusiness] = useState(false);
  const [busy, setBusy] = useState(false);

  const chosen = picked ?? new Set(inRange.filter((appt) => appt.status !== "cancelled").map((appt) => appt.id));

  const pack = useMemo(
    () => buildDayPack({ range, apptIds: [...chosen], includeHistory: history, includeBusiness: business }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [range, [...chosen].join("|"), history, business, appointments, archive, settings, clientNotes, templates],
  );
  const size = estimatePackSize(pack);

  function toggle(id: string) {
    const next = new Set(chosen);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setPicked(next);
  }

  async function send() {
    setBusy(true);
    const ok = await sendPack(pack);
    setBusy(false);
    if (ok) onDone();
  }

  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted">
        {L(
          "Everything your helper needs for the day: the visits, what you know about each client, your prices and message templates.",
          "כל מה שהעוזר צריך ליום: הביקורים, מה שידוע על כל לקוח, המחירון ותבניות ההודעה.",
        )}
      </p>
      <RangePicker value={range} onChange={(next) => { setRange(next); setPicked(null); }} future />

      <div>
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <p className="text-sm font-medium text-muted">{L("Appointments", "תורים")}</p>
          {inRange.length ? (
            <button
              type="button"
              className="text-xs font-bold text-accent"
              onClick={() => setPicked(chosen.size === inRange.length ? new Set() : new Set(inRange.map((appt) => appt.id)))}
            >
              {chosen.size === inRange.length ? L("Clear all", "נקה הכול") : L("Pick all", "בחר הכול")}
            </button>
          ) : null}
        </div>
        {inRange.length ? (
          <ul className="grid gap-1.5">
            {inRange.map((appt) => {
              const on = chosen.has(appt.id);
              return (
                <li key={appt.id}>
                  <label
                    className={cn(
                      "flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2",
                      on ? "border-accent bg-accent-soft" : "border-line bg-surface-2",
                    )}
                  >
                    <input type="checkbox" className="size-5 shrink-0 accent-[var(--color-accent)]" checked={on} onChange={() => toggle(appt.id)} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{appt.clientName || appt.clientAddress || appt.clientPhone || "—"}</span>
                      <span className="block truncate text-xs text-muted">
                        {range.from !== range.to ? `${dayLabel(lang, appt.date)} · ` : ""}
                        <span dir="ltr">{appt.time}</span>
                        {appt.clientAddress ? ` · ${appt.clientAddress}` : ""}
                      </span>
                    </span>
                    {appt.status !== "booked" ? (
                      <Badge tone={appt.status === "cancelled" ? "danger" : appt.status === "confirmed" ? "ok" : "plain"}>{statusLabel(lang, appt.status)}</Badge>
                    ) : null}
                  </label>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState
            icon={<CalendarDays className="size-6" />}
            title={L("Nothing booked on these days", "אין תורים בימים האלה")}
            body={L("You can still send the price book and templates.", "אפשר עדיין לשלוח את המחירון והתבניות.")}
          />
        )}
      </div>

      <div className="grid gap-1 rounded-xl border border-line bg-surface-2 px-3 py-2">
        <Toggle
          on={history}
          onChange={setHistory}
          label={L("Last visit per client", "הביקור האחרון של כל לקוח")}
          hint={L("Readings, work done and notes. No photos or signatures.", "מדידות, עבודה שבוצעה והערות. בלי תמונות וחתימות.")}
        />
        <Toggle
          on={business}
          onChange={setBusiness}
          label={L("Business details", "פרטי העסק")}
          hint={L("Name, phone, logo, review link and tax, so documents look like yours.", "שם, טלפון, לוגו, קישור לביקורת ומס, כדי שהמסמכים ייראו כמו שלכם.")}
        />
      </div>

      <div className="rounded-xl border border-line px-3 py-1 divide-y divide-line">
        <CountRow label={L("Appointments", "תורים")} value={pack.appointments.length} />
        <CountRow label={L("Client notes", "הערות על לקוחות")} value={pack.clientNotes.length} />
        <CountRow label={L("Last visits", "ביקורים קודמים")} value={pack.history.length} />
        <CountRow
          label={L("Price book, templates, safety list", "מחירון, תבניות, רשימת בטיחות")}
          value={`${pack.templates.length + pack.safetyItems.length + pack.priceBook.customCatalog.length + Object.keys(pack.priceBook.priceBook).length}`}
        />
        <CountRow label={L("File size, about", "גודל הקובץ, בערך")} value={formatBytes(size.compressed)} />
      </div>

      <div className="sticky bottom-0 -mx-4 border-t border-line bg-surface px-4 pt-3 pb-1">
        <Btn tone="accent" size="lg" className="w-full" disabled={busy} onClick={() => void send()}>
          <Send className="size-4" />
          {busy ? L("Packing…", "אורז…") : L("Send day pack", "שליחת חבילת יום")}
        </Btn>
      </div>
    </div>
  );
}
