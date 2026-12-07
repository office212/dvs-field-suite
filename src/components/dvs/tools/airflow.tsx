import { useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { flowBand, toCfm } from "@/lib/dvs/calc";
import { buzz, useDvs } from "@/lib/dvs/store";
import { useTx } from "@/lib/dvs/tx";
import {
  convertFlow,
  detailedDed,
  ductAreaSqft,
  FITTING_FT,
  FLOW_UNITS,
  staticEstimate,
  traverseStats,
  TYPICAL_MAX_INWC,
  type DuctShape,
  type FlowUnit,
  type WallCap,
} from "@/lib/dvs/toolbox";
import { Badge, Btn, Segment } from "../ui";
import { Check, CopyBtn, Explain, grid2, grid3, Num, Result, Row } from "./kit";

/* ------------------------------------------------------------------ */
/* Equivalent duct length                                              */
/* ------------------------------------------------------------------ */

export function DedTool() {
  const L = useTx();
  const job = useDvs((state) => state.job);
  const setCount = useDvs((state) => state.setCount);
  const patch = useDvs((state) => state.patch);
  const [straight, setStraight] = useState(job.ductFeet);
  const [e90, setE90] = useState(job.elbows90);
  const [e45, setE45] = useState(job.elbows45);
  const [periscope, setPeriscope] = useState(false);
  const [roofCap, setRoofCap] = useState(job.termination === "roof");
  const [wallCap, setWallCap] = useState<WallCap>("louvered");
  const [wallBox, setWallBox] = useState(false);
  const [limit, setLimit] = useState(job.limitFt || 35);

  const r = detailedDed({ straightFt: straight, elbows90: e90, elbows45: e45, periscope, roofCap, wallCap, wallBox, limitFt: limit });
  const tone = r.over > 0 ? "danger" : r.usedPct >= 85 ? "warn" : "ok";

  function apply() {
    setCount("ductFeet", Math.round(straight + r.extras));
    setCount("elbows90", e90);
    setCount("elbows45", e45);
    patch({ limitFt: limit });
    buzz();
    toast.success(L("Visit updated: {ft} equivalent ft", "הביקור עודכן: {ft} רגל שקולה", { ft: r.total }));
  }

  const lines: [string, number][] = [
    [L("Straight run", "קטע ישר"), r.parts.straight],
    [L("90° elbows", "זוויות 90°"), r.parts.elbows90],
    [L("45° elbows", "זוויות 45°"), r.parts.elbows45],
    [L("Periscope", "פריסקופ"), r.parts.periscope],
    [L("Roof cap", "כובע גג"), r.parts.roofCap],
    [L("Wall cap", "מכסה קיר"), r.parts.wallCap],
    [L("In-wall dryer box", "קופסת קיר"), r.parts.wallBox],
  ];

  return (
    <div className="space-y-4">
      <div className={grid3}>
        <Num label={L("Straight duct", "צינור ישר")} suffix="ft" value={straight} onChange={setStraight} />
        <Num label={L("90° elbows", "זוויות 90°")} value={e90} onChange={(n) => setE90(Math.round(n))} step={1} />
        <Num label={L("45° elbows", "זוויות 45°")} value={e45} onChange={(n) => setE45(Math.round(n))} step={1} />
        <Num label={L("Maker limit", "מגבלת יצרן")} suffix="ft" value={limit} onChange={setLimit} />
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        <Check label={L("Periscope behind dryer", "פריסקופ מאחורי המייבש")} hint={`+${FITTING_FT.periscope} ft`} on={periscope} onChange={setPeriscope} />
        <Check label={L("Roof cap", "כובע גג")} hint={`+${FITTING_FT.roofCap} ft`} on={roofCap} onChange={setRoofCap} />
        <Check label={L("In-wall dryer box", "קופסת קיר למייבש")} hint={`+${FITTING_FT.wallBox} ft`} on={wallBox} onChange={setWallBox} />
      </div>
      {!roofCap ? (
        <div>
          <p className="mb-1.5 text-sm font-medium text-muted">{L("Wall cap", "מכסה קיר")}</p>
          <Segment
            value={wallCap}
            onChange={setWallCap}
            options={[
              { id: "hood", label: L("Open hood (0)", "מכסה פתוח (0)") },
              { id: "louvered", label: L(`Louvered / flapper (+${FITTING_FT.cap.louvered})`, `תריסים / דש (+${FITTING_FT.cap.louvered})`) },
              { id: "angled", label: L(`Angled / low profile (+${FITTING_FT.cap.angled})`, `משופע / נמוך (+${FITTING_FT.cap.angled})`) },
            ]}
          />
        </div>
      ) : null}
      <div className={grid2}>
        <Result
          label={L("Equivalent length", "אורך שקול")}
          value={`${r.total} ft`}
          tone={tone}
          sub={r.over > 0 ? L("{n} ft over the limit", "{n} רגל מעל המגבלה", { n: r.over }) : L("{n} ft to spare", "נשארו {n} רגל", { n: r.left })}
        />
        <Result label={L("Of the limit", "מהמגבלה")} value={`${r.usedPct}%`} tone={tone} sub={`${r.limit} ft`} />
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-surface-3">
        <div
          className={cn("h-full rounded-full", tone === "danger" ? "bg-danger" : tone === "warn" ? "bg-warn" : "bg-ok")}
          style={{ width: `${Math.min(100, r.usedPct)}%` }}
        />
      </div>
      <div className="divide-y divide-line">
        {lines
          .filter(([, ft]) => ft > 0)
          .map(([label, ft]) => (
            <Row key={label} label={label} value={`${ft} ft`} />
          ))}
      </div>
      <Explain>
        {L(
          "Each fitting adds resistance, counted as extra feet of straight duct: 5 ft per 90° elbow and 2.5 ft per 45°, plus typical allowances from dryer makers' tables for periscopes, caps and wall boxes. Compare with the limit in the dryer's manual (35 ft is the usual default). Applying folds the extra fittings into the visit's straight feet so the totals match.",
          "כל אביזר מוסיף התנגדות, שנספרת כרגליים נוספות של צינור ישר: 5 רגל לכל זווית 90° ו-2.5 לכל 45°, ועוד תוספות מקובלות מטבלאות היצרנים לפריסקופ, כובעים וקופסת קיר. השוו למגבלה בספר המייבש (בדרך כלל 35 רגל). ההחלה מוסיפה את האביזרים הנוספים לרגליים הישרות של הביקור כדי שהסכום יתאים.",
        )}
      </Explain>
      <Btn tone="accent" onClick={apply} className="w-full sm:w-auto">
        {L("Apply to current visit", "החל על הביקור הנוכחי")}
      </Btn>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Airflow converter                                                   */
/* ------------------------------------------------------------------ */

type ShapeId = "3" | "4" | "5" | "6" | "rect";

export function ConvertTool() {
  const L = useTx();
  const [shapeId, setShapeId] = useState<ShapeId>("4");
  const [width, setWidth] = useState(10);
  const [height, setHeight] = useState(3.25);
  const [unit, setUnit] = useState<FlowUnit>("CFM");
  const [value, setValue] = useState(150);
  const shape: DuctShape = shapeId === "rect" ? { kind: "rect", widthIn: width, heightIn: height } : { kind: "round", diameterIn: Number(shapeId) };
  const area = ductAreaSqft(shape);
  const out = convertFlow(value, unit, area);
  const band = flowBand(out.CFM);
  const bandName = {
    critical: L("critical", "קריטי"),
    poor: L("poor", "חלש"),
    marginal: L("marginal", "גבולי"),
    good: L("good", "טוב"),
    excellent: L("excellent", "מצוין"),
  }[band];

  return (
    <div className="space-y-4">
      <div>
        <p className="mb-1.5 text-sm font-medium text-muted">{L("Duct", "צינור")}</p>
        <Segment
          value={shapeId}
          onChange={setShapeId}
          options={[
            { id: "3", label: '3"' },
            { id: "4", label: '4"' },
            { id: "5", label: '5"' },
            { id: "6", label: '6"' },
            { id: "rect", label: L("Rectangular", "מלבני") },
          ]}
        />
      </div>
      {shapeId === "rect" ? (
        <div className={grid2}>
          <Num label={L("Width", "רוחב")} suffix="in" value={width} onChange={setWidth} />
          <Num label={L("Height", "גובה")} suffix="in" value={height} onChange={setHeight} />
        </div>
      ) : null}
      <div className="grid grid-cols-[1fr_auto] items-end gap-3">
        <Num label={L("Reading", "קריאה")} value={value} onChange={setValue} />
        <Segment value={unit} onChange={setUnit} options={FLOW_UNITS.map((id) => ({ id, label: id }))} />
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {FLOW_UNITS.map((id) => (
          <Result key={id} label={id} value={out[id].toLocaleString("en-US")} tone={id === unit ? "plain" : "accent"} />
        ))}
      </div>
      <p className="text-sm text-muted">
        {L("Duct area", "שטח חתך")}: <span dir="ltr" className="font-mono">{(area * 144).toFixed(2)} in² · {area.toFixed(4)} ft²</span>
        {"  "}
        <Badge tone={band === "critical" || band === "poor" ? "danger" : band === "marginal" ? "warn" : "ok"}>
          {L("Dryer flow", "זרימת מייבש")}: {bandName}
        </Badge>
      </p>
      <Explain>
        {L(
          "CFM = FPM × duct area (ft²). 1 MPH = 88 FPM, 1 m/s = 196.85 FPM. An anemometer reads speed; the duct size turns it into volume, so pick the size you measured in.",
          "CFM = FPM × שטח החתך (רגל²). 1 MPH = 88 FPM, ‏1 מ'/ש' = 196.85 FPM. מד הרוח מודד מהירות; גודל הצינור הופך אותה לנפח, אז בחרו את הגודל שבו מדדתם.",
        )}
      </Explain>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Multi-point traverse                                                */
/* ------------------------------------------------------------------ */

export function TraverseTool() {
  const L = useTx();
  const unit = useDvs((state) => state.job.unit);
  const setReading = useDvs((state) => state.setReading);
  const [readings, setReadings] = useState<number[]>(() => Array(5).fill(0));
  const stats = traverseStats(readings);

  function setAt(index: number, n: number) {
    setReadings((list) => list.map((value, i) => (i === index ? n : value)));
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {readings.map((value, index) => (
          <div key={index} className={cn("rounded-lg", stats?.outliers[index] ? "ring-2 ring-warn" : "")}>
            <Num label={`#${index + 1}`} suffix={unit} value={value} onChange={(n) => setAt(index, n)} />
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <Btn disabled={readings.length >= 10} onClick={() => setReadings((list) => [...list, 0])}>
          {L("Add point", "הוסף נקודה")}
        </Btn>
        <Btn disabled={readings.length <= 2} onClick={() => setReadings((list) => list.slice(0, -1))}>
          {L("Remove last", "הסר אחרונה")}
        </Btn>
        <Btn tone="ghost" onClick={() => setReadings(Array(5).fill(0))}>
          {L("Clear", "נקה")}
        </Btn>
      </div>
      {stats ? (
        <>
          <div className={grid2 + " sm:grid-cols-4"}>
            <Result label={L("Average", "ממוצע")} value={`${stats.mean} ${unit}`} sub={L("{n} points", "{n} נקודות", { n: stats.count })} />
            <Result label={L("Min", "מינימום")} value={stats.min} tone="plain" />
            <Result label={L("Max", "מקסימום")} value={stats.max} tone="plain" />
            <Result label={L("Spread", "פיזור")} value={`${stats.spreadPct}%`} tone={stats.spreadPct > 40 ? "warn" : "ok"} sub={`${stats.spread} ${unit}`} />
          </div>
          {stats.outliers.some(Boolean) ? (
            <p className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
              {L(
                "Points outlined in yellow are more than 20% off the average. Re-check the probe position, or look for a kink or a partial clog near that spot.",
                "נקודות במסגרת צהובה רחוקות ביותר מ-20% מהממוצע. בדקו שוב את מיקום המדיד, או חפשו קיפול או סתימה חלקית ליד המקום.",
              )}
            </p>
          ) : null}
          <Btn
            tone="accent"
            onClick={() => {
              setReading("airAfter", stats.mean);
              buzz();
              toast.success(L("After reading set to {v} {u}", "קריאת אחרי עודכנה ל-{v} {u}", { v: stats.mean, u: unit }));
            }}
          >
            {L("Use average as the visit's after reading", "השתמש בממוצע כקריאת אחרי")}
          </Btn>
        </>
      ) : null}
      <Explain>
        {L(
          "Airflow is faster in the middle of a duct than near the walls, so one reading can mislead. Take readings across the opening (center, edges, top, bottom) in the visit's unit ({u}) and use the average.",
          "האוויר זורם מהר יותר במרכז הצינור מאשר ליד הדפנות, ולכן קריאה אחת עלולה להטעות. מדדו לרוחב הפתח (מרכז, צדדים, למעלה, למטה) ביחידה של הביקור ({u}) והשתמשו בממוצע.",
          { u: unit },
        )}
      </Explain>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Static pressure estimate                                            */
/* ------------------------------------------------------------------ */

export function StaticTool() {
  const L = useTx();
  const job = useDvs((state) => state.job);
  const visitDed = job.ductFeet + job.elbows90 * 5 + job.elbows45 * 2.5;
  const visitCfm = job.airAfter > 0 ? Math.round(toCfm(job.airAfter, job.unit)) : 0;
  const [ft, setFt] = useState(visitDed || 25);
  const [dia, setDia] = useState<"3" | "4" | "5" | "6">("4");
  const [cfm, setCfm] = useState(visitCfm || 150);
  const r = staticEstimate(ft, Number(dia), cfm);
  const tone = r.pctOfMax >= 100 ? "danger" : r.pctOfMax >= 80 ? "warn" : "ok";

  return (
    <div className="space-y-4">
      <div className={grid2}>
        <Num label={L("Equivalent length", "אורך שקול")} suffix="ft" value={ft} onChange={setFt} />
        <Num label={L("Airflow", "זרימה")} suffix="CFM" value={cfm} onChange={setCfm} />
      </div>
      <div>
        <p className="mb-1.5 text-sm font-medium text-muted">{L("Diameter", "קוטר")}</p>
        <Segment
          value={dia}
          onChange={setDia}
          options={(["3", "4", "5", "6"] as const).map((id) => ({ id, label: `${id}"` }))}
        />
      </div>
      <div className={grid2}>
        <Result
          label={L("Estimated duct loss", "הפסד לחץ משוער")}
          value={`${r.inwc} in. w.c.`}
          tone={tone}
          sub={`${r.pa} Pa · ${r.pctOfMax}% ${L("of", "מתוך")} ${TYPICAL_MAX_INWC}`}
        />
        <Result
          label={L("Length that reaches 0.6", "אורך שמגיע ל-0.6")}
          value={`${r.maxFtAtLimit} ft`}
          tone="plain"
          sub={`${r.per100} in. w.c. / 100 ft`}
        />
      </div>
      {visitDed > 0 || visitCfm > 0 ? (
        <Btn
          onClick={() => {
            if (visitDed > 0) setFt(visitDed);
            if (visitCfm > 0) setCfm(visitCfm);
          }}
        >
          {L("Fill from current visit", "מלא מהביקור הנוכחי")}
        </Btn>
      ) : null}
      <Explain>
        {L(
          "Estimate only. Uses the standard friction-chart curve for clean, smooth metal duct. The hood, lint screen and the dryer cabinet add more, so a real manometer reading will be higher. Most dryers are rated for about 0.6 in. w.c. total.",
          "הערכה בלבד. מבוסס על עקומת החיכוך המקובלת לצינור מתכת חלק ונקי. המכסה, מסנן המוך וגוף המייבש מוסיפים עוד, כך שמדידה במנומטר תהיה גבוהה יותר. רוב המייבשים מדורגים לכ-0.6 אינץ' עמודת מים בסך הכול.",
        )}
      </Explain>
      <CopyBtn
        text={`Estimated duct pressure loss: ${r.inwc} in. w.c. (${r.pa} Pa) for ${ft} equivalent ft of ${dia}" duct at ${cfm} CFM. Typical dryer maximum: ${TYPICAL_MAX_INWC} in. w.c.`}
      />
    </div>
  );
}
