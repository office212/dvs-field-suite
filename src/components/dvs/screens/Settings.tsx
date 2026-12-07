import { PaymentSettingsSection } from "@/components/dvs/payments";
import { BRAND, prepareLogo } from "@/lib/dvs/brand";
import {
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Github,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { create } from "zustand";
import { cn } from "@/lib/cn";
import { money, uid } from "@/lib/dvs/calc";
import { registerCommands } from "@/lib/dvs/commands";
import { CATALOG, catalogAll } from "@/lib/dvs/content";
import { download } from "@/lib/dvs/exporters";
import { t } from "@/lib/dvs/i18n";
import { flushStorage, requestPersistence } from "@/lib/dvs/idb";
import { buzz, DEFAULT_SETTINGS, DEFAULT_TEMPLATES, exportBackup, importBackup, useDvs } from "@/lib/dvs/store";
import { baseVars, fillTemplate, TEMPLATE_KEYS } from "@/lib/dvs/templates";
import { tx, useTx } from "@/lib/dvs/tx";
import type { Accent, CustomCatalogItem, MessageTemplate, Settings } from "@/lib/dvs/types";
import { Num } from "../tools/kit";
import { askNotificationPermission, backupNow } from "../Background";
import { Badge, Btn, controlClass, Field, Section, Segment, Sheet, Toggle } from "../ui";
import { CrewSection } from "../sync/CrewSection";
import { SyncSheet } from "../sync/SyncSheet";

export const APP_VERSION = "6.0";
const REPO_URL = "https://github.com/office212/dvs-field-suite";

/* ------------------------------------------------------------------ */
/* Jump-to-section, reachable from the command palette                  */
/* ------------------------------------------------------------------ */

type SectionId = "business" | "payments" | "appearance" | "work" | "safety" | "pricebook" | "templates" | "crew" | "data" | "about";

const useSettingsUi = create<{ target: SectionId | null; setTarget: (target: SectionId | null) => void }>((set) => ({
  target: null,
  setTarget: (target) => set({ target }),
}));

function openSettingsAt(target: SectionId) {
  useSettingsUi.getState().setTarget(target);
  useDvs.getState().setOverlay("settings");
}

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

function Block({ id, children }: { id: SectionId; children: ReactNode }) {
  return (
    <div id={`settings-${id}`} className="scroll-mt-20">
      {children}
    </div>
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

  useEffect(() => {
    if (!target) return;
    const frame = requestAnimationFrame(() => {
      document.getElementById(`settings-${target}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
      setTarget(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [target, setTarget]);

  const nav: { id: SectionId; label: string }[] = [
    { id: "business", label: L("Business", "עסק") },
    { id: "payments", label: L("Payments", "תשלומים") },
    { id: "appearance", label: L("Look", "מראה") },
    { id: "work", label: L("Work", "עבודה") },
    { id: "safety", label: L("Safety", "בטיחות") },
    { id: "pricebook", label: L("Price book", "מחירון") },
    { id: "templates", label: L("Messages", "הודעות") },
    { id: "crew", label: L("Crew", "צוות") },
    { id: "data", label: L("Data", "נתונים") },
    { id: "about", label: L("About", "אודות") },
  ];

  return (
    <div className="no-print fixed inset-0 z-40 overflow-y-auto bg-bg">
      <div className="sticky top-0 z-10 border-b border-line bg-bg/95 backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 pt-3 pb-2">
          <h2 className="text-xl font-extrabold">{t(lang, "settings")}</h2>
          <button
            type="button"
            className="grid size-11 place-items-center rounded-lg border border-line"
            onClick={() => setOverlay(null)}
            aria-label={t(lang, "close")}
          >
            <X className="size-5" />
          </button>
        </div>
        <nav className="scroll-x mx-auto flex max-w-2xl gap-1 overflow-x-auto px-4 pb-2" aria-label={L("Sections", "חלקים")}>
          {nav.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => document.getElementById(`settings-${item.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" })}
              className="h-9 shrink-0 rounded-full border border-line bg-surface px-3 text-xs font-bold whitespace-nowrap text-muted hover:text-fg"
            >
              {item.label}
            </button>
          ))}
        </nav>
      </div>
      <div className="mx-auto max-w-2xl space-y-4 px-4 pt-4 pb-24">
        <BusinessSection />
        <Block id="payments">
          <PaymentSettingsSection />
        </Block>
        <AppearanceSection />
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
        className={cn(controlClass, mono ? "font-mono" : "")}
        value={String(settings[key] ?? "")}
        onChange={(event) => patchSettings({ [key]: event.target.value } as Partial<Settings>)}
      />
    </Field>
  );
  const reviewOk = /^https?:\/\/\S+$/.test(settings.reviewLink.trim());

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
                  className={controlClass}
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
      <Section title={L("Appearance", "מראה")}>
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
      <Section title={L("Work & schedule", "עבודה ויומן")}>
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
            {settings.lastBackupAt ? (
              <p className="mt-1 text-xs text-faint">
                {L("Last backup", "גיבוי אחרון")}: {new Date(settings.lastBackupAt).toLocaleString(settings.uiLang === "he" ? "he-IL" : "en-US")}
              </p>
            ) : null}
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
      <Section title={L("Safety checklist", "רשימת בטיחות")}>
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
                className="grid size-11 place-items-center rounded-lg border border-line text-danger"
                onClick={() => set(items.filter((it) => it.id !== item.id))}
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
  const pct = usage && usage.quota > 0 ? Math.min(100, (usage.used / usage.quota) * 100) : 0;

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
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-3">
              <div className={cn("h-full rounded-full", pct > 80 ? "bg-danger" : "bg-accent")} style={{ width: `${Math.max(pct, usage ? 1 : 0)}%` }} />
            </div>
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
            <label className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-line bg-surface-2 px-4 text-sm font-bold">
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
            {L("On a keyboard, press", "במקלדת, לחצו")}{" "}
            <kbd className="rounded border border-line bg-surface-2 px-1.5 font-mono text-xs">?</kbd>{" "}
            {L("for every shortcut, or", "לכל הקיצורים, או")}{" "}
            <kbd dir="ltr" className="rounded border border-line bg-surface-2 px-1.5 font-mono text-xs">Ctrl K</kbd>{" "}
            {L("to search for any action.", "כדי לחפש כל פעולה.")}
          </p>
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
              v{APP_VERSION}
            </span>
          </div>
        </div>
      </Section>
    </Block>
  );
}
