import { create } from "zustand";
import type { ServicePlan } from "@/lib/dvs/types";

export type PlansFocus = "renewals" | "list";

/**
 * UI intent for the Plans screen, kept out of the persisted store so palette
 * commands can open the editor or the visit scheduler from anywhere.
 */
type PlansUi = {
  /** The plan being edited; `isNew` means it isn't saved yet. */
  editing: { draft: ServicePlan; isNew: boolean } | null;
  scheduling: boolean;
  focus: { to: PlansFocus; nonce: number } | null;
  edit: (draft: ServicePlan, isNew: boolean) => void;
  close: () => void;
  setScheduling: (open: boolean) => void;
  focusOn: (to: PlansFocus) => void;
};

export const usePlansUi = create<PlansUi>()((set) => ({
  editing: null,
  scheduling: false,
  focus: null,
  edit: (draft, isNew) => set({ editing: { draft, isNew } }),
  close: () => set({ editing: null }),
  setScheduling: (scheduling) => set({ scheduling }),
  focusOn: (to) => set({ focus: { to, nonce: Date.now() } }),
}));
