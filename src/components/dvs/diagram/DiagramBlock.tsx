import { ductLimit } from "@/lib/dvs/calc";
import { CAP_LABEL, diagramIssues, hasPieces, PIECE_LABEL, readDiagram, type CapVariant } from "@/lib/dvs/diagram";
import type { Job, Localized, ReportLang } from "@/lib/dvs/types";
import { DiagramView } from "./DiagramView";

const TITLE: Localized = { en: "Vent run as found", es: "Recorrido del ducto", he: "מסלול התעלה" };
const NOTE: Localized = {
  en: "Schematic, not to scale. Developed length counts 5 ft per 90° and 2.5 ft per 45° bend.",
  es: "Esquema, no a escala. La longitud desarrollada suma 5 pies por codo de 90° y 2.5 por 45°.",
  he: "סכמה, לא בקנה מידה. אורך שקול מוסיף 5 רגל לכל זווית 90° ו-2.5 רגל לכל 45°.",
};

/** Compact, print-friendly sketch of the run for the certificate. Renders nothing without a sketch. */
export function DiagramBlock({ job, lang }: { job: Job; lang: ReportLang }) {
  const diagram = readDiagram(job.diagram);
  if (!diagram || !hasPieces(diagram)) return null;
  const limitFt = ductLimit(job);
  const issues = diagramIssues(diagram, limitFt).filter((i) => i.severity !== "info");
  const notes = diagram.pieces.filter((p) => p.note.trim());
  return (
    <section className="cert-diagram mx-4 mb-4 break-inside-avoid rounded-lg border border-paper-line px-3 py-3 text-sm">
      <h3 className="mb-2 text-xs font-bold tracking-widest uppercase">{TITLE[lang]}</h3>
      <DiagramView
        diagram={diagram}
        lang={lang}
        limitFt={limitFt}
        className="rounded-md border border-paper-line [&>svg]:max-h-72 print:[&>svg]:max-h-60"
      />
      {issues.length > 0 || notes.length > 0 ? (
        <ul className="mt-2 list-disc space-y-0.5 ps-4 text-xs">
          {issues.map((issue, i) => (
            <li key={`${issue.code}${i}`} className={issue.severity === "danger" ? "font-semibold text-paper-danger-ink" : ""}>
              {issue.text[lang]}
            </li>
          ))}
          {notes.map((p) => (
            <li key={p.id} className="text-paper-muted">
              <span className="font-semibold">{(p.kind === "cap" ? CAP_LABEL[p.variant as CapVariant] ?? PIECE_LABEL.cap : PIECE_LABEL[p.kind])[lang]}: </span>
              <bdi>{p.note.trim()}</bdi>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="mt-1.5 text-[11px] text-paper-muted">{NOTE[lang]}</p>
    </section>
  );
}
