import { create } from "zustand";
import { registerCommands } from "@/lib/dvs/commands";
import { useDvs } from "@/lib/dvs/store";
import { tx } from "@/lib/dvs/tx";

/** Whether the before/after video sheet is open. The sheet itself lives on the visit's send step. */
export const useReel = create<{ open: boolean; setOpen: (open: boolean) => void }>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));

/** Open the video maker for the visit on screen, moving to the send step if needed. */
export function openReel() {
  const state = useDvs.getState();
  if (state.screen !== "send") state.setScreen("send");
  useReel.getState().setOpen(true);
}

registerCommands((lang) => [
  {
    id: "reel-make",
    group: tx(lang, "Visit", "ביקור"),
    title: tx(lang, "Make a before/after video", "צור סרטון לפני/אחרי"),
    keywords: "video reel tiktok instagram story whatsapp status social before after clip mp4 סרטון וידאו רילס סטורי לפני אחרי",
    run: openReel,
  },
]);
