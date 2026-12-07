import { ArrowRight, Check, ClipboardList, Gauge, Languages, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { todayISO } from "@/lib/dvs/calc";
import { download } from "@/lib/dvs/exporters";
import { startJobLog } from "@/lib/dvs/joblog";
import { exportBackup, useDvs } from "@/lib/dvs/store";
import { tx, useTx } from "@/lib/dvs/tx";
import { loadDemoBusiness } from "@/lib/dvs/demo";
import { controlClass } from "./ui";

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
    <div className="no-print fixed inset-0 z-[80] grid place-items-center bg-black/70 px-4">
      <div className="sheet-in w-full max-w-md rounded-2xl border border-line bg-surface p-6">
        <div className="mb-5 flex gap-1.5">
          {steps.map((_, index) => (
            <span key={index} className={cn("h-1 flex-1 rounded-full", index <= step ? "bg-accent" : "bg-surface-3")} />
          ))}
        </div>
        <div className="grid size-12 place-items-center rounded-xl bg-accent-soft text-accent">
          <Icon className="size-6" />
        </div>
        <h2 className="mt-4 text-xl font-extrabold tracking-tight">{current.title}</h2>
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

/** Everything that runs quietly behind the screens. Mounted once by App. */
export function Background() {
  useEffect(() => startJobLog(), []);
  useBackupReminder();
  useAppointmentAlerts();
  return <Onboarding />;
}
