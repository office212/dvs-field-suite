import { ArrowRight, Check, Image as ImageIcon, LayoutTemplate, RotateCcw, Trash2, Undo2, X } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { ductLimit } from "@/lib/dvs/calc";
import {
  addPiece,
  CAP_LABEL,
  DIAGRAM_TEMPLATES,
  diagramCounts,
  diagramIssues,
  endHeading,
  hasLength,
  hasPieces,
  isElbow,
  layoutDiagram,
  newPiece,
  PIECE_LABEL,
  readDiagram,
  removeLast,
  removePiece,
  TRANSITION_LABEL,
  updatePiece,
  withPieces,
  type CapVariant,
  type DiagramIssue,
  type TransitionVariant,
} from "@/lib/dvs/diagram";
import { buzz, useDvs } from "@/lib/dvs/store";
import { useTx } from "@/lib/dvs/tx";
import type { UiLang, VentDiagram, VentPiece, VentPieceKind } from "@/lib/dvs/types";
import { Btn, controlClass, Segment, Sheet, Stepper } from "../ui";
import { DiagramView } from "./DiagramView";
import { diagramPngDataUrl, shareDiagramPng } from "./png";
import { useApplyToVisit } from "./sync";

function save(pieces: VentPiece[]) {
  const state = useDvs.getState();
  state.patch({ diagram: withPieces(readDiagram(state.job.diagram), pieces) });
}

/** Full-screen builder: tap pieces to grow the run from the dryer outward. */
export function DiagramEditor({ open, onClose }: { open: boolean; onClose: () => void }) {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang);
  const raw = useDvs((state) => state.job.diagram);
  const limitFt = useDvs((state) => ductLimit(state.job));
  const diagram = useMemo(() => readDiagram(raw) ?? withPieces(null, []), [raw]);
  const [history, setHistory] = useState<VentPiece[][]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showTemplates, setShowTemplates] = useState(false);
  const apply = useApplyToVisit();

  const pieces = diagram.pieces;
  const counts = diagramCounts(diagram);
  const issues = diagramIssues(diagram, limitFt);
  const selected = pieces.find((p) => p.id === selectedId) ?? null;
  const empty = !hasPieces(diagram);
  const hasCap = pieces.some((p) => p.kind === "cap");

  function commit(next: VentPiece[], select: string | null = selectedId) {
    setHistory((h) => [...h.slice(-49), pieces]);
    save(next);
    setSelectedId(select && next.some((p) => p.id === select) ? select : null);
    buzz(8);
  }

  function undo() {
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory((h) => h.slice(0, -1));
    save(prev);
    setSelectedId(null);
  }

  function add(piece: VentPiece, openEditor = false) {
    let next = pieces;
    // A rise goes up: turn the run upward first when it is running sideways.
    if (piece.kind === "rise") {
      const h = endHeading(pieces);
      if (h === 0 || h === 180) next = addPiece(next, newPiece("elbow90", { angle: h === 0 ? 90 : -90 }));
    }
    next = addPiece(next, piece);
    commit(next, openEditor ? piece.id : null);
  }

  function pickTemplate(build: () => VentPiece[]) {
    commit(build(), null);
    setShowTemplates(false);
  }

  async function sharePicture() {
    try {
      const url = await diagramPngDataUrl(diagram, { lang, limitFt });
      const job = useDvs.getState().job;
      const result = await shareDiagramPng(url, `${job.id || "vent"}-run.png`, L("Vent run sketch", "שרטוט מסלול התעלה"));
      if (result === "downloaded") toast.success(L("Picture saved", "התמונה נשמרה"));
    } catch {
      toast.error(L("Could not make the picture", "לא הצלחנו ליצור תמונה"));
    }
  }

  const footer = (
    <div className="flex flex-wrap gap-2 pb-1">
      <Btn tone="accent" size="lg" className="min-w-0 flex-1" disabled={empty} onClick={() => apply(diagram)}>
        <Check className="size-4" />
        {L("Use this for the visit", "השתמש בזה לביקור")}
      </Btn>
      <Btn size="lg" disabled={empty} onClick={sharePicture} title={L("Share as picture", "שתף כתמונה")}>
        <ImageIcon className="size-4" />
        <span className="hidden sm:inline">{L("Picture", "תמונה")}</span>
      </Btn>
    </div>
  );

  return (
    <Sheet open={open} onClose={onClose} title={L("Sketch the run", "שרטוט המסלול")} footer={footer} wide>
      <div className="space-y-4">
        <div className="sticky top-0 z-10 -mx-4 -mt-4 border-b border-line bg-surface px-4 pt-2 pb-3">
          <DiagramView
            diagram={diagram}
            lang={lang}
            limitFt={limitFt}
            selectedId={selectedId}
            onSelect={setSelectedId}
            caption={false}
            className="rounded-lg border border-line [&>svg]:max-h-[34dvh] sm:[&>svg]:max-h-[42dvh]"
            label={L("Vent run sketch", "שרטוט מסלול התעלה")}
          />
          <div className="mt-2 flex items-center gap-2">
            <ToolBtn onClick={undo} disabled={history.length === 0} label={L("Undo", "בטל")}>
              <Undo2 className="size-4" />
            </ToolBtn>
            <ToolBtn onClick={() => commit(removeLast(pieces), null)} disabled={empty} label={L("Remove last", "הסר אחרון")}>
              <X className="size-4" />
            </ToolBtn>
            <ToolBtn onClick={() => setShowTemplates((v) => !v)} label={L("Templates", "תבניות")} active={showTemplates}>
              <LayoutTemplate className="size-4" />
            </ToolBtn>
            <span className="ms-auto text-end text-xs leading-tight text-muted">
              <span className={cn("block text-lg font-extrabold tabular-nums", counts.developed > limitFt ? "text-danger" : empty ? "text-faint" : "text-ok")}>
                <bdi dir="ltr">{counts.developed} / {limitFt} ft</bdi>
              </span>
              {L("developed length", "אורך שקול")}
            </span>
          </div>
        </div>

        {showTemplates || empty ? (
          <Templates lang={lang} onPick={pickTemplate} onClose={empty ? undefined : () => setShowTemplates(false)} />
        ) : null}

        {selected ? (
          <PieceEditor
            key={selected.id}
            piece={selected}
            diagram={diagram}
            limitFt={limitFt}
            issues={issues.filter((i) => i.pieceId === selected.id)}
            onChange={(change) => commit(updatePiece(pieces, selected.id, change), selected.id)}
            onDelete={() => commit(removePiece(pieces, selected.id), null)}
            onDone={() => setSelectedId(null)}
          />
        ) : (
          <Palette pieces={pieces} hasCap={hasCap} onAdd={add} />
        )}

        <Issues issues={issues} lang={lang} onPick={(id) => setSelectedId(id)} />

        {!empty ? (
          <button
            type="button"
            onClick={() => commit([pieces[0]], null)}
            className="flex min-h-11 items-center gap-2 text-sm font-semibold text-muted hover:text-danger"
          >
            <RotateCcw className="size-4" />
            {L("Start over", "התחל מחדש")}
          </button>
        ) : null}
      </div>
    </Sheet>
  );
}

function ToolBtn({ onClick, disabled, label, active, children }: { onClick: () => void; disabled?: boolean; label: string; active?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={cn(
        "inline-flex h-11 items-center gap-1.5 rounded-lg border px-3 text-sm font-semibold transition-colors disabled:opacity-40",
        active ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface-2 text-fg",
      )}
    >
      {children}
      <span className="hidden sm:inline">{label}</span>
      <span className="sr-only sm:hidden">{label}</span>
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Palette                                                             */
/* ------------------------------------------------------------------ */

const DIRS: { en: string; he: string }[] = [
  { en: "right", he: "ימינה" },
  { en: "up-right", he: "למעלה-ימינה" },
  { en: "up", he: "למעלה" },
  { en: "up-left", he: "למעלה-שמאלה" },
  { en: "left", he: "שמאלה" },
  { en: "down-left", he: "למטה-שמאלה" },
  { en: "down", he: "למטה" },
  { en: "down-right", he: "למטה-ימינה" },
];

function dirName(heading: number, lang: UiLang) {
  const d = DIRS[Math.round((((heading % 360) + 360) % 360) / 45) % 8];
  return lang === "he" ? d.he : d.en;
}

function Palette({ pieces, hasCap, onAdd }: { pieces: VentPiece[]; hasCap: boolean; onAdd: (piece: VentPiece, openEditor?: boolean) => void }) {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang);
  const h = endHeading(pieces);
  const turns = [
    { kind: "elbow90" as const, angle: 90 },
    { kind: "elbow90" as const, angle: -90 },
    { kind: "elbow45" as const, angle: 45 },
    { kind: "elbow45" as const, angle: -45 },
  ];
  return (
    <div>
      <p className="mb-2 text-xs font-bold tracking-widest text-muted uppercase">
        {hasCap ? L("Add before the cap", "הוסף לפני היציאה") : L("Next piece", "החלק הבא")}
      </p>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        <Tile kind="transition" label={PIECE_LABEL.transition[lang]} sub={L("tap to set type", "הקישו לבחירת סוג")} onClick={() => onAdd(newPiece("transition"), true)} />
        <Tile kind="straight" label={PIECE_LABEL.straight[lang]} sub="5 ft" onClick={() => onAdd(newPiece("straight"), true)} />
        {turns.map((t) => (
          <Tile
            key={`${t.kind}${t.angle}`}
            kind={t.kind}
            heading={h + t.angle}
            label={`${Math.abs(t.angle)}°`}
            sub={dirName(h + t.angle, lang)}
            onClick={() => onAdd(newPiece(t.kind, { angle: t.angle }))}
          />
        ))}
        <Tile kind="wall" label={L("Wall", "קיר")} sub={L("pass-through", "מעבר")} onClick={() => onAdd(newPiece("wall"))} />
        <Tile kind="rise" label={L("Rise", "עלייה")} sub={L("roof / attic", "גג / עליית גג")} onClick={() => onAdd(newPiece("rise"), true)} />
        <Tile kind="booster" label={L("Booster", "מאוורר")} sub={L("inline fan", "מגבר בקו")} onClick={() => onAdd(newPiece("booster"))} />
        <Tile kind="lintbox" label={L("Lint box", "קופסת מוך")} sub={L("trap", "מלכודת")} onClick={() => onAdd(newPiece("lintbox"))} />
        {(["wall", "roof", "soffit"] as CapVariant[]).map((v) => (
          <Tile key={v} kind="cap" variant={v} label={CAP_LABEL[v][lang]} sub={L("end", "סוף")} onClick={() => onAdd(newPiece("cap", { variant: v }))} accent />
        ))}
      </div>
    </div>
  );
}

function Tile({
  kind,
  variant,
  heading,
  label,
  sub,
  onClick,
  accent,
}: {
  kind: VentPieceKind;
  variant?: string;
  heading?: number;
  label: string;
  sub: string;
  onClick: () => void;
  accent?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex min-h-[5.25rem] flex-col items-center justify-center gap-1 rounded-xl border bg-surface-2 px-1.5 py-2 text-center transition-colors active:scale-[0.97] hover:border-accent",
        accent ? "border-accent/40" : "border-line",
      )}
    >
      <Glyph kind={kind} variant={variant} heading={heading} />
      <span className="text-sm leading-tight font-bold">{label}</span>
      <span className="text-[11px] leading-tight text-faint">{sub}</span>
    </button>
  );
}

/** Small drawings of each piece for the palette (navy on light, works in dark mode via currentColor). */
function Glyph({ kind, variant, heading }: { kind: VentPieceKind; variant?: string; heading?: number }) {
  const common = { width: 44, height: 26, viewBox: "0 0 44 26", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  const tone = "text-navy";
  if (isElbow(kind)) {
    return (
      <span className="grid h-[26px] w-11 place-items-center text-accent">
        <ArrowRight className="size-6" style={{ transform: `rotate(${-(heading ?? 0)}deg)` }} strokeWidth={2.6} />
      </span>
    );
  }
  switch (kind) {
    case "transition":
      return (
        <svg {...common} className="text-muted">
          <path d="M4 13 H40" strokeWidth={8} />
          <path d="M4 13 H40" strokeWidth={8} stroke="var(--color-surface-2)" strokeDasharray="1.5 3" strokeLinecap="butt" />
        </svg>
      );
    case "straight":
      return (
        <svg {...common} className={tone}>
          <rect x="4" y="8" width="36" height="10" rx="1.5" />
          <path d="M14 8 V18 M30 8 V18" strokeWidth={1.5} />
        </svg>
      );
    case "wall":
      return (
        <svg {...common} className={tone}>
          <rect x="17" y="2" width="10" height="22" strokeWidth={1.5} />
          <path d="M17 8 L27 2 M17 15 L27 9 M17 22 L27 16" strokeWidth={1} />
          <path d="M3 13 H41" strokeWidth={5} />
        </svg>
      );
    case "rise":
      return (
        <svg {...common} className={tone}>
          <path d="M22 24 V4" strokeWidth={6} />
          <path d="M12 11 H32" strokeWidth={1.5} strokeDasharray="2 2" />
          <path d="M17 7 L22 2 L27 7" strokeWidth={2} className="text-accent" stroke="var(--color-accent)" />
        </svg>
      );
    case "booster":
      return (
        <svg {...common} className={tone}>
          <path d="M2 13 H42" strokeWidth={5} />
          <rect x="12" y="3" width="20" height="20" rx="5" fill="var(--color-surface-2)" />
          <path d="M22 13 C 23 9 27 8 27 11 Z M22 13 C 18 14 17 18 20 18 Z" fill="var(--color-accent)" stroke="none" />
        </svg>
      );
    case "lintbox":
      return (
        <svg {...common} className={tone}>
          <path d="M2 13 H42" strokeWidth={5} />
          <rect x="11" y="4" width="22" height="18" rx="3" fill="var(--color-surface-2)" />
          <path d="M15 10 H29 M15 14 H29 M15 18 H29" strokeWidth={1.2} />
        </svg>
      );
    case "cap":
      if (variant === "roof")
        return (
          <svg {...common} className={tone}>
            <path d="M8 20 H36" strokeWidth={2} />
            <path d="M22 26 V14" strokeWidth={5} />
            <path d="M12 13 Q22 3 32 13 Z" fill="var(--color-surface-2)" />
          </svg>
        );
      if (variant === "soffit")
        return (
          <svg {...common} className={tone}>
            <path d="M4 6 H40" strokeWidth={2} />
            <rect x="12" y="8" width="20" height="5" rx="1" />
            <path d="M16 10.5 H28" strokeWidth={1} />
            <path d="M22 26 V13" strokeWidth={5} />
          </svg>
        );
      return (
        <svg {...common} className={tone}>
          <path d="M2 13 H18" strokeWidth={5} />
          <path d="M18 4 V22" strokeWidth={2.5} />
          <path d="M18 5 H29 Q34 5 34 10 V21 H18" fill="var(--color-surface-2)" />
          <path d="M37 10 h4 M37 15 h5" className="text-accent" stroke="var(--color-accent)" />
        </svg>
      );
    default:
      return null;
  }
}

/* ------------------------------------------------------------------ */
/* Piece editor                                                        */
/* ------------------------------------------------------------------ */

function PieceEditor({
  piece,
  diagram,
  limitFt,
  issues,
  onChange,
  onDelete,
  onDone,
}: {
  piece: VentPiece;
  diagram: VentDiagram;
  limitFt: number;
  issues: DiagramIssue[];
  onChange: (change: Partial<Omit<VentPiece, "id" | "kind">>) => void;
  onDelete: () => void;
  onDone: () => void;
}) {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang);
  const [note, setNote] = useState(piece.note);
  const laid = useMemo(() => layoutDiagram(diagram, limitFt).pieces.find((lp) => lp.piece.id === piece.id), [diagram, limitFt, piece.id]);
  const step = piece.kind === "wall" ? 0.5 : 1;
  const title =
    piece.kind === "cap" ? CAP_LABEL[piece.variant as CapVariant]?.[lang] ?? PIECE_LABEL.cap[lang] : PIECE_LABEL[piece.kind][lang];
  const position = diagram.pieces.findIndex((p) => p.id === piece.id);

  return (
    <div className="rounded-xl border-2 border-accent/60 bg-surface-2 p-3">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold tracking-widest text-faint uppercase">
            {L("Piece {n}", "חלק {n}", { n: position + 1 })}
          </p>
          <h3 className="text-lg leading-tight font-extrabold">{title}</h3>
          {laid && piece.kind !== "dryer" ? (
            <p className={cn("text-xs", laid.cumAfter > limitFt ? "text-danger" : "text-muted")}>
              {L("Running total {ft} ft", "מצטבר {ft} רגל", { ft: laid.cumAfter })}
              {laid.cumAfter > limitFt ? ` · ${L("over the limit", "מעל המגבלה")}` : ""}
            </p>
          ) : null}
        </div>
        <Btn size="sm" tone="outline" onClick={onDone}>
          <Check className="size-4" />
          {L("Done", "סיום")}
        </Btn>
      </div>

      <div className="space-y-3">
        {piece.kind === "transition" ? (
          <Segment<TransitionVariant>
            label={L("Transition type", "סוג צינור מעבר")}
            value={piece.variant as TransitionVariant}
            onChange={(variant) => onChange({ variant })}
            options={(["semi", "foil", "slinky"] as TransitionVariant[]).map((id) => ({ id, label: TRANSITION_LABEL[id][lang] }))}
          />
        ) : null}
        {piece.kind === "cap" ? (
          <Segment<CapVariant>
            label={L("Termination", "יציאה")}
            value={piece.variant as CapVariant}
            onChange={(variant) => onChange({ variant })}
            options={(["wall", "roof", "soffit"] as CapVariant[]).map((id) => ({ id, label: CAP_LABEL[id][lang] }))}
          />
        ) : null}
        {hasLength(piece.kind) ? (
          <Stepper
            label={L("Length", "אורך")}
            hint="ft"
            value={piece.lengthFt}
            tone={issues.some((i) => i.code === "longTransition") ? "danger" : "plain"}
            onChange={(lengthFt) => onChange({ lengthFt })}
            onBump={(dir) => onChange({ lengthFt: piece.lengthFt + dir * step })}
          />
        ) : null}
        {isElbow(piece.kind) ? (
          <Btn className="w-full" onClick={() => onChange({ angle: -piece.angle })}>
            <RotateCcw className="size-4" />
            {L("Turn the other way", "סובב לכיוון השני")}
          </Btn>
        ) : null}
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium text-muted">{L("Note", "הערה")}</span>
          <input
            className={controlClass}
            value={note}
            placeholder={L("Crushed, disconnected, taped joint...", "מעוך, מנותק, חיבור בסלוטייפ...")}
            onChange={(event) => setNote(event.target.value)}
            onBlur={() => note !== piece.note && onChange({ note })}
          />
        </label>
        {issues.map((issue) => (
          <p
            key={issue.code}
            className={cn(
              "rounded-lg px-3 py-2 text-sm",
              issue.severity === "danger" ? "bg-danger-soft text-danger" : "bg-warn-soft text-warn",
            )}
          >
            {issue.text[lang]}
          </p>
        ))}
        {piece.kind !== "dryer" ? (
          <Btn tone="danger" className="w-full" onClick={onDelete}>
            <Trash2 className="size-4" />
            {L("Remove this piece", "הסר חלק זה")}
          </Btn>
        ) : null}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Templates and issues                                                */
/* ------------------------------------------------------------------ */

function Templates({ lang, onPick, onClose }: { lang: UiLang; onPick: (build: () => VentPiece[]) => void; onClose?: () => void }) {
  const L = useTx();
  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-xs font-bold tracking-widest text-muted uppercase">{L("Start from a common run", "התחילו ממסלול נפוץ")}</p>
        {onClose ? (
          <button type="button" className="grid size-9 place-items-center rounded-lg text-muted hover:text-fg" onClick={onClose} aria-label={L("Close", "סגור")}>
            <X className="size-4" />
          </button>
        ) : null}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {DIAGRAM_TEMPLATES.map((t) => {
          const preview = withPieces(null, t.build());
          const c = diagramCounts(preview);
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onPick(t.build)}
              className="flex min-h-16 items-center gap-3 rounded-xl border border-line bg-surface-2 px-3 py-2 text-start transition-colors hover:border-accent"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-sm leading-tight font-bold">{t.name[lang]}</span>
                <span className="block text-xs text-faint">{t.hint[lang]}</span>
              </span>
              <span dir="ltr" className="shrink-0 text-sm font-bold text-muted tabular-nums">{c.developed} ft</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Issues({ issues, lang, onPick }: { issues: DiagramIssue[]; lang: UiLang; onPick: (pieceId: string) => void }) {
  if (issues.length === 0) return null;
  return (
    <ul className="space-y-1.5">
      {issues.map((issue, i) => {
        const tone =
          issue.severity === "danger"
            ? "border-danger/40 bg-danger-soft text-fg"
            : issue.severity === "warn"
              ? "border-warn/40 bg-warn-soft text-fg"
              : "border-line bg-surface-2 text-muted";
        const dot = issue.severity === "danger" ? "bg-danger" : issue.severity === "warn" ? "bg-warn" : "bg-faint";
        const body = (
          <>
            <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", dot)} />
            <span>{issue.text[lang]}</span>
          </>
        );
        const cls = cn("flex w-full gap-2 rounded-lg border px-3 py-2 text-start text-sm", tone);
        return (
          <li key={`${issue.code}${i}`}>
            {issue.pieceId ? (
              <button type="button" className={cls} onClick={() => onPick(issue.pieceId as string)}>
                {body}
              </button>
            ) : (
              <div className={cls}>{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
