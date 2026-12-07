import { create } from "zustand";
import type { Lead, LeadStatus } from "@/lib/dvs/types";

export type LeadsFocus = "followups" | "pipeline";

/**
 * UI intent for the Leads screen, outside the persisted store so palette
 * commands can open the intake sheet or jump to a section from anywhere.
 */
type LeadsUi = {
  /** The lead being edited; `isNew` means it isn't saved yet. */
  editing: { draft: Lead; isNew: boolean } | null;
  /** Stage shown on phones, where the pipeline is one column at a time. */
  stage: LeadStatus;
  /** Section to scroll to; `nonce` makes the same request work twice. */
  focus: { to: LeadsFocus; nonce: number } | null;
  /** Lead waiting on "start a visit?" — it replaces the job on screen. */
  starting: Lead | null;
  /** Lead whose quick-reply picker is open. */
  replyFor: Lead | null;
  setReplyFor: (lead: Lead | null) => void;
  edit: (draft: Lead, isNew: boolean) => void;
  close: () => void;
  setStage: (stage: LeadStatus) => void;
  focusOn: (to: LeadsFocus) => void;
  askStart: (lead: Lead | null) => void;
};

export const useLeadsUi = create<LeadsUi>()((set) => ({
  editing: null,
  stage: "new",
  focus: null,
  starting: null,
  replyFor: null,
  setReplyFor: (replyFor) => set({ replyFor }),
  edit: (draft, isNew) => set({ editing: { draft, isNew } }),
  close: () => set({ editing: null }),
  setStage: (stage) => set({ stage }),
  focusOn: (to) => set({ focus: { to, nonce: Date.now() } }),
  askStart: (starting) => set({ starting }),
}));
