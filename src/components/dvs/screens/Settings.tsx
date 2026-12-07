import { PaymentSettingsSection } from "@/components/dvs/payments";
import { BRAND, prepareLogo } from "@/lib/dvs/brand";
import {
  ArrowDown,
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileJson,
  Github,
  Image as ImageIcon,
  Map as MapIcon,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { create } from "zustand";
import { cn } from "@/lib/cn";
import { money, uid } from "@/lib/dvs/calc";
import { registerCommands } from "@/lib/dvs/commands";
import { CATALOG, catalogAll } from "@/lib/dvs/content";
import { download } from "@/lib/dvs/exporters";
import { t } from "@/lib/dvs/i18n";
import { flushStorage, lastSavedAt, onSaved, requestPersistence } from "@/lib/dvs/idb";
import { photoKey } from "@/lib/dvs/photos";
import { closeTopmost } from "@/lib/dvs/backstack";
import { buzz, DEFAULT_SETTINGS, DEFAULT_TEMPLATES, exportBackup, importBackup, useDvs } from "@/lib/dvs/store";
import { baseVars, fillTemplate, TEMPLATE_KEYS } from "@/lib/dvs/templates";
import { localeOf, tx, useTx } from "@/lib/dvs/tx";
import type { Accent, CustomCatalogItem, Job, MessageTemplate, SavedJob, Settings } from "@/lib/dvs/types";
import { Num } from "../tools/kit";
import {
  askNotificationPermission,
  backupNow,
  checkForUpdate,
  DEFAULT_SHELL_PREFS,
  openWhatsNew,
  SHELL_VERSION,
  startTour,
  useShellPrefs,
  type ShellPrefs,
} from "../Background";
import { Badge, Btn, Callout, controlClass, CopyButton, Field, Kbd, Meter, Section, Segment, Sheet, Toggle } from "../ui";
import { CrewSection } from "../sync/CrewSection";
import { SyncSheet } from "../sync/SyncSheet";

export const APP_VERSION = "7.0";
const REPO_URL = "https://github.com/office212/dvs-field-suite";

/* ------------------------------------------------------------------ */
/* Jump-to-section, reachable from the command palette                  */
/* ------------------------------------------------------------------ */

type SectionId = "business" | "payments" | "appearance" | "access" | "work" | "safety" | "pricebook" | "templates" | "crew" | "data" | "about";

const useSettingsUi = create<{ target: SectionId | null; setTarget: (target: SectionId | null) => void }>((set) => ({
  target: null,
  setTarget: (target) => set({ target }),
}));

function openSettingsAt(target: SectionId) {
  useSettingsUi.getState().setTarget(target);
  useDvs.getState().setOverlay("settings");
}

/** Words the Settings search matches for each section, in both languages. */
const SECTION_WORDS: Record<SectionId, string> = {
  business: "business name tech phone email website license review link tax logo עסק שם טלפון אימייל אתר רישיון ביקורות מס לוגו",
  payments: "payments zelle venmo cash app paypal check card fee pay link תשלום תשלומים זלה ונמו פייפאל צ'ק כרטיס עמלה",
  appearance: "appearance language theme dark light accent colour color text size vibrate haptics מראה שפה ערכת נושא כהה בהיר צבע גודל טקסט רטט",
  access: "accessibility contrast high contrast motion animation reduce bold text underline links screen awake wake badge icon נגישות ניגודיות תנועה אנימציה מודגש קישורים מסך ער תג",
  work: "work schedule day start appointment length reminder months goal mileage notifications backup עבודה יומן תחילת יום תור תזכורת יעד נסיעה התראות גיבוי",
  safety: "safety checklist gas ladder co בטיחות רשימה גז סולם",
  pricebook: "price book prices catalog lines add-ons tiers hide מחירון מחירים שורות תוספות",
  templates: "message templates sms whatsapp text placeholders תבניות הודעה הודעות",
  crew: "crew sync helper pack team צוות סנכרון עוזר חבילה",
  data: "data backup export import storage photos cleanup shrink reset diagnostics נתונים גיבוי ייצוא ייבוא אחסון תמונות ניקוי כיווץ איפוס",
  about: "about version github source tour what's new update shortcuts אודות גרסה קוד סיור מה חדש עדכון קיצורים",
};

/** Download the settings, message templates and display choices only (no jobs or photos). */
function exportSettingsFile() {
  const { settings, templates } = useDvs.getState();
  const { setPrefs: _setPrefs, ...prefs } = useShellPrefs.getState();
  const file = { kind: "dvs-settings", version: 1, exportedAt: new Date().toISOString(), settings, templates, prefs };
  download(`dvs-settings-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(file, null, 2), "application/json");
}

/**
 * Apply a settings file. Only keys this app knows, with the same kind of value,
 * are taken, so a file from an older or newer version can't break anything.
 * Returns how many settings changed, or null when the file isn't a settings file.
 */
function importSettingsText(text: string): number | null {
  let data: { kind?: string; settings?: Record<string, unknown>; templates?: unknown; prefs?: Record<string, unknown> };
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!data || data.kind !== "dvs-settings" || typeof data.settings !== "object" || !data.settings) return null;
  const current = useDvs.getState().settings as unknown as Record<string, unknown>;
  const known = { ...(DEFAULT_SETTINGS as unknown as Record<string, unknown>), ...current };
  const patch: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data.settings)) {
    if (!(key in known) || key === "onboarded" || key === "lastBackupAt") continue;
    const base = known[key];
    const sameKind = base === null || base === undefined || value === null || typeof base === typeof value || (Array.isArray(base) && Array.isArray(value));
    if (sameKind && JSON.stringify(current[key]) !== JSON.stringify(value)) patch[key] = value;
  }
  useDvs.getState().patchSettings(patch as Partial<Settings>);
  if (Array.isArray(data.templates)) {
    const valid = (data.templates as MessageTemplate[]).filter((item) => item && typeof item.id === "string" && typeof item.body === "string");
    const byId = new Map(useDvs.getState().templates.map((item) => [item.id, item]));
    for (const item of valid) byId.set(item.id, { id: item.id, name: String(item.name ?? ""), body: item.body });
    useDvs.setState({ templates: [...byId.values()] });
  }
  if (data.prefs && typeof data.prefs === "object") {
    const prefs: Partial<ShellPrefs> = {};
    for (const key of Object.keys(DEFAULT_SHELL_PREFS) as (keyof ShellPrefs)[]) {
      if (key === "tourDone" || key === "lastSeenVersion") continue;
      const value = data.prefs[key];
      if (value !== undefined && typeof value === typeof DEFAULT_SHELL_PREFS[key]) (prefs as Record<string, unknown>)[key] = value;
    }
    useShellPrefs.getState().setPrefs(prefs);
  }
  return Object.keys(patch).length;
}

/** Everything the developer needs to help, in one paste. */
function diagnostics() {
  const s = useDvs.getState();
  const photos = [s.job, ...s.archive.map((entry) => entry.job)].reduce((n, job) => n + job.photoBefore.length + job.photoAfter.length, 0);
  const standalone = window.matchMedia?.("(display-mode: standalone)").matches;
  return [
    `DVS Field Suite v${APP_VERSION}`,
    `Device: ${navigator.userAgent}`,
    `Installed app: ${standalone ? "yes" : "no"} · Online: ${navigator.onLine ? "yes" : "no"} · Worker: ${navigator.serviceWorker?.controller ? "active" : "none"}`,
    `Screen: ${window.innerWidth}×${window.innerHeight} @${window.devicePixelRatio}x · Language: ${s.settings.uiLang} · Theme: ${s.settings.theme}/${s.settings.accent}`,
    `Saved jobs: ${s.archive.length} · Photos: ${photos} · Appointments: ${s.appointments.length} · Leads: ${s.leads.length} · Expenses: ${s.expenses.length}`,
    `Last backup: ${s.settings.lastBackupAt ?? "never"}`,
  ].join("\n");
}

registerCommands((lang) => {
  const group = tx(lang, "Settings", "הגדרות");
  const prefs = useShellPrefs.getState();
  const L = (en: string, he: string) => tx(lang, en, he);
  const at = (id: SectionId, en: string, he: string, keywords: string) => ({
    id: `settings-${id}`,
    group,
    title: `${L("Settings", "הגדרות")}: ${L(en, he)}`,
    keywords: `${keywords} ${SECTION_WORDS[id]}`,
    run: () => openSettingsAt(id),
  });
  return [
    at("business", "business details", "פרטי העסק", "company"),
    at("payments", "payments", "תשלומים", ""),
    at("appearance", "appearance", "מראה", ""),
    at("access", "accessibility", "נגישות", ""),
    at("work", "work & schedule", "עבודה ויומן", ""),
    at("safety", "safety checklist", "רשימת בטיחות", ""),
    at("crew", "crew sync", "סנכרון צוות", ""),
    at("about", "about & version", "אודות וגרסה", ""),
    { id: "shell-photos", group, title: L("Free up space: shrink old photos", "פינוי מקום: כיווץ תמונות ישנות"), keywords: "storage cleanup photos space full אחסון ניקוי תמונות מקום", run: () => openSettingsAt("data") },
    { id: "shell-whatsnew", group, title: L("What's new in this version", "מה חדש בגרסה הזו"), keywords: "release notes changelog update חדש", run: openWhatsNew },
    { id: "shell-tour", group, title: L("Take the guided tour", "סיור מודרך"), keywords: "help intro tutorial onboarding עזרה הדרכה", run: startTour },
    {
      id: "shell-update",
      group,
      title: L("Check for app updates", "בדיקת עדכונים"),
      keywords: "update new version upgrade עדכון גרסה",
      run: () => void checkForUpdate().then((state) => toast(state === "offline" ? L("No signal. Try again later.", "אין קליטה. נסו שוב מאוחר יותר.") : state === "none" ? L("Updates arrive automatically in the installed app.", "עדכונים מגיעים אוטומטית באפליקציה המותקנת.") : L("Checking… a prompt appears if there's a new version.", "בודק… תופיע הודעה אם יש גרסה חדשה."))),
    },
    {
      id: "shell-contrast",
      group,
      title: `${prefs.contrast === "more" ? "✓ " : ""}${L("High contrast", "ניגודיות גבוהה")}`,
      keywords: "accessibility contrast sun bright readable נגישות ניגודיות שמש",
      run: () => prefs.setPrefs({ contrast: prefs.contrast === "more" ? "auto" : "more" }),
    },
    {
      id: "shell-motion",
      group,
      title: `${prefs.motion === "reduce" ? "✓ " : ""}${L("Reduce motion", "הפחתת תנועה")}`,
      keywords: "animation accessibility motion נגישות אנימציה",
      run: () => prefs.setPrefs({ motion: prefs.motion === "reduce" ? "auto" : "reduce" }),
    },
    {
      id: "shell-bold",
      group,
      title: `${prefs.boldText ? "✓ " : ""}${L("Bold text", "טקסט מודגש")}`,
      keywords: "accessibility font weight readable נגישות גופן",
      run: () => prefs.setPrefs({ boldText: !prefs.boldText }),
    },
    { id: "shell-export-settings", group, title: L("Export settings only", "ייצוא הגדרות בלבד"), keywords: "settings file copy phone transfer העברה קובץ", run: exportSettingsFile },
    {
      id: "shell-diagnostics",
      group,
      title: L("Copy diagnostics for support", "העתקת פרטי אבחון לתמיכה"),
      keywords: "support debug help bug תמיכה באג",
      run: () => void navigator.clipboard?.writeText(diagnostics()).then(
        () => toast.success(L("Diagnostics copied", "פרטי האבחון הועתקו")),
        () => toast.error(L("Could not copy", "לא ניתן להעתיק")),
      ),
    },
  ];
});

registerCommands((lang) => {
  const group = tx(lang, "Settings", "הגדרות");
  return [
    {
      id: "settings-pricebook",
      group,
      title: tx(lang, "Settings: price book", "הגדרות: מחירון"),
      keywords: "prices catalog price book lines מחירון מחירים",
      run: () => openSettingsAt("pricebook"),
    },
    {
      id: "settings-templates",
      group,
      title: tx(lang, "Settings: templates", "הגדרות: תבניות הודעה"),
      keywords: "message templates sms whatsapp text תבניות הודעות",
      run: () => openSettingsAt("templates"),
    },
    {
      id: "settings-data",
      group,
      title: tx(lang, "Settings: data & backup", "הגדרות: נתונים וגיבוי"),
      keywords: "backup export import storage restore גיבוי ייצוא ייבוא",
      run: () => openSettingsAt("data"),
    },
  ];
});

/* ------------------------------------------------------------------ */
/* Bits                                                                */
/* ------------------------------------------------------------------ */

const ACCENTS: { id: Accent; color: string; en: string; he: string }[] = [
  { id: "brand", color: "#c2570b", en: "Brand", he: "מותג" },
  { id: "orange", color: "#e85d00", en: "Orange", he: "כתום" },
  { id: "blue", color: "#2563eb", en: "Blue", he: "כחול" },
  { id: "green", color: "#15803d", en: "Green", he: "ירוק" },
  { id: "violet", color: "#7c3aed", en: "Violet", he: "סגול" },
  { id: "red", color: "#dc2626", en: "Red", he: "אדום" },
  { id: "teal", color: "#0d9488", en: "Teal", he: "טורקיז" },
];

const SearchContext = createContext("");

function Block({ id, children }: { id: SectionId; children: ReactNode }) {
  const query = useContext(SearchContext);
  if (query && !matchesSection(id, query)) return null;
  return (
    <div id={`settings-${id}`} data-section={id} className="scroll-mt-28">
      {children}
    </div>
  );
}

function matchesSection(id: SectionId, query: string) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const hay = `${id} ${SECTION_WORDS[id]}`.toLowerCase();
  return words.every((word) => hay.includes(word));
}

/** "Reset this section" with the same two-tap guard as other destructive buttons. */
function SectionReset({ onReset }: { onReset: () => void }) {
  const L = useTx();
  return (
    <ConfirmBtn
      tone="plain"
      size="sm"
      icon={<RotateCcw className="size-3.5" />}
      label={L("Reset", "איפוס")}
      confirmLabel={L("Reset?", "לאפס?")}
      title={L("Put this section back to the defaults", "החזרת החלק הזה לברירת המחדל")}
      onConfirm={() => {
        onReset();
        toast.success(L("Section reset", "החלק אופס"));
      }}
    />
  );
}

/** Pick only some keys of the factory settings, for per-section reset. */
function defaultsFor<K extends keyof Settings>(keys: K[]): Pick<Settings, K> {
  const out = {} as Pick<Settings, K>;
  for (const key of keys) out[key] = DEFAULT_SETTINGS[key];
  return out;
}

/** "Saved" chip in the header: flashes each time edits reach the disk. */
function SavedChip() {
  const L = useTx();
  const [at, setAt] = useState(lastSavedAt());
  const [fresh, setFresh] = useState(false);
  useEffect(
    () =>
      onSaved((when) => {
        setAt(when);
        setFresh(true);
      }),
    [],
  );
  useEffect(() => {
    if (!fresh) return;
    const id = setTimeout(() => setFresh(false), 1800);
    return () => clearTimeout(id);
  }, [fresh]);
  return (
    <span
      aria-live="polite"
      className={cn(
        "inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-xs font-semibold transition-colors",
        fresh ? "bg-ok-soft text-ok" : "text-faint",
      )}
      title={at ? new Date(at).toLocaleTimeString() : undefined}
    >
      <Check className="size-3.5" aria-hidden="true" />
      {fresh ? L("Saved", "נשמר") : L("Changes save automatically", "שינויים נשמרים אוטומטית")}
    </span>
  );
}

function Label({ children }: { children: ReactNode }) {
  return <p className="mb-1.5 text-sm font-medium text-muted">{children}</p>;
}

/** Two-tap confirm for destructive buttons, so a stray tap in the van does nothing. */
function ConfirmBtn({
  label,
  confirmLabel,
  onConfirm,
  tone = "danger",
  size = "md",
  icon,
  title,
}: {
  title?: string;
  label: string;
  confirmLabel: string;
  onConfirm: () => void;
  tone?: "danger" | "plain";
  size?: "sm" | "md";
  icon?: ReactNode;
}) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const id = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(id);
  }, [armed]);
  return (
    <Btn
      tone={armed ? "danger" : tone}
      size={size}
      title={title}
      onClick={() => {
        if (!armed) return setArmed(true);
        setArmed(false);
        onConfirm();
      }}
    >
      {icon}
      {armed ? confirmLabel : label}
    </Btn>
  );
}

function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

/* ------------------------------------------------------------------ */
/* Overlay                                                             */
/* ------------------------------------------------------------------ */

export function SettingsOverlay() {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang);
  const setOverlay = useDvs((state) => state.setOverlay);
  const target = useSettingsUi((state) => state.target);
  const setTarget = useSettingsUi((state) => state.setTarget);
  const [query, setQuery] = useState("");
  const [current, setCurrent] = useState<SectionId>("business");
  const scroller = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);

  /** Scroll to a section and give it a brief ring so the eye lands on it. */
  function jump(id: SectionId) {
    const el = document.getElementById(`settings-${id}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "start" });
    el.classList.remove("flash-ring");
    void el.offsetWidth;
    el.classList.add("flash-ring");
    setCurrent(id);
  }

  useEffect(() => {
    if (!target) return;
    setQuery("");
    const frame = requestAnimationFrame(() => {
      jump(target);
      setTarget(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [target, setTarget]);

  // Highlight the section being read in the chip bar (scrollspy).
  useEffect(() => {
    const root = scroller.current;
    if (!root || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const top = entries.filter((entry) => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        const id = top?.target.getAttribute("data-section") as SectionId | null;
        if (id) setCurrent(id);
      },
      { root, rootMargin: "-120px 0px -55% 0px" },
    );
    root.querySelectorAll("[data-section]").forEach((el) => observer.observe(el));
    // The last sections are short: at the very bottom, the last one is the one being read.
    const onScroll = () => {
      if (root.scrollTop + root.clientHeight < root.scrollHeight - 8) return;
      const all = root.querySelectorAll("[data-section]");
      const last = all[all.length - 1]?.getAttribute("data-section") as SectionId | null;
      if (last) setCurrent(last);
    };
    root.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      observer.disconnect();
      root.removeEventListener("scroll", onScroll);
    };
  }, [query]);

  // Keep the highlighted chip in view on narrow screens.
  useEffect(() => {
    navRef.current?.querySelector(`[data-chip="${current}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [current]);

  const nav: { id: SectionId; label: string }[] = [
    { id: "business", label: L("Business", "עסק") },
    { id: "payments", label: L("Payments", "תשלומים") },
    { id: "appearance", label: L("Look", "מראה") },
    { id: "access", label: L("Access", "נגישות") },
    { id: "work", label: L("Work", "עבודה") },
    { id: "safety", label: L("Safety", "בטיחות") },
    { id: "pricebook", label: L("Price book", "מחירון") },
    { id: "templates", label: L("Messages", "הודעות") },
    { id: "crew", label: L("Crew", "צוות") },
    { id: "data", label: L("Data", "נתונים") },
    { id: "about", label: L("About", "אודות") },
  ];

  const shownNav = query.trim() ? nav.filter((item) => matchesSection(item.id, query.trim())) : nav;

  return (
    <div
      ref={scroller}
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
      className="no-print fixed inset-0 z-40 overflow-y-auto bg-bg"
      onKeyDown={(event) => {
        // Escape from inside Settings closes it (the global handler leaves dialogs to themselves).
        if (event.key !== "Escape" || event.defaultPrevented) return;
        event.stopPropagation();
        closeTopmost();
      }}
    >
      <div className="sticky top-0 z-10 border-b border-line bg-bg/95 backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 pt-3 pb-2">
          <div className="flex min-w-0 items-center gap-2">
            <h2 id="settings-title" className="text-xl font-extrabold">
              {t(lang, "settings")}
            </h2>
            <span className="hidden sm:inline">
              <SavedChip />
            </span>
          </div>
          <button
            type="button"
            className="press grid size-11 place-items-center rounded-full border border-line bg-surface text-muted hover:text-fg"
            onClick={() => setOverlay(null)}
            aria-label={t(lang, "close")}
            title="Esc"
          >
            <X className="size-5" />
          </button>
        </div>
        <div className="mx-auto max-w-2xl px-4 pb-2">
          <div className="relative">
            <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape" && query) {
                  event.stopPropagation();
                  event.nativeEvent.stopImmediatePropagation();
                  setQuery("");
                }
              }}
              placeholder={L("Search settings: tax, backup, contrast…", "חיפוש בהגדרות: מס, גיבוי, ניגודיות…")}
              aria-label={L("Search settings", "חיפוש בהגדרות")}
              className={cn(controlClass, "h-10 ps-9 text-sm")}
            />
          </div>
        </div>
        <nav ref={navRef} className="scroll-x mx-auto flex max-w-2xl gap-1 overflow-x-auto px-4 pb-2" aria-label={L("Sections", "חלקים")}>
          {shownNav.map((item) => (
            <button
              key={item.id}
              type="button"
              data-chip={item.id}
              aria-current={current === item.id ? "true" : undefined}
              onClick={() => jump(item.id)}
              className={cn(
                "press h-9 shrink-0 rounded-full border px-3 text-xs font-bold whitespace-nowrap",
                current === item.id ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface text-muted hover:text-fg",
              )}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </div>
      <SearchContext.Provider value={query.trim()}>
      <div className="mx-auto max-w-2xl space-y-4 px-4 pt-4 pb-24">
        {query.trim() && shownNav.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line px-4 py-10 text-center">
            <Search aria-hidden="true" className="mx-auto size-7 text-faint" />
            <p className="mt-2 text-sm font-semibold text-muted">{L("No setting matches “{q}”.", "אין הגדרה שמתאימה ל־“{q}”.", { q: query.trim() })}</p>
            <button type="button" className="mt-2 text-sm font-bold text-accent" onClick={() => setQuery("")}>
              {L("Clear search", "ניקוי החיפוש")}
            </button>
          </div>
        ) : null}
        <BusinessSection />
        <Block id="payments">
          <PaymentSettingsSection />
        </Block>
        <AppearanceSection />
        <AccessibilitySection />
        <WorkSection />
        <SafetySection />
        <PriceBookSection />
        <TemplatesSection />
        <Block id="crew">
          <CrewSection />
        </Block>
        <DataSection />
        <AboutSection />
      </div>
      </SearchContext.Provider>
      <SyncSheet />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Business                                                            */
/* ------------------------------------------------------------------ */

function BusinessSection() {
  const L = useTx();
  const settings = useDvs((state) => state.settings);
  const patchSettings = useDvs((state) => state.patchSettings);
  const lang = settings.uiLang;
  const KINDS: Partial<Record<keyof Settings, { type: string; autoComplete: string }>> = {
    phone: { type: "tel", autoComplete: "tel" },
    email: { type: "email", autoComplete: "email" },
    site: { type: "url", autoComplete: "url" },
    businessName: { type: "text", autoComplete: "organization" },
    techName: { type: "text", autoComplete: "name" },
  };
  const text = (key: keyof Settings, label: string, ltr = false, mono = false) => (
    <Field label={label}>
      <input
        type={KINDS[key]?.type ?? "text"}
        autoComplete={KINDS[key]?.autoComplete ?? "off"}
        autoCapitalize={key === "businessName" || key === "techName" ? "words" : "off"}
        dir={ltr ? "ltr" : undefined}
        aria-invalid={issues[key] ? true : undefined}
        className={cn(controlClass, mono ? "font-mono" : "", issues[key] && "border-warn")}
        value={String(settings[key] ?? "")}
        onChange={(event) => patchSettings({ [key]: event.target.value } as Partial<Settings>)}
      />
      {issues[key] ? <span className="mt-1 block text-xs font-medium text-warn">{issues[key]}</span> : null}
    </Field>
  );
  const reviewOk = /^https?:\/\/\S+$/.test(settings.reviewLink.trim());
  // Gentle checks: they only warn, they never block typing.
  const issues: Partial<Record<keyof Settings, string>> = {};
  if (settings.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(settings.email.trim())) issues.email = L("That doesn't look like an email address.", "זו לא נראית כתובת אימייל.");
  if (settings.phone.trim() && settings.phone.replace(/\D/g, "").length < 7) issues.phone = L("A phone number needs at least 7 digits.", "למספר טלפון צריך לפחות 7 ספרות.");
  if (settings.site.trim() && !/^(https?:\/\/)?[\w-]+(\.[\w-]+)+(\/\S*)?$/i.test(settings.site.trim())) issues.site = L("Use a web address like dryer-ventservices.com.", "השתמשו בכתובת כמו dryer-ventservices.com.");
  if (settings.reviewLink.trim() && !reviewOk) issues.reviewLink = L("Review links start with https://", "קישור לביקורות מתחיל ב-https://");

  return (
    <Block id="business">
      <Section title={t(lang, "business")}>
        <LogoPicker />
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {text("businessName", t(lang, "businessName"))}
          {text("techName", t(lang, "techName"))}
          {text("phone", t(lang, "companyPhone"), true, true)}
          {text("email", t(lang, "email"), true)}
          {text("site", t(lang, "website"), true)}
          {text("licenseNo", L("License number", "מספר רישיון"), true, true)}
          <div className="sm:col-span-2">
            <Field label={t(lang, "reviewLink")}>
              <div className="flex gap-2">
                <input
                  type="url"
                  autoCapitalize="off"
                  dir="ltr"
                  aria-invalid={issues.reviewLink ? true : undefined}
                  className={cn(controlClass, issues.reviewLink && "border-warn")}
                  value={settings.reviewLink}
                  onChange={(event) => patchSettings({ reviewLink: event.target.value })}
                />
                <Btn
                  className="h-12 shrink-0"
                  disabled={!reviewOk}
                  onClick={() => window.open(settings.reviewLink.trim(), "_blank", "noopener,noreferrer")}
                >
                  <ExternalLink className="size-4" />
                  {L("Test link", "בדוק קישור")}
                </Btn>
              </div>
              {issues.reviewLink ? <span className="mt-1 block text-xs font-medium text-warn">{issues.reviewLink}</span> : null}
            </Field>
          </div>
          <Num label={t(lang, "defaultTax")} suffix="%" value={settings.defaultTax} onChange={(defaultTax) => patchSettings({ defaultTax })} step={0.125} />
        </div>
      </Section>
    </Block>
  );
}

function LogoPicker() {
  const L = useTx();
  const settings = useDvs((state) => state.settings);
  const patchSettings = useDvs((state) => state.patchSettings);
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-xl border border-line bg-surface-2 p-3">
      <div className="grid h-24 w-44 shrink-0 place-items-center rounded-lg bg-[#FDF8F0] p-2">
        <img src={settings.logo || BRAND.logo} alt="" className="max-h-full max-w-full object-contain" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold">{L("Logo", "לוגו")}</p>
        <p className="text-xs text-muted">
          {settings.logo
            ? L("Your uploaded logo is on every certificate, document and share card.", "הלוגו שהעלית מופיע על כל תעודה, מסמך וכרטיס שיתוף.")
            : L("The Dryer Vent Services logo is on every certificate, document and share card.", "הלוגו של Dryer Vent Services מופיע על כל תעודה, מסמך וכרטיס שיתוף.")}
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Btn onClick={() => input.current?.click()}>{L("Upload logo", "העלה לוגו")}</Btn>
          {settings.logo ? <Btn onClick={() => patchSettings({ logo: null })}>{L("Use built-in logo", "חזור ללוגו המקורי")}</Btn> : null}
        </div>
        <input
          ref={input}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            prepareLogo(file)
              .then((logo) => {
                patchSettings({ logo });
                toast.success(L("Logo updated", "הלוגו עודכן"));
              })
              .catch(() => toast.error(L("Could not read that image", "לא ניתן לקרוא את התמונה")));
          }}
        />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Appearance                                                          */
/* ------------------------------------------------------------------ */

function AppearanceSection() {
  const L = useTx();
  const settings = useDvs((state) => state.settings);
  const patchSettings = useDvs((state) => state.patchSettings);
  const lang = settings.uiLang;

  return (
    <Block id="appearance">
      <Section
        title={L("Appearance", "מראה")}
        action={<SectionReset onReset={() => patchSettings({ ...defaultsFor(["theme", "accent", "fontScale", "haptics"]) })} />}
      >
        <div className="grid gap-4">
          <div>
            <Label>{t(lang, "uiLanguage")}</Label>
            <Segment
              value={settings.uiLang}
              onChange={(uiLang) => patchSettings({ uiLang })}
              options={[
                { id: "en" as const, label: "English" },
                { id: "he" as const, label: "עברית" },
              ]}
            />
          </div>
          <div>
            <Label>{t(lang, "theme")}</Label>
            <Segment
              value={settings.theme}
              onChange={(theme) => patchSettings({ theme })}
              options={[
                { id: "light" as const, label: t(lang, "light") },
                { id: "dark" as const, label: t(lang, "dark") },
              ]}
            />
          </div>
          <div>
            <Label>{L("Accent color", "צבע הדגשה")}</Label>
            <div role="radiogroup" aria-label={L("Accent color", "צבע הדגשה")} className="flex flex-wrap gap-2">
              {ACCENTS.map((accent) => {
                const on = settings.accent === accent.id;
                return (
                  <button
                    key={accent.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => patchSettings({ accent: accent.id })}
                    className={cn(
                      "flex min-h-11 items-center gap-2 rounded-lg border px-3 text-sm font-semibold",
                      on ? "border-fg bg-surface-2" : "border-line",
                    )}
                  >
                    <span
                      className={cn("size-5 rounded-full", on ? "ring-2 ring-fg ring-offset-2 ring-offset-surface" : "")}
                      style={{ backgroundColor: accent.color }}
                    />
                    {lang === "he" ? accent.he : accent.en}
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <Label>{L("Text size", "גודל טקסט")}</Label>
            <Segment
              value={settings.fontScale}
              onChange={(fontScale) => patchSettings({ fontScale })}
              options={[
                { id: "sm" as const, label: L("Small", "קטן") },
                { id: "md" as const, label: L("Medium", "בינוני") },
                { id: "lg" as const, label: L("Large", "גדול") },
              ]}
            />
            <p className="mt-2 rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm text-muted">
              {L("Preview: Airflow after cleaning 182 CFM, up 64%.", "תצוגה: זרימה אחרי ניקוי 182 CFM, עלייה של 64%.")}
            </p>
          </div>
          <Toggle
            on={settings.haptics}
            onChange={(haptics) => {
              patchSettings({ haptics });
              if (haptics) buzz(20);
            }}
            label={L("Vibrate on taps", "רטט בלחיצות")}
            hint={L("Short buzz on save, clock and counters. Phones only.", "רטט קצר בשמירה, בשעון ובמונים. בטלפונים בלבד.")}
          />
        </div>
      </Section>
    </Block>
  );
}

/* ------------------------------------------------------------------ */
/* Work & schedule                                                     */
/* ------------------------------------------------------------------ */

function WorkSection() {
  const L = useTx();
  const settings = useDvs((state) => state.settings);
  const patchSettings = useDvs((state) => state.patchSettings);

  return (
    <Block id="work">
      <Section
        title={L("Work & schedule", "עבודה ויומן")}
        action={
          <SectionReset
            onReset={() => patchSettings({ ...defaultsFor(["dayStart", "slotMinutes", "reminderMonths", "monthlyGoal", "mileageRate", "notifyAppts", "backupEveryDays"]) })}
          />
        }
      >
        <div className="grid gap-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label={L("Day starts", "תחילת היום")}>
              <input
                dir="ltr"
                type="time"
                className={cn(controlClass, "font-mono")}
                value={settings.dayStart}
                onChange={(event) => event.target.value && patchSettings({ dayStart: event.target.value })}
              />
            </Field>
            <Num
              label={L("Appointment length", "אורך תור")}
              suffix="min"
              step={15}
              value={settings.slotMinutes}
              onChange={(n) => patchSettings({ slotMinutes: Math.max(15, Math.round(n)) })}
            />
          </div>
          <div>
            <Label>{L("Remind clients to clean again after", "תזכורת ללקוחות לניקוי חוזר אחרי")}</Label>
            <Segment
              value={String(settings.reminderMonths)}
              onChange={(id) => patchSettings({ reminderMonths: Number(id) })}
              options={["6", "12", "18", "24"].map((id) => ({ id, label: L("{n} months", "{n} חודשים", { n: id }) }))}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Num label={L("Monthly revenue goal", "יעד הכנסה חודשי")} suffix="$" step={100} value={settings.monthlyGoal} onChange={(monthlyGoal) => patchSettings({ monthlyGoal })} />
            <Num label={L("Mileage rate", "תעריף נסיעה")} suffix="$/mi" step={0.01} value={settings.mileageRate} onChange={(mileageRate) => patchSettings({ mileageRate })} />
          </div>
          <Toggle
            on={settings.notifyAppts}
            onChange={(on) => {
              if (!on) return patchSettings({ notifyAppts: false });
              void askNotificationPermission().then((granted) => {
                patchSettings({ notifyAppts: true });
                if (!granted) toast.message(L("Alerts will show inside the app only (notifications are blocked).", "ההתראות יופיעו רק בתוך האפליקציה (הודעות מערכת חסומות)."));
              });
            }}
            label={L("Heads-up 30 minutes before each appointment", "התראה 30 דקות לפני כל תור")}
            hint={L("Works while the app is open or in the background tab.", "עובד כשהאפליקציה פתוחה או ברקע.")}
          />
          <div>
            <Label>{L("Remind me to back up every", "תזכורת לגיבוי כל")}</Label>
            <Segment
              value={String(settings.backupEveryDays)}
              onChange={(id) => patchSettings({ backupEveryDays: Number(id) })}
              options={[
                { id: "3", label: L("3 days", "3 ימים") },
                { id: "7", label: L("Week", "שבוע") },
                { id: "30", label: L("Month", "חודש") },
                { id: "0", label: L("Never", "אף פעם") },
              ]}
            />
            <BackupAge />
          </div>
          <p className="text-xs text-faint">
            {L(
              "Mileage rate is what a mile costs you, used for expense and margin math. Check the current IRS standard rate each January.",
              "תעריף הנסיעה הוא מה שעולה לך מייל, ומשמש לחישובי הוצאות ומרווח. בדקו את התעריף הסטנדרטי של מס הכנסה האמריקאי בכל ינואר.",
            )}
          </p>
        </div>
      </Section>
    </Block>
  );
}

/* ------------------------------------------------------------------ */
/* Safety checklist                                                    */
/* ------------------------------------------------------------------ */

function SafetySection() {
  const L = useTx();
  const items = useDvs((state) => state.settings.safetyItems);
  const patchSettings = useDvs((state) => state.patchSettings);
  const [draft, setDraft] = useState("");
  const set = (safetyItems: Settings["safetyItems"]) => patchSettings({ safetyItems });
  return (
    <Block id="safety">
      <Section title={`${L("Safety checklist", "רשימת בטיחות")} · ${items.length}`}>
        <p className="mb-3 text-xs text-faint">
          {L("Shown on the Work step of every visit. Ticks are saved with the job.", "מופיעה בשלב העבודה בכל ביקור. הסימונים נשמרים עם העבודה.")}
        </p>
        <ul className="space-y-2">
          {items.map((item, index) => (
            <li key={item.id} className="flex items-center gap-2">
              <input
                className={cn(controlClass, "h-11 min-w-0 flex-1 text-sm")}
                value={item.text}
                onChange={(event) => set(items.map((it) => (it.id === item.id ? { ...it, text: event.target.value } : it)))}
              />
              <button
                type="button"
                disabled={index === 0}
                className="grid size-11 place-items-center rounded-lg border border-line text-muted disabled:opacity-30"
                onClick={() => {
                  const next = [...items];
                  [next[index - 1], next[index]] = [next[index], next[index - 1]];
                  set(next);
                }}
                aria-label={L("Move up", "הזז למעלה")}
              >
                ↑
              </button>
              <button
                type="button"
                disabled={index === items.length - 1}
                className="grid size-11 place-items-center rounded-lg border border-line text-muted disabled:opacity-30"
                onClick={() => {
                  const next = [...items];
                  [next[index + 1], next[index]] = [next[index], next[index + 1]];
                  set(next);
                }}
                aria-label={L("Move down", "הזז למטה")}
              >
                <ArrowDown className="size-4" />
              </button>
              <button
                type="button"
                className="grid size-11 place-items-center rounded-lg border border-line text-danger"
                onClick={() => {
                  const removed = item;
                  set(items.filter((it) => it.id !== item.id));
                  toast(L("Item removed", "הפריט הוסר"), {
                    action: {
                      label: L("Undo", "בטל"),
                      onClick: () => {
                        const now = useDvs.getState().settings.safetyItems;
                        const back = [...now];
                        back.splice(Math.min(index, back.length), 0, removed);
                        useDvs.getState().patchSettings({ safetyItems: back });
                      },
                    },
                  });
                }}
                aria-label={L("Remove", "הסר")}
              >
                <X className="size-4" />
              </button>
            </li>
          ))}
        </ul>
        <form
          className="mt-3 flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const text = draft.trim();
            if (!text) return;
            set([...items, { id: uid("sf"), text }]);
            setDraft("");
          }}
        >
          <input className={cn(controlClass, "min-w-0 flex-1")} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={L("Add an item…", "הוסף פריט…")} />
          <Btn type="submit" tone="accent">
            {L("Add", "הוסף")}
          </Btn>
        </form>
        <button type="button" className="mt-3 text-xs font-semibold text-muted" onClick={() => set(DEFAULT_SETTINGS.safetyItems)}>
          {L("Restore the default list", "שחזר את רשימת ברירת המחדל")}
        </button>
      </Section>
    </Block>
  );
}

/* ------------------------------------------------------------------ */
/* Price book                                                          */
/* ------------------------------------------------------------------ */

function PriceBox({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  const [text, setText] = useState(String(value));
  useEffect(() => {
    if (Number(text) !== value) setText(String(value));
    // Follow outside changes (reset) only.
  }, [value]);
  return (
    <span className="relative block w-28 shrink-0">
      <span className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-sm text-faint" dir="ltr">
        $
      </span>
      <input
        dir="ltr"
        type="number"
        inputMode="decimal"
        min={0}
        step="any"
        aria-label={label}
        className={cn(controlClass, "h-11 ps-6 pe-2 text-end font-mono")}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          const n = Number(event.target.value);
          if (event.target.value !== "" && Number.isFinite(n) && n >= 0) onChange(Math.round(n * 100) / 100);
        }}
      />
    </span>
  );
}

function PriceBookSection() {
  const L = useTx();
  const settings = useDvs((state) => state.settings);
  const patchSettings = useDvs((state) => state.patchSettings);
  const lang = settings.uiLang;
  const [adding, setAdding] = useState(false);
  // catalogAll() reads the book patchSettings keeps in sync; settings above triggers the re-render.
  const lines = catalogAll();
  const customIds = new Set(settings.customCatalog.map((item) => item.id));
  const factory = (id: string) => CATALOG.find((item) => item.id === id)?.price;

  function setPrice(id: string, price: number) {
    if (customIds.has(id)) {
      patchSettings({ customCatalog: settings.customCatalog.map((item) => (item.id === id ? { ...item, price } : item)) });
    } else {
      patchSettings({ priceBook: { ...settings.priceBook, [id]: price } });
    }
  }

  function resetPrice(id: string) {
    const { [id]: _dropped, ...rest } = settings.priceBook;
    patchSettings({ priceBook: rest });
  }

  function toggleHidden(id: string) {
    const hidden = settings.hiddenCatalog.includes(id);
    patchSettings({ hiddenCatalog: hidden ? settings.hiddenCatalog.filter((x) => x !== id) : [...settings.hiddenCatalog, id] });
  }

  function removeCustom(id: string) {
    const { [id]: _dropped, ...priceBook } = settings.priceBook;
    patchSettings({
      customCatalog: settings.customCatalog.filter((item) => item.id !== id),
      hiddenCatalog: settings.hiddenCatalog.filter((x) => x !== id),
      priceBook,
    });
    toast.success(L("Line deleted", "השורה נמחקה"));
  }

  const groups: { id: "clean" | "addon"; title: string }[] = [
    { id: "clean", title: L("Cleaning tiers", "רמות ניקוי") },
    { id: "addon", title: L("Add-ons", "תוספות") },
  ];

  return (
    <Block id="pricebook">
      <Section
        title={L("Price book", "מחירון")}
        action={
          <Btn tone="outline" onClick={() => setAdding(true)}>
            <Plus className="size-4" />
            {L("Add line", "הוסף שורה")}
          </Btn>
        }
      >
        <p className="mb-3 text-xs text-faint">
          {L(
            "New prices apply to lines you add from now on. Hidden lines stay on old jobs but are not offered on the price screen.",
            "מחירים חדשים חלים על שורות שתוסיפו מעכשיו. שורות מוסתרות נשארות בעבודות קודמות אך לא מוצעות במסך המחיר.",
          )}
        </p>
        <div className="space-y-4">
          {groups.map((group) => (
            <div key={group.id}>
              <p className="mb-1.5 text-xs font-bold text-muted">{group.title}</p>
              <ul className="divide-y divide-line rounded-lg border border-line">
                {lines
                  .filter((line) => line.group === group.id)
                  .map((line) => {
                    const hidden = settings.hiddenCatalog.includes(line.id);
                    const custom = customIds.has(line.id);
                    const base = factory(line.id);
                    const overridden = !custom && settings.priceBook[line.id] !== undefined && settings.priceBook[line.id] !== base;
                    return (
                      <li key={line.id} className={cn("flex flex-wrap items-center gap-2 px-3 py-2", hidden ? "opacity-55" : "")}>
                        <div className="min-w-0 flex-1 basis-48">
                          <p className={cn("text-sm font-semibold", hidden ? "line-through" : "")}>{line.name[lang]}</p>
                          <p className="flex flex-wrap items-center gap-1.5 text-xs text-faint">
                            {custom ? <Badge tone="accent">{L("Custom", "מותאם")}</Badge> : null}
                            {hidden ? <Badge>{L("Hidden", "מוסתר")}</Badge> : null}
                            {overridden && base !== undefined ? (
                              <span>
                                {L("Default", "ברירת מחדל")} <span dir="ltr">{money(base)}</span>
                              </span>
                            ) : null}
                          </p>
                        </div>
                        <div className="flex items-center gap-1">
                          <PriceBox value={line.price} onChange={(n) => setPrice(line.id, n)} label={line.name[lang]} />
                          {overridden ? (
                            <button
                              type="button"
                              className="grid size-11 place-items-center rounded-lg text-muted hover:text-fg"
                              onClick={() => resetPrice(line.id)}
                              title={L("Reset to default price", "החזר למחיר ברירת המחדל")}
                              aria-label={L("Reset to default price", "החזר למחיר ברירת המחדל")}
                            >
                              <RotateCcw className="size-4" />
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className="grid size-11 place-items-center rounded-lg text-muted hover:text-fg"
                            onClick={() => toggleHidden(line.id)}
                            aria-pressed={hidden}
                            title={hidden ? L("Show on the price screen", "הצג במסך המחיר") : L("Hide from the price screen", "הסתר ממסך המחיר")}
                            aria-label={hidden ? L("Show on the price screen", "הצג במסך המחיר") : L("Hide from the price screen", "הסתר ממסך המחיר")}
                          >
                            {hidden ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                          </button>
                          {custom ? (
                            <ConfirmBtn
                             
                              tone="plain"
                              icon={<Trash2 className="size-4" />}
                              label=""
                              title={L("Delete line", "מחק שורה")}
                              confirmLabel={L("Delete?", "למחוק?")}
                              onConfirm={() => removeCustom(line.id)}
                            />
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
              </ul>
            </div>
          ))}
        </div>
      </Section>
      <CustomLineSheet open={adding} onClose={() => setAdding(false)} />
    </Block>
  );
}

function CustomLineSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const L = useTx();
  const settings = useDvs((state) => state.settings);
  const patchSettings = useDvs((state) => state.patchSettings);
  const [group, setGroup] = useState<"clean" | "addon">("addon");
  const [en, setEn] = useState("");
  const [es, setEs] = useState("");
  const [he, setHe] = useState("");
  const [price, setPrice] = useState(0);
  const ok = en.trim().length > 0;

  function reset() {
    setGroup("addon");
    setEn("");
    setEs("");
    setHe("");
    setPrice(0);
  }

  function save() {
    if (!ok) return;
    const name = en.trim();
    const item: CustomCatalogItem = {
      id: uid("cc"),
      group,
      price: Math.max(0, Math.round(price * 100) / 100),
      // Spanish and Hebrew fall back to the English text so reports never show a blank line.
      name: { en: name, es: es.trim() || name, he: he.trim() || name },
    };
    patchSettings({ customCatalog: [...settings.customCatalog, item] });
    toast.success(L("Line added", "השורה נוספה"));
    reset();
    onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={L("New price-book line", "שורת מחירון חדשה")}
      footer={
        <div className="pb-3">
          <Btn tone="accent" className="w-full" disabled={!ok} onClick={save}>
            <Plus className="size-4" />
            {L("Add line", "הוסף שורה")}
          </Btn>
        </div>
      }
    >
      <div className="grid gap-3">
        <div>
          <Label>{L("Type", "סוג")}</Label>
          <Segment
            value={group}
            onChange={setGroup}
            options={[
              { id: "clean" as const, label: L("Cleaning tier", "רמת ניקוי") },
              { id: "addon" as const, label: L("Add-on", "תוספת") },
            ]}
          />
        </div>
        <Field label={L("Name (English)", "שם (אנגלית)")}>
          <input dir="ltr" className={controlClass} value={en} onChange={(event) => setEn(event.target.value)} autoFocus />
        </Field>
        <Field label={L("Name (Spanish, optional)", "שם (ספרדית, לא חובה)")}>
          <input dir="ltr" className={controlClass} value={es} placeholder={en} onChange={(event) => setEs(event.target.value)} />
        </Field>
        <Field label={L("Name (Hebrew, optional)", "שם (עברית, לא חובה)")}>
          <input dir="rtl" className={controlClass} value={he} placeholder={en} onChange={(event) => setHe(event.target.value)} />
        </Field>
        <Num label={L("Price", "מחיר")} suffix="$" value={price} onChange={setPrice} />
      </div>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ */
/* Message templates                                                   */
/* ------------------------------------------------------------------ */

function sampleVars(settings: Settings) {
  return {
    ...baseVars(settings),
    name: "Maria",
    address: "48 Victory Blvd, Staten Island, NY",
    date: "Dec 9, 2026",
    time: "10:30",
    job: "DVS-1042",
    total: "$240.00",
    balance: "$240.00",
  };
}

function TemplatesSection() {
  const L = useTx();
  const templates = useDvs((state) => state.templates);
  const settings = useDvs((state) => state.settings);
  const [editing, setEditing] = useState<MessageTemplate | null>(null);
  const vars = sampleVars(settings);

  function restoreDefaults() {
    const defaultIds = new Set(DEFAULT_TEMPLATES.map((item) => item.id));
    // Built-ins go back to their original text; the tech's own messages stay.
    useDvs.setState({ templates: [...DEFAULT_TEMPLATES, ...templates.filter((item) => !defaultIds.has(item.id))] });
    toast.success(L("Built-in messages restored", "ההודעות המובנות שוחזרו"));
  }

  return (
    <Block id="templates">
      <Section
        title={L("Message templates", "תבניות הודעה")}
        action={
          <Btn tone="outline" onClick={() => setEditing({ id: uid("tpl"), name: "", body: "" })}>
            <Plus className="size-4" />
            {L("New", "חדשה")}
          </Btn>
        }
      >
        {templates.length === 0 ? <p className="text-sm text-muted">{L("No templates.", "אין תבניות.")}</p> : null}
        <ul className="space-y-2">
          {templates.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => setEditing(item)}
                className="block w-full rounded-lg border border-line bg-surface-2 px-3 py-2.5 text-start hover:border-accent"
              >
                <span className="block text-sm font-bold">{item.name || L("Untitled", "ללא שם")}</span>
                <span dir="auto" className="line-clamp-2 block text-xs text-muted">
                  {fillTemplate(item.body, vars)}
                </span>
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-3">
          <ConfirmBtn
            tone="plain"
           
            icon={<RotateCcw className="size-4" />}
            label={L("Restore defaults", "שחזר ברירות מחדל")}
            confirmLabel={L("Tap again to restore", "הקישו שוב לשחזור")}
            onConfirm={restoreDefaults}
          />
        </div>
      </Section>
      {editing ? (
        <TemplateSheet
          key={editing.id}
          template={editing}
          isNew={!templates.some((item) => item.id === editing.id)}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </Block>
  );
}

function TemplateSheet({ template, isNew, onClose }: { template: MessageTemplate; isNew: boolean; onClose: () => void }) {
  const L = useTx();
  const settings = useDvs((state) => state.settings);
  const upsert = useDvs((state) => state.upsert);
  const removeFrom = useDvs((state) => state.removeFrom);
  const [name, setName] = useState(template.name);
  const [body, setBody] = useState(template.body);
  const area = useRef<HTMLTextAreaElement>(null);
  const ok = name.trim().length > 0 && body.trim().length > 0;

  function insert(key: string) {
    const token = `{${key}}`;
    const el = area.current;
    const start = el?.selectionStart ?? body.length;
    const end = el?.selectionEnd ?? body.length;
    const next = body.slice(0, start) + token + body.slice(end);
    setBody(next);
    // Put the caret right after the inserted placeholder once React has re-rendered.
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  }

  function save() {
    if (!ok) return;
    upsert("templates", { id: template.id, name: name.trim(), body });
    toast.success(L("Template saved", "התבנית נשמרה"));
    onClose();
  }

  return (
    <Sheet
      open
      wide
      onClose={onClose}
      title={isNew ? L("New template", "תבנית חדשה") : L("Edit template", "עריכת תבנית")}
      footer={
        <div className="flex gap-2 pb-3">
          {!isNew ? (
            <Btn
              ariaLabel={L("Duplicate", "שכפול")}
              title={L("Duplicate", "שכפול")}
              onClick={() => {
                const copy = { id: uid("tpl"), name: `${name.trim() || template.name} (${L("copy", "עותק")})`, body };
                upsert("templates", copy);
                toast.success(L("Template duplicated", "התבנית שוכפלה"));
                onClose();
              }}
            >
              <Copy className="size-4" />
            </Btn>
          ) : null}
          {!isNew ? (
            <ConfirmBtn
              icon={<Trash2 className="size-4" />}
              label={L("Delete", "מחק")}
              confirmLabel={L("Tap again to delete", "הקישו שוב למחיקה")}
              onConfirm={() => {
                removeFrom("templates", template.id);
                toast.success(L("Template deleted", "התבנית נמחקה"));
                onClose();
              }}
            />
          ) : null}
          <Btn tone="accent" className="flex-1" disabled={!ok} onClick={save}>
            {L("Save", "שמור")}
          </Btn>
        </div>
      }
    >
      <div className="grid gap-3">
        <Field label={L("Name", "שם")}>
          <input className={controlClass} value={name} onChange={(event) => setName(event.target.value)} autoFocus={isNew} />
        </Field>
        <Field label={L("Message", "הודעה")}>
          <textarea
            ref={area}
            dir="auto"
            rows={5}
            className={cn(controlClass, "h-auto py-2 leading-relaxed")}
            value={body}
            onChange={(event) => setBody(event.target.value)}
          />
        </Field>
        <SmsMeter text={body.trim() ? fillTemplate(body, sampleVars(settings)) : ""} />
        <div>
          <Label>{L("Insert a placeholder", "הוספת שדה")}</Label>
          <div className="flex flex-wrap gap-1.5" dir="ltr">
            {TEMPLATE_KEYS.map((key) => (
              <button
                key={key}
                type="button"
                // Keep the textarea's selection: don't let the chip take focus on press.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => insert(key)}
                className="h-9 rounded-full border border-line bg-surface-2 px-3 font-mono text-xs font-semibold text-fg hover:border-accent"
              >
                {`{${key}}`}
              </button>
            ))}
          </div>
        </div>
        <div>
          <Label>{L("Preview with sample details", "תצוגה מקדימה עם פרטים לדוגמה")}</Label>
          <p dir="auto" className="rounded-lg bg-surface-2 px-3 py-2 text-sm leading-relaxed whitespace-pre-wrap">
            {body.trim() ? fillTemplate(body, sampleVars(settings)) : <span className="text-faint">…</span>}
          </p>
        </div>
      </div>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ */
/* Data                                                                */
/* ------------------------------------------------------------------ */

function DataSection() {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang);
  const archive = useDvs((state) => state.archive);
  const job = useDvs((state) => state.job);
  const appointments = useDvs((state) => state.appointments.length);
  const expenses = useDvs((state) => state.expenses);
  const patchSettings = useDvs((state) => state.patchSettings);
  const [usage, setUsage] = useState<{ used: number; quota: number } | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);

  async function refresh() {
    try {
      const estimate = await navigator.storage?.estimate?.();
      if (estimate) setUsage({ used: estimate.usage ?? 0, quota: estimate.quota ?? 0 });
    } catch {
      setUsage(null);
    }
    try {
      const value = await navigator.storage?.persisted?.();
      setPersisted(typeof value === "boolean" ? value : null);
    } catch {
      setPersisted(null);
    }
  }

  useEffect(() => {
    void refresh();
  }, [archive.length]);

  const jobsWithCurrent = [job, ...archive.map((entry) => entry.job)];
  const photos = jobsWithCurrent.reduce(
    (sum, j) => sum + j.photoBefore.length + j.photoAfter.length + (j.meterBefore ? 1 : 0) + (j.meterAfter ? 1 : 0),
    0,
  );
  const receipts = expenses.filter((item) => item.receipt).length;
  const [cleanup, setCleanup] = useState(false);
  const breakdown = useMemo(() => {
    const size = (value: string | null | undefined) => (value ? value.length : 0);
    let photoBytes = 0;
    let signatureBytes = 0;
    for (const j of jobsWithCurrent) {
      for (const src of [...j.photoBefore, ...j.photoAfter, j.meterBefore, j.meterAfter]) photoBytes += size(src);
      signatureBytes += size(j.signature);
    }
    const receiptBytes = expenses.reduce((sum, item) => sum + size(item.receipt), 0);
    return { photoBytes, signatureBytes, receiptBytes };
    // jobsWithCurrent is rebuilt every render; archive/job/expenses are what it depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [archive, job, expenses]);

  function exportFile() {
    void backupNow();
  }

  function importFile(file: File | undefined) {
    if (!file) return;
    void file
      .text()
      .then((text) => {
        const count = importBackup(text);
        void flushStorage();
        toast.success(`${t(lang, "backupDone")} · ${t(lang, "jobsImported", { count })}`);
      })
      .catch(() => toast.error(t(lang, "backupFail")));
  }

  function resetSettings() {
    // Keep the language so the screen doesn't switch under the tech's thumb.
    patchSettings({ ...DEFAULT_SETTINGS, uiLang: lang });
    toast.success(L("Settings reset", "ההגדרות אופסו"));
  }

  const counts: [string, number][] = [
    [L("Saved jobs", "עבודות שמורות"), archive.length],
    [L("Photos", "תמונות"), photos],
    [L("Appointments", "תורים"), appointments],
    [L("Expenses", "הוצאות"), expenses.length],
    [L("Receipts", "קבלות"), receipts],
  ];

  return (
    <Block id="data">
      <Section title={L("Data & backup", "נתונים וגיבוי")}>
        <div className="grid gap-4">
          <div>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-semibold">{L("Storage on this device", "אחסון במכשיר")}</span>
              <span dir="ltr" className="font-mono text-muted">
                {usage ? `${formatBytes(usage.used)} / ${formatBytes(usage.quota)}` : L("Unknown", "לא ידוע")}
              </span>
            </div>
            <Meter className="mt-1.5" value={usage?.used ?? 0} max={usage?.quota || 1} label={L("Storage used", "אחסון בשימוש")} />
            <ul className="mt-2 grid gap-1 text-xs text-muted sm:grid-cols-3">
              {(
                [
                  [L("Photos", "תמונות"), breakdown.photoBytes],
                  [L("Signatures", "חתימות"), breakdown.signatureBytes],
                  [L("Receipts", "קבלות"), breakdown.receiptBytes],
                ] as [string, number][]
              ).map(([label, bytes]) => (
                <li key={label} className="flex items-center justify-between gap-2 rounded-md bg-surface-2 px-2 py-1">
                  <span>{label}</span>
                  <span dir="ltr" className="font-mono">
                    ≈ {formatBytes(Math.round(bytes * 0.75))}
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="flex items-center gap-2">
                {persisted === true ? (
                  <Badge tone="ok">{L("Protected", "מוגן")}</Badge>
                ) : persisted === false ? (
                  <Badge tone="warn">{L("Not protected", "לא מוגן")}</Badge>
                ) : (
                  <Badge>{L("Unknown", "לא ידוע")}</Badge>
                )}
                <span className="text-xs text-muted">
                  {persisted
                    ? L("The browser won't clear this data on its own.", "הדפדפן לא ימחק את הנתונים מעצמו.")
                    : L("The browser may clear data when space runs low.", "הדפדפן עלול למחוק נתונים כשנגמר המקום.")}
                </span>
              </span>
              {persisted === false ? (
                <Btn
                 
                  onClick={() => {
                    void requestPersistence().then(refresh);
                  }}
                >
                  {L("Ask to keep data", "בקש לשמור נתונים")}
                </Btn>
              ) : null}
            </div>
          </div>

          <Callout
            tone={breakdown.photoBytes > 40 * 1024 ** 2 ? "accent" : "plain"}
            icon={<ImageIcon />}
            title={L("Photo cleanup", "ניקוי תמונות")}
            action={
              <Btn size="sm" onClick={() => setCleanup(true)}>
                {L("Open", "פתח")}
              </Btn>
            }
          >
            {L("Shrink or remove photos on old saved jobs to free space. Certificates keep working.", "כיווץ או הסרה של תמונות בעבודות ישנות כדי לפנות מקום. התעודות ממשיכות לעבוד.")}
          </Callout>
          <PhotoCleanupSheet open={cleanup} onClose={() => setCleanup(false)} />

          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {counts.map(([label, n]) => (
              <div key={label} className="rounded-lg border border-line bg-surface-2 px-2 py-2 text-center">
                <p className="font-mono text-lg font-extrabold">{n}</p>
                <p className="truncate text-[11px] text-muted">{label}</p>
              </div>
            ))}
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <Btn onClick={exportFile}>
              <Download className="size-4" />
              {t(lang, "backupExport")}
            </Btn>
            <label className="press inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-line bg-surface-2 px-4 text-sm font-bold hover:bg-surface-3 focus-within:outline-2 focus-within:outline-accent">
              <Upload className="size-4" />
              {t(lang, "backupImport")}
              <input
                type="file"
                accept="application/json,.json"
                className="sr-only"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  importFile(file);
                }}
              />
            </label>
          </div>
          <p className="text-xs text-faint">
            {L(
              "The backup holds jobs with photos, schedule, expenses, stock, messages and settings. Importing adds what is missing and never deletes anything.",
              "הגיבוי כולל עבודות עם תמונות, יומן, הוצאות, מלאי, הודעות והגדרות. הייבוא מוסיף את מה שחסר ואף פעם לא מוחק.",
            )}
          </p>

          <div className="rounded-xl border border-line p-3">
            <p className="flex items-center gap-2 text-sm font-bold">
              <FileJson className="size-4 text-accent" aria-hidden="true" />
              {L("Settings only", "הגדרות בלבד")}
            </p>
            <p className="mt-0.5 text-xs text-muted">
              {L(
                "Move your prices, messages, payment options and look to a second phone, without any client data.",
                "העברת מחירים, הודעות, אפשרויות תשלום ומראה לטלפון נוסף, בלי נתוני לקוחות.",
              )}
            </p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <Btn size="sm" onClick={exportSettingsFile}>
                <Download className="size-4" />
                {L("Export settings", "ייצוא הגדרות")}
              </Btn>
              <label className="press inline-flex h-9 cursor-pointer items-center justify-center gap-2 rounded-lg border border-line bg-surface-2 px-3 text-xs font-bold hover:bg-surface-3">
                <Upload className="size-4" />
                {L("Import settings", "ייבוא הגדרות")}
                <input
                  type="file"
                  accept="application/json,.json"
                  className="sr-only"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (!file) return;
                    void file.text().then((text) => {
                      const changed = importSettingsText(text);
                      if (changed === null) toast.error(L("That isn't a DVS settings file.", "זה לא קובץ הגדרות של DVS."));
                      else toast.success(L("Settings imported ({n} changed)", "ההגדרות יובאו ({n} שונו)", { n: changed }));
                    });
                  }}
                />
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
            <span className="text-sm text-muted">
              {L("Put every setting back to the factory values (language stays).", "החזרת כל ההגדרות לברירת המחדל (השפה נשמרת).")}
            </span>
            <ConfirmBtn
              icon={<RotateCcw className="size-4" />}
              label={L("Reset settings", "אפס הגדרות")}
              confirmLabel={L("Tap again to reset", "הקישו שוב לאיפוס")}
              onConfirm={resetSettings}
            />
          </div>
        </div>
      </Section>
    </Block>
  );
}

/* ------------------------------------------------------------------ */
/* About                                                               */
/* ------------------------------------------------------------------ */

function AboutSection() {
  const L = useTx();
  const [checking, setChecking] = useState(false);
  return (
    <Block id="about">
      <Section title={L("About", "אודות")}>
        <div className="space-y-3 text-sm leading-relaxed">
          <p>
            {L(
              "DVS Field Suite is the van-side app for a dryer vent business: measure the airflow, write up the work, price it, get it signed and sent, then keep track of the schedule, the money and the parts. Everything lives on this device and works without a signal.",
              "DVS Field Suite היא האפליקציה של הרכב לעסק ניקוי תעלות מייבש: מודדים זרימה, מתעדים את העבודה, מתמחרים, מחתימים ושולחים, ואז עוקבים אחרי היומן, הכסף והחלקים. הכול נשמר במכשיר ועובד גם בלי קליטה.",
            )}
          </p>
          <p className="text-muted">
            {L("On a keyboard, press", "במקלדת, לחצו")} <Kbd>?</Kbd> {L("for every shortcut, or", "לכל הקיצורים, או")} <Kbd>Ctrl K</Kbd>{" "}
            {L("to search for any action.", "כדי לחפש כל פעולה.")}
          </p>
          <div className="grid gap-2 sm:grid-cols-3">
            <Btn size="sm" onClick={openWhatsNew}>
              <Sparkles className="size-4" />
              {L("What's new", "מה חדש")}
            </Btn>
            <Btn size="sm" onClick={startTour}>
              <MapIcon className="size-4" />
              {L("Guided tour", "סיור מודרך")}
            </Btn>
            <Btn
              size="sm"
              loading={checking}
              onClick={() => {
                setChecking(true);
                void checkForUpdate().then((state) => {
                  setTimeout(() => setChecking(false), 900);
                  toast(
                    state === "offline"
                      ? L("No signal. Try again later.", "אין קליטה. נסו שוב מאוחר יותר.")
                      : state === "none"
                        ? L("Updates arrive automatically in the installed app.", "עדכונים מגיעים אוטומטית באפליקציה המותקנת.")
                        : L("You'll see an Update button if a newer version is ready.", "יופיע כפתור עדכון אם יש גרסה חדשה."),
                  );
                });
              }}
            >
              {checking ? null : <RefreshCw className="size-4" />}
              {L("Check for updates", "בדיקת עדכונים")}
            </Btn>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <CopyButton text={diagnostics} label={L("Copy diagnostics", "העתקת פרטי אבחון")} copiedLabel={L("Copied", "הועתק")} />
            <span className="text-xs text-faint">{L("Paste it in a message when asking for help.", "הדביקו בהודעה כשמבקשים עזרה.")}</span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <a
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-11 items-center gap-2 rounded-lg border border-line bg-surface-2 px-4 text-sm font-bold"
            >
              <Github className="size-4" />
              {L("Source on GitHub", "קוד המקור ב-GitHub")}
            </a>
            <span dir="ltr" className="font-mono text-xs text-faint">
              v{APP_VERSION} · {SHELL_VERSION === APP_VERSION ? "" : `shell ${SHELL_VERSION} · `}
              {navigator.serviceWorker?.controller ? "offline-ready" : "web"}
            </span>
          </div>
        </div>
      </Section>
    </Block>
  );
}

/* ------------------------------------------------------------------ */
/* Accessibility (device preferences, kept in useShellPrefs)            */
/* ------------------------------------------------------------------ */

function AccessibilitySection() {
  const L = useTx();
  const prefs = useShellPrefs();
  const wakeSupported = typeof navigator !== "undefined" && "wakeLock" in navigator;
  const badgeSupported = typeof navigator !== "undefined" && "setAppBadge" in navigator;
  return (
    <Block id="access">
      <Section
        title={L("Accessibility & device", "נגישות ומכשיר")}
        action={
          <SectionReset
            onReset={() =>
              prefs.setPrefs({
                contrast: DEFAULT_SHELL_PREFS.contrast,
                motion: DEFAULT_SHELL_PREFS.motion,
                boldText: DEFAULT_SHELL_PREFS.boldText,
                underlineLinks: DEFAULT_SHELL_PREFS.underlineLinks,
                keepAwake: DEFAULT_SHELL_PREFS.keepAwake,
                appBadge: DEFAULT_SHELL_PREFS.appBadge,
              })
            }
          />
        }
      >
        <div className="grid gap-1">
          <Toggle
            on={prefs.contrast === "more"}
            onChange={(on) => prefs.setPrefs({ contrast: on ? "more" : "auto" })}
            label={L("High contrast", "ניגודיות גבוהה")}
            hint={L("Darker text and stronger lines, for bright sun. Off follows the phone's setting.", "טקסט כהה יותר וקווים חזקים, לשמש חזקה. כבוי = לפי הגדרת הטלפון.")}
          />
          <Toggle
            on={prefs.boldText}
            onChange={(boldText) => prefs.setPrefs({ boldText })}
            label={L("Bold text", "טקסט מודגש")}
            hint={L("Heavier letters everywhere in the app.", "אותיות עבות יותר בכל האפליקציה.")}
          />
          <Toggle
            on={prefs.motion === "reduce"}
            onChange={(on) => prefs.setPrefs({ motion: on ? "reduce" : "auto" })}
            label={L("Reduce motion", "הפחתת תנועה")}
            hint={L("No slides, count-ups or animated bars. Off follows the phone's setting.", "בלי החלקות, ספירות ואנימציות. כבוי = לפי הגדרת הטלפון.")}
          />
          <Toggle
            on={prefs.underlineLinks}
            onChange={(underlineLinks) => prefs.setPrefs({ underlineLinks })}
            label={L("Underline links", "קו תחתון לקישורים")}
            hint={L("So links don't rely on colour alone.", "כדי שקישורים לא יסתמכו רק על צבע.")}
          />
          <div className="my-1 border-t border-line" />
          <Toggle
            on={prefs.keepAwake && wakeSupported}
            disabled={!wakeSupported}
            onChange={(keepAwake) => prefs.setPrefs({ keepAwake })}
            label={L("Keep the screen on while the job clock runs", "המסך נשאר דולק כששעון העבודה רץ")}
            hint={wakeSupported ? L("No unlocking with dirty gloves mid-job.", "בלי לפתוח נעילה עם כפפות באמצע עבודה.") : L("This browser can't keep the screen on.", "הדפדפן הזה לא יכול להשאיר את המסך דולק.")}
          />
          <Toggle
            on={prefs.appBadge}
            onChange={(appBadge) => prefs.setPrefs({ appBadge })}
            label={L("Overdue count on the app icon", "מספר פריטים באיחור על סמל האפליקציה")}
            hint={
              badgeSupported
                ? L("Past appointments still open and lead follow-ups past their day.", "תורים שעברו ועדיין פתוחים ומעקבי לידים שעבר זמנם.")
                : L("Shows once the app is installed on a phone that supports badges.", "יופיע כשהאפליקציה מותקנת בטלפון שתומך בתגים.")
            }
          />
        </div>
      </Section>
    </Block>
  );
}

/** "Last backup: 9 days ago" with a colour that says whether that's fine. */
function BackupAge() {
  const L = useTx();
  const last = useDvs((state) => state.settings.lastBackupAt);
  const every = useDvs((state) => state.settings.backupEveryDays);
  const lang = useDvs((state) => state.settings.uiLang);
  if (!last) {
    return (
      <p className="mt-2 flex flex-wrap items-center gap-2 text-xs">
        <Badge tone="warn" dot>
          {L("Never backed up", "לא בוצע גיבוי")}
        </Badge>
        <button type="button" className="font-bold text-accent" onClick={() => void backupNow()}>
          {L("Back up now", "גבה עכשיו")}
        </button>
      </p>
    );
  }
  const days = Math.floor((Date.now() - Date.parse(last)) / 86_400_000);
  const rtf = new Intl.RelativeTimeFormat(localeOf(lang), { numeric: "auto" });
  const ago = days <= 0 ? L("today", "היום") : rtf.format(-days, "day");
  const tone = every > 0 && days > every * 2 ? "danger" : every > 0 && days > every ? "warn" : "ok";
  return (
    <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-faint">
      <Badge tone={tone} dot>
        {L("Last backup", "גיבוי אחרון")}: {ago}
      </Badge>
      <span>{new Date(last).toLocaleString(localeOf(lang), { dateStyle: "medium", timeStyle: "short" })}</span>
      {tone !== "ok" ? (
        <button type="button" className="font-bold text-accent" onClick={() => void backupNow()}>
          {L("Back up now", "גבה עכשיו")}
        </button>
      ) : null}
    </p>
  );
}

/** Characters and SMS parts for a message (Hebrew/emoji messages split at 70). */
function SmsMeter({ text }: { text: string }) {
  const L = useTx();
  if (!text) return null;
  const unicode = /[^\u0000-\u007f]/.test(text);
  const single = unicode ? 70 : 160;
  const multi = unicode ? 67 : 153;
  const length = [...text].length;
  const parts = length <= single ? 1 : Math.ceil(length / multi);
  return (
    <p className={cn("-mt-1 text-end text-xs", parts > 2 ? "text-warn" : "text-faint")} aria-live="polite">
      {L("{n} characters · {p} SMS", "{n} תווים · {p} הודעות SMS", { n: length, p: parts })}
      {parts > 2 ? ` · ${L("long for a text message", "ארוך להודעת טקסט")}` : ""}
    </p>
  );
}

/* ------------------------------------------------------------------ */
/* Photo cleanup                                                       */
/* ------------------------------------------------------------------ */

/** Re-encode a photo smaller (max edge, JPEG quality). Keeps the original if that isn't smaller. */
function shrinkDataUrl(src: string, maxEdge: number, quality: number): Promise<string> {
  return new Promise((resolve) => {
    if (!src.startsWith("data:image/")) return resolve(src);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return resolve(src);
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      const out = canvas.toDataURL("image/jpeg", quality);
      resolve(out.length < src.length * 0.92 ? out : src);
    };
    img.onerror = () => resolve(src);
    img.src = src;
  });
}

type CleanupMode = "shrink" | "remove";

function PhotoCleanupSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const L = useTx();
  const archive = useDvs((state) => state.archive);
  const [months, setMonths] = useState("6");
  const [mode, setMode] = useState<CleanupMode>("shrink");
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);

  const cutoff = useMemo(() => {
    const d = new Date();
    d.setMonth(d.getMonth() - Number(months));
    return d.toISOString();
  }, [months]);
  const targets = useMemo(() => archive.filter((entry) => entry.savedAt < cutoff && photosOf(entry.job, mode).length > 0), [archive, cutoff, mode]);
  const photoCount = targets.reduce((n, entry) => n + photosOf(entry.job, mode).length, 0);
  const bytes = targets.reduce((n, entry) => n + photosOf(entry.job, mode).reduce((sum, src) => sum + src.length, 0), 0) * 0.75;

  async function run() {
    if (!targets.length) return;
    setBusy({ done: 0, total: targets.length });
    const before = bytes;
    const cache = new Map<string, string>();
    const shrink = async (src: string | null) => {
      if (!src) return src;
      if (!cache.has(src)) cache.set(src, await shrinkDataUrl(src, 960, 0.6));
      return cache.get(src)!;
    };
    const ids = new Set(targets.map((entry) => `${entry.job.id}|${entry.savedAt}`));
    const next: SavedJob[] = [];
    let done = 0;
    for (const entry of useDvs.getState().archive) {
      if (!ids.has(`${entry.job.id}|${entry.savedAt}`)) {
        next.push(entry);
        continue;
      }
      const job = entry.job;
      let updated: Job;
      if (mode === "remove") {
        updated = { ...job, photoBefore: [], photoAfter: [], photoNotes: {} };
      } else {
        const remap = async (list: string[]) => Promise.all(list.map((src) => shrink(src) as Promise<string>));
        const photoBefore = await remap(job.photoBefore);
        const photoAfter = await remap(job.photoAfter);
        // Captions are keyed by the photo's data, so carry them over to the smaller copy.
        const notes: Record<string, string> = {};
        [...job.photoBefore, ...job.photoAfter].forEach((src, index) => {
          const note = job.photoNotes?.[photoKey(src)];
          const now = [...photoBefore, ...photoAfter][index];
          if (note && now) notes[photoKey(now)] = note;
        });
        updated = {
          ...job,
          photoBefore,
          photoAfter,
          meterBefore: await shrink(job.meterBefore),
          meterAfter: await shrink(job.meterAfter),
          ...(job.photoNotes ? { photoNotes: notes } : {}),
        };
      }
      next.push({ ...entry, job: updated });
      done++;
      setBusy({ done, total: targets.length });
      // Let the progress bar paint between jobs.
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    useDvs.setState({ archive: next });
    await flushStorage();
    const after = next
      .filter((entry) => ids.has(`${entry.job.id}|${entry.savedAt}`))
      .reduce((n, entry) => n + photosOf(entry.job, mode).reduce((sum, src) => sum + src.length, 0), 0) * 0.75;
    setBusy(null);
    toast.success(L("Freed about {size}", "פונו כ-{size}", { size: formatBytes(Math.max(0, before - after)) }));
    onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      title={L("Photo cleanup", "ניקוי תמונות")}
      footer={
        <div className="pb-3">
          <Btn tone={mode === "remove" ? "danger" : "accent"} className="w-full" disabled={!targets.length} loading={Boolean(busy)} onClick={() => void run()}>
            {busy
              ? L("Working… {d} / {t}", "עובד… {d} / {t}", { d: busy.done, t: busy.total })
              : mode === "remove"
                ? L("Remove {n} photos", "הסר {n} תמונות", { n: photoCount })
                : L("Shrink {n} photos", "כווץ {n} תמונות", { n: photoCount })}
          </Btn>
        </div>
      }
    >
      <div className="grid gap-4">
        <div>
          <Label>{L("Saved jobs older than", "עבודות שמורות ישנות מ-")}</Label>
          <Segment
            value={months}
            onChange={setMonths}
            options={[
              { id: "3", label: L("3 months", "3 חודשים") },
              { id: "6", label: L("6 months", "6 חודשים") },
              { id: "12", label: L("1 year", "שנה") },
              { id: "24", label: L("2 years", "שנתיים") },
            ]}
          />
        </div>
        <div>
          <Label>{L("What to do", "מה לעשות")}</Label>
          <Segment
            value={mode}
            onChange={setMode}
            options={[
              { id: "shrink" as const, label: L("Shrink (keep them)", "כיווץ (נשמרות)") },
              { id: "remove" as const, label: L("Remove vent photos", "הסרת תמונות תעלה") },
            ]}
          />
          <p className="mt-1.5 text-xs text-faint">
            {mode === "shrink"
              ? L("Photos are re-saved at a smaller size. They still show on certificates and reports.", "התמונות נשמרות מחדש בגודל קטן יותר. הן עדיין מופיעות בתעודות ובדוחות.")
              : L("Before/after vent photos are deleted. Meter photos, readings and the signature stay.", "תמונות לפני/אחרי של התעלה נמחקות. תמונות מד, מדידות וחתימה נשארות.")}
          </p>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center">
          {(
            [
              [L("Jobs", "עבודות"), String(targets.length)],
              [L("Photos", "תמונות"), String(photoCount)],
              [L("Size now", "גודל כעת"), formatBytes(Math.round(bytes))],
            ] as [string, string][]
          ).map(([label, value]) => (
            <div key={label} className="rounded-lg border border-line bg-surface-2 px-2 py-2">
              <p dir="ltr" className="font-mono text-base font-extrabold">
                {value}
              </p>
              <p className="text-[11px] text-muted">{label}</p>
            </div>
          ))}
        </div>
        {busy ? <Meter value={busy.done} max={busy.total} label={L("Progress", "התקדמות")} warnAt={2} dangerAt={2} /> : null}
        <Callout
          tone={mode === "remove" ? "warn" : "plain"}
          title={L("Back up first", "גבו קודם")}
          action={
            <Btn size="sm" onClick={() => void backupNow()}>
              <Download className="size-4" />
              {L("Back up", "גיבוי")}
            </Btn>
          }
        >
          {L("A backup keeps the full-size originals in case you need them later.", "גיבוי שומר את המקור בגודל מלא למקרה שתצטרכו אותו.")}
        </Callout>
        {targets.length === 0 ? <p className="text-center text-sm text-muted">{L("Nothing to clean up in that range.", "אין מה לנקות בטווח הזה.")}</p> : null}
      </div>
    </Sheet>
  );
}

function photosOf(job: Job, mode: CleanupMode): string[] {
  const vent = [...job.photoBefore, ...job.photoAfter];
  if (mode === "remove") return vent;
  // Only photos still worth shrinking (over ~120 KB); already-small ones are left alone.
  return [...vent, job.meterBefore, job.meterAfter].filter((src): src is string => Boolean(src) && (src as string).length > 160_000);
}
