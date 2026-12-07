import { useEffect } from "react";
import { todayISO } from "@/lib/dvs/calc";
import { useScheduleUi, type ScheduleView } from "./state";

const VIEW_KEYS: Record<string, ScheduleView> = { d: "day", w: "week", m: "month" };
const ORDER: ScheduleView[] = ["day", "week", "month", "agenda"];

function typing(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName);
}

/**
 * Schedule-only keys while the screen is up and nothing sits on top of it:
 * ← / → move the range, T jumps to today, D / W / M pick a view, V cycles views,
 * B opens time off.
 */
export function useScheduleKeys(shift: (dir: -1 | 1) => void) {
  useEffect(() => {
    let lastG = 0;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || typing(event.target)) return;
      // "g" starts the app-wide go-to chord; leave the next key to it.
      if (event.key === "g") {
        lastG = Date.now();
        return;
      }
      if (Date.now() - lastG < 1500) return;
      const ui = useScheduleUi.getState();
      if (ui.editing || ui.openId || ui.panel || ui.reasonFor || document.querySelector("[role=dialog]")) return;
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      if (key === "ArrowLeft" || key === "ArrowRight") {
        const rtl = document.documentElement.dir === "rtl";
        const forward = (key === "ArrowRight") !== rtl;
        shift(forward ? 1 : -1);
      } else if (key === "t") ui.setCursor(todayISO());
      else if (VIEW_KEYS[key]) ui.setView(VIEW_KEYS[key]);
      else if (key === "v") ui.setView(ORDER[(ORDER.indexOf(ui.view) + 1) % ORDER.length]);
      else if (key === "b") ui.openPanel("timeoff");
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shift]);
}
