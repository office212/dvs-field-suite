import { useEffect } from "react";
import { saveWithToast } from "@/lib/dvs/actions";
import { useDvs } from "@/lib/dvs/store";
import { tx } from "@/lib/dvs/tx";
import { DESTINATIONS, isStep, STEPS } from "./nav";
import { Sheet } from "./ui";

function typing(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}

/**
 * Global keyboard layer (a laptop on the tailgate, or a tablet with a keyboard):
 *  ⌘K / Ctrl+K / "/"   command palette
 *  Ctrl+S              save the visit
 *  Ctrl+Z / Ctrl+⇧Z    undo / redo (outside text fields, where the browser's own undo wins)
 *  g + letter          go to a screen (g h = Today, g s = Schedule, ...)
 *  1–5                 visit steps
 *  [ / ]               previous / next visit step
 *  n                   new visit, c job clock, ? help, Shift+D theme
 */
export function useShortcuts() {
  useEffect(() => {
    let chord = false;
    let chordTimer: ReturnType<typeof setTimeout> | null = null;

    function onKey(event: KeyboardEvent) {
      const s = useDvs.getState();
      const mod = event.metaKey || event.ctrlKey;
      const key = event.key;

      if (mod && key.toLowerCase() === "k") {
        event.preventDefault();
        s.setOverlay(s.overlay === "palette" ? null : "palette");
        return;
      }
      if (mod && key.toLowerCase() === "s") {
        event.preventDefault();
        saveWithToast();
        return;
      }
      if (key === "Escape" && s.overlay) {
        s.setOverlay(null);
        return;
      }
      if (typing(event.target)) return;
      if (mod && key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) s.redo();
        else s.undo();
        return;
      }
      if (mod && key.toLowerCase() === "y") {
        event.preventDefault();
        s.redo();
        return;
      }
      if (mod || event.altKey) return;
      if (s.overlay && s.overlay !== "more") return;
      if (s.confirm) return;

      if (chord) {
        chord = false;
        const dest = DESTINATIONS.find((item) => item.hint === key.toLowerCase());
        if (dest) {
          event.preventDefault();
          s.setScreen(dest.id);
        }
        return;
      }

      if (key === "g") {
        chord = true;
        if (chordTimer) clearTimeout(chordTimer);
        chordTimer = setTimeout(() => (chord = false), 1200);
        return;
      }
      if (key === "/") {
        event.preventDefault();
        s.setOverlay("palette");
        return;
      }
      if (key === "?") {
        s.setOverlay("shortcuts");
        return;
      }
      if (key === ",") {
        s.setOverlay("settings");
        return;
      }
      if (key === "n") {
        s.setConfirm({ kind: "new" });
        return;
      }
      if (key === "c") {
        s.toggleClock();
        return;
      }
      if (key === "D" && event.shiftKey) {
        s.patchSettings({ theme: s.settings.theme === "dark" ? "light" : "dark" });
        return;
      }
      if (/^[1-5]$/.test(key)) {
        s.setScreen(STEPS[Number(key) - 1].id);
        return;
      }
      if ((key === "[" || key === "]") && isStep(s.screen)) {
        const index = STEPS.findIndex((step) => step.id === s.screen);
        const next = STEPS[Math.min(STEPS.length - 1, Math.max(0, index + (key === "]" ? 1 : -1)))];
        s.setScreen(next.id);
      }
    }

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

export function ShortcutsSheet() {
  const open = useDvs((state) => state.overlay === "shortcuts");
  const setOverlay = useDvs((state) => state.setOverlay);
  const lang = useDvs((state) => state.settings.uiLang);
  const L = (en: string, he: string) => tx(lang, en, he);
  const rows: [string, string][] = [
    ["⌘K  /  Ctrl K  /  /", L("Command palette: every action, every job", "לוח פקודות: כל פעולה, כל עבודה")],
    ["Ctrl S", L("Save the visit", "שמירת הביקור")],
    ["Ctrl Z  ·  Ctrl ⇧ Z", L("Undo · redo", "ביטול · ביצוע שוב")],
    ["1 – 5", L("Jump to a visit step", "מעבר לשלב בביקור")],
    ["[  ]", L("Previous / next step", "שלב קודם / הבא")],
    ["n", L("New visit", "ביקור חדש")],
    ["c", L("Start / stop the job clock", "הפעלה / עצירה של שעון העבודה")],
    ["⇧ D", L("Dark / light", "כהה / בהיר")],
    [",", L("Settings", "הגדרות")],
    ["?", L("This sheet", "המסך הזה")],
    ...DESTINATIONS.map((item): [string, string] => [`g ${item.hint}`, `${L("Go to", "מעבר אל")} ${lang === "he" ? item.he : item.en}`]),
  ];
  return (
    <Sheet open={open} onClose={() => setOverlay(null)} title={L("Keyboard shortcuts", "קיצורי מקלדת")}>
      <dl className="divide-y divide-line">
        {rows.map(([keys, what]) => (
          <div key={keys} className="flex min-h-11 items-center justify-between gap-4 py-1.5">
            <dt className="min-w-0 text-sm">{what}</dt>
            <dd className="flex shrink-0 items-center gap-1" dir="ltr">
              {keys.split(/\s{2,}/).map((part, index, parts) =>
                /^[/·–]$/.test(part) && index > 0 && index < parts.length - 1 ? (
                  <span key={index} className="px-0.5 text-xs text-faint">
                    {part === "/" ? L("or", "או") : part}
                  </span>
                ) : (
                  <kbd key={index} className="kbd">
                    {part}
                  </kbd>
                ),
              )}
            </dd>
          </div>
        ))}
      </dl>
    </Sheet>
  );
}
