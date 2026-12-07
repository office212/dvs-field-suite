import { create } from "zustand";
import { todayISO } from "@/lib/dvs/calc";
import type { Appointment } from "@/lib/dvs/types";

export type ScheduleView = "day" | "week" | "month" | "agenda";
export type SchedulePanel = null | "route" | "reminders";

/**
 * View state for the Schedule screen. Kept outside the persisted app store
 * (it's not worth saving) but in a store all the same, so palette commands
 * can open a view, the editor or the reminders walk from anywhere.
 */
type ScheduleUi = {
  view: ScheduleView;
  cursor: string;
  /** The appointment being edited; `isNew` means it isn't saved yet. */
  editing: { draft: Appointment; isNew: boolean } | null;
  /** Appointment whose quick-actions sheet is open. */
  openId: string | null;
  panel: SchedulePanel;
  setView: (view: ScheduleView) => void;
  setCursor: (cursor: string) => void;
  showDay: (date: string) => void;
  edit: (draft: Appointment, isNew: boolean) => void;
  closeEditor: () => void;
  openAppt: (id: string | null) => void;
  openPanel: (panel: SchedulePanel) => void;
};

export const useScheduleUi = create<ScheduleUi>()((set) => ({
  view: "day",
  cursor: todayISO(),
  editing: null,
  openId: null,
  panel: null,
  setView: (view) => set({ view }),
  setCursor: (cursor) => set({ cursor }),
  showDay: (date) => set({ view: "day", cursor: date }),
  edit: (draft, isNew) => set({ editing: { draft, isNew }, openId: null }),
  closeEditor: () => set({ editing: null }),
  openAppt: (openId) => set({ openId }),
  openPanel: (panel) => set({ panel }),
}));
