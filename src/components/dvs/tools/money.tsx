import { useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { gainPct, money } from "@/lib/dvs/calc";
import { catalogVisible } from "@/lib/dvs/content";
import { buzz, useDvs } from "@/lib/dvs/store";
import { useTx } from "@/lib/dvs/tx";
import { dayPlan, energySavings, jobPrice, minutesAfterFromRecovery, tipSplit } from "@/lib/dvs/toolbox";
import { Btn, controlClass, Segment } from "../ui";
import { Check, CopyBtn, Explain, grid2, grid3, Num, Result, Row } from "./kit";

/* ------------------------------------------------------------------ */
/* Energy savings                                                      */
/* ------------------------------------------------------------------ */

export function EnergyTool() {
  const L = useTx();
  const job = useDvs((state) => state.job);
  const jobGain = gainPct(job.airBefore, job.airAfter);
  const [fuel, setFuel] = useState<"electric" | "gas">(job.dryer.includes("gas") ? "gas" : "electric");
  const [loads, setLoads] = useState(6);
  const [mode, setMode] = useState<"timed" | "recovery">("recovery");
  const [before, setBefore] = useState(70);
  const [afterTimed, setAfterTimed] = useState(45);
  const [recovery, setRecovery] = useState(jobGain && jobGain > 0 ? jobGain : 50);
  const [kwhPrice, setKwhPrice] = useState(0.25);
  const [thermPrice, setThermPrice] = useState(1.6);
  const [kw, setKw] = useState(5);
  const [btu, setBtu] = useState(22000);

  const after = mode === "timed" ? afterTimed : minutesAfterFromRecovery(before, recovery);
  const r = energySavings({
    fuel,
    loadsPerWeek: loads,
    minutesBefore: before,
    minutesAfter: after,
    pricePerKwh: kwhPrice,
    pricePerTherm: thermPrice,
    dryerKw: kw,
    burnerBtu: btu,
  });

  const text =
    `With a clean vent your dryer should finish each load about ${r.savedMinPerLoad} minutes sooner (${before} → ${after} min). ` +
    `At ${loads} loads a week that is roughly ${r.hoursYear} fewer hours of running a year, ` +
    `${fuel === "gas" ? `${r.therms} therms of gas and ${r.kwh} kWh` : `${r.kwh} kWh`} saved, ` +
    `or about ${money(r.dollarsYear)} a year (${money(r.dollars5Years)} over five years). ` +
    `Fewer running hours also means less wear on the heater, belt and motor.`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-4">
        <div>
          <p className="mb-1.5 text-sm font-medium text-muted">{L("Dryer", "מייבש")}</p>
          <Segment
            value={fuel}
            onChange={setFuel}
            options={[
              { id: "electric", label: L("Electric", "חשמלי") },
              { id: "gas", label: L("Gas", "גז") },
            ]}
          />
        </div>
        <div>
          <p className="mb-1.5 text-sm font-medium text-muted">{L("Drying time from", "זמן ייבוש לפי")}</p>
          <Segment
            value={mode}
            onChange={setMode}
            options={[
              { id: "recovery", label: L("Airflow gain", "שיפור זרימה") },
              { id: "timed", label: L("Timed loads", "מדידת זמן") },
            ]}
          />
        </div>
      </div>
      <div className={grid3}>
        <Num label={L("Loads per week", "כביסות בשבוע")} value={loads} onChange={setLoads} />
        <Num label={L("Minutes per load before", "דקות לכביסה לפני")} suffix="min" value={before} onChange={setBefore} />
        {mode === "timed" ? (
          <Num label={L("Minutes per load after", "דקות לכביסה אחרי")} suffix="min" value={afterTimed} onChange={setAfterTimed} />
        ) : (
          <Num label={L("Airflow gain", "שיפור זרימה")} suffix="%" value={recovery} onChange={setRecovery} />
        )}
        {fuel === "electric" ? (
          <>
            <Num label={L("Electricity price", "מחיר חשמל")} suffix="$/kWh" value={kwhPrice} onChange={setKwhPrice} step={0.01} />
            <Num label={L("Heater power", "הספק גוף חימום")} suffix="kW" value={kw} onChange={setKw} step={0.1} />
          </>
        ) : (
          <>
            <Num label={L("Gas price", "מחיר גז")} suffix="$/therm" value={thermPrice} onChange={setThermPrice} step={0.05} />
            <Num label={L("Burner size", "הספק מבער")} suffix="BTU/h" value={btu} onChange={setBtu} step={500} />
            <Num label={L("Electricity price", "מחיר חשמל")} suffix="$/kWh" value={kwhPrice} onChange={setKwhPrice} step={0.01} />
          </>
        )}
      </div>
      <div className={grid2 + " sm:grid-cols-4"}>
        <Result label={L("Saved per year", "חיסכון בשנה")} value={money(r.dollarsYear)} tone="ok" sub={L("{v} over 5 years", "{v} ב-5 שנים", { v: money(r.dollars5Years) })} />
        <Result label={L("Minutes saved per load", "דקות שנחסכות לכביסה")} value={r.savedMinPerLoad} tone="plain" sub={`${before} → ${after} min · ${r.savedPct}%`} />
        <Result label={L("Run hours saved per year", "שעות פעולה שנחסכות בשנה")} value={r.hoursYear} tone="plain" sub={L("less wear on heater, belt, motor", "פחות בלאי לגוף חימום, רצועה ומנוע")} />
        <Result label={L("Energy per year", "אנרגיה בשנה")} value={fuel === "gas" ? `${r.therms} thm` : `${r.kwh} kWh`} tone="plain" sub={fuel === "gas" ? `+ ${r.kwh} kWh` : undefined} />
      </div>
      <Explain>
        {mode === "recovery"
          ? L(
              "Hours saved = loads × 52 × minutes saved ÷ 60. Without timed loads, drying time is assumed to fall by half the airflow gain (capped at 40%), a rough field rule. Electric: hours × kW × $/kWh. Gas: hours × BTU ÷ 100,000 × $/therm, plus about 0.3 kW for the drum motor.",
              "שעות שנחסכות = כביסות × 52 × דקות שנחסכו ÷ 60. בלי מדידת זמן מניחים שזמן הייבוש יורד בחצי משיפור הזרימה (עד 40%), כלל אצבע. חשמלי: שעות × kW × $/kWh. גז: שעות × BTU ÷ 100,000 × $/therm, ועוד כ-0.3 kW למנוע התוף.",
            )
          : L(
              "Hours saved = loads × 52 × minutes saved ÷ 60. Electric: hours × kW × $/kWh. Gas: hours × BTU ÷ 100,000 × $/therm, plus about 0.3 kW for the drum motor.",
              "שעות שנחסכות = כביסות × 52 × דקות שנחסכו ÷ 60. חשמלי: שעות × kW × $/kWh. גז: שעות × BTU ÷ 100,000 × $/therm, ועוד כ-0.3 kW למנוע התוף.",
            )}
      </Explain>
      <p className="rounded-lg border border-line px-3 py-2 text-sm" dir="ltr">
        {text}
      </p>
      <CopyBtn text={text} label={L("Copy for the customer", "העתק ללקוח")} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Job price                                                           */
/* ------------------------------------------------------------------ */

export function PriceTool() {
  const L = useTx();
  const settings = useDvs((state) => state.settings);
  const lang = settings.uiLang;
  // Re-read on every render: the catalog follows settings, which we subscribe to above.
  const lines = catalogVisible();
  const tiers = lines.filter((item) => item.group === "clean");
  const addons = lines.filter((item) => item.group === "addon");
  const [tierId, setTierId] = useState(tiers[0]?.id ?? "");
  const [picked, setPicked] = useState<string[]>([]);
  const [floors, setFloors] = useState(0);
  const [perFloor, setPerFloor] = useState(50);
  const [miles, setMiles] = useState(0);
  const [perMile, setPerMile] = useState(1);
  const [afterHours, setAfterHours] = useState(0);
  const [minimum, setMinimum] = useState(150);
  const [parts, setParts] = useState(0);
  const [taxPct, setTaxPct] = useState(settings.defaultTax);

  const tier = tiers.find((item) => item.id === tierId) ?? tiers[0];
  const addonTotal = addons.filter((item) => picked.includes(item.id)).reduce((sum, item) => sum + item.price, 0);
  const r = jobPrice({
    base: tier?.price ?? 0,
    extraFloors: floors,
    perFloor,
    addons: addonTotal,
    miles,
    perMile,
    afterHoursPct: afterHours,
    minimum,
    partsCost: parts,
    costPerMile: settings.mileageRate,
    taxPct,
  });

  const quoteLines = [
    tier ? `${tier.name.en}: ${money(tier.price)}` : "",
    floors > 0 ? `Extra floors (${floors}): ${money(r.floors)}` : "",
    ...addons.filter((item) => picked.includes(item.id)).map((item) => `${item.name.en}: ${money(item.price)}`),
    r.travel > 0 ? `Travel (${miles} mi): ${money(r.travel)}` : "",
    r.surcharge > 0 ? `After-hours (${afterHours}%): ${money(r.surcharge)}` : "",
    r.minimumApplied ? `Minimum service charge applies` : "",
    `Price: ${money(r.price)}`,
    r.tax > 0 ? `Tax (${taxPct}%): ${money(r.tax)}` : "",
    `Total: ${money(r.total)}`,
  ].filter(Boolean);
  const text = quoteLines.join("\n");

  return (
    <div className="space-y-4">
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium text-muted">{L("Cleaning tier", "רמת ניקוי")}</span>
        <select className={controlClass} value={tier?.id ?? ""} onChange={(event) => setTierId(event.target.value)}>
          {tiers.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name[lang]} · {money(item.price)}
            </option>
          ))}
        </select>
      </label>
      <div className="grid gap-2 sm:grid-cols-2">
        {addons.map((item) => (
          <Check
            key={item.id}
            label={item.name[lang]}
            hint={money(item.price)}
            on={picked.includes(item.id)}
            onChange={(on) => setPicked((list) => (on ? [...list, item.id] : list.filter((id) => id !== item.id)))}
          />
        ))}
      </div>
      <div className={grid3}>
        <Num label={L("Floors above the first", "קומות מעל הראשונה")} value={floors} onChange={(n) => setFloors(Math.round(n))} step={1} />
        <Num label={L("Per extra floor", "לכל קומה נוספת")} suffix="$" value={perFloor} onChange={setPerFloor} />
        <Num label={L("Travel miles", "מיילים נסיעה")} suffix="mi" value={miles} onChange={setMiles} />
        <Num label={L("Travel charge", "חיוב נסיעה")} suffix="$/mi" value={perMile} onChange={setPerMile} step={0.05} />
        <Num label={L("After-hours", "אחרי שעות")} suffix="%" value={afterHours} onChange={setAfterHours} />
        <Num label={L("Minimum charge", "מינימום חיוב")} suffix="$" value={minimum} onChange={setMinimum} />
        <Num label={L("Parts cost", "עלות חלקים")} suffix="$" value={parts} onChange={setParts} />
        <Num label={L("Tax", "מס")} suffix="%" value={taxPct} onChange={setTaxPct} step={0.125} />
      </div>
      <div className={grid2}>
        <Result
          label={L("Price", "מחיר")}
          value={money(r.price)}
          sub={r.tax > 0 ? L("{t} with tax", "{t} כולל מס", { t: money(r.total) }) : r.minimumApplied ? L("Minimum charge applied", "הוחל מינימום") : undefined}
        />
        <Result
          label={L("Profit after parts and miles", "רווח אחרי חלקים ונסיעה")}
          value={money(r.profit)}
          tone={r.marginPct < 30 ? "warn" : "ok"}
          sub={L("{p}% margin · costs {c}", "מרווח {p}% · עלויות {c}", { p: r.marginPct, c: money(r.costs) })}
        />
      </div>
      <Explain>
        {L(
          "Tier + extra floors + add-ons + miles × travel charge, then the after-hours percentage on top. If that comes in under the minimum, the minimum wins. Margin subtracts parts and your own cost per mile ({rate}/mi from Settings).",
          "רמה + קומות + תוספות + מיילים × חיוב נסיעה, ואז אחוז אחרי שעות. אם יוצא פחות מהמינימום, המינימום קובע. המרווח מוריד חלקים ואת העלות שלך למייל ({rate} מההגדרות).",
          { rate: money(settings.mileageRate) },
        )}
      </Explain>
      <CopyBtn text={text} label={L("Copy quote", "העתק הצעה")} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Tip / split / change                                                */
/* ------------------------------------------------------------------ */

export function TipTool() {
  const L = useTx();
  const settings = useDvs((state) => state.settings);
  const patch = useDvs((state) => state.patch);
  const [amount, setAmount] = useState(175);
  const [tax, setTax] = useState(settings.defaultTax);
  const [tip, setTip] = useState(15);
  const [ways, setWays] = useState(1);
  const [cash, setCash] = useState(0);
  const r = tipSplit(amount, tax, tip, ways, cash);

  return (
    <div className="space-y-4">
      <div className={grid3}>
        <Num label={L("Amount", "סכום")} suffix="$" value={amount} onChange={setAmount} />
        <Num label={L("Tax", "מס")} suffix="%" value={tax} onChange={setTax} step={0.125} />
        <Num label={L("Split between", "חלוקה בין")} value={ways} onChange={(n) => setWays(Math.max(1, Math.round(n)))} step={1} min={1} />
      </div>
      <div>
        <p className="mb-1.5 text-sm font-medium text-muted">{L("Tip", "טיפ")}</p>
        <div className="flex flex-wrap items-end gap-2">
          <Segment
            value={String(tip)}
            onChange={(id) => setTip(Number(id))}
            options={["0", "10", "15", "18", "20", "25"].map((id) => ({ id, label: `${id}%` }))}
          />
          <Num label={L("Custom", "אחר")} suffix="%" value={tip} onChange={setTip} className="w-28" />
        </div>
      </div>
      <Num label={L("Cash handed over", "מזומן שהתקבל")} suffix="$" value={cash} onChange={setCash} />
      <div className={grid2 + " sm:grid-cols-4"}>
        <Result label={L("Total", "סה\"כ")} value={money(r.total)} sub={`${L("tax", "מס")} ${money(r.tax)} · ${L("tip", "טיפ")} ${money(r.tip)}`} />
        <Result label={L("Each pays", "כל אחד משלם")} value={money(r.each)} tone="plain" sub={r.ways > 1 ? `× ${r.ways}` : undefined} />
        {r.change !== null ? (
          <Result
            label={r.change >= 0 ? L("Change due", "עודף להחזיר") : L("Still owed", "חסר")}
            value={money(Math.abs(r.change))}
            tone={r.change >= 0 ? "ok" : "danger"}
          />
        ) : null}
      </div>
      <Explain>
        {L(
          "Tax and tip are both taken on the amount before tax. Per-person shares round up to the cent so the total is always covered.",
          "המס והטיפ מחושבים שניהם על הסכום לפני מס. החלק של כל אחד מעוגל כלפי מעלה לסנט כדי שהסכום תמיד יכוסה.",
        )}
      </Explain>
      <Btn
        disabled={r.tip <= 0}
        onClick={() => {
          patch({ tip: r.tip });
          buzz();
          toast.success(L("Tip of {v} added to the visit", "טיפ של {v} נוסף לביקור", { v: money(r.tip) }));
        }}
      >
        {L("Add tip to current visit", "הוסף טיפ לביקור")}
      </Btn>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Day planner                                                         */
/* ------------------------------------------------------------------ */

export function TimeTool() {
  const L = useTx();
  const settings = useDvs((state) => state.settings);
  const [start, setStart] = useState(settings.dayStart || "08:00");
  const [jobs, setJobs] = useState(5);
  const [avg, setAvg] = useState(settings.slotMinutes || 60);
  const [drive, setDrive] = useState(25);
  const [lunch, setLunch] = useState(30);
  const r = dayPlan(start, jobs, avg, drive, lunch);
  const hours = (r.totalMin / 60).toFixed(1);

  return (
    <div className="space-y-4">
      <div className={grid3}>
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium text-muted">{L("Day starts", "תחילת היום")}</span>
          <input dir="ltr" type="time" className={cn(controlClass, "font-mono")} value={start} onChange={(event) => setStart(event.target.value)} />
        </label>
        <Num label={L("Jobs", "עבודות")} value={jobs} onChange={(n) => setJobs(Math.min(20, Math.round(n)))} step={1} />
        <Num label={L("Minutes per job", "דקות לעבודה")} suffix="min" value={avg} onChange={setAvg} />
        <Num label={L("Drive between jobs", "נסיעה בין עבודות")} suffix="min" value={drive} onChange={setDrive} />
        <Num label={L("Lunch break", "הפסקת צהריים")} suffix="min" value={lunch} onChange={setLunch} />
      </div>
      <div className={grid2}>
        <Result label={L("Done by", "מסיימים ב")} value={r.finish} tone={r.pastMidnight ? "danger" : "accent"} sub={L("{h} hours out", "{h} שעות בחוץ", { h: hours })} />
        <Result
          label={L("On site / driving", "בעבודה / בנסיעה")}
          value={`${(r.workMin / 60).toFixed(1)} / ${(r.driveMin / 60).toFixed(1)} h`}
          tone="plain"
        />
      </div>
      {r.stops.length > 0 ? (
        <ol className="divide-y divide-line rounded-xl border border-line">
          {r.stops.map((stop, index) => (
            <li key={index} className="flex items-center justify-between px-3 py-2 text-sm">
              <span className="font-semibold">
                {L("Job", "עבודה")} {index + 1}
              </span>
              <span dir="ltr" className="font-mono text-muted">
                {stop.arrive} – {stop.leave}
              </span>
            </li>
          ))}
        </ol>
      ) : null}
      <Explain>
        {L(
          "Start time + one drive before every job + time on site, with the lunch break after the middle job. Default start and job length come from Settings ({s}, {m} min).",
          "שעת התחלה + נסיעה לפני כל עבודה + זמן בעבודה, עם הפסקת צהריים אחרי העבודה האמצעית. ברירת המחדל מגיעה מההגדרות ({s}, {m} דק').",
          { s: settings.dayStart, m: settings.slotMinutes },
        )}
      </Explain>
    </div>
  );
}
