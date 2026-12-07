import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  BookOpen,
  CalendarClock,
  ChevronDown,
  ClipboardList,
  Fuel,
  Package,
  Search,
  Timer,
  X,
  Clock,
  DollarSign,
  Flame,
  Gauge,
  Leaf,
  Percent,
  Ruler,
  Spline,
  Star,
  Wind,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useState, type ComponentType } from "react";
import { cn } from "@/lib/cn";
import { registerCommands } from "@/lib/dvs/commands";
import { useDvs } from "@/lib/dvs/store";
import { tx, useTx } from "@/lib/dvs/tx";
import { ConvertTool, DedTool, StaticTool, TraverseTool } from "../tools/airflow";
import { EnergyTool, PriceTool, TimeTool, TipTool } from "../tools/money";
import { CoTool, FireTool, LadderTool } from "../tools/safety";
import { openTool, useToolbox } from "../tools/state";
import { CodeTool, GasSafetyTool, IntervalTool, JobSheetTool, TakeoffTool, TimeCostTool, VelocityTool } from "../tools/growth";
import { UnitsTool } from "../tools/units";
import { PageTitle, controlClass } from "../ui";

type ToolDef = {
  id: string;
  icon: LucideIcon;
  en: string;
  he: string;
  blurbEn: string;
  blurbHe: string;
  keywords: string;
  Body: ComponentType;
  cat?: ToolCat;
};

type ToolCat = "air" | "money" | "safety" | "reference";

/** Category for the filter chips; tools without one are sorted by id here. */
const CAT_OF: Record<string, ToolCat> = {
  ded: "air", convert: "air", traverse: "air", static: "air", velocity: "air", takeoff: "air",
  energy: "money", price: "money", tip: "money", time: "money", timecost: "money", interval: "money",
  fire: "safety", co: "safety", ladder: "safety", gas: "safety",
  units: "reference", code: "reference", jobsheet: "reference",
};

const TOOLS: ToolDef[] = [
  { id: "ded", icon: Spline, en: "Equivalent duct length", he: "אורך צינור שקול", blurbEn: "Elbows, caps, periscope vs. the maker limit", blurbHe: "זוויות, כובעים ופריסקופ מול מגבלת היצרן", keywords: "ded elbows fittings limit 35", Body: DedTool },
  { id: "convert", icon: Wind, en: "Airflow converter", he: "ממיר זרימה", blurbEn: "CFM, FPM, MPH, km/h, m/s for any duct", blurbHe: "CFM, FPM, MPH, קמ\"ש, מ'/ש' לכל צינור", keywords: "cfm fpm mph velocity anemometer", Body: ConvertTool },
  { id: "traverse", icon: Activity, en: "Traverse average", he: "ממוצע מדידות", blurbEn: "Up to 10 readings, flags outliers", blurbHe: "עד 10 קריאות, מסמן חריגות", keywords: "readings average mean points", Body: TraverseTool },
  { id: "energy", icon: Leaf, en: "Energy savings", he: "חיסכון באנרגיה", blurbEn: "What a clean vent saves per year", blurbHe: "כמה חוסכת תעלה נקייה בשנה", keywords: "kwh therm money savings bill", Body: EnergyTool },
  { id: "fire", icon: Flame, en: "Lint fire risk", he: "סיכון שריפת מוך", blurbEn: "0–100 score with the reasons", blurbHe: "ציון 0–100 עם הסיבות", keywords: "fire danger score lint", Body: FireTool },
  { id: "co", icon: AlertTriangle, en: "Carbon monoxide guide", he: "מדריך פחמן חד-חמצני", blurbEn: "What a ppm reading means and what to do", blurbHe: "מה אומרת קריאת ppm ומה עושים", keywords: "co ppm gas carbon monoxide", Body: CoTool },
  { id: "static", icon: Gauge, en: "Static pressure", he: "לחץ סטטי", blurbEn: "Estimated backpressure vs. 0.6 in. w.c.", blurbHe: "לחץ נגדי משוער מול 0.6 אינץ'", keywords: "backpressure manometer inwc", Body: StaticTool },
  { id: "price", icon: DollarSign, en: "Job price", he: "תמחור עבודה", blurbEn: "Tier, floors, add-ons, travel, margin", blurbHe: "רמה, קומות, תוספות, נסיעה ומרווח", keywords: "quote price estimate margin", Body: PriceTool },
  { id: "tip", icon: Percent, en: "Tip, split & change", he: "טיפ, חלוקה ועודף", blurbEn: "Tax, tip, per person, cash change", blurbHe: "מס, טיפ, לכל אחד, עודף במזומן", keywords: "tip tax split cash change", Body: TipTool },
  { id: "time", icon: Clock, en: "Day planner", he: "תכנון יום", blurbEn: "Jobs and driving to a finish time", blurbHe: "עבודות ונסיעות עד שעת סיום", keywords: "schedule day finish time drive", Body: TimeTool },
  { id: "units", icon: ArrowLeftRight, en: "Unit converter", he: "ממיר יחידות", blurbEn: "ft, in, °F, gal, psi, in. w.c.", blurbHe: "רגל, אינץ', °F, גלון, psi, עמודת מים", keywords: "metric feet meters celsius pascal", Body: UnitsTool },
  { id: "ladder", icon: Ruler, en: "Ladder setup", he: "הצבת סולם", blurbEn: "4:1 rule, base distance, ladder size", blurbHe: "כלל 4:1, מרחק בסיס, גודל סולם", keywords: "ladder safety height roof", Body: LadderTool },
  { id: "takeoff", icon: Package, en: "Duct material takeoff", he: "רשימת חומרים לצנרת", blurbEn: "Sections, elbows, tape, cap and cost for a new run", blurbHe: "קטעים, זוויות, סרט, מכסה ועלות לצנרת חדשה", keywords: "duct length material parts list rigid pipe sections buy", Body: TakeoffTool },
  { id: "velocity", icon: Wind, en: "CFM to velocity by size", he: "מהירות לפי קוטר", blurbEn: "FPM in 3\", 4\", 5\", 6\" duct for the same CFM", blurbHe: "FPM בצינור 3\", 4\", 5\", 6\" לאותו CFM", keywords: "cfm velocity diameter fpm duct size upsize lint", Body: VelocityTool },
  { id: "timecost", icon: Timer, en: "Job time & cost", he: "זמן ועלות עבודה", blurbEn: "Minutes on site, slot to book, price to cover it", blurbHe: "דקות בשטח, חלון לשריין, מחיר שמכסה", keywords: "estimate time cost hours labor slot duration", Body: TimeCostTool },
  { id: "interval", icon: CalendarClock, en: "Cleaning interval", he: "תדירות ניקוי", blurbEn: "How often this home should be cleaned", blurbHe: "כל כמה זמן לנקות את הבית הזה", keywords: "how often frequency reminder months schedule", Body: IntervalTool },
  { id: "code", icon: BookOpen, en: "Code cheat sheet (IRC M1502)", he: "תקציר תקן (IRC M1502)", blurbEn: "Plain-language basics, a guide not legal advice", blurbHe: "יסודות בשפה פשוטה, מדריך ולא ייעוץ משפטי", keywords: "code irc m1502 rules inspector 35 ft transition ul", Body: CodeTool },
  { id: "gas", icon: Fuel, en: "Gas dryer & CO safety", he: "בטיחות מייבש גז ו-CO", blurbEn: "Step-by-step checks, logged on the visit", blurbHe: "בדיקות צעד אחר צעד, נרשמות בביקור", keywords: "gas leak co carbon monoxide connector valve flame", Body: GasSafetyTool },
  { id: "jobsheet", icon: ClipboardList, en: "Printable job sheet", he: "דף עבודה להדפסה", blurbEn: "Paper form for client, readings, signature", blurbHe: "טופס נייר ללקוח, מדידות וחתימה", keywords: "print paper form sheet blank signature", Body: JobSheetTool },
];

registerCommands((lang) => {
  const group = tx(lang, "Toolbox", "ארגז כלים");
  return TOOLS.map((tool) => ({
    id: `tool-${tool.id}`,
    group,
    title: `${tx(lang, "Tool", "כלי")}: ${lang === "he" ? tool.he : tool.en}`,
    keywords: `${tool.en} ${tool.he} ${tool.keywords} calculator`,
    run: () => openTool(tool.id),
  }));
});

export function ToolsScreen() {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang);
  const pinned = useDvs((state) => state.pinnedTools);
  const togglePinnedTool = useDvs((state) => state.togglePinnedTool);
  const open = useToolbox((state) => state.open);
  const setOpen = useToolbox((state) => state.setOpen);

  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<ToolCat | "all">("all");
  const [recent, setRecent] = useState<string[]>(readRecent);

  useEffect(() => {
    if (!open) return;
    setRecent((list) => {
      const next = [open, ...list.filter((id) => id !== open)].slice(0, 4);
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, [open]);

  // Escape folds the open tool (unless a sheet or the palette is on top).
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || document.querySelector("[role=dialog]")) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select")) return;
      setOpen(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, setOpen]);

  const q = query.trim().toLowerCase();
  const ordered = useMemo(() => {
    const base = [
      ...pinned.map((id) => TOOLS.find((tool) => tool.id === id)).filter((tool): tool is ToolDef => Boolean(tool)),
      ...TOOLS.filter((tool) => !pinned.includes(tool.id)),
    ];
    return base.filter(
      (tool) =>
        (cat === "all" || CAT_OF[tool.id] === cat) &&
        (!q || `${tool.en} ${tool.he} ${tool.blurbEn} ${tool.blurbHe} ${tool.keywords}`.toLowerCase().includes(q)),
    );
  }, [pinned, cat, q]);
  const recentTools = recent.map((id) => TOOLS.find((t) => t.id === id)).filter((t): t is ToolDef => Boolean(t) && t!.id !== open);
  const cats: { id: ToolCat | "all"; en: string; he: string }[] = [
    { id: "all", en: "All", he: "הכל" },
    { id: "air", en: "Airflow & duct", he: "זרימה וצנרת" },
    { id: "money", en: "Time & money", he: "זמן וכסף" },
    { id: "safety", en: "Safety", he: "בטיחות" },
    { id: "reference", en: "Reference", he: "עזרים" },
  ];

  useEffect(() => {
    if (!open) return;
    // Wait a frame so the expanded card has its final height before scrolling.
    const frame = requestAnimationFrame(() => {
      document.getElementById(`tool-${open}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    return () => cancelAnimationFrame(frame);
  }, [open]);

  return (
    <>
      <PageTitle
        title={L("Toolbox", "ארגז כלים")}
        sub={L("Field calculators. Star the ones you use most to keep them on top.", "מחשבוני שטח. סמנו בכוכב את השימושיים כדי שיופיעו ראשונים.")}
      />
      <div className="space-y-2">
        <label className="relative block">
          <span className="sr-only">{L("Search tools", "חיפוש כלים")}</span>
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
          <input
            type="search"
            className={cn(controlClass, "ps-9 pe-10")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={L("Search {n} tools: cfm, ladder, code...", "חיפוש ב-{n} כלים: cfm, סולם, תקן...", { n: TOOLS.length })}
          />
          {query ? (
            <button type="button" onClick={() => setQuery("")} aria-label={L("Clear search", "נקה חיפוש")} className="absolute end-1 top-1/2 grid size-10 -translate-y-1/2 place-items-center text-faint hover:text-fg">
              <X className="size-4" />
            </button>
          ) : null}
        </label>
        <div className="scroll-x -mx-1 flex gap-1.5 px-1">
          {cats.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={cat === c.id}
              onClick={() => setCat(c.id)}
              className={cn(
                "min-h-9 shrink-0 rounded-full border px-3 text-xs font-semibold",
                cat === c.id ? "border-navy bg-navy text-white" : "border-line bg-surface-2 text-muted hover:text-fg",
              )}
            >
              {lang === "he" ? c.he : c.en}
              {c.id !== "all" ? <span className="ms-1 opacity-60">{TOOLS.filter((t) => CAT_OF[t.id] === c.id).length}</span> : null}
            </button>
          ))}
        </div>
        {recentTools.length && !q ? (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="font-bold tracking-wider text-faint uppercase">{L("Recent", "אחרונים")}</span>
            {recentTools.slice(0, 3).map((t) => (
              <button key={t.id} type="button" onClick={() => setOpen(t.id)} className="min-h-8 rounded-md bg-accent-soft px-2.5 font-semibold text-accent hover:brightness-95">
                {lang === "he" ? t.he : t.en}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      {ordered.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line px-4 py-8 text-center text-sm text-muted">
          {L("No tool matches \u201c{q}\u201d.", "אין כלי שמתאים ל\u201c{q}\u201d.", { q: query })}
        </p>
      ) : null}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {ordered.map((tool) => {
          const isOpen = open === tool.id;
          const isPinned = pinned.includes(tool.id);
          const Icon = tool.icon;
          const Body = tool.Body;
          return (
            <section
              key={tool.id}
              id={`tool-${tool.id}`}
              className={cn(
                "scroll-mt-4 rounded-xl border bg-surface transition-colors",
                isOpen ? "border-accent sm:col-span-2 lg:col-span-3" : "border-line hover:border-accent/60",
              )}
            >
              <div className="flex items-stretch">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpen(isOpen ? null : tool.id)}
                  className="flex min-h-16 min-w-0 flex-1 items-center gap-3 px-4 py-3 text-start"
                >
                  <span className={cn("grid size-10 shrink-0 place-items-center rounded-lg", isOpen ? "bg-accent text-ink" : "bg-accent-soft text-accent")}>
                    <Icon className="size-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold">{lang === "he" ? tool.he : tool.en}</span>
                    <span className="block truncate text-xs text-muted">{lang === "he" ? tool.blurbHe : tool.blurbEn}</span>
                  </span>
                  <ChevronDown className={cn("size-4 shrink-0 text-faint transition-transform", isOpen ? "rotate-180" : "")} />
                </button>
                <button
                  type="button"
                  onClick={() => togglePinnedTool(tool.id)}
                  aria-pressed={isPinned}
                  aria-label={isPinned ? L("Unpin", "הסר מהמועדפים") : L("Pin to top", "הצמד למעלה")}
                  title={isPinned ? L("Unpin", "הסר מהמועדפים") : L("Pin to top", "הצמד למעלה")}
                  className="grid w-12 shrink-0 place-items-center text-faint hover:text-accent"
                >
                  <Star className={cn("size-5", isPinned ? "fill-accent text-accent" : "")} />
                </button>
              </div>
              {isOpen ? (
                <div className="border-t border-line px-4 py-4">
                  <Body />
                </div>
              ) : null}
            </section>
          );
        })}
      </div>
    </>
  );
}

const RECENT_KEY = "dvs-tools-recent";

function readRecent(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
