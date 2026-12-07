import { toast } from "sonner";
import { formatISODate } from "@/lib/dvs/calc";
import { bookingFromLead, isOpenLead, moveLead } from "@/lib/dvs/leads";
import { useDvs } from "@/lib/dvs/store";
import { localeOf, tx } from "@/lib/dvs/tx";
import type { Lead, Settings } from "@/lib/dvs/types";
import { useScheduleUi } from "../schedule/state";
import { useLeadsUi } from "./state";

/** First message to a new caller; English, like the rest of the customer-facing text. */
export function leadGreeting(lead: Lead, settings: Settings) {
  const first = lead.name.trim().split(/\s+/)[0] || "there";
  const biz = settings.businessName || "Dryer Vent Services";
  const about = lead.need.trim() ? ` about ${lead.need.trim().toLowerCase()}` : " about your dryer vent";
  return `Hi ${first}, this is ${settings.techName || "the technician"} from ${biz}, following up${about}. When is a good time to come by?`;
}

/** Lead actions shared by the cards, the follow-up list and the edit sheet. */
export function useLeadActions() {
  const lang = useDvs((s) => s.settings.uiLang);
  const L = (en: string, he: string, vars?: Record<string, string | number>) => tx(lang, en, he, vars);

  /** Book the lead into the first open slot and go to the schedule. */
  const book = (lead: Lead) => {
    const state = useDvs.getState();
    const appt = bookingFromLead(lead, state.appointments, state.settings);
    state.upsert("appointments", appt);
    // Booking is a yes from the client, so the lead counts as won.
    if (isOpenLead(lead)) state.upsert("leads", moveLead(lead, "won"));
    useLeadsUi.getState().close();
    useScheduleUi.getState().showDay(appt.date);
    toast.success(
      L("Booked {date} at {time} — adjust it in Schedule", "נקבע ל-{date} בשעה {time} — אפשר לשנות ביומן", {
        date: formatISODate(appt.date, localeOf(lang)),
        time: appt.time,
      }),
    );
    state.setScreen("schedule");
  };

  /** Starting a visit replaces the job on screen, so it asks first. */
  const askStart = (lead: Lead) => useLeadsUi.getState().askStart(lead);

  const startNow = (lead: Lead) => {
    useLeadsUi.getState().close();
    useDvs.getState().jobFromLead(lead.id);
  };

  const move = (lead: Lead, status: Lead["status"]) => {
    useDvs.getState().upsert("leads", moveLead(lead, status));
  };

  return { book, askStart, startNow, move };
}
