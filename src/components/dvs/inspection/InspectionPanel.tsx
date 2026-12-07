import { ChevronDown, ClipboardCheck, Copy, FileText, Play, RotateCcw, Wrench } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { money } from "@/lib/dvs/calc";
import { registerCommands } from "@/lib/dvs/commands";
import {
  CODE_DISCLAIMER,
  INSPECTION_GROUPS,
  inspectionSummary,
  itemsIn,
  lengthCheck,
  newInspection,
  readInspection,
  scoreInspection,
  SEVERITY_LABEL,
  suggestedAddonIds,
  TRANSITION_MAX_FT,
  VERDICT_LABEL,
  type InspectionGroup,
  type InspectionItem,
  type InspectionScore,
  type Severity,
} from "@/lib/dvs/inspection";
import { copyText, whatsappUrl } from "@/lib/dvs/share";
import { useDvs } from "@/lib/dvs/store";
import { tx, useTx } from "@/lib/dvs/tx";
import type { Inspection, InspectionAnswer, UiLang } from "@/lib/dvs/types";
import { openDocs } from "../docs/state";
import { Badge, Btn, controlClass, Field, NumberInput, Segment, WhatsAppIcon } from "../ui";
import { LengthGauge } from "./LengthGauge";

const OPEN_EVENT = "dvs:inspection-open";
const PANEL_ID = "code-inspection";

/** Start an inspection on the visit on screen (if none yet) and bring the panel into view. */
export function startInspection() {
  const state = useDvs.getState();
  if (!state.job.inspection) state.patch({ inspection: newInspection(state.job) });
  state.setScreen("work");
  window.setTimeout(() => {
    window.dispatchEvent(new Event(OPEN_EVENT));
    document.getElementById(PANEL_ID)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, 60);
}

registerCommands((lang) => {
  const L = (en: string, he: string) => tx(lang, en, he);
  const group = L("Inspection", "בדיקת תקן");
  const job = useDvs.getState().job;
  return [
    {
      id: "inspection-start",
      group,
      title: job.inspection ? L("Open code inspection", "פתח בדיקת תקן") : L("Start code inspection", "התחל בדיקת תקן"),
      keywords: "code inspection irc m1502 checklist compliance length bends בדיקה תקן תעלה אורך",
      run: startInspection,
    },
    {
      id: "inspection-report",
      group,
      title: L("Inspection report", "דוח בדיקת תקן"),
      keywords: "code inspection print pdf report דוח הדפסה",
      run: () => openDocs("inspection", { jobId: job.id }),
    },
  ];
});

/** Read the job's inspection through the tolerant reader so old saves never crash the panel. */
function useInspection() {
  const raw = useDvs((state) => state.job.inspection);
  return useMemo(() => readInspection(raw), [raw]);
}

function save(next: Inspection | null) {
  useDvs.getState().patch({ inspection: next });
}

/** Code and safety inspection on the visit's work step. */
export function InspectionPanel() {
  const L = useTx();
  const lang = useDvs((state) => state.settings.uiLang);
  const insp = useInspection();
  const [open, setOpen] = useState(() => insp !== null);

  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, []);

  const score = useMemo(() => (insp ? scoreInspection(insp) : null), [insp]);

  return (
    <section id={PANEL_ID} className="min-w-0 scroll-mt-20 rounded-xl border border-line bg-surface">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-start"
      >
        <ClipboardCheck className={cn("size-5 shrink-0", score ? gradeText(score) : "text-muted")} />
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-bold tracking-widest text-muted uppercase">{L("Code inspection", "בדיקת תקן")}</span>
          <span className="block truncate text-sm text-faint">
            {score
              ? `${L("Grade", "ציון")} ${score.grade} · ${score.answered}/${score.total} ${L("checked", "נבדקו")}`
              : L("Optional: check the run against common code", "אופציונלי: בדיקת המסלול מול דרישות התקן")}
          </span>
        </span>
        {score && score.hazards > 0 ? <Badge tone="danger">{L("{n} hazard", "{n} סכנה", { n: score.hazards })}</Badge> : null}
        <ChevronDown className={cn("size-5 shrink-0 text-muted transition-transform", open && "rotate-180")} />
      </button>

      {open ? (
        <div className="space-y-5 border-t border-line px-4 pt-4 pb-4">
          {insp && score ? (
            <Body insp={insp} score={score} lang={lang} />
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-muted">
                {L(
                  "Walk the run with a checklist built on common dryer exhaust code (IRC M1502 / IMC 504): material, joints, transition, length, termination and gas safety. You get a grade, a list of fixes and a printable report.",
                  "עוברים על המסלול עם רשימה שמבוססת על דרישות תקן נפוצות לפליטת מייבש (IRC M1502 / IMC 504): חומר, חיבורים, צינור מעבר, אורך, יציאה ובטיחות גז. מקבלים ציון, רשימת תיקונים ודוח להדפסה.",
                )}
              </p>
              <Btn tone="accent" size="lg" className="w-full sm:w-auto" onClick={() => save(newInspection(useDvs.getState().job))}>
                <Play className="size-4" />
                {L("Start inspection", "התחל בדיקה")}
              </Btn>
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}

function gradeText(score: InspectionScore) {
  return score.verdict === "unsafe" ? "text-danger" : score.verdict === "needs-work" ? "text-warn" : "text-ok";
}

function Body({ insp, score, lang }: { insp: Inspection; score: InspectionScore; lang: UiLang }) {
  const L = useTx();
  const dryer = useDvs((state) => state.job.dryer);
  const [confirmClear, setConfirmClear] = useState(false);

  const setAnswer = (id: string, answer: InspectionAnswer) => {
    const answers = { ...insp.answers };
    if (answers[id] === answer) delete answers[id];
    else answers[id] = answer;
    save({ ...insp, answers });
  };
  const setNote = (id: string, note: string) => save({ ...insp, notes: { ...insp.notes, [id]: note } });
  const setGroup = (group: InspectionGroup, answer: InspectionAnswer) => {
    const answers = { ...insp.answers };
    for (const item of itemsIn(group.id)) answers[item.id] = answer;
    save({ ...insp, answers });
  };

  return (
    <>
      <RunInputs insp={insp} />

      {INSPECTION_GROUPS.map((group) => (
        <GroupBlock
          key={group.id}
          group={group}
          insp={insp}
          lang={lang}
          isGas={dryer === "gas"}
          onAnswer={setAnswer}
          onNote={setNote}
          onAll={(answer) => setGroup(group, answer)}
        />
      ))}

      <Summary insp={insp} score={score} lang={lang} />

      <p className="text-xs text-faint">{CODE_DISCLAIMER[lang]}</p>

      <div className="flex justify-end">
        <Btn
          tone={confirmClear ? "danger" : "ghost"}
          size="sm"
          onClick={() => {
            if (!confirmClear) {
              setConfirmClear(true);
              window.setTimeout(() => setConfirmClear(false), 4000);
              return;
            }
            save(null);
            toast(L("Inspection cleared", "הבדיקה נמחקה"));
          }}
        >
          <RotateCcw className="size-3.5" />
          {confirmClear ? L("Tap again to clear", "הקישו שוב למחיקה") : L("Clear inspection", "נקה בדיקה")}
        </Btn>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Run inputs + gauge                                                  */
/* ------------------------------------------------------------------ */

const MATERIAL_OPTIONS = ["rigid", "semi-rigid", "foil", "vinyl", "unknown"] as const;

function RunInputs({ insp }: { insp: Inspection }) {
  const L = useTx();
  const job = useDvs((state) => state.job);
  const run = insp.run;
  const check = lengthCheck(run);
  const setRun = (partial: Partial<Inspection["run"]>) => save({ ...insp, run: { ...run, ...partial } });
  const differs = job.ductFeet !== run.straightFt || job.elbows90 !== run.elbows90 || job.elbows45 !== run.elbows45;
  const materialLabel: Record<(typeof MATERIAL_OPTIONS)[number], string> = {
    rigid: L("Rigid", "קשיח"),
    "semi-rigid": L("Semi-rigid", "חצי קשיח"),
    foil: L("Foil", "נייר כסף"),
    vinyl: L("Vinyl", "ויניל"),
    unknown: L("Not seen", "לא נראה"),
  };

  return (
    <div className="space-y-3">
      <h3 className="text-sm font-bold">{L("The run", "המסלול")}</h3>
      <div className="grid grid-cols-3 gap-2">
        <div className="min-w-0">
          <Field label={L("Straight ft", "רגל ישר")}>
            <NumberInput value={run.straightFt} onChange={(v) => setRun({ straightFt: Math.max(0, v) })} />
          </Field>
        </div>
        <div className="min-w-0">
          <Field label={L("90° bends", "כיפופי 90°")}>
            <NumberInput step={1} value={run.elbows90} onChange={(v) => setRun({ elbows90: Math.max(0, Math.round(v)) })} />
          </Field>
        </div>
        <div className="min-w-0">
          <Field label={L("45° bends", "כיפופי 45°")}>
            <NumberInput step={1} value={run.elbows45} onChange={(v) => setRun({ elbows45: Math.max(0, Math.round(v)) })} />
          </Field>
        </div>
      </div>
      {differs && job.ductFeet + job.elbows90 + job.elbows45 > 0 ? (
        <button
          type="button"
          className="text-xs font-semibold text-accent"
          onClick={() => setRun({ straightFt: job.ductFeet, elbows90: job.elbows90, elbows45: job.elbows45 })}
        >
          {L("Use the visit's numbers ({ft} ft, {a}×90°, {b}×45°)", "השתמשו בנתוני הביקור ({ft} רגל, {a}×90°, {b}×45°)", {
            ft: job.ductFeet,
            a: job.elbows90,
            b: job.elbows45,
          })}
        </button>
      ) : null}
      <LengthGauge check={check} />
      <p className="text-xs text-faint">
        {L(
          "Developed length = straight feet + 5 ft per 90° bend + 2.5 ft per 45° bend. Transition duct up to {n} ft is not counted.",
          "אורך מחושב = רגל ישר + 5 רגל לכל כיפוף 90° + 2.5 רגל לכל כיפוף 45°. צינור מעבר עד {n} רגל לא נספר.",
          { n: TRANSITION_MAX_FT },
        )}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="min-w-0">
          <Field label={L("Manufacturer max (ft, if known)", "מקסימום יצרן (רגל, אם ידוע)")}>
            <NumberInput
              value={run.manufacturerMaxFt ?? 0}
              placeholder="35"
              onChange={(v) => setRun({ manufacturerMaxFt: v > 0 ? v : null })}
            />
          </Field>
        </div>
        <div className="min-w-0">
          <Field label={L("Diameter (in)", "קוטר (אינץ')")}>
            <NumberInput value={run.diameterIn} onChange={(v) => setRun({ diameterIn: Math.max(0, v) })} />
          </Field>
        </div>
      </div>
      {run.diameterIn > 0 && run.diameterIn !== 4 ? (
        <p className="text-xs font-semibold text-warn">
          {L("Code calls for a 4 in. duct. Mark the size item below.", "התקן דורש תעלה של 4 אינץ'. סמנו את פריט הקוטר למטה.")}
        </p>
      ) : null}
      <div>
        <p className="mb-1.5 text-sm font-medium text-muted">{L("Concealed duct material", "חומר התעלה הסמויה")}</p>
        <Segment
          value={run.material}
          label={L("Concealed duct material", "חומר התעלה הסמויה")}
          options={MATERIAL_OPTIONS.map((id) => ({ id, label: materialLabel[id] }))}
          onChange={(material) => {
            const answers = { ...insp.answers };
            // Foil or vinyl hidden in the wall answers the material item on its own.
            if (material === "foil" || material === "vinyl") answers["mat-rigid"] = "fail";
            else if (material === "rigid" && answers["mat-rigid"] === "fail") delete answers["mat-rigid"];
            save({ ...insp, answers, run: { ...run, material } });
          }}
        />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Checklist                                                           */
/* ------------------------------------------------------------------ */

function GroupBlock({
  group,
  insp,
  lang,
  isGas,
  onAnswer,
  onNote,
  onAll,
}: {
  group: InspectionGroup;
  insp: Inspection;
  lang: UiLang;
  isGas: boolean;
  onAnswer: (id: string, answer: InspectionAnswer) => void;
  onNote: (id: string, note: string) => void;
  onAll: (answer: InspectionAnswer) => void;
}) {
  const L = useTx();
  const items = itemsIn(group.id);
  if (!items.length) return null;
  const answered = items.filter((item) => insp.answers[item.id]).length;
  const notApplicable = (group.gasOnly && !isGas) || group.id === "booster";

  return (
    <div className="min-w-0">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold">
          {group.name[lang]}{" "}
          <span className="font-mono text-xs font-normal text-faint">
            {answered}/{items.length}
          </span>
        </h3>
        <div className="flex gap-1">
          <Btn size="sm" tone="ghost" onClick={() => onAll("pass")}>
            {L("All pass", "הכול עובר")}
          </Btn>
          {notApplicable ? (
            <Btn size="sm" tone="ghost" onClick={() => onAll("na")}>
              {L("All N/A", "הכול לא רלוונטי")}
            </Btn>
          ) : null}
        </div>
      </div>
      {group.gasOnly && !isGas ? (
        <p className="mb-2 text-xs text-faint">{L("This visit is not a gas dryer.", "בביקור הזה המייבש אינו גז.")}</p>
      ) : null}
      <ul className="space-y-2">
        {items.map((item) => (
          <ItemRow
            key={item.id}
            item={item}
            lang={lang}
            answer={insp.answers[item.id]}
            note={insp.notes[item.id] ?? ""}
            onAnswer={(answer) => onAnswer(item.id, answer)}
            onNote={(note) => onNote(item.id, note)}
          />
        ))}
      </ul>
    </div>
  );
}

const SEVERITY_TONE: Record<Severity, "danger" | "warn" | "plain"> = { hazard: "danger", major: "warn", minor: "plain" };

function ItemRow({
  item,
  lang,
  answer,
  note,
  onAnswer,
  onNote,
}: {
  item: InspectionItem;
  lang: UiLang;
  answer: InspectionAnswer | undefined;
  note: string;
  onAnswer: (answer: InspectionAnswer) => void;
  onNote: (note: string) => void;
}) {
  const L = useTx();
  const options: { id: InspectionAnswer; label: string; on: string }[] = [
    { id: "pass", label: L("Pass", "עובר"), on: "border-ok bg-ok-soft text-ok" },
    { id: "fail", label: L("Fail", "נכשל"), on: "border-danger bg-danger-soft text-danger" },
    { id: "na", label: L("N/A", "לא רלוונטי"), on: "border-fg/40 bg-surface-3 text-fg" },
  ];
  return (
    <li
      className={cn(
        "rounded-lg border p-3",
        answer === "fail" ? "border-danger/60 bg-danger-soft/40" : answer === "na" ? "border-line opacity-70" : "border-line bg-bg",
      )}
    >
      <div className="flex items-start gap-2">
        <p className="min-w-0 flex-1 text-sm font-semibold">{item.text[lang]}</p>
        <Badge tone={SEVERITY_TONE[item.severity]}>{SEVERITY_LABEL[item.severity][lang]}</Badge>
      </div>
      <p className="mt-1 text-xs text-muted">{item.why[lang]}</p>
      <div role="group" aria-label={item.text[lang]} className="mt-2 grid grid-cols-3 gap-1.5">
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={answer === option.id}
            onClick={() => onAnswer(option.id)}
            className={cn(
              "min-h-12 rounded-lg border text-sm font-bold transition-colors",
              answer === option.id ? option.on : "border-line bg-surface-2 text-muted",
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
      {answer === "fail" ? (
        <div className="mt-2 space-y-1.5">
          <input
            className={cn(controlClass, "h-11 text-sm")}
            value={note}
            placeholder={L("What and where (optional)", "מה ואיפה (לא חובה)")}
            aria-label={L("Note", "הערה")}
            onChange={(event) => onNote(event.target.value)}
          />
          <p className="flex items-start gap-1.5 text-xs text-fg">
            <Wrench className="mt-0.5 size-3.5 shrink-0 text-accent" />
            <span>{item.fix[lang]}</span>
          </p>
        </div>
      ) : null}
    </li>
  );
}

/* ------------------------------------------------------------------ */
/* Summary                                                             */
/* ------------------------------------------------------------------ */

function Summary({ insp, score, lang }: { insp: Inspection; score: InspectionScore; lang: UiLang }) {
  const L = useTx();
  const job = useDvs((state) => state.job);
  const settings = useDvs((state) => state.settings);
  const suggested = suggestedAddonIds(insp, job.catalogOn);
  const addons = score.failures.flatMap((f) => f.addons).filter((a, i, list) => list.findIndex((b) => b.id === a.id) === i);
  const text = inspectionSummary(insp, lang, {
    clientName: job.clientName,
    address: job.clientAddress,
    business: settings.businessName,
  });
  const tone = score.verdict === "unsafe" ? "danger" : score.verdict === "needs-work" ? "warn" : "ok";
  const box = { danger: "border-danger bg-danger-soft", warn: "border-warn bg-warn-soft", ok: "border-ok bg-ok-soft" }[tone];
  const ink = { danger: "text-danger", warn: "text-warn", ok: "text-ok" }[tone];

  return (
    <div className={cn("space-y-3 rounded-xl border p-4", box)}>
      <div className="flex items-center gap-4">
        <div className={cn("grid size-16 shrink-0 place-items-center rounded-xl border-2 bg-surface font-mono text-3xl font-black", ink)}>
          {score.answered ? score.grade : "–"}
        </div>
        <div className="min-w-0">
          <p className={cn("font-extrabold", ink)}>{score.answered ? VERDICT_LABEL[score.verdict][lang] : L("Nothing checked yet", "עוד לא נבדק דבר")}</p>
          <p className="text-sm text-muted">
            {L("Score {s}/100 · {a} of {t} checked", "ציון {s}/100 · נבדקו {a} מתוך {t}", {
              s: score.score,
              a: score.answered,
              t: score.total,
            })}
          </p>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2 text-center">
        <Count label={L("Hazards", "סכנות")} value={score.hazards} tone={score.hazards ? "text-danger" : "text-fg"} />
        <Count label={L("Major", "חמורים")} value={score.majors} tone={score.majors ? "text-warn" : "text-fg"} />
        <Count label={L("Minor", "קלים")} value={score.minors} tone="text-fg" />
      </div>

      {addons.length ? (
        <div className="rounded-lg bg-surface p-3">
          <p className="mb-1.5 text-xs font-bold tracking-widest text-muted uppercase">{L("Suggested fixes", "תיקונים מוצעים")}</p>
          <ul className="space-y-1 text-sm">
            {addons.map((addon) => (
              <li key={addon.id} className="flex items-start justify-between gap-3">
                <span className="min-w-0">{addon.name[lang]}</span>
                <span className="shrink-0 font-mono font-semibold" dir="ltr">
                  {job.catalogOn.includes(addon.id) ? L("on quote", "בהצעה") : money(job.priceOverrides[addon.id] ?? addon.price)}
                </span>
              </li>
            ))}
          </ul>
          <Btn
            tone="accent"
            className="mt-3 w-full"
            disabled={suggested.length === 0}
            onClick={() => {
              const current = useDvs.getState().job.catalogOn;
              useDvs.getState().patch({ catalogOn: [...current, ...suggested.filter((id) => !current.includes(id))] });
              toast.success(L("Added {n} to the quote", "נוספו {n} להצעה", { n: suggested.length }));
            }}
          >
            {suggested.length ? L("Add suggested fixes to the quote", "הוסף תיקונים מוצעים להצעה") : L("All fixes are on the quote", "כל התיקונים כבר בהצעה")}
          </Btn>
        </div>
      ) : null}

      <div className="grid grid-cols-3 gap-2">
        <Btn
          onClick={async () => {
            const ok = await copyText(text);
            if (ok) toast.success(L("Summary copied", "הסיכום הועתק"));
            else toast.error(L("Could not copy", "ההעתקה נכשלה"));
          }}
        >
          <Copy className="size-4" />
          {L("Copy", "העתק")}
        </Btn>
        <a
          href={whatsappUrl(job.clientPhone, text)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-11 min-w-0 items-center justify-center gap-1.5 rounded-lg border border-line bg-surface-2 px-2 text-sm font-bold"
        >
          <WhatsAppIcon className="size-4" />
          WhatsApp
        </a>
        <Btn onClick={() => openDocs("inspection", { jobId: job.id })}>
          <FileText className="size-4" />
          {L("Report", "דוח")}
        </Btn>
      </div>
    </div>
  );
}

function Count({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="rounded-lg bg-surface px-2 py-2">
      <p className={cn("font-mono text-xl font-bold", tone)}>{value}</p>
      <p className="text-[11px] font-bold tracking-wide text-faint uppercase">{label}</p>
    </div>
  );
}
