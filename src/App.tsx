import { startBackStack } from "@/lib/dvs/backstack";
import { PaymentSheets } from "@/components/dvs/payments";
import { SyncSheet } from "@/components/dvs/sync/SyncSheet";
import { MarketingScreen } from "@/components/dvs/screens/Marketing";
import { ProposalsScreen } from "@/components/dvs/screens/Proposals";
import { Logo, LogoMark } from "@/components/dvs/Logo";
import {
  Check,
  History,
  Keyboard,
  Languages,
  Menu,
  Moon,
  Pause,
  Play,
  Plus,
  Redo2,
  Save,
  Search,
  Settings as SettingsIcon,
  Archive,
  Sun,
  Undo2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Toaster, toast } from "sonner";
import { STORAGE_ERROR_EVENT, requestPersistence } from "@/lib/dvs/idb";
import { saveWithToast } from "@/lib/dvs/actions";
import "@/lib/dvs/demo";
import { cn } from "@/lib/cn";
import { AirPanel, DispatchPanel, EvidencePanel, IntakePanel, JobsOverlay, QuotePanel, WorkPanel } from "@/components/dvs/panels";
import { SafetyChecklist } from "@/components/dvs/Checklist";
import { InspectionPanel } from "@/components/dvs/inspection/InspectionPanel";
import { Background } from "@/components/dvs/Background";
import { ErrorBoundary } from "@/components/dvs/ErrorBoundary";
import { CommandPalette } from "@/components/dvs/CommandPalette";
import { DocsCenter } from "@/components/dvs/docs/DocsCenter";
import { ShortcutsSheet, useShortcuts } from "@/components/dvs/shortcuts";
import { BOTTOM, DESTINATIONS, isStep, STEPS } from "@/components/dvs/nav";
import { HomeScreen } from "@/components/dvs/screens/Home";
import { InsightsScreen } from "@/components/dvs/screens/Insights";
import { ScheduleScreen } from "@/components/dvs/screens/Schedule";
import { ClientsScreen } from "@/components/dvs/screens/Clients";
import { MoneyScreen } from "@/components/dvs/screens/Money";
import { ToolsScreen } from "@/components/dvs/screens/Tools";
import { StockScreen } from "@/components/dvs/screens/Stock";
import { SettingsOverlay } from "@/components/dvs/screens/Settings";
import { LeadsScreen } from "@/components/dvs/screens/Leads";
import { PlansScreen } from "@/components/dvs/screens/Plans";
import { Sheet } from "@/components/dvs/ui";
import { clockMinutes, formatDuration, isClockRunning, money, readiness, totals } from "@/lib/dvs/calc";
import { t } from "@/lib/dvs/i18n";
import { jobMetrics } from "@/lib/dvs/report";
import { buzz, useDvs } from "@/lib/dvs/store";
import { tx } from "@/lib/dvs/tx";
import type { Job, JobStep, Screen } from "@/lib/dvs/types";

/** Which visit steps already have what they need — drives the check marks on the step bar. */
function stepDone(job: Job, step: JobStep) {
  switch (step) {
    case "intake":
      return job.clientName.trim().length > 1 && job.clientAddress.trim().length > 3;
    case "air":
      return job.airAfter > 0;
    case "work":
      return job.actions.length > 0 || job.hazards.length > 0;
    case "quote":
      return job.catalogOn.length + job.customItems.length > 0;
    case "send":
      return readiness(job).score >= 100;
  }
}

function useTick(active: boolean, ms = 15000) {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setTick((n) => n + 1), ms);
    return () => clearInterval(id);
  }, [active, ms]);
}

function Pulse() {
  const lang = useDvs((state) => state.settings.uiLang);
  const job = useDvs((state) => state.job);
  const toggleClock = useDvs((state) => state.toggleClock);
  const undo = useDvs((state) => state.undo);
  const redo = useDvs((state) => state.redo);
  const canUndo = useDvs((state) => state.past.length > 0);
  const canRedo = useDvs((state) => state.future.length > 0);
  const running = isClockRunning(job.clock);
  useTick(running);
  const metrics = jobMetrics(job);
  const gain = metrics.pct === null ? t(lang, "restored") : `${metrics.pct > 0 ? "+" : ""}${metrics.pct}%`;
  const minutes = clockMinutes(job.clock);
  const [historyOpen, setHistoryOpen] = useState(false);
  return (
    <div className="no-print flex items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-bold">{job.clientName.trim() || t(lang, "valued")}</p>
        <p className="font-mono text-xs text-faint">
          {job.id}
          {job.tags.length ? ` · ${job.tags.map((tag) => `#${tag}`).join(" ")}` : ""}
        </p>
      </div>
      <button
        type="button"
        onClick={() => {
          toggleClock();
          buzz(running ? [10, 40, 10] : 15);
        }}
        className={cn(
          "flex h-10 items-center gap-1.5 rounded-lg border px-2.5 font-mono text-xs font-bold",
          running ? "border-ok bg-ok-soft text-ok" : "border-line bg-surface-2 text-muted",
        )}
        title={tx(lang, "Job clock", "שעון עבודה")}
      >
        {running ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
        {running && <span className="clock-dot" />}
        {formatDuration(minutes)}
      </button>
      <JobHistory open={historyOpen} onClose={() => setHistoryOpen(false)} />
      <div className="hidden items-center sm:flex">
        <button type="button" onClick={() => setHistoryOpen(true)} className="grid size-10 place-items-center rounded-lg text-muted" title={tx(lang, "Job history", "היסטוריית עבודה")}>
          <History className="size-4" />
        </button>
        <button type="button" disabled={!canUndo} onClick={undo} className="grid size-10 place-items-center rounded-lg text-muted disabled:opacity-30" title={tx(lang, "Undo (Ctrl+Z)", "בטל (Ctrl+Z)")}>
          <Undo2 className="size-4" />
        </button>
        <button type="button" disabled={!canRedo} onClick={redo} className="grid size-10 place-items-center rounded-lg text-muted disabled:opacity-30" title={tx(lang, "Redo", "בצע שוב")}>
          <Redo2 className="size-4" />
        </button>
      </div>
      <div className="text-end">
        <p className={cn("font-mono text-sm font-bold", metrics.safety === "restricted" ? "text-danger" : "text-ok")}>{gain}</p>
        <p className="font-mono text-sm font-bold text-accent">{money(totals(job).total)}</p>
      </div>
    </div>
  );
}

function JobHistory({ open, onClose }: { open: boolean; onClose: () => void }) {
  const lang = useDvs((state) => state.settings.uiLang);
  const log = useDvs((state) => state.job.log);
  const locale = lang === "he" ? "he-IL" : "en-US";
  return (
    <Sheet open={open} onClose={onClose} title={tx(lang, "Job history", "היסטוריית עבודה")}>
      {log.length === 0 ? (
        <p className="text-sm text-muted">{tx(lang, "Nothing yet. Clock, payment, signature and photos are recorded here automatically.", "עדיין ריק. שעון, תשלום, חתימה ותמונות נרשמים כאן אוטומטית.")}</p>
      ) : (
        <ol className="relative space-y-3 border-s border-line ps-4">
          {[...log].reverse().map((entry, index) => (
            <li key={index} className="relative">
              <span className="absolute -start-[1.3rem] top-1.5 size-2.5 rounded-full bg-accent" />
              <p className="text-sm font-semibold" dir="ltr">{entry.text}</p>
              <p className="font-mono text-xs text-faint">{new Date(entry.at).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" })}</p>
            </li>
          ))}
        </ol>
      )}
    </Sheet>
  );
}

function StepBar() {
  const lang = useDvs((state) => state.settings.uiLang);
  const screen = useDvs((state) => state.screen);
  const setScreen = useDvs((state) => state.setScreen);
  const job = useDvs((state) => state.job);
  return (
    <nav className="no-print scroll-x -mx-1 flex gap-1 px-1" aria-label={tx(lang, "Visit steps", "שלבי הביקור")}>
      {STEPS.map((step, index) => {
        const Icon = step.icon;
        const active = screen === step.id;
        const done = stepDone(job, step.id);
        return (
          <button
            key={step.id}
            type="button"
            aria-current={active ? "step" : undefined}
            onClick={() => setScreen(step.id)}
            className={cn(
              "flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border px-2 text-xs font-bold whitespace-nowrap transition-colors",
              active ? "border-accent bg-accent text-ink" : "border-line bg-surface text-muted",
            )}
          >
            <span
              className={cn(
                "grid size-5 place-items-center rounded-full text-[10px]",
                active ? "bg-ink/15" : done ? "bg-ok text-white" : "bg-surface-3",
              )}
            >
              {done && !active ? <Check className="size-3" /> : index + 1}
            </span>
            <Icon className="hidden size-4 sm:block" />
            {t(lang, step.key)}
          </button>
        );
      })}
    </nav>
  );
}

function MoreSheet() {
  const overlay = useDvs((state) => state.overlay);
  const setOverlay = useDvs((state) => state.setOverlay);
  const setScreen = useDvs((state) => state.setScreen);
  const settings = useDvs((state) => state.settings);
  const patchSettings = useDvs((state) => state.patchSettings);
  const lang = settings.uiLang;
  const extra = DESTINATIONS.filter((item) => !BOTTOM.includes(item.id));
  const tile = "flex flex-col items-center justify-center gap-1.5 rounded-xl border border-line bg-surface-2 px-2 py-4 text-sm font-bold";
  return (
    <Sheet open={overlay === "more"} onClose={() => setOverlay(null)} title={tx(lang, "Everything", "הכול")}>
      <div className="grid grid-cols-3 gap-2">
        {extra.map((item) => {
          const Icon = item.icon;
          return (
            <button key={item.id} type="button" className={tile} onClick={() => setScreen(item.id)}>
              <Icon className="size-6 text-accent" />
              {lang === "he" ? item.he : item.en}
            </button>
          );
        })}
        <button type="button" className={tile} onClick={() => setOverlay("jobs")}>
          <Archive className="size-6 text-accent" />
          {t(lang, "jobs")}
        </button>
        <button type="button" className={tile} onClick={() => setOverlay("settings")}>
          <SettingsIcon className="size-6 text-accent" />
          {t(lang, "settings")}
        </button>
        <button type="button" className={tile} onClick={() => setOverlay("palette")}>
          <Search className="size-6 text-accent" />
          {tx(lang, "Command", "פקודה")}
        </button>
        <button type="button" className={tile} onClick={() => patchSettings({ theme: settings.theme === "dark" ? "light" : "dark" })}>
          {settings.theme === "dark" ? <Sun className="size-6 text-accent" /> : <Moon className="size-6 text-accent" />}
          {t(lang, settings.theme === "dark" ? "light" : "dark")}
        </button>
        <button type="button" className={tile} onClick={() => patchSettings({ uiLang: lang === "he" ? "en" : "he" })}>
          <Languages className="size-6 text-accent" />
          {lang === "he" ? "English" : "עברית"}
        </button>
        <button type="button" className={tile} onClick={() => setOverlay("shortcuts")}>
          <Keyboard className="size-6 text-accent" />
          {tx(lang, "Shortcuts", "קיצורים")}
        </button>
      </div>
    </Sheet>
  );
}

function ScreenBody({ screen }: { screen: Screen }) {
  switch (screen) {
    case "home":
      return <HomeScreen />;
    case "schedule":
      return <ScheduleScreen />;
    case "clients":
      return <ClientsScreen />;
    case "money":
      return <MoneyScreen />;
    case "insights":
      return <InsightsScreen />;
    case "tools":
      return <ToolsScreen />;
    case "stock":
      return <StockScreen />;
    case "leads":
      return <LeadsScreen />;
    case "plans":
      return <PlansScreen />;
    case "proposals":
      return <ProposalsScreen />;
    case "marketing":
      return <MarketingScreen />;
    case "intake":
      return <IntakePanel />;
    case "air":
      return <AirPanel />;
    case "work":
      return (
        <>
          <SafetyChecklist />
          <InspectionPanel />
          <WorkPanel />
          <EvidencePanel />
        </>
      );
    case "quote":
      return <QuotePanel />;
    case "send":
      return <DispatchPanel />;
  }
}

export default function App() {
  const hydrated = useDvs((state) => state.hydrated);
  const setHydrated = useDvs((state) => state.setHydrated);
  const uiLang = useDvs((state) => state.settings.uiLang);
  const theme = useDvs((state) => state.settings.theme);
  const accent = useDvs((state) => state.settings.accent);
  const fontScale = useDvs((state) => state.settings.fontScale);
  const businessName = useDvs((state) => state.settings.businessName);
  const jobId = useDvs((state) => state.job.id);
  const screen = useDvs((state) => state.screen);
  const setScreen = useDvs((state) => state.setScreen);
  const overlay = useDvs((state) => state.overlay);
  const setOverlay = useDvs((state) => state.setOverlay);
  const setConfirm = useDvs((state) => state.setConfirm);
  const archiveCount = useDvs((state) => state.archive.length);
  const lowStock = useDvs((state) => state.stock.filter((item) => item.qty <= item.min).length);
  const onStep = isStep(screen);

  useShortcuts();

  // The phone's Back button steps back inside the app instead of leaving it.
  useEffect(() => {
    if (hydrated) startBackStack();
  }, [hydrated]);

  // Load persisted state (IndexedDB) once, then reveal the app.
  useEffect(() => {
    let cancelled = false;
    const off = useDvs.persist.onFinishHydration(() => {
      if (!cancelled) setHydrated(true);
    });
    void useDvs.persist.rehydrate();
    return () => {
      cancelled = true;
      off();
    };
  }, [setHydrated]);

  // Warn (once) when the device refuses to store data, so nothing is lost silently.
  useEffect(() => {
    const onError = () => toast.error(t(useDvs.getState().settings.uiLang, "storageWarn"), { duration: 12000 });
    window.addEventListener(STORAGE_ERROR_EVENT, onError);
    void requestPersistence();
    return () => window.removeEventListener(STORAGE_ERROR_EVENT, onError);
  }, []);

  useEffect(() => {
    document.documentElement.lang = uiLang;
    document.documentElement.dir = uiLang === "he" ? "rtl" : "ltr";
  }, [uiLang]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.dataset.accent = accent;
    root.dataset.scale = fontScale;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "dark" ? "#070B14" : "#FFFFFF");
  }, [theme, accent, fontScale]);

  // Deep links from the installed app's shortcuts: ?screen=schedule, ?action=new.
  useEffect(() => {
    if (!hydrated) return;
    const params = new URLSearchParams(location.search);
    const target = params.get("screen");
    if (target && (DESTINATIONS.some((item) => item.id === target) || STEPS.some((step) => step.id === target))) {
      setScreen(target as Screen);
    }
    if (params.get("action") === "new") setConfirm({ kind: "new" });
    if (params.has("screen") || params.has("action")) history.replaceState(null, "", location.pathname);
  }, [hydrated, setScreen, setConfirm]);

  // Scroll to the top whenever the screen changes, like a real page change.
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [screen]);

  if (!hydrated) {
    return (
      <div className="grid min-h-dvh place-items-center bg-bg text-fg">
        <div className="text-center">
          <img src="./brand/mark.webp" alt="" className="boot-pulse mx-auto h-20 w-auto" />
          <p className="mt-3 text-sm font-semibold tracking-widest text-muted uppercase">DVS Field Suite</p>
        </div>
      </div>
    );
  }

  const label = (en: string, he: string) => tx(uiLang, en, he);

  return (
    <div className={cn("min-h-dvh bg-bg text-fg", uiLang === "he" && "font-he")}>
      {/* Desktop rail */}
      <aside className="no-print fixed inset-y-0 start-0 z-30 hidden w-60 flex-col border-e border-line bg-surface lg:flex">
        <button type="button" onClick={() => setScreen("home")} className="block px-4 pt-4 pb-3 text-start" title={businessName || "Dryer Vent Services"}>
          <Logo className="h-[4.5rem] w-auto max-w-full" />
          <p className="mt-1.5 text-[11px] font-semibold tracking-widest text-muted uppercase">{t(uiLang, "kicker")}</p>
        </button>
        <button
          type="button"
          onClick={() => setOverlay("palette")}
          className="mx-3 mb-3 flex h-10 items-center gap-2 rounded-lg border border-line bg-bg px-3 text-sm text-faint"
        >
          <Search className="size-4" />
          <span className="flex-1 text-start">{label("Search or run…", "חיפוש או פקודה…")}</span>
          <kbd className="kbd">⌘K</kbd>
        </button>
        <nav className="flex-1 space-y-0.5 overflow-y-auto px-2">
          {DESTINATIONS.map((item) => {
            const Icon = item.icon;
            const active = item.id === "intake" ? onStep : screen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setScreen(item.id)}
                className={cn(
                  "flex h-10 w-full items-center gap-3 rounded-lg px-3 text-sm font-semibold transition-colors",
                  active ? "bg-accent-soft text-accent" : "text-muted hover:bg-surface-2 hover:text-fg",
                )}
              >
                <Icon className="size-4.5" />
                <span className="flex-1 text-start">{uiLang === "he" ? item.he : item.en}</span>
                {item.id === "stock" && lowStock > 0 ? <span className="rounded bg-danger px-1.5 text-[10px] text-white">{lowStock}</span> : null}
                <kbd className="kbd opacity-60">g {item.hint}</kbd>
              </button>
            );
          })}
        </nav>
        <div className="space-y-0.5 border-t border-line p-2">
          <button type="button" onClick={() => setOverlay("jobs")} className="flex h-10 w-full items-center gap-3 rounded-lg px-3 text-sm font-semibold text-muted hover:bg-surface-2 hover:text-fg">
            <Archive className="size-4.5" />
            <span className="flex-1 text-start">{t(uiLang, "jobs")}</span>
            <span className="font-mono text-xs">{archiveCount}</span>
          </button>
          <button type="button" onClick={() => setOverlay("settings")} className="flex h-10 w-full items-center gap-3 rounded-lg px-3 text-sm font-semibold text-muted hover:bg-surface-2 hover:text-fg">
            <SettingsIcon className="size-4.5" />
            <span className="flex-1 text-start">{t(uiLang, "settings")}</span>
          </button>
          <button type="button" onClick={() => setOverlay("shortcuts")} className="flex h-10 w-full items-center gap-3 rounded-lg px-3 text-sm font-semibold text-muted hover:bg-surface-2 hover:text-fg">
            <Keyboard className="size-4.5" />
            <span className="flex-1 text-start">{label("Shortcuts", "קיצורי מקלדת")}</span>
            <kbd className="kbd">?</kbd>
          </button>
        </div>
      </aside>

      <div className="lg:ps-60">
        <header className="no-print sticky top-0 z-20 border-b border-line bg-surface/95 backdrop-blur">
          <div className="mx-auto flex max-w-5xl items-center gap-2 px-4 py-2.5">
            <LogoMark className="h-10 w-auto shrink-0 lg:hidden" />
            <div className="min-w-0 flex-1">
              {/* Wide phones and tablets have room for the name; narrow phones let the mark speak. */}
              <p className="truncate text-[15px] leading-tight font-extrabold tracking-tight text-navy max-[419px]:hidden lg:hidden">
                {businessName || "Dryer Vent Services"}
              </p>
              <p className="truncate text-[11px] font-bold tracking-widest text-muted uppercase min-[420px]:hidden">{t(uiLang, "kicker")}</p>
              <p className="truncate text-xs text-muted">
                <span className="max-[419px]:hidden lg:hidden">{t(uiLang, "kicker")} · </span>
                <span className="font-mono max-[419px]:text-sm max-[419px]:font-bold max-[419px]:text-fg">{jobId}</span>
              </p>
            </div>
            <button
              type="button"
              className="grid size-11 place-items-center rounded-lg border border-line bg-surface-2 lg:hidden"
              onClick={() => setOverlay("palette")}
              aria-label={label("Search", "חיפוש")}
            >
              <Search className="size-5" />
            </button>
            <button
              type="button"
              className="flex h-11 items-center gap-1.5 rounded-lg border border-line bg-surface-2 px-3 text-sm font-semibold"
              onClick={() => setConfirm({ kind: "new" })}
              title={t(uiLang, "newVisit")}
            >
              <Plus className="size-5" />
              <span className="hidden sm:inline">{t(uiLang, "newVisit")}</span>
            </button>
            <button
              type="button"
              className="flex h-11 items-center gap-2 rounded-lg bg-accent px-3 text-sm font-bold text-ink"
              onClick={saveWithToast}
              title="Ctrl+S"
            >
              <Save className="size-4" />
              {t(uiLang, "save")}
            </button>
          </div>
        </header>

        <main key={onStep ? "visit" : screen} className="screen-in mx-auto max-w-5xl space-y-4 px-4 pt-4 pb-28 lg:pb-12">
          {onStep ? (
            <>
              <Pulse />
              <StepBar />
            </>
          ) : null}
          <ErrorBoundary resetKey={screen} lang={uiLang} onHome={() => setScreen("home")}>
            <ScreenBody screen={screen} />
          </ErrorBoundary>
        </main>
      </div>

      <nav className="bottom-nav nav-safe no-print fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 backdrop-blur lg:hidden">
        <div className="mx-auto grid max-w-3xl grid-cols-5 px-2 pt-2">
          {BOTTOM.map((id) => {
            const item = DESTINATIONS.find((entry) => entry.id === id)!;
            const Icon = item.icon;
            const active = id === "intake" ? onStep : screen === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                onClick={() => setScreen(id)}
                className={cn(
                  "flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-lg text-xs font-semibold",
                  active ? "text-accent" : "text-muted",
                )}
              >
                <Icon className="size-5" />
                {uiLang === "he" ? item.he : item.en}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setOverlay("more")}
            className={cn(
              "relative flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-lg text-xs font-semibold",
              !BOTTOM.includes(screen) && !onStep ? "text-accent" : "text-muted",
            )}
          >
            <Menu className="size-5" />
            {label("More", "עוד")}
            {lowStock > 0 ? <span className="absolute top-1 end-4 size-2 rounded-full bg-danger" /> : null}
          </button>
        </div>
      </nav>

      {overlay === "jobs" ? <JobsOverlay /> : null}
      {overlay === "settings" ? <SettingsOverlay /> : null}
      <MoreSheet />
      <CommandPalette />
      <DocsCenter />
      <SyncSheet />
      <PaymentSheets />
      <ShortcutsSheet />
      <Background />
      <ConfirmDialog />
      <Toaster position="top-center" theme={theme} richColors closeButton mobileOffset={{ top: "calc(env(safe-area-inset-top) + 8px)" }} />
    </div>
  );
}

function ConfirmDialog() {
  const confirm = useDvs((state) => state.confirm);
  const setConfirm = useDvs((state) => state.setConfirm);
  const newJob = useDvs((state) => state.newJob);
  const clearArchive = useDvs((state) => state.clearArchive);
  const deleteJob = useDvs((state) => state.deleteJob);
  const loadJob = useDvs((state) => state.loadJob);
  const jobFromAppointment = useDvs((state) => state.jobFromAppointment);
  const uiLang = useDvs((state) => state.settings.uiLang);

  if (!confirm) return null;

  const text =
    confirm.kind === "new"
      ? t(uiLang, "confirmNew")
      : confirm.kind === "clear"
        ? t(uiLang, "confirmClear")
        : confirm.kind === "delete"
          ? t(uiLang, "confirmDelete")
          : confirm.kind === "fromAppt"
            ? tx(uiLang, "Start the visit for this appointment? It replaces the job on screen.", "להתחיל ביקור מהתור הזה? הוא יחליף את העבודה שעל המסך.")
            : t(uiLang, "confirmLoad");

  function accept() {
    if (!confirm) return;
    if (confirm.kind === "new") newJob();
    else if (confirm.kind === "clear") clearArchive();
    else if (confirm.kind === "delete") deleteJob(confirm.id);
    else if (confirm.kind === "fromAppt") jobFromAppointment(confirm.id);
    else loadJob(confirm.id);
  }

  return (
    <div
      className="no-print fixed inset-0 z-[60] grid place-items-center bg-black/60 px-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) setConfirm(null);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") setConfirm(null);
      }}
    >
      <div className="sheet-in w-full max-w-sm rounded-2xl border border-line bg-surface p-5">
        <p className="text-base font-semibold">{text}</p>
        <div className="mt-5 grid grid-cols-2 gap-2">
          <button
            type="button"
            autoFocus={confirm.kind === "clear" || confirm.kind === "delete"}
            className="h-12 rounded-xl border border-line bg-surface-2 text-sm font-bold"
            onClick={() => setConfirm(null)}
          >
            {t(uiLang, "cancel")}
          </button>
          <button
            type="button"
            autoFocus={!(confirm.kind === "clear" || confirm.kind === "delete")}
            className={cn("h-12 rounded-xl text-sm font-bold", confirm.kind === "clear" || confirm.kind === "delete" ? "bg-danger text-white" : "bg-accent text-ink")}
            onClick={accept}
          >
            {t(uiLang, "confirm")}
          </button>
        </div>
      </div>
    </div>
  );
}
