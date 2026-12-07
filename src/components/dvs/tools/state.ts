import { create } from "zustand";
import { useDvs } from "@/lib/dvs/store";

/**
 * Which toolbox card is open. Lives outside the screen so the command palette
 * can open a tool before the Toolbox screen has mounted.
 */
export const useToolbox = create<{ open: string | null; setOpen: (id: string | null) => void }>((set) => ({
  open: null,
  setOpen: (open) => set({ open }),
}));

/** Jump to the Toolbox with one tool open. */
export function openTool(id: string) {
  useToolbox.getState().setOpen(id);
  useDvs.getState().setScreen("tools");
}
