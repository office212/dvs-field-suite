import { create } from "zustand";
import { registerCommands } from "@/lib/dvs/commands";
import { useDvs } from "@/lib/dvs/store";
import type { PackPreview } from "@/lib/dvs/sync";
import { tx } from "@/lib/dvs/tx";

/**
 * Open / view state of the Crew sync sheet. Not persisted. It lives in a
 * store so palette commands can open the sheet from anywhere; the sheet
 * itself may be mounted in more than one place (Settings and the app shell),
 * and only the first mounted host renders it.
 */
export type SyncView = "home" | "day" | "return" | "preview";

type SyncUi = {
  open: boolean;
  view: SyncView;
  preview: PackPreview | null;
  /** Bumped on every openSync() so the views can reset their local fields. */
  nonce: number;
  /** Ask the home view to open the file picker once it is on screen. */
  pickFile: boolean;
  hosts: string[];
  setView: (view: SyncView) => void;
  showPreview: (preview: PackPreview) => void;
  close: () => void;
};

export const useSyncUi = create<SyncUi>()((set) => ({
  open: false,
  view: "home",
  preview: null,
  nonce: 0,
  pickFile: false,
  hosts: [],
  setView: (view) => set({ view }),
  showPreview: (preview) => set({ open: true, view: "preview", preview }),
  close: () => set({ open: false, preview: null, view: "home", pickFile: false }),
}));

export function openSync(view: Exclude<SyncView, "preview"> = "home", opts: { pickFile?: boolean } = {}) {
  useSyncUi.setState((state) => ({
    open: true,
    view,
    preview: null,
    pickFile: Boolean(opts.pickFile),
    nonce: state.nonce + 1,
  }));
  // Nobody hosts the sheet yet (the shell doesn't mount it): Settings does.
  if (!useSyncUi.getState().hosts.length) useDvs.getState().setOverlay("settings");
}

registerCommands((lang) => {
  const group = tx(lang, "Crew", "צוות");
  return [
    {
      id: "sync-day-pack",
      group,
      title: tx(lang, "Send day pack", "שליחת חבילת יום"),
      keywords: "crew helper sync share appointments tomorrow pack סנכרון עוזר צוות תורים מחר",
      run: () => openSync("day"),
    },
    {
      id: "sync-return-pack",
      group,
      title: tx(lang, "Send return pack", "שליחת חבילת חזרה"),
      keywords: "crew helper sync jobs expenses owner pack סנכרון בעלים עבודות הוצאות",
      run: () => openSync("return"),
    },
    {
      id: "sync-open-pack",
      group,
      title: tx(lang, "Open a sync pack", "פתיחת חבילת סנכרון"),
      keywords: "crew import dvspack file merge ייבוא קובץ מיזוג צוות",
      run: () => openSync("home", { pickFile: true }),
    },
  ];
});
