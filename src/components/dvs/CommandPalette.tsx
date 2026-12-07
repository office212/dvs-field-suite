import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  CalendarDays,
  MapPin,
  MessageCircle,
  Phone,
  Users,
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
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import {
  allCommands,
  asAddress,
  asPhone,
  evaluateMath,
  foldText,
  frecencyBoosts,
  fuzzyScore,
  recordCommandUse,
  registerCommands,
  swapLayout,
  type Command,
} from "@/lib/dvs/commands";
import { ACTIONS, catalogVisible, DRYERS, HAZARDS, TERMINATIONS } from "@/lib/dvs/content";
import { digitsPhone, money, todayISO, totals } from "@/lib/dvs/calc";
import { useLeadsUi } from "./leads/state";
import { useScheduleUi } from "./schedule/state";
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

  // Jump straight to a lead or an upcoming appointment by the person's name.
  const leadGroup = L("Open lead", "פתח ליד");
  for (const lead of s.leads.filter((item) => item.status !== "lost").slice(0, 200)) {
    out.push({
      id: `lead-${lead.id}`,
      group: leadGroup,
      title: `${L("Lead", "ליד")}: ${lead.name || lead.phone || "—"}`,
      keywords: `${lead.phone} ${lead.address} ${lead.need} ${lead.status}`,
      hint: lead.followUpOn ?? undefined,
      run: () => {
        s.setScreen("leads");
        useLeadsUi.getState().edit(lead, false);
      },
    });
  }
  const apptGroup = L("Open appointment", "פתח תור");
  const today = todayISO();
  for (const appt of s.appointments
    .filter((item) => item.date >= today && item.status !== "cancelled")
    .sort((a, b) => (a.date + a.time < b.date + b.time ? -1 : 1))
    .slice(0, 120)) {
    out.push({
      id: `appt-${appt.id}`,
      group: apptGroup,
      title: `${appt.clientName || L("Appointment", "תור")} · ${appt.date === today ? L("today", "היום") : appt.date} ${appt.time}`,
      keywords: `${appt.clientPhone} ${appt.clientAddress} appointment schedule תור`,
      run: () => {
        s.setScreen("schedule");
        const ui = useScheduleUi.getState();
        ui.showDay(appt.date);
        ui.openAppt(appt.id);
      },
    });
  }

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
const RECENT_MAX = 8;

/** An icon for each family of commands, picked from the command id. */
const ICONS: [RegExp, LucideIcon][] = [
  [/^(go|step)-/, ArrowRight],
  [/^job-/, ClipboardList],
  [/^(unit|term|dryer)-/, Gauge],
  [/^hz-/, AlertTriangle],
  [/^ac-/, Wrench],
  [/^cat-/, Tag],
  [/^rep-/, FileText],
  [/^(app|settings)-/, Settings2],
  [/^open-/, FolderOpen],
  [/^clients?-/, Users],
  [/^(home|sched|appt|book)/, CalendarDays],
  [/^calc-/, Calculator],
  [/^dial-/, Phone],
  [/^wa-/, MessageCircle],
  [/^map-/, MapPin],
];

function iconFor(id: string): LucideIcon {
  return ICONS.find(([pattern]) => pattern.test(id))?.[1] ?? Sparkles;
}

/* Categories along the top of the palette (Tab cycles them). A command
   belongs by the prefix of its id; "all" shows everything. */
type Category = "all" | "go" | "visit" | "people" | "schedule" | "app";
const CATEGORY_IDS: Record<Exclude<Category, "all">, RegExp> = {
  go: /^(go|step)-/,
  visit: /^(job|hz|ac|cat|unit|term|dryer|rep|insp|diag|pay|docs?)-/,
  people: /^(client|clients|open|lead|leads|prop|plan|plans)-/,
  schedule: /^(sched|appt|book|route|home|recap)-?/,
  app: /^(app|settings|sync|demo|shell)-/,
};

function categoryLabel(lang: "en" | "he", id: Category) {
  const L = (en: string, he: string) => tx(lang, en, he);
  return {
    all: L("All", "הכול"),
    go: L("Go to", "מעבר"),
    visit: L("Visit", "ביקור"),
    people: L("Clients & jobs", "לקוחות ועבודות"),
    schedule: L("Schedule", "יומן"),
    app: L("App", "אפליקציה"),
  }[id];
}

/** Scope prefixes: "@ maria" clients, "# 1042" saved jobs, "> print" actions only. */
function parseScope(raw: string): { scope: "clients" | "jobs" | "actions" | null; text: string } {
  const first = raw.trimStart()[0];
  if (first === "@") return { scope: "clients", text: raw.trimStart().slice(1) };
  if (first === "#") return { scope: "jobs", text: raw.trimStart().slice(1) };
  if (first === ">") return { scope: "actions", text: raw.trimStart().slice(1) };
  return { scope: null, text: raw };
}

function inScope(command: Command, scope: ReturnType<typeof parseScope>["scope"]) {
  if (!scope) return true;
  if (scope === "clients") return /^(client-|lead-|appt-)/.test(command.id);
  if (scope === "jobs") return command.id.startsWith("open-");
  return !/^(client-|open-|lead-|appt-)/.test(command.id);
}

/** Which characters of the title the query matched (same rules as fuzzyScore). */
function matchedChars(query: string, text: string) {
  const q = foldText(query.trim());
  const hits = new Set<number>();
  if (!q) return hits;
  const s = foldText(text);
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
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
    return Array.isArray(list) ? (list as string[]) : [];
  } catch {
    return [];
  }
}

function formatResult(value: number, lang: "en" | "he") {
  const rounded = Math.round(value * 1e6) / 1e6;
  return rounded.toLocaleString(lang === "he" ? "he-IL" : "en-US", { maximumFractionDigits: 6 });
}

/** Rows the palette makes up on the spot from what was typed: a sum, a phone number, an address. */
function instantCommands(query: string, lang: "en" | "he"): Command[] {
  const L = (en: string, he: string) => tx(lang, en, he);
  const text = query.trim();
  if (!text) return [];
  const out: Command[] = [];
  const looksLikeMath = text.startsWith("=") || (/[+*/x×÷^%-]/.test(text.replace(/^-/, "")) && /\d/.test(text) && !asPhone(text));
  const value = looksLikeMath ? evaluateMath(text) : null;
  if (value !== null) {
    const shown = formatResult(value, lang);
    const plain = String(Math.round(value * 1e6) / 1e6);
    out.push({
      id: "calc-result",
      group: L("Calculator", "מחשבון"),
      title: `= ${shown}`,
      hint: L("Copy", "העתק"),
      run: () => void copyText(plain).then((ok) => toast[ok ? "success" : "error"](ok ? `${L("Copied", "הועתק")} ${shown}` : t(lang, "copyFail"))),
    });
    if (Math.abs(value) >= 0.01 && Math.abs(value) < 1e9) {
      out.push({
        id: "calc-money",
        group: L("Calculator", "מחשבון"),
        title: `${L("As money", "כסכום")}: ${money(value)}`,
        hint: L("Copy", "העתק"),
        run: () => void copyText(money(value)).then((ok) => toast[ok ? "success" : "error"](ok ? `${L("Copied", "הועתק")} ${money(value)}` : t(lang, "copyFail"))),
      });
    }
  }
  const phone = asPhone(text);
  if (phone) {
    out.push(
      { id: "dial-typed", group: L("Phone", "טלפון"), title: `${L("Call", "התקשר")} ${text}`, run: () => window.open(`tel:${phone}`, "_self") },
      { id: "wa-typed", group: L("Phone", "טלפון"), title: `${L("WhatsApp", "וואטסאפ")} ${text}`, run: () => window.open(whatsappUrl(phone, ""), "_blank", "noopener") },
    );
  }
  if (!phone && asAddress(text)) {
    out.push({
      id: "map-typed",
      group: L("Address", "כתובת"),
      title: `${L("Navigate to", "ניווט אל")} ${text}`,
      run: () => window.open(`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(text)}`, "_blank", "noopener"),
    });
  }
  return out;
}

type Row = Command & { recent?: boolean; swapped?: boolean };

export function CommandPalette() {
  const open = useDvs((state) => state.overlay === "palette");
  const setOverlay = useDvs((state) => state.setOverlay);
  const lang = useDvs((state) => state.settings.uiLang);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [category, setCategory] = useState<Category>("all");
  const [recentNonce, setRecentNonce] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  const commands = useMemo(() => (open ? allCommands(lang) : []), [open, lang]);
  const boosts = useMemo(() => (open ? frecencyBoosts() : new Map<string, number>()), [open]);
  const categories = useMemo(() => {
    const present = (Object.keys(CATEGORY_IDS) as Exclude<Category, "all">[]).filter((id) => commands.some((command) => CATEGORY_IDS[id].test(command.id)));
    return ["all", ...present] as Category[];
  }, [commands]);

  const { scope, text } = parseScope(query);
  const swapped = useMemo(() => (text.trim() ? swapLayout(text.trim()) : null), [text]);

  const results: Row[] = useMemo(() => {
    const pool = commands.filter((command) => inScope(command, scope) && (category === "all" || CATEGORY_IDS[category].test(command.id)));
    if (!text.trim()) {
      if (scope) return pool.slice(0, 80);
      const recent = category === "all" ? readRecent() : [];
      const byId = new Map(pool.map((command) => [command.id, command]));
      const top = recent.map((id) => byId.get(id)).filter((c): c is Command => Boolean(c));
      const rest = pool.filter((command) => !recent.includes(command.id) && !/^(open|lead|appt)-/.test(command.id)).slice(0, category === "all" ? 40 : 80);
      return [...top.map((c) => ({ ...c, group: tx(lang, "Recent", "אחרונים"), recent: true })), ...rest];
    }
    const q = foldText(text);
    const alt = swapped ? foldText(swapped) : null;
    const scored = pool
      .map((command) => {
        const title = foldText(command.title);
        const all = foldText(`${command.group} ${command.title} ${command.keywords ?? ""}`);
        const main = Math.max(fuzzyScore(q, title), fuzzyScore(q, all) - 40);
        const other = alt ? Math.max(fuzzyScore(alt, title), fuzzyScore(alt, all) - 40) - 30 : -1;
        const best = Math.max(main, other);
        return { command, score: best > 0 ? best + (boosts.get(command.id) ?? 0) : best, swapped: other > main };
      })
      .filter((row) => row.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, scope ? 80 : 60)
      .map((row) => ({ ...row.command, swapped: row.swapped }));
    return [...(scope ? [] : instantCommands(text, lang)), ...scored];
    // recentNonce re-reads the recent list after "Clear".
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [commands, text, scope, category, lang, swapped, boosts, recentNonce]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActive(0);
      setCategory("all");
    }
  }, [open]);

  useEffect(() => setActive(0), [query, category]);

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  if (!open) return null;

  function run(command: Command) {
    if (!/^(calc|dial|wa|map)-/.test(command.id)) {
      const recent = [command.id, ...readRecent().filter((id) => id !== command.id)].slice(0, RECENT_MAX);
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(recent));
      } catch {
        /* ignore */
      }
      recordCommandUse(command.id);
    }
    if (useDvs.getState().overlay === "palette") setOverlay(null);
    command.run();
  }

  function clearRecent() {
    try {
      localStorage.removeItem(RECENT_KEY);
    } catch {
      /* ignore */
    }
    setRecentNonce((n) => n + 1);
    inputRef.current?.focus();
  }

  const searching = Boolean(text.trim());
  const searchingSwapped = searching && swapped && results.some((row) => row.swapped);
  const optionId = (index: number) => `${listId}-opt-${index}`;
  let lastGroup = "";

  const tips: { label: string; fill: string }[] = [
    { label: tx(lang, "@ clients", "@ לקוחות"), fill: "@" },
    { label: tx(lang, "# jobs", "# עבודות"), fill: "#" },
    { label: tx(lang, "> actions", "> פעולות"), fill: ">" },
    { label: "=240*1.08875", fill: "=240*1.08875" },
  ];

  return (
    <div
      className="sheet-backdrop no-print fixed inset-0 z-[55] flex items-start justify-center px-3 pt-[max(1rem,env(safe-area-inset-top))] sm:pt-[10vh]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) setOverlay(null);
      }}
    >
      <div role="dialog" aria-modal="true" aria-label={tx(lang, "Command palette", "לוח פקודות")} className="sheet-in w-full max-w-xl overflow-hidden rounded-2xl border border-line bg-surface shadow-pop">
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search aria-hidden="true" className="size-5 shrink-0 text-accent" />
          <input
            ref={inputRef}
            autoFocus
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={results[active] ? optionId(active) : undefined}
            aria-label={tx(lang, "Search commands", "חיפוש פקודות")}
            enterKeyHint="go"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={tx(lang, "Type a command, a client, a sum…", "הקלידו פקודה, לקוח, חישוב…")}
            className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-faint focus-visible:shadow-none"
            onKeyDown={(event) => {
              const last = results.length - 1;
              if (event.altKey && /^Digit[1-9]$/.test(event.code)) {
                // Alt+1…9 runs that row straight away.
                event.preventDefault();
                const command = results[Number(event.code.slice(5)) - 1];
                if (command) run(command);
              } else if (event.key === "ArrowDown") {
                event.preventDefault();
                setActive((n) => (n >= last ? 0 : n + 1));
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setActive((n) => (n <= 0 ? last : n - 1));
              } else if (event.key === "PageDown") {
                event.preventDefault();
                setActive((n) => Math.min(last, n + 8));
              } else if (event.key === "PageUp") {
                event.preventDefault();
                setActive((n) => Math.max(0, n - 8));
              } else if ((event.key === "Home" || event.key === "End") && event.ctrlKey) {
                event.preventDefault();
                setActive(event.key === "Home" ? 0 : last);
              } else if (event.key === "Tab" && categories.length > 1) {
                event.preventDefault();
                const at = categories.indexOf(category);
                setCategory(categories[(at + (event.shiftKey ? -1 : 1) + categories.length) % categories.length]);
              } else if (event.key === "Enter") {
                event.preventDefault();
                const command = results[active];
                if (command) run(command);
              } else if (event.key === "Escape") {
                // First Escape clears the search, the second closes.
                event.preventDefault();
                if (query) setQuery("");
                else if (category !== "all") setCategory("all");
                else setOverlay(null);
              }
            }}
          />
          {query ? (
            <button type="button" onClick={() => { setQuery(""); inputRef.current?.focus(); }} className="press shrink-0 rounded-md px-1.5 text-xs font-semibold text-muted hover:text-fg">
              {tx(lang, "Clear", "נקה")}
            </button>
          ) : (
            <kbd className="kbd hidden sm:inline-flex">Esc</kbd>
          )}
        </div>
        {categories.length > 2 ? (
          <div role="tablist" aria-label={tx(lang, "Categories", "קטגוריות")} className="scroll-x flex gap-1 border-b border-line px-3 py-2">
            {categories.map((id) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={category === id}
                tabIndex={-1}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => setCategory(id)}
                className={cn(
                  "press h-8 shrink-0 rounded-full border px-3 text-xs font-bold whitespace-nowrap",
                  category === id ? "border-accent bg-accent text-ink" : "border-line bg-surface-2 text-muted hover:text-fg",
                )}
              >
                {categoryLabel(lang, id)}
              </button>
            ))}
          </div>
        ) : null}
        {searchingSwapped ? (
          <p className="border-b border-line bg-surface-2/60 px-4 py-1.5 text-xs text-muted">
            {tx(lang, "Keyboard in the other language? Also showing results for", "המקלדת בשפה השנייה? מוצגות גם תוצאות עבור")} <b dir="auto">{swapped}</b>
          </p>
        ) : null}
        <div ref={listRef} id={listId} role="listbox" aria-label={tx(lang, "Results", "תוצאות")} className="max-h-[min(60dvh,32rem)] overflow-y-auto overscroll-contain px-2 pb-2">
          {results.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <Search aria-hidden="true" className="mx-auto size-8 text-faint/60" />
              <p className="mt-2 text-sm font-semibold text-muted">{tx(lang, "Nothing matches.", "אין תוצאות.")}</p>
              <p className="text-xs text-faint">{tx(lang, "Try a client name, a job number or a word like \"print\".", "נסו שם לקוח, מספר עבודה או מילה כמו \"הדפס\".")}</p>
              {category !== "all" ? (
                <button type="button" className="press mt-3 h-9 rounded-full border border-line bg-surface-2 px-3 text-xs font-bold" onClick={() => setCategory("all")}>
                  {tx(lang, "Search all categories", "חיפוש בכל הקטגוריות")}
                </button>
              ) : null}
            </div>
          ) : null}
          {results.map((command, index) => {
            // While searching, rows carry their category as a tag; otherwise grouped under headers.
            const header = !searching && command.group !== lastGroup ? command.group : null;
            lastGroup = command.group;
            const Icon = command.recent ? Clock : iconFor(command.id);
            const on = index === active;
            const instant = /^(calc|dial|wa|map)-/.test(command.id);
            return (
              <div key={`${command.id}-${index}`}>
                {header ? (
                  <div className="sticky top-0 z-10 -mx-2 flex items-center justify-between bg-surface/95 px-4 pt-3 pb-1.5 backdrop-blur">
                    <p className="text-[11px] font-bold tracking-[0.14em] text-faint uppercase">{header}</p>
                    {command.recent ? (
                      <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={clearRecent} className="text-[11px] font-semibold text-muted hover:text-fg">
                        {tx(lang, "Clear", "נקה")}
                      </button>
                    ) : null}
                  </div>
                ) : null}
                <div
                  id={optionId(index)}
                  role="option"
                  aria-selected={on}
                  data-index={index}
                  onMouseMove={() => setActive(index)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => run(command)}
                  className={cn(
                    "relative flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-xl px-2.5 text-start text-sm transition-colors duration-100 select-none",
                    on ? "bg-accent-soft text-fg" : "text-fg",
                    instant && "my-1 border border-accent/30",
                  )}
                >
                  <span
                    className={cn(
                      "grid size-7 shrink-0 place-items-center rounded-lg transition-colors duration-100",
                      on ? "bg-accent text-ink" : "bg-surface-2 text-muted",
                    )}
                  >
                    <Icon aria-hidden="true" className="size-3.5" />
                  </span>
                  <span className={cn("min-w-0 flex-1 truncate", instant && command.id === "calc-result" && "font-mono text-base font-bold")}>
                    <Highlighted text={command.title} query={command.swapped && swapped ? swapped : text} />
                  </span>
                  {searching && !instant ? <span className="hidden max-w-[9rem] shrink-0 truncate rounded-full bg-surface-2 px-2 py-0.5 text-[10px] font-semibold text-faint sm:inline">{command.group}</span> : null}
                  {command.hint ? <kbd className="kbd shrink-0">{command.hint}</kbd> : null}
                  {index < 9 ? (
                    <span aria-hidden="true" className="hidden w-9 shrink-0 text-end font-mono text-[10px] text-faint lg:inline">
                      Alt {index + 1}
                    </span>
                  ) : null}
                  {on ? <CornerDownLeft aria-hidden="true" className="size-4 shrink-0 text-accent rtl:-scale-x-100" /> : null}
                </div>
              </div>
            );
          })}
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-line bg-surface-2/60 px-4 py-2 text-xs text-faint">
          <span className="tabular" aria-live="polite">
            {searching ? `${results.length} / ${commands.length}` : commands.length} {tx(lang, "commands", "פקודות")}
          </span>
          {!query ? (
            <span className="flex items-center gap-1 overflow-hidden">
              {tips.map((tip) => (
                <button
                  key={tip.fill}
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    setQuery(tip.fill);
                    inputRef.current?.focus();
                  }}
                  className="press shrink-0 rounded-md border border-line bg-surface px-1.5 py-0.5 font-mono text-[11px] text-muted hover:text-fg"
                  dir="ltr"
                >
                  {tip.label}
                </button>
              ))}
            </span>
          ) : (
            <span className="hidden items-center gap-1.5 sm:flex">
              <kbd className="kbd">↑</kbd>
              <kbd className="kbd">↓</kbd>
              <span>{tx(lang, "move", "ניווט")}</span>
              <kbd className="kbd ms-1.5">Tab</kbd>
              <span>{tx(lang, "category", "קטגוריה")}</span>
              <kbd className="kbd ms-1.5">Enter</kbd>
              <span>{tx(lang, "run", "הפעלה")}</span>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
