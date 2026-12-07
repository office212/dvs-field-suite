import { ArrowLeft, ArrowRight, Check, ClipboardList, Gauge, Languages, Sparkles, WifiOff, X } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { toast } from "sonner";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { cn } from "@/lib/cn";
import { isClockRunning, todayISO } from "@/lib/dvs/calc";
import { download } from "@/lib/dvs/exporters";
import { startJobLog } from "@/lib/dvs/joblog";
import { useBackLayer } from "@/lib/dvs/backstack";
import { isOpenLead, newLead } from "@/lib/dvs/leads";
import { exportBackup, useDvs } from "@/lib/dvs/store";
import { tx, useTx } from "@/lib/dvs/tx";
import { loadDemoBusiness } from "@/lib/dvs/demo";
import type { Screen } from "@/lib/dvs/types";
import { DESTINATIONS, STEPS } from "./nav";
import { useLeadsUi } from "./leads/state";
import { openPackFile } from "./sync/SyncSheet";
import { Btn, controlClass, Sheet } from "./ui";

/* ------------------------------------------------------------------ */
/* Backups                                                             */
/* ------------------------------------------------------------------ */

/** Write a backup file and remember when, so the reminder can back off. */
export async function backupNow() {
  const json = exportBackup();
  const name = `dvs-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const picker = (window as unknown as { showSaveFilePicker?: (o: unknown) => Promise<{ createWritable: () => Promise<{ write: (d: string) => Promise<void>; close: () => Promise<void> }> }> }).showSaveFilePicker;
  try {
    if (picker) {
      // Desktop Chrome/Edge: let the tech pick a folder (a synced Drive folder works well).
      const handle = await picker({ suggestedName: name, types: [{ description: "DVS backup", accept: { "application/json": [".json"] } }] });
      const stream = await handle.createWritable();
      await stream.write(json);
      await stream.close();
    } else {
      download(name, json, "application/json");
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return false;
    download(name, json, "application/json");
  }
  useDvs.getState().patchSettings({ lastBackupAt: new Date().toISOString() });
  return true;
}

function useBackupReminder() {
  const hydrated = useDvs((state) => state.hydrated);
  useEffect(() => {
    if (!hydrated) return;
    const timer = setTimeout(() => {
      const { settings, archive } = useDvs.getState();
      if (!settings.onboarded || archive.length < 3 || settings.backupEveryDays <= 0) return;
      const last = settings.lastBackupAt ? Date.parse(settings.lastBackupAt) : 0;
      const days = (Date.now() - last) / 86_400_000;
      if (days < settings.backupEveryDays) return;
      const lang = settings.uiLang;
      toast(
        last
          ? tx(lang, "Last backup was {n} days ago. Everything lives only on this phone.", "הגיבוי האחרון לפני {n} ימים. כל הנתונים נמצאים רק בטלפון הזה.", { n: Math.floor(days) })
          : tx(lang, "No backup yet. Everything lives only on this phone.", "עוד לא נעשה גיבוי. כל הנתונים נמצאים רק בטלפון הזה."),
        {
          duration: 15000,
          action: { label: tx(lang, "Back up now", "גבה עכשיו"), onClick: () => void backupNow() },
        },
      );
    }, 4000);
    return () => clearTimeout(timer);
  }, [hydrated]);
}

/* ------------------------------------------------------------------ */
/* Appointment heads-up (while the app is open)                        */
/* ------------------------------------------------------------------ */

function useAppointmentAlerts() {
  const enabled = useDvs((state) => state.settings.notifyAppts);
  const appointments = useDvs((state) => state.appointments);
  useEffect(() => {
    if (!enabled) return;
    const today = todayISO();
    const timers: ReturnType<typeof setTimeout>[] = [];
    for (const appt of appointments) {
      if (appt.date !== today || appt.status === "cancelled" || appt.status === "done" || appt.status === "noshow") continue;
      const [h, m] = appt.time.split(":").map(Number);
      const at = new Date();
      at.setHours(h || 0, m || 0, 0, 0);
      const fireIn = at.getTime() - 30 * 60_000 - Date.now();
      if (fireIn < 0 || fireIn > 12 * 3_600_000) continue;
      timers.push(
        setTimeout(() => {
          const lang = useDvs.getState().settings.uiLang;
          const title = tx(lang, "In 30 minutes: {name}", "בעוד 30 דקות: {name}", { name: appt.clientName || "appointment" });
          const body = `${appt.time} · ${appt.clientAddress}`;
          toast.info(title, { description: body, duration: 20000 });
          if ("Notification" in window && Notification.permission === "granted") {
            void navigator.serviceWorker?.getRegistration().then((reg) => {
              if (reg) void reg.showNotification(title, { body, icon: "./icons/icon-192.png", tag: appt.id });
              else new Notification(title, { body, icon: "./icons/icon-192.png" });
            });
          }
        }, fireIn),
      );
    }
    return () => timers.forEach(clearTimeout);
  }, [enabled, appointments]);
}

export async function askNotificationPermission() {
  if (!("Notification" in window)) return false;
  if (Notification.permission === "granted") return true;
  return (await Notification.requestPermission()) === "granted";
}

/* ------------------------------------------------------------------ */
/* First-launch onboarding                                             */
/* ------------------------------------------------------------------ */

function Onboarding() {
  const L = useTx();
  const settings = useDvs((state) => state.settings);
  const patchSettings = useDvs((state) => state.patchSettings);
  const archiveCount = useDvs((state) => state.archive.length);
  const [step, setStep] = useState(0);
  if (settings.onboarded) return null;

  // Someone upgrading from an earlier build already has jobs: don't make them sit through a tour.
  if (archiveCount > 0 && step === 0) {
    queueMicrotask(() => useDvs.getState().patchSettings({ onboarded: true }));
    return null;
  }

  const finish = () => patchSettings({ onboarded: true });
  const steps = [
    {
      icon: Gauge,
      title: L("Your whole vent business, offline", "כל עסק הניקוי שלך, בלי אינטרנט"),
      body: L(
        "Readings, photos, the signed certificate, the schedule, clients, money and the van's stock. Everything stays on this phone, no account needed.",
        "מדידות, תמונות, תעודה חתומה, יומן, לקוחות, כספים ומלאי הרכב. הכול נשמר בטלפון, בלי חשבון.",
      ),
    },
    { icon: Languages, title: L("Language", "שפה"), body: "" },
    { icon: ClipboardList, title: L("Your business", "העסק שלך"), body: L("This goes on every certificate and message.", "זה מופיע על כל תעודה והודעה.") },
    {
      icon: Sparkles,
      title: L("Take it for a spin", "בואו ננסה"),
      body: L(
        "Load a demo business to see every screen full of data, or start clean. Tip: ⌘K (or the search button) runs any action.",
        "טענו עסק לדוגמה כדי לראות את כל המסכים מלאים, או התחילו נקי. טיפ: ⌘K (או כפתור החיפוש) מריץ כל פעולה.",
      ),
    },
  ];
  const current = steps[step];
  const Icon = current.icon;

  return (
    <div className="no-print fixed inset-0 z-[80] grid place-items-center bg-black/70 px-4" role="dialog" aria-modal="true" aria-labelledby="onboarding-title">
      <div className="sheet-in w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-pop">
        <div className="mb-5 flex gap-1.5">
          {steps.map((_, index) => (
            <span key={index} className={cn("h-1 flex-1 rounded-full", index <= step ? "bg-accent" : "bg-surface-3")} />
          ))}
        </div>
        <div className="grid size-12 place-items-center rounded-xl bg-accent-soft text-accent">
          <Icon className="size-6" />
        </div>
        <h2 id="onboarding-title" className="mt-4 text-xl font-extrabold tracking-tight">
          {current.title}
        </h2>
        <p className="sr-only" aria-live="polite">
          {L("Step {n} of {m}", "שלב {n} מתוך {m}", { n: step + 1, m: steps.length })}
        </p>
        {current.body ? <p className="mt-2 text-sm text-muted">{current.body}</p> : null}

        {step === 1 ? (
          <div className="mt-4 grid grid-cols-2 gap-2">
            {(["en", "he"] as const).map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => patchSettings({ uiLang: lang })}
                className={cn("h-14 rounded-xl border text-base font-bold", settings.uiLang === lang ? "border-accent bg-accent text-ink" : "border-line bg-surface-2")}
              >
                {lang === "en" ? "English" : "עברית"}
              </button>
            ))}
          </div>
        ) : null}

        {step === 2 ? (
          <div className="mt-4 space-y-2">
            <input autoComplete="organization" autoCapitalize="words" className={controlClass} value={settings.businessName} onChange={(e) => patchSettings({ businessName: e.target.value })} placeholder={L("Business name", "שם העסק")} />
            <input autoComplete="name" autoCapitalize="words" className={controlClass} value={settings.techName} onChange={(e) => patchSettings({ techName: e.target.value })} placeholder={L("Your name", "השם שלך")} />
            <input type="tel" autoComplete="tel" dir="ltr" className={cn(controlClass, "font-mono")} value={settings.phone} onChange={(e) => patchSettings({ phone: e.target.value })} placeholder={L("Business phone", "טלפון העסק")} />
          </div>
        ) : null}

        <div className="mt-6 flex items-center justify-between gap-2">
          <button type="button" className="h-11 px-2 text-sm font-semibold text-muted" onClick={finish}>
            {L("Skip", "דלג")}
          </button>
          {step < steps.length - 1 ? (
            <button type="button" className="flex h-11 items-center gap-2 rounded-lg bg-accent px-5 text-sm font-bold text-ink" onClick={() => setStep(step + 1)}>
              {L("Next", "הבא")}
              <ArrowRight className="size-4 rtl:rotate-180" />
            </button>
          ) : (
            <div className="flex gap-2">
              <button
                type="button"
                className="h-11 rounded-lg border border-line bg-surface-2 px-4 text-sm font-bold"
                onClick={() => {
                  loadDemoBusiness();
                  finish();
                }}
              >
                {L("Load demo", "טען דוגמה")}
              </button>
              <button type="button" className="flex h-11 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-bold text-ink" onClick={finish}>
                <Check className="size-4" />
                {L("Start clean", "התחל נקי")}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Shell preferences (accessibility, tour, what's new)                 */
/* ------------------------------------------------------------------ */

/** Version shown in "What's new"; bump with each release that has notes. */
export const SHELL_VERSION = "7.0";

export type ShellPrefs = {
  /** "auto" follows the phone's own setting. */
  contrast: "auto" | "more";
  motion: "auto" | "reduce";
  boldText: boolean;
  underlineLinks: boolean;
  /** Keep the screen on while the job clock runs. */
  keepAwake: boolean;
  /** Number of overdue items on the installed app's icon. */
  appBadge: boolean;
  tourDone: boolean;
  lastSeenVersion: string | null;
};

export const DEFAULT_SHELL_PREFS: ShellPrefs = {
  contrast: "auto",
  motion: "auto",
  boldText: false,
  underlineLinks: false,
  keepAwake: true,
  appBadge: true,
  tourDone: false,
  lastSeenVersion: null,
};

type ShellPrefsStore = ShellPrefs & { setPrefs: (patch: Partial<ShellPrefs>) => void };

/**
 * Display preferences that belong to this device rather than the business,
 * kept in localStorage next to the theme so they apply before IndexedDB loads.
 */
export const useShellPrefs = create<ShellPrefsStore>()(
  persist(
    (set) => ({
      ...DEFAULT_SHELL_PREFS,
      setPrefs: (patch) => set(patch),
    }),
    { name: "dvs-shell-prefs", version: 1 },
  ),
);

/** Which one-off shell layers are open (tour, what's new). Not persisted. */
export const useShellUi = create<{ tour: boolean; whatsNew: boolean; set: (patch: Partial<{ tour: boolean; whatsNew: boolean }>) => void }>((set) => ({
  tour: false,
  whatsNew: false,
  set: (patch) => set(patch),
}));

export function startTour() {
  useDvs.getState().setOverlay(null);
  useShellUi.getState().set({ tour: true, whatsNew: false });
}

export function openWhatsNew() {
  useDvs.getState().setOverlay(null);
  useShellUi.getState().set({ whatsNew: true, tour: false });
}

/** Mirror the preferences onto <html> so the CSS in styles.css can follow them. */
function useApplyPrefs() {
  const contrast = useShellPrefs((state) => state.contrast);
  const motion = useShellPrefs((state) => state.motion);
  const boldText = useShellPrefs((state) => state.boldText);
  const underlineLinks = useShellPrefs((state) => state.underlineLinks);
  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia?.("(prefers-contrast: more)");
    const apply = () => {
      const more = contrast === "more" || (contrast === "auto" && Boolean(media?.matches));
      if (more) root.dataset.contrast = "more";
      else delete root.dataset.contrast;
    };
    apply();
    media?.addEventListener?.("change", apply);
    return () => media?.removeEventListener?.("change", apply);
  }, [contrast]);
  useEffect(() => {
    const root = document.documentElement;
    if (motion === "reduce") root.dataset.motion = "reduce";
    else delete root.dataset.motion;
    if (boldText) root.dataset.weight = "bold";
    else delete root.dataset.weight;
    if (underlineLinks) root.dataset.links = "underline";
    else delete root.dataset.links;
  }, [motion, boldText, underlineLinks]);
}

/* ------------------------------------------------------------------ */
/* Overdue count: app icon badge and the tab title                     */
/* ------------------------------------------------------------------ */

/** Appointments whose time has passed but that are still open, and lead follow-ups past their day. */
export function overdueCount(state = useDvs.getState(), now = new Date()) {
  const today = todayISO();
  const minutesNow = now.getHours() * 60 + now.getMinutes();
  let n = 0;
  for (const appt of state.appointments) {
    if (appt.status !== "booked" && appt.status !== "confirmed" && appt.status !== "enroute") continue;
    if (appt.date < today) n++;
    else if (appt.date === today) {
      const [h, m] = appt.time.split(":").map(Number);
      if ((h || 0) * 60 + (m || 0) + (appt.durationMin || 60) < minutesNow) n++;
    }
  }
  for (const lead of state.leads) {
    if (isOpenLead(lead) && lead.followUpOn && lead.followUpOn < today) n++;
  }
  return n;
}

function screenName(screen: Screen, lang: "en" | "he") {
  const dest = DESTINATIONS.find((item) => item.id === screen);
  if (dest) return lang === "he" ? dest.he : dest.en;
  if (STEPS.some((step) => step.id === screen)) return tx(lang, "Visit", "ביקור");
  return "";
}

function useBadgeAndTitle() {
  const hydrated = useDvs((state) => state.hydrated);
  const screen = useDvs((state) => state.screen);
  const lang = useDvs((state) => state.settings.uiLang);
  const appointments = useDvs((state) => state.appointments);
  const leads = useDvs((state) => state.leads);
  const badgeOn = useShellPrefs((state) => state.appBadge);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 5 * 60_000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (!hydrated) return;
    const count = overdueCount();
    const name = screenName(screen, lang);
    document.title = `${count > 0 ? `(${count}) ` : ""}${name ? `${name} · ` : ""}DVS Field Suite`;
    const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    try {
      if (badgeOn && count > 0) void nav.setAppBadge?.(count)?.catch(() => undefined);
      else void nav.clearAppBadge?.()?.catch(() => undefined);
    } catch {
      /* not supported */
    }
  }, [hydrated, screen, lang, appointments, leads, badgeOn, tick]);
}

/* ------------------------------------------------------------------ */
/* Offline pill, update checks, other tabs, storage pressure            */
/* ------------------------------------------------------------------ */

function ConnectionPill() {
  const L = useTx();
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const up = () => {
      setOnline(true);
      setHidden(false);
      toast.success(L("Back online", "חזרה לרשת"), { id: "net", duration: 2500 });
    };
    const down = () => {
      setOnline(false);
      setHidden(false);
      toast.dismiss("net");
    };
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
    // L only changes copy; the listeners read it fresh on the next event.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (online || hidden) return null;
  return (
    <div role="status" className="status-pill no-print flex max-w-[calc(100vw-2rem)] items-center gap-2 rounded-full border border-line bg-surface py-1.5 ps-3 pe-1.5 text-xs font-semibold text-fg shadow-pop">
      <WifiOff aria-hidden="true" className="size-4 shrink-0 text-warn" />
      <span className="truncate">{L("Offline. Everything still saves on this phone.", "אין רשת. הכול עדיין נשמר בטלפון.")}</span>
      <button type="button" onClick={() => setHidden(true)} className="press grid size-7 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2" aria-label={L("Hide", "הסתר")}>
        <X className="size-3.5" />
      </button>
    </div>
  );
}

/** Long shifts keep the app open for hours: look for a new version every 30 minutes and on return. */
function useUpdateChecks() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const check = () => {
      if (!navigator.onLine) return;
      void navigator.serviceWorker
        .getRegistration()
        .then((reg) => reg?.update())
        .catch(() => undefined);
    };
    const id = setInterval(check, 30 * 60_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", check);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", check);
    };
  }, []);
}

/** Ask the installed worker to check for a new version now. Resolves "none" without a worker. */
export async function checkForUpdate(): Promise<"checking" | "none" | "offline"> {
  if (!navigator.onLine) return "offline";
  const reg = await navigator.serviceWorker?.getRegistration?.().catch(() => undefined);
  if (!reg) return "none";
  await reg.update().catch(() => undefined);
  return "checking";
}

/**
 * The whole state is saved as one record, so two open tabs would overwrite
 * each other's edits. Warn when another tab of the app shows up.
 */
function useOtherTabWarning() {
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel("dvs-tabs");
    const me = Math.random().toString(36).slice(2);
    let warned = false;
    channel.onmessage = (event: MessageEvent<{ type: string; from: string }>) => {
      const data = event.data;
      if (!data || data.from === me) return;
      if (data.type === "hello") channel.postMessage({ type: "here", from: me });
      if (!warned) {
        warned = true;
        const lang = useDvs.getState().settings.uiLang;
        toast.warning(tx(lang, "DVS is open in another tab", "DVS פתוחה בלשונית נוספת"), {
          id: "other-tab",
          duration: 15000,
          description: tx(lang, "Use one tab at a time so edits don't overwrite each other.", "עבדו בלשונית אחת בכל פעם כדי ששינויים לא ידרסו זה את זה."),
        });
      }
    };
    channel.postMessage({ type: "hello", from: me });
    return () => channel.close();
  }, []);
}

/** Once a day, if the device is nearly full, say so before a photo fails to save. */
function useStoragePressure() {
  const hydrated = useDvs((state) => state.hydrated);
  useEffect(() => {
    if (!hydrated) return;
    const timer = setTimeout(() => {
      void navigator.storage
        ?.estimate?.()
        .then((estimate) => {
          const used = estimate.usage ?? 0;
          const quota = estimate.quota ?? 0;
          if (!quota || used / quota < 0.8) return;
          const key = "dvs-storage-warned";
          if (localStorage.getItem(key) === todayISO()) return;
          localStorage.setItem(key, todayISO());
          const lang = useDvs.getState().settings.uiLang;
          toast.warning(tx(lang, "Storage is {pct}% full", "האחסון מלא ב-{pct}%", { pct: Math.round((used / quota) * 100) }), {
            duration: 15000,
            description: tx(lang, "Back up, then shrink old photos in Settings → Data.", "גבו, ואז כווצו תמונות ישנות בהגדרות ← נתונים."),
            action: { label: tx(lang, "Open", "פתח"), onClick: () => useDvs.getState().setOverlay("settings") },
          });
        })
        .catch(() => undefined);
    }, 9000);
    return () => clearTimeout(timer);
  }, [hydrated]);
}

/* ------------------------------------------------------------------ */
/* Keep the screen on while the job clock runs                          */
/* ------------------------------------------------------------------ */

type WakeLockSentinelLike = { release: () => Promise<void>; released?: boolean };

function useKeepAwake() {
  const running = useDvs((state) => isClockRunning(state.job.clock));
  const enabled = useShellPrefs((state) => state.keepAwake);
  useEffect(() => {
    const wake = (navigator as Navigator & { wakeLock?: { request: (type: "screen") => Promise<WakeLockSentinelLike> } }).wakeLock;
    if (!running || !enabled || !wake) return;
    let lock: WakeLockSentinelLike | null = null;
    let cancelled = false;
    const acquire = () => {
      if (document.visibilityState !== "visible") return;
      wake
        .request("screen")
        .then((sentinel) => {
          if (cancelled) void sentinel.release();
          else lock = sentinel;
        })
        .catch(() => undefined);
    };
    acquire();
    // The browser drops the lock when the tab hides; take it back on return.
    const onVisible = () => {
      if (!lock || lock.released) acquire();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      void lock?.release().catch(() => undefined);
    };
  }, [running, enabled]);
}

/* ------------------------------------------------------------------ */
/* Files and text shared into the app                                  */
/* ------------------------------------------------------------------ */

type LaunchParams = { files: { getFile: () => Promise<File> }[]; targetURL?: string };

/**
 * Opening a .dvspack from the file manager (desktop Chrome/Edge, through the
 * manifest's file_handlers) and sharing one from WhatsApp on Android (through
 * the share target the service worker answers) both land in the sync preview.
 * Shared text becomes a new lead draft, prefilled with any phone number in it.
 */
function useIncomingShares() {
  const hydrated = useDvs((state) => state.hydrated);
  const done = useRef(false);
  useEffect(() => {
    if (!hydrated) return;
    const queue = (window as unknown as { launchQueue?: { setConsumer: (fn: (params: LaunchParams) => void) => void } }).launchQueue;
    queue?.setConsumer((params) => {
      const handle = params.files?.[0];
      if (handle) {
        void handle.getFile().then((file) => openPackFile(file));
        return;
      }
      // The installed app was already open and an icon shortcut focused it
      // (manifest launch_handler: focus-existing): follow the shortcut here.
      if (!params.targetURL) return;
      try {
        const target = new URL(params.targetURL).searchParams;
        const s = useDvs.getState();
        const screen = target.get("screen") as Screen | null;
        if (screen && (DESTINATIONS.some((item) => item.id === screen) || STEPS.some((step) => step.id === screen))) {
          s.setOverlay(null);
          s.setScreen(screen);
        }
        if (target.get("action") === "new") s.setConfirm({ kind: "new" });
      } catch {
        /* malformed URL */
      }
    });
  }, [hydrated]);
  useEffect(() => {
    if (!hydrated || done.current) return;
    const params = new URLSearchParams(location.search);
    if (!params.has("share")) return;
    done.current = true;
    history.replaceState(null, "", location.pathname);
    void readShared().then((shared) => {
      if (!shared) return;
      if (shared.file) {
        void openPackFile(shared.file);
        return;
      }
      const text = [shared.title, shared.text, shared.url].filter(Boolean).join("\n").trim();
      if (!text) return;
      const lang = useDvs.getState().settings.uiLang;
      const phone = /(\+?\d[\d\s().-]{6,}\d)/.exec(text)?.[1]?.trim() ?? "";
      toast(tx(lang, "Shared to DVS", "שותף ל-DVS"), {
        duration: 20000,
        description: text.length > 120 ? `${text.slice(0, 117)}…` : text,
        action: {
          label: tx(lang, "New lead", "ליד חדש"),
          onClick: () => {
            useDvs.getState().setScreen("leads");
            useLeadsUi.getState().edit(newLead({ phone, name: shared.title ?? "", note: text }), true);
          },
        },
        cancel: {
          label: tx(lang, "Search", "חיפוש"),
          onClick: () => useDvs.getState().setOverlay("palette"),
        },
      });
    });
  }, [hydrated]);
}

/**
 * Desktop: drop a .dvspack file anywhere on the app window to open it, not
 * only on the Crew sync sheet. Other files (photos onto a photo box) are left
 * to whatever is under the pointer.
 */
function useDropPackAnywhere() {
  useEffect(() => {
    const isPack = (event: DragEvent) => [...(event.dataTransfer?.items ?? [])].some((item) => item.kind === "file") && event.dataTransfer?.types.includes("Files");
    const onOver = (event: DragEvent) => {
      if (event.defaultPrevented || !isPack(event)) return;
      // Only claim the drop when nothing under the pointer wants it.
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    };
    const onDrop = (event: DragEvent) => {
      if (event.defaultPrevented) return;
      const file = event.dataTransfer?.files?.[0];
      if (!file) return;
      // Never let a stray file drop navigate the tab away from the app mid-job.
      event.preventDefault();
      if (/\.(dvspack|json)$/i.test(file.name)) void openPackFile(file);
    };
    window.addEventListener("dragover", onOver);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("drop", onDrop);
    };
  }, []);
}

/** What the service worker stashed from a share (see public/sw.js). */
async function readShared(): Promise<{ title?: string; text?: string; url?: string; file?: File } | null> {
  const params = new URLSearchParams(location.search);
  const direct = { title: params.get("title") ?? undefined, text: params.get("text") ?? undefined, url: params.get("url") ?? undefined };
  if (direct.title || direct.text || direct.url) return direct;
  if (!("caches" in window)) return null;
  try {
    const cache = await caches.open("dvs-share");
    const meta = await cache.match("./__share/meta");
    if (!meta) return null;
    const info = (await meta.json()) as { title?: string; text?: string; url?: string; fileName?: string };
    let file: File | undefined;
    if (info.fileName) {
      const blob = await (await cache.match("./__share/file"))?.blob();
      if (blob) file = new File([blob], info.fileName, { type: blob.type });
    }
    await caches.delete("dvs-share");
    return { ...info, file };
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Guided tour (5 steps, spotlight on the real controls)                */
/* ------------------------------------------------------------------ */

type TourStep = { find: () => Element | null; title: [string, string]; body: [string, string]; icon: typeof Sparkles };

const isWide = () => window.matchMedia("(min-width: 1024px)").matches;
const visible = (el: Element | null) => (el && (el as HTMLElement).getClientRects().length > 0 ? el : null);
const byText = (selector: string, words: string[]) =>
  visible([...document.querySelectorAll(selector)].find((el) => words.some((word) => (el.textContent ?? "").includes(word) || el.getAttribute("aria-label") === word || el.getAttribute("title") === word)) ?? null);

const TOUR: TourStep[] = [
  {
    find: () => (isWide() ? byText("aside nav button", ["Today", "היום"]) : visible(document.querySelector(".bottom-nav .grid > button"))),
    title: ["Today", "היום"],
    body: ["Your day at a glance: the next appointment, money owed and follow-ups due.", "היום שלך במבט: התור הבא, כסף פתוח ומעקבים שמגיעים."],
    icon: Gauge,
  },
  {
    find: () => (isWide() ? byText("header button", ["New visit", "ביקור חדש"]) : visible(document.querySelector(".bottom-nav .grid > div.flex button"))),
    title: ["New visit", "ביקור חדש"],
    body: ["Five steps from intake to a signed certificate: client, airflow, work, price, send.", "חמישה שלבים מקליטה ועד תעודה חתומה: לקוח, זרימה, עבודה, מחיר, שליחה."],
    icon: ClipboardList,
  },
  {
    find: () => (isWide() ? byText("aside nav button", ["Schedule", "יומן"]) : byText(".bottom-nav button", ["Schedule", "יומן"])),
    title: ["Schedule", "יומן"],
    body: ["Book visits, send reminders and plan the day's route.", "קובעים ביקורים, שולחים תזכורות ומתכננים את מסלול היום."],
    icon: ArrowRight,
  },
  {
    find: () => (isWide() ? visible(document.querySelector("aside > button:nth-of-type(2)")) : byText("header button", ["Search", "חיפוש"])),
    title: ["Search & run anything", "חיפוש והפעלה של הכול"],
    body: ["Clients, jobs and every action in one box (Ctrl K). Try @name, #job or =240*1.08.", "לקוחות, עבודות וכל פעולה בתיבה אחת (Ctrl K). נסו ‎@שם, ‎#עבודה או ‎=240*1.08."],
    icon: Sparkles,
  },
  {
    find: () => (isWide() ? visible(document.querySelector("aside > div:last-child > button:last-child")) : byText(".bottom-nav button", ["More", "עוד"])),
    title: ["Settings & backup", "הגדרות וגיבוי"],
    body: ["Everything else lives here. Data stays on this phone, so back up once a week.", "כל השאר נמצא כאן. הנתונים נשמרים בטלפון, אז גבו פעם בשבוע."],
    icon: Check,
  },
];

function GuidedTour() {
  const lang = useDvs((state) => state.settings.uiLang);
  const open = useShellUi((state) => state.tour);
  const setUi = useShellUi((state) => state.set);
  const setPrefs = useShellPrefs((state) => state.setPrefs);
  const [step, setStep] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const finish = () => {
    setUi({ tour: false });
    setPrefs({ tourDone: true });
    setStep(0);
  };
  useBackLayer(open, finish);

  useEffect(() => {
    if (!open) return;
    const measure = () => {
      const el = TOUR[step].find();
      setRect(el ? el.getBoundingClientRect() : null);
    };
    measure();
    const id = setInterval(measure, 400);
    window.addEventListener("resize", measure);
    return () => {
      clearInterval(id);
      window.removeEventListener("resize", measure);
    };
  }, [open, step]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
        const forward = (event.key === "ArrowRight") !== (lang === "he");
        setStep((n) => Math.max(0, Math.min(TOUR.length - 1, n + (forward ? 1 : -1))));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, lang]);

  if (!open) return null;
  const current = TOUR[step];
  const Icon = current.icon;
  const pad = 6;
  const below = rect ? rect.top + rect.height / 2 < window.innerHeight / 2 : false;
  const vertical: CSSProperties = rect
    ? below
      ? { top: Math.min(window.innerHeight - 240, rect.bottom + 14) }
      : { bottom: Math.min(window.innerHeight - 240, window.innerHeight - rect.top + 14) }
    : { top: "50%", transform: "translateY(-50%)" };
  // On wide screens the card sits next to its control instead of mid-screen.
  const wide = window.innerWidth >= 640;
  const cardWidth = 384;
  const cardStyle: CSSProperties =
    rect && wide
      ? {
          ...vertical,
          width: cardWidth,
          left: Math.max(12, Math.min(window.innerWidth - cardWidth - 12, rect.left + rect.width / 2 - cardWidth / 2)),
        }
      : vertical;
  const he = lang === "he";

  return (
    <div className="no-print fixed inset-0 z-[84]" role="dialog" aria-modal="true" aria-labelledby="tour-title" onKeyDown={(event) => event.key === "Escape" && (event.stopPropagation(), finish())}>
      {rect ? (
        <div className="tour-spot" style={{ top: rect.top - pad, left: rect.left - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }} />
      ) : (
        <div className="absolute inset-0 bg-[rgb(6_12_24/0.62)]" />
      )}
      <div className={cn("absolute z-[86]", rect && wide ? "" : "inset-x-3 mx-auto max-w-sm")} style={cardStyle}>
        <div className="sheet-in rounded-2xl border border-line bg-surface p-4 shadow-pop">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
              <Icon className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-bold tracking-[0.14em] text-faint uppercase">
                {tx(lang, "Step {n} of {m}", "שלב {n} מתוך {m}", { n: step + 1, m: TOUR.length })}
              </p>
              <h2 id="tour-title" className="text-base font-extrabold tracking-tight">
                {he ? current.title[1] : current.title[0]}
              </h2>
              <p className="mt-1 text-sm text-muted">{he ? current.body[1] : current.body[0]}</p>
            </div>
          </div>
          <div className="mt-4 flex items-center justify-between gap-2">
            <div className="flex gap-1" aria-hidden="true">
              {TOUR.map((_, index) => (
                <span key={index} className={cn("h-1.5 rounded-full transition-all", index === step ? "w-5 bg-accent" : "w-1.5 bg-surface-3")} />
              ))}
            </div>
            <div className="flex gap-1.5">
              <Btn size="sm" tone="ghost" onClick={finish}>
                {tx(lang, "Skip", "דלג")}
              </Btn>
              {step > 0 ? (
                <Btn size="sm" onClick={() => setStep(step - 1)} ariaLabel={tx(lang, "Back", "חזרה")}>
                  <ArrowLeft className="size-4 rtl:rotate-180" />
                </Btn>
              ) : null}
              {step < TOUR.length - 1 ? (
                <Btn size="sm" tone="accent" onClick={() => setStep(step + 1)} className="min-w-20">
                  {tx(lang, "Next", "הבא")}
                  <ArrowRight className="size-4 rtl:rotate-180" />
                </Btn>
              ) : (
                <Btn size="sm" tone="accent" onClick={finish} className="min-w-20">
                  <Check className="size-4" />
                  {tx(lang, "Done", "סיום")}
                </Btn>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* What's new in v7                                                    */
/* ------------------------------------------------------------------ */

const NEWS: { screen: Screen | null; en: [string, string]; he: [string, string] }[] = [
  { screen: "leads", en: ["Leads pipeline", "Log a phone call in seconds, follow up on time, turn it into a visit."], he: ["צינור לידים", "רושמים שיחה בשניות, עוקבים בזמן והופכים אותה לביקור."] },
  { screen: "proposals", en: ["Proposals", "Good / better / best options the client signs on the phone."], he: ["הצעות עבודה", "אפשרויות טוב / טוב יותר / הכי טוב שהלקוח חותם עליהן בטלפון."] },
  { screen: "plans", en: ["Service plans", "Yearly memberships with their own visit schedule."], he: ["מנויים", "מנויים שנתיים עם לוח ביקורים משלהם."] },
  { screen: "marketing", en: ["Marketing", "Campaigns to past clients, referral cards and reviews."], he: ["שיווק", "קמפיינים ללקוחות קודמים, כרטיסי הפניה וביקורות."] },
  { screen: "schedule", en: ["Schedule & route", "Reminders for tomorrow and the day's driving order."], he: ["יומן ומסלול", "תזכורות למחר וסדר הנסיעה של היום."] },
  { screen: null, en: ["Faster everywhere", "The search box now does sums (=240*1.08), finds clients with @ and jobs with #, and learns what you use."], he: ["מהיר יותר בכל מקום", "תיבת החיפוש מחשבת (\u2066=240*1.08\u2069), מוצאת לקוחות עם @ ועבודות עם #, ולומדת מה אתם משתמשים."] },
  { screen: null, en: ["Easier to read", "Stronger contrast, high-contrast and bold-text options, and an offline indicator."], he: ["קל יותר לקרוא", "ניגודיות חזקה יותר, מצב ניגודיות גבוהה וטקסט מודגש, וחיווי כשאין רשת."] },
];

function WhatsNewSheet() {
  const lang = useDvs((state) => state.settings.uiLang);
  const open = useShellUi((state) => state.whatsNew);
  const setUi = useShellUi((state) => state.set);
  const setPrefs = useShellPrefs((state) => state.setPrefs);
  const close = () => {
    setUi({ whatsNew: false });
    setPrefs({ lastSeenVersion: SHELL_VERSION });
  };
  const he = lang === "he";
  return (
    <Sheet
      open={open}
      onClose={close}
      title={tx(lang, "What's new in v{v}", "מה חדש בגרסה {v}", { v: SHELL_VERSION })}
      footer={
        <div className="flex gap-2 pb-3">
          <Btn
            className="flex-1"
            onClick={() => {
              close();
              startTour();
            }}
          >
            {tx(lang, "Take the tour", "סיור מודרך")}
          </Btn>
          <Btn tone="accent" className="flex-1" onClick={close}>
            {tx(lang, "Got it", "הבנתי")}
          </Btn>
        </div>
      }
    >
      <ul className="space-y-2">
        {NEWS.map((item) => {
          const [title, body] = he ? item.he : item.en;
          const target = item.screen;
          const Icon = DESTINATIONS.find((dest) => dest.id === target)?.icon ?? Sparkles;
          return (
            <li key={item.en[0]} className="flex items-start gap-3 rounded-xl border border-line bg-surface-2 p-3">
              <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent">
                <Icon className="size-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold">{title}</p>
                <p className="text-sm text-muted">{body}</p>
              </div>
              {target ? (
                <Btn
                  size="sm"
                  tone="ghost"
                  onClick={() => {
                    close();
                    useDvs.getState().setScreen(target);
                  }}
                >
                  {tx(lang, "Open", "פתח")}
                </Btn>
              ) : null}
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}

/** After an update, show the notes once; after first-run setup, offer the tour once. */
function useFirstRunFlows() {
  const hydrated = useDvs((state) => state.hydrated);
  const onboarded = useDvs((state) => state.settings.onboarded);
  const wasOnboarded = useRef<boolean | null>(null);
  useEffect(() => {
    if (!hydrated) return;
    const prefs = useShellPrefs.getState();
    if (wasOnboarded.current === null) {
      wasOnboarded.current = onboarded;
      // Returning user on a new version: the notes, once.
      if (onboarded && prefs.lastSeenVersion !== SHELL_VERSION && useDvs.getState().archive.length > 0) {
        const id = setTimeout(() => {
          if (!useDvs.getState().overlay) openWhatsNew();
        }, 1500);
        return () => clearTimeout(id);
      }
      if (onboarded && prefs.lastSeenVersion !== SHELL_VERSION) prefs.setPrefs({ lastSeenVersion: SHELL_VERSION });
      return;
    }
    // Just finished the welcome cards: the tour, once.
    if (!wasOnboarded.current && onboarded) {
      wasOnboarded.current = true;
      prefs.setPrefs({ lastSeenVersion: SHELL_VERSION });
      if (!prefs.tourDone) {
        const id = setTimeout(startTour, 700);
        return () => clearTimeout(id);
      }
    }
  }, [hydrated, onboarded]);
}

/** Everything that runs quietly behind the screens. Mounted once by App. */
export function Background() {
  useEffect(() => startJobLog(), []);
  useBackupReminder();
  useAppointmentAlerts();
  useApplyPrefs();
  useBadgeAndTitle();
  useUpdateChecks();
  useOtherTabWarning();
  useStoragePressure();
  useKeepAwake();
  useIncomingShares();
  useDropPackAnywhere();
  useFirstRunFlows();
  return (
    <>
      <Onboarding />
      <ConnectionPill />
      <GuidedTour />
      <WhatsNewSheet />
    </>
  );
}

