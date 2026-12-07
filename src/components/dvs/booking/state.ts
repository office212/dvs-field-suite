import { create } from "zustand";
import { useDvs } from "@/lib/dvs/store";

/**
 * Which booking sheet is open. Kept out of the persisted store, like the
 * Documents center state: palette commands and screen buttons open a sheet,
 * <BookingSheets /> (mounted by Leads and Schedule) draws it.
 */
export type BookingSheet = "link" | "paste";

type BookingUi = {
  sheet: BookingSheet | null;
  /** Text handed to the paste sheet (e.g. from the clipboard). */
  pasted: string;
  /** Bumped on every open so a sheet can reset its local fields. */
  nonce: number;
  close: () => void;
};

export const useBookingUi = create<BookingUi>()((set) => ({
  sheet: null,
  pasted: "",
  nonce: 0,
  close: () => set({ sheet: null }),
}));

/**
 * Open a booking sheet. The sheets live on the Leads and Schedule screens, so
 * from anywhere else this goes to Leads first.
 */
export function openBooking(sheet: BookingSheet, pasted = "") {
  const app = useDvs.getState();
  if (app.screen !== "leads" && app.screen !== "schedule") app.setScreen("leads");
  useBookingUi.setState((state) => ({ sheet, pasted, nonce: state.nonce + 1 }));
}
