import { Check, ChevronDown, Image as ImageIcon, LayoutTemplate, Pencil, Spline } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { ductLimit } from "@/lib/dvs/calc";
import { registerCommands } from "@/lib/dvs/commands";
import { DIAGRAM_TEMPLATES, diagramCounts, diagramIssues, hasPieces, isolate, readDiagram, withPieces } from "@/lib/dvs/diagram";
import { useDvs } from "@/lib/dvs/store";
import { tx, useTx } from "@/lib/dvs/tx";
import type { VentPiece } from "@/lib/dvs/types";
import { Badge, Btn } from "../ui";
import { DiagramEditor } from "./DiagramEditor";
import { DiagramView } from "./DiagramView";
import { diagramPngDataUrl, shareDiagramPng } from "./png";
import { inSync, useApplyToVisit } from "./sync";

const OPEN_EVENT = "dvs:diagram-open";
const PANEL_ID = "vent-diagram";

/** Go to the visit's work step and open the sketch editor. */
export function openDiagram() {
  useDvs.getState().setScreen("work");
  window.setTimeout(() => {
    window.dispatchEvent(new Event(OPEN_EVENT));
    document.getElementById(PANEL_ID)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, 60);
}

registerCommands((lang) => {
  const L = (en: string, he: string) => tx(lang, en, he);
  return [
    {
      id: "diagram-open",
      group: L("Visit", "ביקור"),
      title: L("Sketch the vent run", "שרטוט מסלול התעלה"),
      keywords: "diagram sketch draw vent run duct elbow layout drawing שרטוט ציור מסלול תעלה זווית",
      run: openDiagram,
    },
  ];
});

/** "Sketch the run" on the visit's work step: preview, totals and the builder. */
export function DiagramPanel() {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang);
  const job = useDvs((state) => state.job);
  const diagram = useMemo(() => readDiagram(job.diagram), [job.diagram]);
  const limitFt = ductLimit(job);
  const filled = hasPieces(diagram);
  const [open, setOpen] = useState(filled);
  const [editing, setEditing] = useState(false);
  const apply = useApplyToVisit();

  useEffect(() => {
    const onOpen = () => {
      setOpen(true);
      setEditing(true);
    };
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, []);

  const counts = diagramCounts(diagram);
  const issues = diagramIssues(diagram, limitFt).filter((i) => i.severity !== "info");
  const over = counts.developed > limitFt;
  const synced = diagram ? inSync(job, diagram) : true;

  function start(build?: () => VentPiece[]) {
    useDvs.getState().patch({ diagram: withPieces(diagram, build ? build() : diagram?.pieces ?? []) });
    setEditing(true);
  }

  async function sharePicture() {
    if (!diagram) return;
    try {
      const url = await diagramPngDataUrl(diagram, { lang, limitFt });
      const result = await shareDiagramPng(url, `${job.id || "vent"}-run.png`, L("Vent run sketch", "שרטוט מסלול התעלה"));
      if (result === "downloaded") toast.success(L("Picture saved", "התמונה נשמרה"));
    } catch {
      toast.error(L("Could not make the picture", "לא הצלחנו ליצור תמונה"));
    }
  }

  return (
    <section id={PANEL_ID} className="min-w-0 scroll-mt-20 rounded-xl border border-line bg-surface">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-start"
      >
        <Spline className={cn("size-5 shrink-0", filled ? (over ? "text-danger" : "text-accent") : "text-muted")} />
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-bold tracking-widest text-muted uppercase">{L("Sketch the run", "שרטוט המסלול")}</span>
          <span className="block truncate text-sm text-faint">
            {filled
              ? L("{ft} ft developed · {a} · {b}", "{ft} רגל שקולה · {a} · {b}", { ft: counts.developed, a: isolate(`${counts.elbows90}×90°`), b: isolate(`${counts.elbows45}×45°`) })
              : L("Tap together the run from the dryer to the cap", "הרכיבו את המסלול מהמייבש ועד היציאה")}
          </span>
        </span>
        {filled && over ? <Badge tone="danger">{L("Over {n} ft", "מעל {n} רגל", { n: limitFt })}</Badge> : null}
        {filled && !over && issues.length > 0 ? <Badge tone="warn">{issues.length}</Badge> : null}
        <ChevronDown className={cn("size-5 shrink-0 text-muted transition-transform", open && "rotate-180")} />
      </button>

      {open ? (
        <div className="space-y-3 border-t border-line px-4 pt-4 pb-4">
          {filled && diagram ? (
            <>
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="block w-full overflow-hidden rounded-lg border border-line text-start transition-colors hover:border-accent"
                aria-label={L("Edit the sketch", "ערוך את השרטוט")}
              >
                <DiagramView diagram={diagram} lang={lang} limitFt={limitFt} caption={false} className="[&>svg]:max-h-[22rem]" />
              </button>
              {issues.length > 0 ? (
                <ul className="space-y-1 text-sm">
                  {issues.map((issue, i) => (
                    <li key={`${issue.code}${i}`} className="flex gap-2">
                      <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", issue.severity === "danger" ? "bg-danger" : "bg-warn")} />
                      <span className="text-muted">{issue.text[lang]}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <Btn tone="accent" onClick={() => setEditing(true)}>
                  <Pencil className="size-4" />
                  {L("Edit sketch", "ערוך שרטוט")}
                </Btn>
                <Btn onClick={() => apply(diagram)} disabled={synced} title={synced ? L("The visit already matches", "הביקור כבר תואם") : undefined}>
                  <Check className="size-4" />
                  {synced ? L("Visit matches", "הביקור תואם") : L("Use this for the visit", "השתמש בזה לביקור")}
                </Btn>
                <Btn onClick={sharePicture}>
                  <ImageIcon className="size-4" />
                  {L("Picture", "תמונה")}
                </Btn>
              </div>
              {!synced ? (
                <p className="text-xs text-faint">
                  {L("The visit has {ft} ft, {a}, {b}. The sketch has {sft} ft, {sa}, {sb}.", "בביקור רשום {ft} רגל, {a}, {b}. בשרטוט {sft} רגל, {sa}, {sb}.", {
                    ft: job.ductFeet,
                    a: isolate(`${job.elbows90}×90°`),
                    b: isolate(`${job.elbows45}×45°`),
                    sft: Math.round(counts.straightFt),
                    sa: isolate(`${counts.elbows90}×90°`),
                    sb: isolate(`${counts.elbows45}×45°`),
                  })}
                </p>
              ) : null}
            </>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-muted">
                {L(
                  "Build the run piece by piece: transition, rigid duct, elbows, wall or roof, cap. The sketch adds up the developed length, flags problem parts, fills in the visit's numbers and prints on the certificate.",
                  "בונים את המסלול חלק אחרי חלק: צינור מעבר, תעלה קשיחה, זוויות, קיר או גג, יציאה. השרטוט מחשב אורך שקול, מסמן חלקים בעייתיים, ממלא את נתוני הביקור ומופיע בתעודה.",
                )}
              </p>
              <div className="flex flex-wrap gap-2">
                <Btn tone="accent" size="lg" onClick={() => start()}>
                  <Spline className="size-4" />
                  {L("Start sketch", "התחל שרטוט")}
                </Btn>
                <Btn size="lg" onClick={() => start(DIAGRAM_TEMPLATES[0].build)}>
                  <LayoutTemplate className="size-4" />
                  {DIAGRAM_TEMPLATES[0].name[lang]}
                </Btn>
              </div>
            </div>
          )}
        </div>
      ) : null}

      <DiagramEditor open={editing} onClose={() => setEditing(false)} />
    </section>
  );
}
