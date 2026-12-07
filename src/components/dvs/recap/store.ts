import { create } from "zustand";
import { registerCommands } from "@/lib/dvs/commands";
import type { RecapPeriod } from "@/lib/dvs/recap";
import { tx } from "@/lib/dvs/tx";

/** Open state for the "Your season" story. Not persisted: it always starts closed. */
export const useRecap = create<{
  open: boolean;
  period: RecapPeriod;
  /** Bumped on every open so the story restarts from the first slide. */
  run: number;
  openRecap: (period?: RecapPeriod) => void;
  setPeriod: (period: RecapPeriod) => void;
  close: () => void;
}>()((set, get) => ({
  open: false,
  period: "year",
  run: 0,
  openRecap: (period) => set({ open: true, period: period ?? get().period, run: get().run + 1 }),
  setPeriod: (period) => set({ period }),
  close: () => set({ open: false }),
}));

export function openRecap(period: RecapPeriod = "year") {
  useRecap.getState().openRecap(period);
}

registerCommands((lang) => {
  const group = tx(lang, "Insights", "תובנות");
  const keywords = "recap season wrapped year review story summary סיכום עונה שנה";
  return [
    { id: "recap-season", group, title: tx(lang, "Your season recap", "סיכום העונה שלך"), keywords, run: () => openRecap("year") },
    { id: "recap-month", group, title: tx(lang, "This month's recap", "סיכום החודש"), keywords: `${keywords} month חודש`, run: () => openRecap("month") },
  ];
});
