import { toast } from "sonner";
import { todayISO } from "@/lib/dvs/calc";
import { addDays, moveLead } from "@/lib/dvs/leads";
import { useDvs } from "@/lib/dvs/store";
import { tx } from "@/lib/dvs/tx";
import type { Lead, Settings } from "@/lib/dvs/types";
import { draftOn } from "../schedule/common";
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

  /**
   * Open the appointment editor prefilled from the lead (name, phone, address,
   * need, a dryer-type guess) on its follow-up day or tomorrow, first free slot.
   * Saving the booking marks the lead won.
   */
  const book = (lead: Lead) => {
    const state = useDvs.getState();
    const today = todayISO();
    const date = lead.followUpOn && lead.followUpOn > today ? lead.followUpOn : addDays(today, 1);
    const roof = /roof/i.test(lead.need) ? "roof" : "";
    useLeadsUi.getState().close();
    state.setScreen("schedule");
    useScheduleUi.getState().showDay(date);
    useScheduleUi.getState().edit(
      draftOn(date, {
        clientName: lead.name,
        clientPhone: lead.phone,
        clientAddress: lead.address,
        note: [lead.need, lead.sourceDetail ? `(${lead.sourceDetail})` : ""].filter(Boolean).join(" "),
        durationMin: /building|units|several|בניין/i.test(lead.need) ? 120 : 60,
        leadId: lead.id,
        ...(roof ? { termination: roof } : {}),
      }),
      true,
    );
    toast(L("Check the time and tap Book it", "בדוק את השעה ולחץ קבע תור"));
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
