import { useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { equivalentLength, flowBand, toCfm } from "@/lib/dvs/calc";
import { buzz, useDvs } from "@/lib/dvs/store";
import { useTx } from "@/lib/dvs/tx";
import { CO_BANDS, coLevel, fireRisk, ladder, type AirBand, type CoLevel, type FireFactor, type HoseKind } from "@/lib/dvs/toolbox";
import { Btn, Segment } from "../ui";
import { Check, CopyBtn, Explain, grid2, Num, Result, Row } from "./kit";

type L = ReturnType<typeof useTx>;

/* ------------------------------------------------------------------ */
/* Lint fire risk                                                      */
/* ------------------------------------------------------------------ */

function factorText(L: L, key: FireFactor["key"]) {
  switch (key) {
    case "years":
      return L("Time since the last cleaning", "זמן מאז הניקוי האחרון");
    case "hose":
      return L("Ribbed foil or vinyl hose traps lint", "צינור גמיש מצולע (פויל/ויניל) לוכד מוך");
    case "length":
      return L("Run longer than the maker allows", "תוואי ארוך מהמותר");
    case "guard":
      return L("Screen or bird guard at the cap catches lint", "רשת או מגן ציפורים ביציאה עוצרים מוך");
    case "air":
      return L("Weak airflow lets lint settle", "זרימה חלשה משאירה מוך בצינור");
    case "people":
      return L("Large household, many loads", "משק בית גדול, הרבה כביסות");
  }
}

const LEVEL_TONE = { low: "ok", moderate: "warn", high: "danger", severe: "danger" } as const;

export function FireTool() {
  const L = useTx();
  const job = useDvs((state) => state.job);
  const [years, setYears] = useState(2);
  const [hose, setHose] = useState<HoseKind>("foil");
  const [over, setOver] = useState(0);
  const [guard, setGuard] = useState(false);
  const [band, setBand] = useState<AirBand>("unknown");
  const [people, setPeople] = useState(4);
  const r = fireRisk({ yearsSinceCleaning: years, hose, overLimitFt: over, birdGuard: guard, band, people });

  const levelName = {
    low: L("Low", "נמוך"),
    moderate: L("Moderate", "בינוני"),
    high: L("High", "גבוה"),
    severe: L("Severe", "חמור"),
  }[r.level];

  function fromVisit() {
    setOver(Math.max(0, Math.round(equivalentLength(job) - (job.limitFt || 35))));
    if (job.airBefore > 0) setBand(flowBand(toCfm(job.airBefore, job.unit)));
    // Hazard ids from content.ts: h3 = foil/vinyl hose, h5 = screen trapping lint.
    if (job.hazards.includes("h5")) setGuard(true);
    if (job.hazards.includes("h3") && hose === "rigid") setHose("foil");
  }

  // Customer text stays in English: it is pasted into messages and reports.
  const levelEn = { low: "low", moderate: "moderate", high: "high", severe: "severe" }[r.level];
  const reasonsEn: Record<FireFactor["key"], string> = {
    years: `${years} year(s) since the last cleaning`,
    hose: hose === "vinyl" ? "a vinyl hose behind the dryer" : "a ribbed foil hose behind the dryer",
    length: `a vent run about ${over} ft longer than the maker allows`,
    guard: "a screen at the outside cap that catches lint",
    air: "weak airflow at the outside cap",
    people: `a busy household of ${people}`,
  };
  const text =
    `Lint fire risk check: ${r.score}/100 (${levelEn}).` +
    (r.factors.length ? ` Main reasons: ${r.factors.map((f) => reasonsEn[f.key]).join("; ")}.` : "") +
    " Clothes dryers cause thousands of home fires a year, and the leading cause is failure to clean. A clean, short, rigid vent dries faster and runs cooler.";

  return (
    <div className="space-y-4">
      <div className={grid2}>
        <Num label={L("Years since cleaning", "שנים מאז ניקוי")} value={years} onChange={setYears} step={0.5} />
        <Num label={L("People at home", "נפשות בבית")} value={people} onChange={(n) => setPeople(Math.round(n))} step={1} />
        <Num label={L("Feet over the limit", "רגל מעל המגבלה")} suffix="ft" value={over} onChange={setOver} />
      </div>
      <div>
        <p className="mb-1.5 text-sm font-medium text-muted">{L("Hose behind the dryer", "צינור מאחורי המייבש")}</p>
        <Segment
          value={hose}
          onChange={setHose}
          options={[
            { id: "rigid", label: L("Rigid / semi-rigid", "קשיח / חצי קשיח") },
            { id: "foil", label: L("Foil flex", "פויל גמיש") },
            { id: "vinyl", label: L("Vinyl / plastic", "ויניל / פלסטיק") },
          ]}
        />
      </div>
      <div>
        <p className="mb-1.5 text-sm font-medium text-muted">{L("Airflow before cleaning", "זרימה לפני ניקוי")}</p>
        <Segment
          value={band}
          onChange={setBand}
          options={[
            { id: "unknown", label: L("Not measured", "לא נמדד") },
            { id: "critical", label: L("Critical", "קריטי") },
            { id: "poor", label: L("Poor", "חלש") },
            { id: "marginal", label: L("Marginal", "גבולי") },
            { id: "good", label: L("Good", "טוב") },
            { id: "excellent", label: L("Excellent", "מצוין") },
          ]}
        />
      </div>
      <Check label={L("Screen or bird guard on the cap", "רשת או מגן ציפורים ביציאה")} on={guard} onChange={setGuard} />
      <div className={grid2}>
        <Result label={L("Risk score", "ציון סיכון")} value={`${r.score} / 100`} tone={LEVEL_TONE[r.level]} sub={levelName} />
        <div className="rounded-xl border border-line bg-surface-2 px-3 py-2">
          {r.factors.length === 0 ? (
            <p className="py-2 text-sm text-muted">{L("Nothing stands out.", "אין גורם בולט.")}</p>
          ) : (
            r.factors.map((f) => <Row key={f.key} label={factorText(L, f.key)} value={`+${f.points}`} />)
          )}
        </div>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-surface-3">
        <div
          className={cn("h-full rounded-full", r.level === "low" ? "bg-ok" : r.level === "moderate" ? "bg-warn" : "bg-danger")}
          style={{ width: `${r.score}%` }}
        />
      </div>
      <Explain>
        {L(
          "A weighted checklist, not a lab test: up to 32 points for time since cleaning, 22 for vinyl hose (14 for foil), 15 for extra length, 10 for a screen at the cap, 25 for very weak airflow and 8 for heavy use. Under 25 is low, 75 and up is severe.",
          "רשימת בדיקה משוקללת, לא בדיקת מעבדה: עד 32 נקודות על זמן מאז ניקוי, 22 על צינור ויניל (14 לפויל), 15 על אורך עודף, 10 על רשת ביציאה, 25 על זרימה חלשה מאוד ו-8 על שימוש כבד. מתחת ל-25 נמוך, 75 ומעלה חמור.",
        )}
      </Explain>
      <div className="flex flex-wrap gap-2">
        <Btn onClick={fromVisit}>{L("Fill from current visit", "מלא מהביקור הנוכחי")}</Btn>
        <CopyBtn text={text} />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Carbon monoxide reference                                           */
/* ------------------------------------------------------------------ */

const CO_TONE: Record<CoLevel, string> = {
  normal: "border-ok bg-ok-soft",
  elevated: "border-warn bg-warn-soft",
  high: "border-warn bg-warn-soft",
  dangerous: "border-danger bg-danger-soft",
  emergency: "border-danger bg-danger-soft",
};

function coCopy(L: L, level: CoLevel) {
  switch (level) {
    case "normal":
      return {
        name: L("Normal", "תקין"),
        todo: L("Typical background indoors. No action.", "רמת רקע רגילה בבית. אין צורך בפעולה."),
      };
    case "elevated":
      return {
        name: L("Elevated", "מוגבר"),
        todo: L(
          "Find the source. Check gas appliances and venting, open windows, and tell the customer to have the gas appliances checked.",
          "אתרו את המקור. בדקו מכשירי גז ופליטה, פתחו חלונות, והמליצו ללקוח לבדוק את מכשירי הגז.",
        ),
      };
    case "high":
      return {
        name: L("High", "גבוה"),
        todo: L(
          "Ventilate now and shut off the gas dryer. Don't run it until the venting is fixed. Recommend a licensed gas tech today.",
          "אווררו מיד וכבו את מייבש הגז. אין להפעיל עד תיקון הפליטה. המליצו על טכנאי גז מוסמך עוד היום.",
        ),
      };
    case "dangerous":
      return {
        name: L("Dangerous", "מסוכן"),
        todo: L(
          "Shut off the appliance and get everyone out to fresh air. Call the gas utility. Headaches and dizziness are likely at this level.",
          "כבו את המכשיר והוציאו את כולם לאוויר צח. התקשרו לחברת הגז. כאבי ראש וסחרחורת צפויים ברמה הזו.",
        ),
      };
    case "emergency":
      return {
        name: L("Emergency", "חירום"),
        todo: L(
          "Leave the building now and call 911 from outside. Do not go back in until responders clear it.",
          "צאו מהבניין מיד והתקשרו ל-911 מבחוץ. אל תחזרו פנימה עד שכוחות ההצלה יאשרו.",
        ),
      };
  }
}

export function CoTool() {
  const L = useTx();
  const jobPpm = useDvs((state) => state.job.coPpm);
  const patch = useDvs((state) => state.patch);
  const [ppm, setPpm] = useState(jobPpm);
  const level = coLevel(ppm);
  const info = coCopy(L, level);

  return (
    <div className="space-y-4">
      <Num label={L("CO reading", "קריאת CO")} suffix="ppm" value={ppm} onChange={setPpm} />
      <div className={cn("rounded-xl border-2 px-4 py-3", CO_TONE[level])}>
        <p className="text-lg font-extrabold">{info.name}</p>
        <p className="mt-1 text-sm">{info.todo}</p>
      </div>
      <div className="space-y-1.5">
        {CO_BANDS.map((b) => {
          const copy = coCopy(L, b.level);
          return (
            <div
              key={b.level}
              className={cn(
                "flex items-center gap-3 rounded-lg border px-3 py-2 text-sm",
                b.level === level ? CO_TONE[b.level] : "border-line",
              )}
            >
              <span dir="ltr" className="w-20 shrink-0 font-mono font-bold">
                {b.to === null ? `${b.from}+` : `${b.from}–${b.to}`}
              </span>
              <span className="font-semibold">{copy.name}</span>
            </div>
          );
        })}
      </div>
      <Explain>
        {L(
          "Quick field guide in parts per million of air. Your detector's manual and the local gas utility have the final word. A dryer vent clog can push a gas dryer's exhaust back into the house.",
          "מדריך שטח מהיר בחלקים למיליון. ההוראות של המד ושל חברת הגז המקומית קובעות. סתימה בתעלה יכולה להחזיר את גזי הפליטה של מייבש גז לתוך הבית.",
        )}
      </Explain>
      <Btn
        tone="accent"
        onClick={() => {
          patch({ coPpm: Math.round(ppm) });
          buzz();
          toast.success(L("CO reading saved on the visit", "קריאת ה-CO נשמרה בביקור"));
        }}
      >
        {L("Save reading on the visit", "שמור קריאה בביקור")}
      </Btn>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Ladder                                                              */
/* ------------------------------------------------------------------ */

export function LadderTool() {
  const L = useTx();
  const [height, setHeight] = useState(20);
  const [toRoof, setToRoof] = useState(false);
  const r = ladder(height, toRoof);

  return (
    <div className="space-y-4">
      <Num label={L("Height to the support point", "גובה לנקודת ההישענות")} suffix="ft" value={height} onChange={setHeight} />
      <Check
        label={L("Stepping onto a roof or landing", "עולים לגג או למשטח")}
        hint={L("Adds 3 ft of rail above the edge", "מוסיף 3 רגל מעל הקצה")}
        on={toRoof}
        onChange={setToRoof}
      />
      <div className={grid2}>
        <Result label={L("Base out from the wall", "מרחק הבסיס מהקיר")} value={`${r.baseFt} ft`} sub={`${(r.baseFt * 0.3048).toFixed(2)} m`} />
        <Result label={L("Ladder length needed", "אורך סולם נדרש")} value={`${r.neededFt} ft`} sub={`${(r.neededFt * 0.3048).toFixed(2)} m`} tone="plain" />
      </div>
      <Row
        label={L("Smallest extension ladder that works", "סולם הזזה הקטן שמתאים")}
        value={r.suggestedSize ? `${r.suggestedSize} ft` : L("over 40 ft: use a lift", "מעל 40 רגל: השתמשו במנוף")}
        strong
      />
      <Explain>
        {L(
          "4:1 rule: one foot out for every four feet up, about 75°. Extension sections overlap, so a 24 ft ladder only reaches about 21 ft. Stand with toes at the feet of the ladder and arms straight out: your palms should just touch a rung.",
          "כלל 4:1: רגל אחת החוצה לכל ארבע רגל גובה, בערך 75°. חלקי סולם ההזזה חופפים, כך שסולם 24 רגל מגיע רק לכ-21 רגל. עמדו עם האצבעות ברגלי הסולם וידיים ישרות קדימה: כפות הידיים צריכות לגעת בשלב.",
        )}
      </Explain>
    </div>
  );
}
