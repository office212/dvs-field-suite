import { ArrowLeftRight, Spline, Thermometer, X } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { ductLimit, formatISODate, LINT_CARRY_FPM, targetCfm, traverseAverage } from "@/lib/dvs/calc";
import { diagramCounts, hasPieces, visitPatch } from "@/lib/dvs/diagram";
import { t } from "@/lib/dvs/i18n";
import { jobMetrics, narrative } from "@/lib/dvs/report";
import { useDvs } from "@/lib/dvs/store";
import { useTx } from "@/lib/dvs/tx";
import type { Job, Unit } from "@/lib/dvs/types";
import { Section, Segment, Stepper } from "../ui";
import { airHints, exhaustTone, pressureTone, readingHistory } from "./logic";
import { DraftInput, MiniCount, Note, Sparkline, Tile, useLang } from "./shared";

export function AirPanel() {
  const lang = useLang();
  const L = useTx();
  const job = useDvs((state) => state.job);
  const patch = useDvs((state) => state.patch);
  const setUnit = useDvs((state) => state.setUnit);
  const setReading = useDvs((state) => state.setReading);
  const bumpReading = useDvs((state) => state.bumpReading);
  const setCount = useDvs((state) => state.setCount);
  const metrics = jobMetrics(job);
  const limitFt = ductLimit(job);
  const within = metrics.ded <= limitFt;
  const barMax = Math.max(50, limitFt * 1.4);
  const units: Unit[] = ["CFM", "MPH", "km/h", "FPM"];
  const hints = airHints(job);
  const target = targetCfm(metrics.ded);
  const cfmTone = metrics.afterCfm <= 0 ? undefined : metrics.afterCfm >= target.min ? "ok" : metrics.afterCfm >= 80 ? "warn" : "danger";
  const fpmTone = metrics.after.fpm <= 0 ? undefined : metrics.after.fpm >= LINT_CARRY_FPM ? "ok" : "warn";
  const diagramFt = hasPieces(job.diagram) ? diagramCounts(job.diagram) : null;
  const diagramDiffers =
    diagramFt && (Math.round(diagramFt.straightFt) !== job.ductFeet || diagramFt.elbows90 !== job.elbows90 || diagramFt.elbows45 !== job.elbows45);

  return (
    <Section title={t(lang, "airTitle")}>
      <Segment label={t(lang, "readings")} value={job.unit} onChange={setUnit} options={units.map((unit) => ({ id: unit, label: unit }))} />
      <p className="mt-1.5 text-xs text-faint">{L("Switching units converts the numbers you already typed.", "החלפת יחידה ממירה את המספרים שכבר הוקלדו.")}</p>
      {job.readingsAreSample ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
          <span className="flex-1">{t(lang, "sampleHint")}</span>
          <button
            type="button"
            className="min-h-10 rounded-lg border border-warn px-3 text-xs font-bold"
            onClick={() => patch({ airBefore: 0, airAfter: 0, traverse: [], readingsAreSample: false })}
          >
            {L("Clear sample readings", "נקה קריאות לדוגמה")}
          </button>
        </div>
      ) : null}
      <div className="mt-4 grid items-end gap-3 sm:grid-cols-[1fr_auto_1fr]">
        <Stepper
          label={t(lang, "before")}
          value={job.airBefore}
          tone="danger"
          onChange={(value) => setReading("airBefore", value)}
          onBump={(dir) => bumpReading("airBefore", dir)}
        />
        <button
          type="button"
          className="press mx-auto -my-1 grid size-11 place-items-center rounded-full sm:my-0 border border-line bg-surface-2 text-muted hover:text-fg disabled:opacity-30"
          aria-label={L("Swap before and after", "החלף בין לפני ואחרי")}
          title={L("Swap before and after", "החלף בין לפני ואחרי")}
          disabled={!(job.airBefore > 0 || job.airAfter > 0)}
          onClick={() => {
            patch({ airBefore: job.airAfter, airAfter: job.airBefore, readingsAreSample: false });
            toast(L("Swapped before and after", "לפני ואחרי הוחלפו"));
          }}
        >
          <ArrowLeftRight className="size-4 sm:rotate-0" />
        </button>
        <Stepper
          label={t(lang, "after")}
          value={job.airAfter}
          tone="ok"
          onChange={(value) => setReading("airAfter", value)}
          onBump={(dir) => bumpReading("airAfter", dir)}
        />
      </div>
      {hints.map((hint, i) => (
        <Note key={i} tone={hint.tone} className="mt-2">
          {L(hint.text.en, hint.text.he)}
        </Note>
      ))}

      <TraverseBlock />

      <AirGauge pct={metrics.pct} afterCfm={metrics.afterCfm} targetCfm={target.min} label={t(lang, "recovery")} restored={t(lang, "restored")} />
      <TargetLine job={job} ded={metrics.ded} afterCfm={metrics.afterCfm} target={target} />

      <p className="mt-3 text-sm text-muted">{narrative(job, lang)}</p>
      <p className="mt-1 text-xs text-faint">{t(lang, "normalized")}</p>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <Tile label="CFM" value={String(metrics.after.cfm)} tone={cfmTone} />
        <Tile label="FPM" value={String(metrics.after.fpm)} tone={fpmTone} />
        <Tile label="MPH" value={String(metrics.after.mph)} />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted">{t(lang, "status")}</span>
        <span className={cn("rounded-lg px-3 py-1.5 text-sm font-bold", metrics.safety === "restricted" ? "bg-danger-soft text-danger" : "bg-ok-soft text-ok")}>
          {t(lang, metrics.safety)}
        </span>
        <span
          className={cn(
            "rounded-lg px-3 py-1.5 text-sm font-semibold",
            metrics.band === "critical" || metrics.band === "poor"
              ? "bg-danger-soft text-danger"
              : metrics.band === "marginal"
                ? "bg-warn-soft text-warn"
                : "bg-ok-soft text-ok",
          )}
        >
          {t(lang, metrics.band)}
        </span>
      </div>
      <p className={cn("mt-2 text-sm", metrics.after.fpm < LINT_CARRY_FPM ? "text-warn" : "text-muted")}>
        {metrics.after.fpm < LINT_CARRY_FPM ? t(lang, "lintWarn") : t(lang, "lintOk")}
      </p>
      {job.dryer === "gas" && metrics.afterCfm < 80 ? (
        <p className="mt-3 rounded-lg border border-danger bg-danger-soft px-3 py-3 text-sm text-fg" role="alert">
          {t(lang, "gasWarn")}
        </p>
      ) : null}
      {job.dryer === "gas" ? (
        <div className="mt-3 max-w-56">
          <MiniCount label={t(lang, "coPpm")} hint="ppm" value={job.coPpm} onChange={(value) => patch({ coPpm: value })} />
          {job.coPpm >= 35 ? (
            <Note tone="danger">{L("35 ppm or more: stop, ventilate, and shut off the dryer. Advise a gas technician.", "35 ppm ומעלה: לעצור, לאוורר ולכבות את המייבש. להמליץ על טכנאי גז.")}</Note>
          ) : job.coPpm >= 9 ? (
            <Note tone="warn">{L("Above 9 ppm in living space. Recommend a CO alarm and a burner check.", "מעל 9 ppm בחלל מגורים. להמליץ על גלאי CO ובדיקת מבער.")}</Note>
          ) : null}
        </div>
      ) : null}

      <ExtraMeasurements job={job} />

      <div className="mt-5 border-t border-line pt-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-fg">{t(lang, "dedTitle")}</h3>
          <span className={cn("rounded-lg px-2 py-1 text-xs font-bold", within ? "bg-ok-soft text-ok" : "bg-warn-soft text-warn")}>
            {metrics.ded} {t(lang, "ft")} · {within ? t(lang, "pass") : t(lang, "longRun")}
          </span>
        </div>
        {diagramDiffers && diagramFt ? (
          <button
            type="button"
            className="press mb-3 flex min-h-11 w-full items-center gap-2 rounded-lg border border-accent bg-accent-soft px-3 text-start text-sm"
            onClick={() => {
              if (!job.diagram) return;
              patch(visitPatch(job, job.diagram));
              toast.success(L("Run filled from the sketch", "הקו מולא מהשרטוט"));
            }}
          >
            <Spline className="size-4 shrink-0 text-accent" />
            <span className="flex-1">
              {L("Use the sketch: {ft} ft, {e90}×90°, {e45}×45°", "השתמש בשרטוט: {ft} רגל, {e90}×90°, {e45}×45°", {
                ft: Math.round(diagramFt.straightFt),
                e90: diagramFt.elbows90,
                e45: diagramFt.elbows45,
              })}
            </span>
          </button>
        ) : null}
        <div className="grid grid-cols-3 gap-2">
          <MiniCount label={t(lang, "pipe")} hint={t(lang, "ft")} value={job.ductFeet} onChange={(value) => setCount("ductFeet", value)} />
          <MiniCount label={t(lang, "e90")} hint={t(lang, "each5")} value={job.elbows90} onChange={(value) => setCount("elbows90", value)} />
          <MiniCount label={t(lang, "e45")} hint={t(lang, "each25")} value={job.elbows45} onChange={(value) => setCount("elbows45", value)} />
        </div>
        <div className="mt-2 max-w-56">
          <MiniCount label={t(lang, "mfrLimit")} hint={t(lang, "ft")} value={job.limitFt} onChange={(value) => patch({ limitFt: Math.max(1, Math.round(value) || 35) })} />
        </div>
        <div
          className="relative mt-4 h-3 overflow-hidden rounded-full bg-surface-3"
          role="meter"
          aria-label={t(lang, "dedTitle")}
          aria-valuemin={0}
          aria-valuemax={Math.round(barMax)}
          aria-valuenow={metrics.ded}
        >
          <div
            className={cn("absolute inset-y-0 start-0 rounded-full transition-[width] duration-300", within ? "bg-ok" : "bg-warn")}
            style={{ width: `${Math.min(100, (metrics.ded / barMax) * 100)}%` }}
          />
          <div className="absolute inset-y-0 w-px bg-fg" style={{ insetInlineStart: `${Math.min(100, (limitFt / barMax) * 100)}%` }} />
        </div>
        <div className="mt-1 flex justify-between text-xs text-faint">
          <span>0</span>
          <span>
            {limitFt} {t(lang, "ft")} · {t(lang, "limit")}
          </span>
          <span>{Math.round(barMax)}</span>
        </div>
        {!within ? (
          <Note tone="warn">
            {L("{n} ft over the limit. A booster fan or a shorter re-route would fix it.", "{n} רגל מעל המגבלה. מאוורר מגבר או מסלול קצר יותר יפתרו זאת.", {
              n: Math.round((metrics.ded - limitFt) * 10) / 10,
            })}
          </Note>
        ) : null}
        <p className="mt-2 text-xs text-faint">{t(lang, "codeNote")}</p>
      </div>
    </Section>
  );
}

/** Target airflow for this run, and this client's after-cleaning readings over the years. */
function TargetLine({ job, ded, afterCfm, target }: { job: Job; ded: number; afterCfm: number; target: { min: number; expected: number } }) {
  const L = useTx();
  const lang = useLang();
  const archive = useDvs((state) => state.archive);
  const history = useMemo(() => readingHistory(job, archive), [job, archive]);
  const locale = lang === "he" ? "he-IL" : "en-US";
  const prev = history.length > 1 ? history[history.length - 2] : null;
  return (
    <div className="mt-2 grid gap-2 sm:grid-cols-2">
      <div className="rounded-lg border border-line bg-bg px-3 py-2">
        <p className="text-[11px] font-bold tracking-[0.12em] text-faint uppercase">{L("Target for this run", "יעד לקו הזה")}</p>
        <p className="tabular mt-0.5 font-mono text-sm">
          ≥ {target.min} CFM · {L("expect ~{n}", "צפוי ~{n}", { n: target.expected })}
        </p>
        <p className="text-xs text-muted">
          {afterCfm <= 0
            ? L("For {ded} ft equivalent, 4 in duct.", "ל-{ded} רגל שקולה, תעלה 4 אינץ'.", { ded })
            : afterCfm >= target.expected
              ? L("At or above what this run can do.", "ברמה של מה שהקו הזה יכול לתת.")
              : afterCfm >= target.min
                ? L("Good. {n} CFM short of the best this run can do.", "טוב. חסרים {n} CFM למיטב של הקו.", { n: Math.round(target.expected - afterCfm) })
                : L("Below target. Check the cap, transition and lint trap.", "מתחת ליעד. בדוק מכסה, צינור מעבר ומסנן.")}
        </p>
      </div>
      <div className="rounded-lg border border-line bg-bg px-3 py-2">
        <p className="text-[11px] font-bold tracking-[0.12em] text-faint uppercase">{L("This client over time", "הלקוח לאורך זמן")}</p>
        {history.length > 1 ? (
          <div className="mt-0.5 flex items-center justify-between gap-2">
            <Sparkline points={history.map((point) => point.cfm)} label={history.map((point) => `${point.date}: ${point.cfm} CFM`).join(", ")} />
            {prev ? (
              <p className="text-end text-xs text-muted">
                {formatISODate(prev.date, locale)}
                <br />
                <span className="font-mono font-bold text-fg">{prev.cfm} CFM</span>
              </p>
            ) : null}
          </div>
        ) : (
          <p className="mt-0.5 text-xs text-muted">{L("No earlier readings yet. Next year's visit will show the trend here.", "אין עדיין קריאות קודמות. בביקור הבא תופיע כאן המגמה.")}</p>
        )}
      </div>
    </div>
  );
}

/** Static pressure, exhaust temperature and the lint trap: optional, all go on the report when filled. */
function ExtraMeasurements({ job }: { job: Job }) {
  const L = useTx();
  const patch = useDvs((state) => state.patch);
  const sp = job.staticPressure ?? 0;
  const exhaust = job.exhaustTempF ?? 0;
  const room = job.roomTempF ?? 0;
  const pTone = pressureTone(sp);
  const eTone = exhaustTone(exhaust);
  const rise = exhaust > 0 && room > 0 ? Math.round(exhaust - room) : null;
  const traps = [
    { id: "clean" as const, label: L("Clean", "נקי") },
    { id: "linty" as const, label: L("Linty", "מלא מוך") },
    { id: "clogged" as const, label: L("Clogged", "סתום") },
    { id: "torn" as const, label: L("Torn", "קרוע") },
  ];
  const field = "h-12 w-full rounded-lg border border-line bg-bg px-2 text-center font-mono text-base";
  return (
    <div className="mt-5 border-t border-line pt-4">
      <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold">
        <Thermometer className="size-4 text-accent" />
        {L("More measurements", "מדידות נוספות")}
      </h3>
      <p className="mb-3 text-xs text-faint">{L("Optional. Anything you fill in goes on the report.", "לא חובה. כל מה שתמלא יופיע בדו״ח.")}</p>
      <div className="grid grid-cols-3 gap-2">
        <label className="block">
          <span className="block text-xs font-medium text-muted">{L("Static pressure", "לחץ סטטי")}</span>
          <span className="block text-xs text-faint">in. w.c.</span>
          <DraftInput blankZero className={cn(field, "mt-1", pTone === "warn" && "border-warn", pTone === "danger" && "border-danger")} value={sp} onChange={(n) => patch({ staticPressure: Math.max(0, Math.min(5, Math.round(n * 100) / 100)) })} placeholder="0.45" />
        </label>
        <label className="block">
          <span className="block text-xs font-medium text-muted">{L("Exhaust temp", "טמפ' פליטה")}</span>
          <span className="block text-xs text-faint">°F</span>
          <DraftInput blankZero numeric className={cn(field, "mt-1", eTone === "warn" && "border-warn", eTone === "danger" && "border-danger")} value={exhaust} onChange={(n) => patch({ exhaustTempF: Math.max(0, Math.min(400, Math.round(n))) })} placeholder="135" />
        </label>
        <label className="block">
          <span className="block text-xs font-medium text-muted">{L("Room temp", "טמפ' חדר")}</span>
          <span className="block text-xs text-faint">°F</span>
          <DraftInput blankZero numeric className={cn(field, "mt-1")} value={room} onChange={(n) => patch({ roomTempF: Math.max(0, Math.min(130, Math.round(n))) })} placeholder="70" />
        </label>
      </div>
      {pTone === "danger" ? (
        <Note tone="danger">{L("Over 1.0 in. w.c.: the run is badly restricted or far too long.", "מעל 1.0 אינץ' מים: הקו חסום מאוד או ארוך מדי.")}</Note>
      ) : pTone === "warn" ? (
        <Note tone="warn">{L("Above 0.6 in. w.c., the max most dryer makers allow.", "מעל 0.6 אינץ' מים, המקסימום שרוב היצרנים מתירים.")}</Note>
      ) : pTone === "ok" ? (
        <Note tone="ok">{L("Within the usual 0.6 in. w.c. maximum.", "בתוך מקסימום 0.6 אינץ' מים המקובל.")}</Note>
      ) : null}
      {eTone === "danger" || eTone === "warn" ? (
        <Note tone={eTone}>{L("Exhaust this hot means the dryer is working against a restriction. Re-test after cleaning.", "פליטה חמה כל כך פירושה שהמייבש עובד מול חסימה. מדוד שוב אחרי הניקוי.")}</Note>
      ) : null}
      {rise !== null ? (
        <p className="mt-1.5 text-xs text-muted">
          {L("Temperature rise", "עליית טמפרטורה")}: <span className={cn("font-mono font-bold", rise > 90 ? "text-warn" : "text-fg")}>{rise}°F</span>
          {rise > 90 ? ` · ${L("high, check airflow", "גבוה, בדוק זרימה")}` : ""}
        </p>
      ) : null}
      <div className="mt-3">
        <p className="mb-1.5 text-xs font-medium text-muted">{L("Lint trap", "מסנן מוך")}</p>
        <div className="flex flex-wrap items-center gap-1">
          <Segment label={L("Lint trap", "מסנן מוך")} value={job.lintTrap ?? ""} onChange={(id) => patch({ lintTrap: id })} options={traps} />
          {job.lintTrap ? (
            <button type="button" className="grid size-11 place-items-center rounded-lg text-faint hover:text-fg" aria-label={L("Clear lint trap", "נקה מצב מסנן")} onClick={() => patch({ lintTrap: "" })}>
              <X className="size-4" />
            </button>
          ) : null}
        </div>
        {job.lintTrap === "clogged" ? <Note tone="info">{L("Dryer-sheet film: wash the screen with warm soapy water and a soft brush.", "שכבת מרכך: לשטוף את הרשת במים חמים וסבון עם מברשת רכה.")}</Note> : null}
        {job.lintTrap === "torn" ? <Note tone="warn">{L("A torn screen lets lint straight into the duct. Recommend a new one.", "רשת קרועה מכניסה מוך ישר לתעלה. להמליץ על חדשה.")}</Note> : null}
      </div>
    </div>
  );
}

/** Extra after-cleaning points (center, edges, second hole…) and their average. */
function TraverseBlock() {
  const L = useTx();
  const job = useDvs((state) => state.job);
  const addTraverse = useDvs((state) => state.addTraverse);
  const removeTraverse = useDvs((state) => state.removeTraverse);
  const setReading = useDvs((state) => state.setReading);
  const [draft, setDraft] = useState("");
  const avg = traverseAverage(job);
  const points = [job.airAfter, ...job.traverse].filter((n) => n > 0);
  const spread = points.length > 1 ? Math.max(...points) - Math.min(...points) : 0;
  return (
    <div className="mt-3 rounded-lg border border-line bg-bg p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold">{L("Extra after readings", "קריאות נוספות אחרי")}</p>
        {job.traverse.length ? (
          <p className="font-mono text-xs text-muted" dir="ltr">
            avg {avg} {job.unit} · spread {Math.round(spread * 10) / 10} · n={points.length}
          </p>
        ) : (
          <p className="text-xs text-faint">{L("Optional: average several points", "לא חובה: ממוצע של כמה נקודות")}</p>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5" dir="ltr">
        {job.traverse.map((value, index) => (
          <button
            key={index}
            type="button"
            onClick={() => removeTraverse(index)}
            className="inline-flex h-11 items-center gap-1 rounded-md border border-line bg-surface px-2.5 font-mono text-sm"
            aria-label={`${L("Remove", "הסר")} ${value}`}
          >
            {value}
            <X className="size-3 text-faint" />
          </button>
        ))}
        <form
          className="flex gap-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            const value = Number(draft.replace(",", "."));
            if (!(value > 0)) return;
            if (job.traverse.length >= 12) {
              toast(L("Twelve points is the most a traverse keeps.", "אפשר לשמור עד 12 נקודות מדידה."));
              return;
            }
            addTraverse(value);
            setDraft("");
          }}
        >
          <input
            inputMode="decimal"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={job.unit}
            enterKeyHint="done"
            aria-label={L("Extra reading", "מדידה נוספת")}
            className="h-11 w-24 rounded-md border border-line bg-surface px-2 text-center font-mono text-base"
          />
          <button type="submit" className="h-11 min-w-11 rounded-md bg-surface-3 px-3 text-base font-bold" aria-label={L("Add reading", "הוסף מדידה")} disabled={!(Number(draft.replace(",", ".")) > 0)}>
            +
          </button>
        </form>
        {job.traverse.length ? (
          <button
            type="button"
            className="h-11 rounded-md border border-accent px-3 text-xs font-bold text-accent"
            onClick={() => {
              setReading("airAfter", avg);
              useDvs.getState().patch({ traverse: [] });
              toast.success(L("After reading set to the average", "קריאת אחרי עודכנה לממוצע"));
            }}
          >
            {L("Use average", "השתמש בממוצע")}
          </button>
        ) : null}
      </div>
    </div>
  );
}

function AirGauge({ pct, afterCfm, targetCfm, label, restored }: { pct: number | null; afterCfm: number; targetCfm: number; label: string; restored: string }) {
  const ratio = Math.min(1, Math.max(0.04, afterCfm / 200));
  const length = 251.3;
  const offset = length * (1 - ratio);
  const text = pct === null ? restored : `${pct > 0 ? "+" : ""}${pct}%`;
  // Target tick on the arc (0 → 200 CFM maps to 180° → 0°).
  const angle = Math.PI * (1 - Math.min(1, targetCfm / 200));
  const tx1 = 100 + Math.cos(angle) * 68;
  const ty1 = 100 - Math.sin(angle) * 68;
  const tx2 = 100 + Math.cos(angle) * 92;
  const ty2 = 100 - Math.sin(angle) * 92;
  const tone = pct === null ? "text-ok" : pct < 0 ? "text-danger" : pct === 0 ? "text-muted" : "text-ok";
  return (
    <div className="relative mx-auto mt-3 h-36 w-full max-w-xs" role="img" aria-label={`${label}: ${text}, ${Math.round(afterCfm)} CFM`}>
      <svg viewBox="0 0 200 120" className="h-full w-full" aria-hidden="true">
        <path d="M 20 100 A 80 80 0 0 1 180 100" fill="none" stroke="var(--color-surface-3)" strokeWidth="14" strokeLinecap="round" />
        <path
          d="M 20 100 A 80 80 0 0 1 180 100"
          fill="none"
          stroke="url(#dvsGauge)"
          strokeWidth="14"
          strokeLinecap="round"
          strokeDasharray={length}
          strokeDashoffset={offset}
          style={{ transition: "stroke-dashoffset 600ms var(--ease-out-soft)" }}
        />
        <line x1={tx1} y1={ty1} x2={tx2} y2={ty2} stroke="var(--color-navy)" strokeWidth="2.5" strokeLinecap="round" />
        <defs>
          <linearGradient id="dvsGauge" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="var(--color-danger)" />
            <stop offset="55%" stopColor="var(--color-warn)" />
            <stop offset="100%" stopColor="var(--color-ok)" />
          </linearGradient>
        </defs>
      </svg>
      <div className="absolute inset-x-0 bottom-1 text-center">
        <div className={cn("tabular font-mono text-3xl font-bold", tone)}>{text}</div>
        <div className="text-xs font-semibold tracking-wide text-muted uppercase">{label}</div>
      </div>
    </div>
  );
}
