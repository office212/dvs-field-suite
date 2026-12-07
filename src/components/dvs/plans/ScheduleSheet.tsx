import { CalendarCheck } from "lucide-react";
import { useMemo } from "react";
import { toast } from "sonner";
import { formatISODate } from "@/lib/dvs/calc";
import { appointmentsFor, visitsInWindow } from "@/lib/dvs/plans";
import { formatTime } from "@/lib/dvs/scheduling";
import { useDvs } from "@/lib/dvs/store";
import { localeOf, useTx } from "@/lib/dvs/tx";
import { useScheduleUi } from "../schedule/state";
import { Badge, Btn, EmptyState, Sheet } from "../ui";
import { tierLabel } from "./labels";
import { usePlansUi } from "./state";

export const SCHEDULE_DAYS = 60;

/**
 * Preview, then book, every plan visit due in the next 60 days. Visits that
 * already have an appointment (found by the [plan:id] mark in its note) are
 * listed but skipped.
 */
export function ScheduleSheet() {
  const open = usePlansUi((s) => s.scheduling);
  const setOpen = usePlansUi((s) => s.setScheduling);
  if (!open) return null;
  return <ScheduleBody onClose={() => setOpen(false)} />;
}

function ScheduleBody({ onClose }: { onClose: () => void }) {
  const L = useTx();
  const plans = useDvs((s) => s.plans);
  const appointments = useDvs((s) => s.appointments);
  const settings = useDvs((s) => s.settings);
  const lang = settings.uiLang;
  const locale = localeOf(lang);

  const visits = useMemo(() => visitsInWindow(plans, appointments, SCHEDULE_DAYS), [plans, appointments]);
  // The preview shows the exact times that will be booked.
  const drafts = useMemo(() => appointmentsFor(visits, appointments, settings), [visits, appointments, settings]);
  const skipped = visits.length - drafts.length;

  const create = () => {
    const state = useDvs.getState();
    for (const appt of drafts) state.upsert("appointments", appt);
    toast.success(L("{n} plan visits booked", "נקבעו {n} ביקורי תוכנית", { n: drafts.length }));
    onClose();
    if (drafts[0]) {
      useScheduleUi.getState().setView("agenda");
      useScheduleUi.getState().setCursor(drafts[0].date);
      state.setScreen("schedule");
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      wide
      title={L("Schedule plan visits", "קביעת ביקורי תוכנית")}
      footer={
        <div className="flex gap-2 pb-3">
          <Btn className="flex-1" onClick={onClose}>
            {L("Close", "סגור")}
          </Btn>
          <Btn className="flex-[2]" tone="accent" disabled={drafts.length === 0} onClick={create}>
            <CalendarCheck className="size-4" />
            {L("Book {n} visits", "קבע {n} ביקורים", { n: drafts.length })}
          </Btn>
        </div>
      }
    >
      <p className="text-sm text-muted">
        {L(
          "Active plans with a visit due in the next {days} days. Each one goes into the first open slot that day; move them around in Schedule afterwards.",
          "תוכניות פעילות עם ביקור ב-{days} הימים הקרובים. כל ביקור נכנס לחלון הפנוי הראשון באותו יום; אפשר להזיז ביומן אחר כך.",
          { days: SCHEDULE_DAYS },
        )}
      </p>
      {skipped > 0 ? (
        <p className="mt-2 text-sm text-muted">{L("{n} already booked, skipped.", "{n} כבר קבועים, דילגתי.", { n: skipped })}</p>
      ) : null}

      {visits.length === 0 ? (
        <div className="mt-4">
          <EmptyState title={L("No plan visits due in the next 60 days", "אין ביקורי תוכנית ב-60 הימים הקרובים")} />
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-line rounded-lg border border-line">
          {visits.map((visit) => {
            const draft = visit.existing ? null : drafts.find((appt) => appt.note.includes(visit.plan.id) && appt.date === visit.date);
            return (
              <li key={`${visit.plan.id}-${visit.date}`} className="flex items-center justify-between gap-3 px-3 py-2.5">
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{visit.plan.clientName || visit.plan.clientPhone}</span>
                  <span className="block truncate text-xs text-muted">
                    {tierLabel(lang, visit.plan.tier)}
                    {visit.plan.clientAddress ? ` · ${visit.plan.clientAddress}` : ""}
                  </span>
                </span>
                <span className="shrink-0 text-end">
                  <span className="block text-sm font-semibold">{formatISODate(visit.date, locale)}</span>
                  {visit.existing ? (
                    <Badge>{L("Booked {date}", "קבוע {date}", { date: formatISODate(visit.existing.date, locale) })}</Badge>
                  ) : draft ? (
                    <span dir="ltr" className="block font-mono text-xs text-accent">
                      {formatTime(draft.time, locale)}
                    </span>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Sheet>
  );
}
