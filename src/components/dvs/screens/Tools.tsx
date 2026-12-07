import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  ChevronDown,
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
import { useEffect, type ComponentType } from "react";
import { cn } from "@/lib/cn";
import { registerCommands } from "@/lib/dvs/commands";
import { useDvs } from "@/lib/dvs/store";
import { tx, useTx } from "@/lib/dvs/tx";
import { ConvertTool, DedTool, StaticTool, TraverseTool } from "../tools/airflow";
import { EnergyTool, PriceTool, TimeTool, TipTool } from "../tools/money";
import { CoTool, FireTool, LadderTool } from "../tools/safety";
import { openTool, useToolbox } from "../tools/state";
import { UnitsTool } from "../tools/units";
import { PageTitle } from "../ui";

type ToolDef = {
  id: string;
  icon: LucideIcon;
  en: string;
  he: string;
  blurbEn: string;
  blurbHe: string;
  keywords: string;
  Body: ComponentType;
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

  const ordered = [
    ...pinned.map((id) => TOOLS.find((tool) => tool.id === id)).filter((tool): tool is ToolDef => Boolean(tool)),
    ...TOOLS.filter((tool) => !pinned.includes(tool.id)),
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
