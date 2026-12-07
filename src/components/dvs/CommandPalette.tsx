import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  ClipboardList,
  Clock,
  CornerDownLeft,
  FileText,
  FolderOpen,
  Gauge,
  Search,
  Settings2,
  Sparkles,
  Tag,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { allCommands, fuzzyScore, registerCommands, type Command } from "@/lib/dvs/commands";
import { ACTIONS, catalogVisible, DRYERS, HAZARDS, TERMINATIONS } from "@/lib/dvs/content";
import { digitsPhone, money, totals } from "@/lib/dvs/calc";
import { latestJobs } from "@/lib/dvs/book";
import { t } from "@/lib/dvs/i18n";
import { buildHcpNote, buildReport } from "@/lib/dvs/report";
import { copyText, whatsappUrl } from "@/lib/dvs/share";
import { exportBackup, useDvs } from "@/lib/dvs/store";
import { tx } from "@/lib/dvs/tx";
import type { Accent, ReportLang, Unit } from "@/lib/dvs/types";
import { DESTINATIONS, STEPS } from "./nav";
import { saveWithToast } from "@/lib/dvs/actions";
import { download, jobsCsv } from "@/lib/dvs/exporters";

/* ------------------------------------------------------------------ */
/* Built-in commands                                                   */
/* ------------------------------------------------------------------ */

const ACCENTS: { id: Accent; en: string; he: string }[] = [
  { id: "brand", en: "Brand (navy & orange)", he: "צבעי המותג" },
  { id: "orange", en: "Safety orange", he: "כתום בטיחות" },
  { id: "blue", en: "Steel blue", he: "כחול פלדה" },
  { id: "green", en: "Field green", he: "ירוק שטח" },
  { id: "violet", en: "Violet", he: "סגול" },
  { id: "red", en: "Fire red", he: "אדום אש" },
  { id: "teal", en: "Teal", he: "טורקיז" },
];

registerCommands((lang) => {
  const s = useDvs.getState();
  const L = (en: string, he: string) => tx(lang, en, he);
  const go = L("Go to", "מעבר");
  const visit = L("Visit", "ביקור");
  const app = L("App", "אפליקציה");
  const report = L("Report", "דוח");
  const job = s.job;
  const out: Command[] = [];

  for (const d of DESTINATIONS) {
    out.push({
      id: `go-${d.id}`,
      group: go,
      title: lang === "he" ? d.he : d.en,
      keywords: `${d.en} ${d.he} open screen`,
      hint: `g ${d.hint}`,
      run: () => s.setScreen(d.id),
    });
  }
  STEPS.forEach((step, index) => {
    out.push({
      id: `step-${step.id}`,
      group: go,
      title: `${visit} › ${t(lang, step.key)}`,
      keywords: `step ${index + 1} ${step.key}`,
      hint: String(index + 1),
      run: () => s.setScreen(step.id),
    });
  });
  out.push(
    { id: "go-jobs", group: go, title: t(lang, "jobs"), keywords: "saved archive history", run: () => s.setOverlay("jobs") },
    { id: "go-settings", group: go, title: t(lang, "settings"), keywords: "settings preferences setup", hint: ",", run: () => s.setOverlay("settings") },
    { id: "go-shortcuts", group: go, title: L("Keyboard shortcuts", "קיצורי מקלדת"), keywords: "keys help", hint: "?", run: () => s.setOverlay("shortcuts") },
  );

  out.push(
    { id: "job-new", group: visit, title: t(lang, "newVisit"), keywords: "new job create start", hint: "n", run: () => s.setConfirm({ kind: "new" }) },
    { id: "job-save", group: visit, title: t(lang, "saveJob"), keywords: "save store", hint: "Ctrl S", run: saveWithToast },
    { id: "job-dup", group: visit, title: L("Duplicate this visit (same client)", "שכפל ביקור (אותו לקוח)"), keywords: "copy clone repeat", run: () => s.duplicateJob() },
    { id: "job-undo", group: visit, title: L("Undo last change", "בטל שינוי אחרון"), hint: "Ctrl Z", run: s.undo },
    { id: "job-redo", group: visit, title: L("Redo", "בצע שוב"), hint: "Ctrl ⇧ Z", run: s.redo },
    { id: "job-clock", group: visit, title: L("Start / stop the job clock", "הפעל / עצור שעון עבודה"), keywords: "timer time track", hint: "c", run: s.toggleClock },
    { id: "job-clock-reset", group: visit, title: L("Reset the job clock", "אפס שעון עבודה"), run: s.resetClock },
    { id: "job-sample", group: visit, title: t(lang, "sample"), keywords: "demo example", run: () => s.loadSample("") },
    { id: "job-paid", group: visit, title: L("Mark paid in full", "סמן כשולם"), keywords: "payment collected", run: () => s.setPayStatus("paid") },
    { id: "job-due", group: visit, title: L("Mark payment due", "סמן לתשלום"), run: () => s.setPayStatus("due") },
    { id: "job-estimate", group: visit, title: L("Switch to estimate", "עבור להצעת מחיר"), keywords: "quote", run: () => s.setDocKind("estimate") },
    { id: "job-cert", group: visit, title: L("Switch to certificate", "עבור לתעודה"), run: () => s.setDocKind("certificate") },
    { id: "job-pricing", group: visit, title: L("Show / hide pricing on the report", "הצג / הסתר מחירים בדוח"), run: () => s.patch({ showPricing: !s.job.showPricing }) },
    { id: "job-disc10", group: visit, title: L("Apply 10% discount", "הנחה של 10%"), run: () => s.patch({ discountMode: "pct", discount: 10 }) },
    { id: "job-disc0", group: visit, title: L("Remove discount", "בטל הנחה"), run: () => s.patch({ discount: 0 }) },
    { id: "job-sig-clear", group: visit, title: L("Clear the signature", "נקה חתימה"), run: () => s.setSignature(null) },
    {
      id: "job-gps",
      group: visit,
      title: L("Pin this job to my GPS location", "שמור מיקום GPS לעבודה"),
      keywords: "location map coordinates",
      run: () => {
        if (!navigator.geolocation) return void toast.error(L("No GPS on this device", "אין GPS במכשיר"));
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            useDvs.getState().patch({ gps: { lat: pos.coords.latitude, lng: pos.coords.longitude } });
            toast.success(L("Location pinned", "המיקום נשמר"));
          },
          () => toast.error(L("Location unavailable", "המיקום לא זמין")),
          { enableHighAccuracy: true, timeout: 12000 },
        );
      },
    },
  );
  if (job.clientPhone.trim()) {
    out.push({ id: "job-call", group: visit, title: `${t(lang, "call")} ${job.clientName || job.clientPhone}`, keywords: "phone dial", run: () => window.open(`tel:${digitsPhone(job.clientPhone)}`, "_self") });
  }
  if (job.clientAddress.trim()) {
    out.push({
      id: "job-nav",
      group: visit,
      title: L("Navigate to the client", "ניווט ללקוח"),
      keywords: "maps directions waze drive",
      run: () => window.open(`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(job.clientAddress)}`, "_blank", "noopener"),
    });
    out.push({
      id: "job-waze",
      group: visit,
      title: L("Open in Waze", "פתח בוויז"),
      keywords: "waze navigate",
      run: () => window.open(`https://waze.com/ul?q=${encodeURIComponent(job.clientAddress)}&navigate=yes`, "_blank", "noopener"),
    });
  }

  const units: Unit[] = ["CFM", "MPH", "km/h", "FPM"];
  for (const unit of units) {
    out.push({ id: `unit-${unit}`, group: visit, title: `${L("Meter unit", "יחידת מדידה")}: ${unit}`, keywords: "anemometer reading", run: () => s.setUnit(unit) });
  }
  for (const term of TERMINATIONS) {
    out.push({ id: `term-${term.id}`, group: visit, title: `${t(lang, "termination")}: ${term.name[lang]}`, run: () => s.setTermination(term.id) });
  }
  for (const dryer of DRYERS) {
    out.push({ id: `dryer-${dryer.id}`, group: visit, title: `${t(lang, "dryer")}: ${dryer.name[lang]}`, run: () => s.patch({ dryer: dryer.id }) });
  }
  for (const hazard of HAZARDS) {
    const on = job.hazards.includes(hazard.id);
    out.push({ id: `hz-${hazard.id}`, group: t(lang, "hazards"), title: `${on ? "✓ " : ""}${hazard.name[lang]}`, keywords: "hazard finding", run: () => s.toggleHazard(hazard.id) });
  }
  for (const action of ACTIONS) {
    const on = job.actions.includes(action.id);
    out.push({ id: `ac-${action.id}`, group: t(lang, "actions"), title: `${on ? "✓ " : ""}${action.name[lang]}`, keywords: "work performed action", run: () => s.toggleAction(action.id) });
  }
  for (const item of catalogVisible()) {
    const on = job.catalogOn.includes(item.id);
    out.push({
      id: `cat-${item.id}`,
      group: t(lang, "pricing"),
      title: `${on ? "✓ " : "+ "}${item.name[lang]} · ${money(item.price)}`,
      keywords: "price charge line catalog add",
      run: () => s.toggleCatalog(item.id),
    });
  }

  const langs: { id: ReportLang; label: string }[] = [
    { id: "en", label: "English" },
    { id: "es", label: "Español" },
    { id: "he", label: "עברית" },
  ];
  out.push(
    { id: "rep-print", group: report, title: t(lang, "print"), keywords: "pdf print certificate", hint: "Ctrl P", run: () => { s.setScreen("send"); setTimeout(() => window.print(), 250); } },
    {
      id: "rep-copy",
      group: report,
      title: L("Copy the customer message", "העתק הודעה ללקוח"),
      run: () => void copyText(buildReport(s.job, s.reportLang, s.settings)).then((ok) => toast[ok ? "success" : "error"](t(lang, ok ? "copied" : "copyFail"))),
    },
    {
      id: "rep-wa",
      group: report,
      title: L("Send the report on WhatsApp", "שלח דוח בוואטסאפ"),
      run: () => window.open(whatsappUrl(s.job.clientPhone, buildReport(s.job, s.reportLang, s.settings)), "_blank", "noopener"),
    },
    {
      id: "rep-hcp",
      group: report,
      title: t(lang, "hcpCopy"),
      keywords: "housecall pro note",
      run: () => void copyText(buildHcpNote(s.job, s.settings)).then((ok) => toast[ok ? "success" : "error"](t(lang, ok ? "copied" : "copyFail"))),
    },
    ...langs.map((item) => ({
      id: `rep-lang-${item.id}`,
      group: report,
      title: `${t(lang, "reportLang")}: ${item.label}`,
      run: () => s.setReportLang(item.id),
    })),
  );

  out.push(
    { id: "app-theme", group: app, title: L("Toggle dark / light", "החלף כהה / בהיר"), keywords: "theme night mode", hint: "Shift D", run: () => s.patchSettings({ theme: s.settings.theme === "dark" ? "light" : "dark" }) },
    { id: "app-lang", group: app, title: lang === "he" ? "Switch to English" : "החלף לעברית", keywords: "language hebrew english", run: () => s.patchSettings({ uiLang: lang === "he" ? "en" : "he" }) },
    { id: "app-haptics", group: app, title: L("Toggle vibration feedback", "רטט משוב"), run: () => s.patchSettings({ haptics: !s.settings.haptics }) },
    ...ACCENTS.map((accent) => ({
      id: `app-accent-${accent.id}`,
      group: app,
      title: `${L("Accent color", "צבע מבטא")}: ${lang === "he" ? accent.he : accent.en}`,
      keywords: "color theme brand",
      run: () => s.patchSettings({ accent: accent.id }),
    })),
    ...(["sm", "md", "lg"] as const).map((scale) => ({
      id: `app-scale-${scale}`,
      group: app,
      title: `${L("Text size", "גודל טקסט")}: ${scale === "sm" ? L("Compact", "קטן") : scale === "md" ? L("Normal", "רגיל") : L("Large (gloves on)", "גדול (עם כפפות)")}`,
      run: () => s.patchSettings({ fontScale: scale }),
    })),
    {
      id: "app-backup",
      group: app,
      title: t(lang, "backupExport"),
      keywords: "export json download",
      run: () => download(`dvs-backup-${new Date().toISOString().slice(0, 10)}.json`, exportBackup(), "application/json"),
    },
    {
      id: "app-csv",
      group: app,
      title: L("Export all jobs to CSV (Excel)", "ייצוא עבודות ל-CSV (אקסל)"),
      keywords: "spreadsheet excel export",
      run: () => download(`dvs-jobs-${new Date().toISOString().slice(0, 10)}.csv`, jobsCsv(latestJobs(s.archive)), "text/csv"),
    },
    { id: "app-reload", group: app, title: L("Reload the app", "טען מחדש"), run: () => location.reload() },
  );

  const openJob = L("Open job", "פתח עבודה");
  for (const saved of latestJobs(s.archive).slice(0, 400)) {
    out.push({
      id: `open-${saved.id}`,
      group: openJob,
      title: `${saved.clientName || t(lang, "valued")} · ${saved.id}`,
      keywords: `${saved.clientAddress} ${saved.clientPhone} ${saved.tags.join(" ")} ${money(totals(saved).total)}`,
      hint: saved.serviceDate,
      run: () => s.setConfirm({ kind: "load", id: saved.id }),
    });
  }
  return out;
});

/* ------------------------------------------------------------------ */
/* Palette UI                                                          */
/* ------------------------------------------------------------------ */

const RECENT_KEY = "dvs-palette-recent";

/** An icon for each family of commands, picked from the command id. */
const ICONS: [RegExp, LucideIcon][] = [
  [/^(go|step)-/, ArrowRight],
  [/^job-/, ClipboardList],
  [/^(unit|term|dryer)-/, Gauge],
  [/^hz-/, AlertTriangle],
  [/^ac-/, Wrench],
  [/^cat-/, Tag],
  [/^rep-/, FileText],
  [/^app-/, Settings2],
  [/^open-/, FolderOpen],
  [/^(home|sched|appt|book)/, CalendarDays],
];

function iconFor(id: string): LucideIcon {
  return ICONS.find(([pattern]) => pattern.test(id))?.[1] ?? Sparkles;
}

/** Which characters of the title the query matched (same rules as fuzzyScore). */
function matchedChars(query: string, text: string) {
  const q = query.trim().toLowerCase();
  const hits = new Set<number>();
  if (!q) return hits;
  const s = text.toLowerCase();
  if (s.length !== text.length) return hits;
  const direct = s.indexOf(q);
  if (direct >= 0) {
    for (let i = 0; i < q.length; i++) hits.add(direct + i);
    return hits;
  }
  let pos = 0;
  for (const ch of q) {
    if (ch === " ") continue;
    const at = s.indexOf(ch, pos);
    if (at < 0) return new Set<number>();
    hits.add(at);
    pos = at + 1;
  }
  return hits;
}

function Highlighted({ text, query }: { text: string; query: string }) {
  const hits = matchedChars(query, text);
  if (hits.size === 0) return <>{text}</>;
  const parts: ReactNode[] = [];
  let run = "";
  let runHit = false;
  const flush = (key: number) => {
    if (!run) return;
    parts.push(
      runHit ? (
        <mark key={key} className="rounded-[3px] bg-transparent font-bold text-accent underline decoration-accent/40 underline-offset-2">
          {run}
        </mark>
      ) : (
        run
      ),
    );
    run = "";
  };
  for (let i = 0; i < text.length; i++) {
    const hit = hits.has(i);
    if (hit !== runHit) {
      flush(i);
      runHit = hit;
    }
    run += text[i];
  }
  flush(text.length);
  return <>{parts}</>;
}

function readRecent(): string[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) || "[]") as string[];
  } catch {
    return [];
  }
}

export function CommandPalette() {
  const open = useDvs((state) => state.overlay === "palette");
  const setOverlay = useDvs((state) => state.setOverlay);
  const lang = useDvs((state) => state.settings.uiLang);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  const commands = useMemo(() => (open ? allCommands(lang) : []), [open, lang]);

  const recentCount = useMemo(() => {
    if (!open || query.trim()) return 0;
    const ids = new Set(commands.map((command) => command.id));
    return readRecent().filter((id) => ids.has(id)).length;
  }, [open, query, commands]);

  const results = useMemo(() => {
    if (!query.trim()) {
      const recent = readRecent();
      const byId = new Map(commands.map((command) => [command.id, command]));
      const top = recent.map((id) => byId.get(id)).filter((c): c is Command => Boolean(c));
      const rest = commands.filter((command) => !recent.includes(command.id) && !command.id.startsWith("open-")).slice(0, 40);
      return [...top.map((c) => ({ ...c, group: tx(lang, "Recent", "אחרונים") })), ...rest];
    }
    return commands
      .map((command) => ({
        command,
        score: Math.max(
          fuzzyScore(query, command.title),
          fuzzyScore(query, `${command.group} ${command.title} ${command.keywords ?? ""}`) - 40,
        ),
      }))
      .filter((row) => row.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 60)
      .map((row) => row.command);
  }, [commands, query, lang]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActive(0);
    }
  }, [open]);

  useEffect(() => setActive(0), [query]);

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  if (!open) return null;

  function run(command: Command) {
    const recent = [command.id, ...readRecent().filter((id) => id !== command.id)].slice(0, 6);
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(recent));
    } catch {
      /* ignore */
    }
    if (useDvs.getState().overlay === "palette") setOverlay(null);
    command.run();
  }

  let lastGroup = "";

  return (
    <div
      className="sheet-backdrop no-print fixed inset-0 z-[55] flex items-start justify-center px-3 pt-[max(1rem,env(safe-area-inset-top))] sm:pt-[10vh]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) setOverlay(null);
      }}
    >
      <div role="dialog" aria-modal="true" aria-label={tx(lang, "Command palette", "לוח פקודות")} className="sheet-in w-full max-w-xl overflow-hidden rounded-2xl border border-line bg-surface shadow-pop">
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search className="size-5 shrink-0 text-accent" />
          <input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={tx(lang, "Type a command, a client, a hazard…", "הקלידו פקודה, לקוח, מפגע…")}
            className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-faint focus-visible:shadow-none"
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") {
                event.preventDefault();
                setActive((n) => Math.min(results.length - 1, n + 1));
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setActive((n) => Math.max(0, n - 1));
              } else if (event.key === "Enter") {
                event.preventDefault();
                const command = results[active];
                if (command) run(command);
              } else if (event.key === "Escape") {
                setOverlay(null);
              }
            }}
          />
          <kbd className="kbd">Esc</kbd>
        </div>
        <div ref={listRef} className="max-h-[min(60dvh,32rem)] overflow-y-auto overscroll-contain px-2 pb-2">
          {results.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <Search className="mx-auto size-8 text-faint/60" />
              <p className="mt-2 text-sm font-semibold text-muted">{tx(lang, "Nothing matches.", "אין תוצאות.")}</p>
              <p className="text-xs text-faint">{tx(lang, "Try a client name, a job number or a word like \"print\".", "נסו שם לקוח, מספר עבודה או מילה כמו \"הדפס\".")}</p>
            </div>
          ) : null}
          {results.map((command, index) => {
            const header = command.group !== lastGroup ? command.group : null;
            lastGroup = command.group;
            const recent = !query.trim() && index < recentCount;
            const Icon = recent ? Clock : iconFor(command.id);
            const on = index === active;
            return (
              <div key={`${command.id}-${index}`}>
                {header ? (
                  <p className="sticky top-0 z-10 -mx-2 bg-surface/95 px-4 pt-3 pb-1.5 text-[11px] font-bold tracking-[0.14em] text-faint uppercase backdrop-blur">
                    {header}
                  </p>
                ) : null}
                <button
                  type="button"
                  data-index={index}
                  onMouseMove={() => setActive(index)}
                  onClick={() => run(command)}
                  className={cn(
                    "relative flex min-h-11 w-full items-center gap-3 rounded-xl px-2.5 text-start text-sm transition-colors duration-100",
                    on ? "bg-accent-soft text-fg" : "text-fg",
                  )}
                >
                  <span
                    className={cn(
                      "grid size-7 shrink-0 place-items-center rounded-lg transition-colors duration-100",
                      on ? "bg-accent text-ink" : "bg-surface-2 text-muted",
                    )}
                  >
                    <Icon className="size-3.5" />
                  </span>
                  <span className="min-w-0 flex-1 truncate">
                    <Highlighted text={command.title} query={query} />
                  </span>
                  {command.hint ? <kbd className="kbd shrink-0">{command.hint}</kbd> : null}
                  {on ? <CornerDownLeft className="size-4 shrink-0 text-accent rtl:-scale-x-100" /> : null}
                </button>
              </div>
            );
          })}
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-line bg-surface-2/60 px-4 py-2 text-xs text-faint">
          <span className="tabular">
            {query.trim() ? `${results.length} / ${commands.length}` : commands.length} {tx(lang, "commands", "פקודות")}
          </span>
          <span className="hidden items-center gap-1.5 sm:flex">
            <kbd className="kbd">↑</kbd>
            <kbd className="kbd">↓</kbd>
            <span>{tx(lang, "move", "ניווט")}</span>
            <kbd className="kbd ms-1.5">Enter</kbd>
            <span>{tx(lang, "run", "הפעלה")}</span>
          </span>
        </div>
      </div>
    </div>
  );
}
