import { Search } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { saveWithToast } from "@/lib/dvs/actions";
import { closeTopmost } from "@/lib/dvs/backstack";
import { runCommand } from "@/lib/dvs/commands";
import { useDvs } from "@/lib/dvs/store";
import { tx } from "@/lib/dvs/tx";
import { DESTINATIONS, isStep, STEPS } from "./nav";
import { controlClass, Sheet } from "./ui";

function typing(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  if (!el || !el.tagName) return false;
  const tag = el.tagName;
  if (tag === "INPUT") {
    const type = (el as HTMLInputElement).type;
    // Checkboxes, radios and buttons don't take text: shortcuts still work there.
    return !["checkbox", "radio", "button", "submit", "reset", "range", "color", "file"].includes(type);
  }
  return tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable || el.getAttribute("role") === "textbox" || Boolean(el.closest("[data-no-shortcuts]"));
}

/** A dialog that handles its own Escape (sheets, the confirm box, the palette). */
function insideDialog(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  return Boolean(el?.closest?.('[role="dialog"], [role="alertdialog"]'));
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
      if (key === "Escape") {
        // The dialog the key came from already closed itself; anything else closes the topmost layer only.
        if (event.defaultPrevented || insideDialog(event.target)) return;
        if (closeTopmost()) event.preventDefault();
        return;
      }
      if (mod && key === ",") {
        event.preventDefault();
        s.setOverlay(s.overlay === "settings" ? null : "settings");
        return;
      }
      if (mod && key === "/") {
        event.preventDefault();
        s.setOverlay(s.overlay === "shortcuts" ? null : "shortcuts");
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
        toast.dismiss("g-chord");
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
        chordTimer = setTimeout(() => {
          chord = false;
          toast.dismiss("g-chord");
        }, 1500);
        // A quick cheat sheet of where "g" can take you, gone after the next key.
        const lang = s.settings.uiLang;
        toast(tx(lang, "Go to…", "מעבר אל…"), {
          id: "g-chord",
          duration: 1500,
          description: DESTINATIONS.map((item) => `${item.hint} ${lang === "he" ? item.he : item.en}`).join(" · "),
        });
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
      if (key === "L" && event.shiftKey) {
        s.patchSettings({ uiLang: s.settings.uiLang === "he" ? "en" : "he" });
        return;
      }
      if (key === "a") {
        if (runCommand("sched-new", s.settings.uiLang)) event.preventDefault();
        return;
      }
      if (key === "l") {
        if (runCommand("leads-new", s.settings.uiLang)) event.preventDefault();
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
  const [filter, setFilter] = useState("");
  const L = (en: string, he: string) => tx(lang, en, he);
  const groups: { title: string; rows: [string, string][] }[] = [
    {
      title: L("Anywhere", "בכל מקום"),
      rows: [
        ["⌘K  /  Ctrl K  /  /", L("Command palette: every action, every job", "לוח פקודות: כל פעולה, כל עבודה")],
        ["Ctrl S", L("Save the visit", "שמירת הביקור")],
        ["Ctrl Z  ·  Ctrl ⇧ Z", L("Undo · redo", "ביטול · ביצוע שוב")],
        ["Esc", L("Close the top sheet or screen layer", "סגירת החלון העליון")],
        ["Ctrl ,  /  ,", L("Settings", "הגדרות")],
        ["Ctrl /  /  ?", L("This sheet", "המסך הזה")],
        ["⇧ D", L("Dark / light", "כהה / בהיר")],
        ["⇧ L", L("English / Hebrew", "אנגלית / עברית")],
      ],
    },
    {
      title: L("Create", "יצירה"),
      rows: [
        ["n", L("New visit", "ביקור חדש")],
        ["a", L("New appointment", "תור חדש")],
        ["l", L("New lead (phone call)", "ליד חדש (שיחת טלפון)")],
        ["c", L("Start / stop the job clock", "הפעלה / עצירה של שעון העבודה")],
      ],
    },
    {
      title: L("Visit steps", "שלבי הביקור"),
      rows: [
        ["1 – 5", L("Jump to a visit step", "מעבר לשלב בביקור")],
        ["[  ]", L("Previous / next step", "שלב קודם / הבא")],
      ],
    },
    {
      title: L("In the palette", "בלוח הפקודות"),
      rows: [
        ["↑  ↓  ·  Home  ·  End", L("Move through results", "מעבר בין תוצאות")],
        ["Alt 1 – 9", L("Run the 1st–9th result", "הפעלת תוצאה 1–9")],
        ["Tab", L("Next category", "הקטגוריה הבאה")],
        ["=", L("Calculator: =240*1.08875", "מחשבון: =240*1.08875")],
        ["@  ·  #  ·  >", L("Only clients · only jobs · only actions", "רק לקוחות · רק עבודות · רק פעולות")],
      ],
    },
    {
      title: L("Go to (press g, then)", "מעבר (g ואז)"),
      rows: DESTINATIONS.map((item): [string, string] => [`g ${item.hint}`, `${L("Go to", "מעבר אל")} ${lang === "he" ? item.he : item.en}`]),
    },
  ];
  const q = filter.trim().toLowerCase();
  const shown = groups
    .map((group) => ({ ...group, rows: q ? group.rows.filter(([keys, what]) => `${keys} ${what}`.toLowerCase().includes(q)) : group.rows }))
    .filter((group) => group.rows.length);
  return (
    <Sheet
      open={open}
      onClose={() => {
        setOverlay(null);
        setFilter("");
      }}
      title={L("Keyboard shortcuts", "קיצורי מקלדת")}
    >
      <div className="relative mb-2">
        <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
        <input
          type="search"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder={L("Find a shortcut…", "חיפוש קיצור…")}
          aria-label={L("Find a shortcut", "חיפוש קיצור")}
          className={`${controlClass} h-11 ps-9 text-sm`}
        />
      </div>
      {shown.length === 0 ? <p className="py-6 text-center text-sm text-muted">{L("No shortcut matches.", "אין קיצור מתאים.")}</p> : null}
      {shown.map((group) => (
        <div key={group.title} className="mt-3 first:mt-1">
          <p className="text-[11px] font-bold tracking-[0.14em] text-faint uppercase">{group.title}</p>
          <dl className="divide-y divide-line">
            {group.rows.map(([keys, what]) => (
              <div key={keys} className="flex min-h-11 items-center justify-between gap-4 py-1.5">
                <dt className="min-w-0 text-sm">{what}</dt>
                <dd className="flex shrink-0 flex-wrap items-center justify-end gap-1" dir="ltr">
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
        </div>
      ))}
      <p className="mt-4 text-xs text-faint">{L("Shortcuts pause while you type in a field.", "הקיצורים מושהים בזמן הקלדה בשדה.")}</p>
    </Sheet>
  );
}
