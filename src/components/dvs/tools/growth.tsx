import { AlertTriangle, BookOpen, CheckCircle2, ClipboardList, Printer, RotateCcw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { logoSrc } from "@/lib/dvs/brand";
import { flowBand, formatISODate, money, toCfm, todayISO } from "@/lib/dvs/calc";
import { buzz, useDvs } from "@/lib/dvs/store";
import { localeOf, useTx } from "@/lib/dvs/tx";
import {
  cleaningInterval,
  ductTakeoff,
  jobTimeCost,
  velocityBySize,
  type AirBand,
  type TakeoffInput,
} from "@/lib/dvs/toolbox";
import { PrintOverlay } from "../marketing/PrintOverlay";
import { Badge, Btn, Segment } from "../ui";
import { Check, CopyBtn, Explain, grid2, grid3, Num, Result, Row } from "./kit";

/* ------------------------------------------------------------------ */
/* Duct material takeoff                                               */
/* ------------------------------------------------------------------ */

export function TakeoffTool() {
  const L = useTx();
  const job = useDvs((s) => s.job);
  const stock = useDvs((s) => s.stock);
  const [straight, setStraight] = useState(job.ductFeet || 12);
  const [e90, setE90] = useState(job.elbows90 || 2);
  const [e45, setE45] = useState(job.elbows45);
  const [sectionFt, setSectionFt] = useState<"2" | "3" | "5">("5");
  const [waste, setWaste] = useState(10);
  const [roof, setRoof] = useState(job.termination === "roof");
  const [transition, setTransition] = useState(true);
  const stockCost = (catalogId: string, fallback: number) => stock.find((s) => s.catalogId === catalogId)?.unitCost ?? fallback;
  const [prices, setPrices] = useState<TakeoffInput["prices"]>(() => ({
    section: 9,
    elbow90: 7,
    elbow45: 6,
    tape: stock.find((s) => s.sku === "FT-181")?.unitCost ?? 11,
    cap: stockCost("c6", 22),
    transition: stockCost("c4", 18),
    clamp: 1.25,
  }));
  const r = ductTakeoff({ straightFt: straight, elbows90: e90, elbows45: e45, sectionFt: Number(sectionFt), wastePct: waste, termination: roof ? "roof" : "wall", transition, prices });
  const names: Record<string, string> = {
    section: L(`4" rigid section (${r.sectionFt} ft)`, `קטע קשיח 4" (${r.sectionFt} רגל)`),
    elbow90: L('4" 90° elbow', 'זווית 90° 4"'),
    elbow45: L('4" 45° elbow', 'זווית 45° 4"'),
    transition: L("Semi-rigid transition", "צינור חיבור חצי-קשיח"),
    clamp: L("Worm clamps", "חבקים"),
    tape: L("UL-181 foil tape (roll)", "סרט אלומיניום UL-181 (גליל)"),
    cap: roof ? L("Roof cap", "כובע גג") : L("Wall cap with damper", "מכסה קיר עם דש"),
  };
  const list = r.lines.map((l) => `${l.qty} × ${names[l.key]}`).join("\n");
  const setPrice = (key: keyof TakeoffInput["prices"]) => (n: number) => setPrices((p) => ({ ...p, [key]: n }));

  return (
    <div className="space-y-4">
      <div className={grid3}>
        <Num label={L("Straight run", "קטע ישר")} suffix="ft" value={straight} onChange={setStraight} />
        <Num label={L("90° elbows", "זוויות 90°")} value={e90} onChange={(n) => setE90(Math.round(n))} step={1} />
        <Num label={L("45° elbows", "זוויות 45°")} value={e45} onChange={(n) => setE45(Math.round(n))} step={1} />
        <Num label={L("Extra for cuts", "תוספת לחיתוכים")} suffix="%" value={waste} onChange={setWaste} />
      </div>
      <div>
        <p className="mb-1.5 text-sm font-medium text-muted">{L("Section length you buy", "אורך קטע שקונים")}</p>
        <Segment value={sectionFt} onChange={setSectionFt} options={(["2", "3", "5"] as const).map((v) => ({ id: v, label: `${v} ft` }))} />
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Check label={L("Roof termination", "יציאה בגג")} on={roof} onChange={setRoof} />
        <Check label={L("New transition behind the dryer", "צינור חיבור חדש מאחורי המייבש")} on={transition} onChange={setTransition} />
      </div>
      <div className={grid2}>
        <Result label={L("Parts cost", "עלות חלקים")} value={money(r.cost)} sub={L("{n} ft of pipe to buy", "{n} רגל צינור לקנייה", { n: r.buyFt })} />
        <Result
          label={L("Equivalent length", "אורך שקול")}
          value={`${r.equivalentFt} ft`}
          tone={r.equivalentFt > 35 ? "danger" : r.equivalentFt > 30 ? "warn" : "ok"}
          sub={r.equivalentFt > 35 ? L("Over 35 ft: check the maker limit or a booster", "מעל 35 רגל: לבדוק מגבלת יצרן או בוסטר") : L("Within the usual 35 ft", "בתוך 35 הרגל המקובלות")}
        />
      </div>
      <div className="divide-y divide-line rounded-xl border border-line px-3">
        {r.lines.map((l) => (
          <Row key={l.key} label={`${l.qty} × ${names[l.key]}`} value={money(l.qty * l.unit)} />
        ))}
        <Row label={L("Total", "סה״כ")} value={money(r.cost)} strong />
      </div>
      <details className="rounded-xl border border-line bg-surface-2 px-3 py-2">
        <summary className="min-h-9 cursor-pointer py-1 text-sm font-semibold">{L("Unit prices", "מחירי יחידה")}</summary>
        <div className="mt-2 grid grid-cols-2 gap-3 pb-2 sm:grid-cols-4">
          <Num label={L("Section", "קטע")} suffix="$" value={prices.section} onChange={setPrice("section")} />
          <Num label="90°" suffix="$" value={prices.elbow90} onChange={setPrice("elbow90")} />
          <Num label="45°" suffix="$" value={prices.elbow45} onChange={setPrice("elbow45")} />
          <Num label={L("Tape roll", "גליל סרט")} suffix="$" value={prices.tape} onChange={setPrice("tape")} />
          <Num label={L("Cap", "מכסה")} suffix="$" value={prices.cap} onChange={setPrice("cap")} />
          <Num label={L("Transition", "חיבור")} suffix="$" value={prices.transition} onChange={setPrice("transition")} />
          <Num label={L("Clamp", "חבק")} suffix="$" value={prices.clamp} onChange={setPrice("clamp")} />
        </div>
      </details>
      <Explain>
        {L(
          "Tape and clamps only: no screws poking into the duct (they catch lint). Male ends point toward the outside so lint flows over the joints. Tape figure is about one roll per 25 joints. Cap and transition prices come from your van stock when they're set there.",
          "רק סרט וחבקים: בלי ברגים שחודרים לצינור (הם תופסים מוך). הקצה הזכרי מופנה החוצה כדי שהמוך יזרום מעל החיבורים. בערך גליל סרט ל-25 חיבורים. מחירי מכסה וצינור חיבור נלקחים מהמלאי ברכב כשהם מוגדרים שם.",
        )}
      </Explain>
      <CopyBtn text={list} label={L("Copy parts list", "העתק רשימת חלקים")} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Velocity by duct size                                               */
/* ------------------------------------------------------------------ */

export function VelocityTool() {
  const L = useTx();
  const job = useDvs((s) => s.job);
  const [cfm, setCfm] = useState(() => Math.round(toCfm(job.airAfter, job.unit)) || 120);
  const rows = velocityBySize(cfm);
  return (
    <div className="space-y-4">
      <Num label={L("Airflow", "זרימה")} suffix="CFM" value={cfm} onChange={setCfm} />
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {rows.map((r) => (
          <li key={r.diameterIn} className={cn("rounded-xl border p-3", r.diameterIn === 4 ? "border-accent" : "border-line", "bg-surface-2")}>
            <p className="flex items-center justify-between text-xs font-bold text-faint uppercase">
              <span dir="ltr">{r.diameterIn}"</span>
              {r.diameterIn === 4 ? <Badge tone="accent">{L("standard", "תקני")}</Badge> : null}
            </p>
            <p dir="ltr" className={cn("mt-1 text-start font-mono text-xl font-extrabold", r.carriesLint ? "text-ok" : "text-warn")}>
              {r.fpm.toLocaleString("en-US")} <span className="text-xs">FPM</span>
            </p>
            <p dir="ltr" className="text-start text-xs text-muted">
              {r.mph} mph
            </p>
            <p className={cn("mt-1 text-xs font-semibold", r.carriesLint ? "text-ok" : "text-warn")}>
              {r.carriesLint ? L("Carries lint", "סוחף מוך") : L("Lint settles", "מוך שוקע")}
            </p>
          </li>
        ))}
      </ul>
      <Explain>
        {L(
          "Same air, different pipe. Below about 1,000 FPM lint drops out and builds up, which is why going up to 5\" or 6\" on a long run can make things worse, not better. Dryers are built for 4\".",
          "אותו אוויר, צינור אחר. מתחת לכ-1,000 FPM המוך שוקע ומצטבר, ולכן הגדלה ל-5\" או 6\" בצנרת ארוכה יכולה דווקא להחמיר. מייבשים מתוכננים ל-4\".",
        )}
      </Explain>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Job time and cost                                                   */
/* ------------------------------------------------------------------ */

export function TimeCostTool() {
  const L = useTx();
  const job = useDvs((s) => s.job);
  const [ductFt, setDuctFt] = useState(job.ductFeet || 15);
  const [elbows, setElbows] = useState(job.elbows90 + job.elbows45 || 2);
  const [stories, setStories] = useState(2);
  const [roof, setRoof] = useState(job.termination === "roof");
  const [nest, setNest] = useState(false);
  const [swap, setSwap] = useState(false);
  const [stacked, setStacked] = useState(false);
  const [drive, setDrive] = useState(25);
  const [rate, setRate] = useState(95);
  const [parts, setParts] = useState(0);
  const [markup, setMarkup] = useState(40);
  const r = jobTimeCost({ ductFt, elbows, stories, roof, birdNest: nest, transitionSwap: swap, stackedOrCloset: stacked, driveMin: drive, hourlyRate: rate, partsCost: parts, markupPct: markup });
  const labels: Record<string, string> = {
    setup: L("Setup and drop cloths", "התארגנות וכיסוי"),
    brush: L("Brushing the run", "הברשת הצינור"),
    elbows: L("Elbows", "זוויות"),
    roof: L("Roof access", "עלייה לגג"),
    nest: L("Bird nest removal", "הוצאת קן"),
    transition: L("Transition swap", "החלפת צינור חיבור"),
    stacked: L("Stacked unit / closet", "מייבש מוערם / בארון"),
    test: L("Airflow test and cleanup", "בדיקת זרימה וניקיון"),
  };
  const hm = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
  return (
    <div className="space-y-4">
      <div className={grid3}>
        <Num label={L("Duct length", "אורך צינור")} suffix="ft" value={ductFt} onChange={setDuctFt} />
        <Num label={L("Elbows", "זוויות")} value={elbows} onChange={(n) => setElbows(Math.round(n))} step={1} />
        <Num label={L("Stories", "קומות")} value={stories} onChange={(n) => setStories(Math.max(1, Math.round(n)))} step={1} />
        <Num label={L("Drive there", "נסיעה")} suffix="min" value={drive} onChange={setDrive} />
        <Num label={L("Hourly rate", "תעריף שעתי")} suffix="$/h" value={rate} onChange={setRate} />
        <Num label={L("Parts cost", "עלות חלקים")} suffix="$" value={parts} onChange={setParts} />
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Check label={L("Roof termination", "יציאה בגג")} on={roof} onChange={setRoof} />
        <Check label={L("Bird nest", "קן ציפורים")} on={nest} onChange={setNest} />
        <Check label={L("Replace the transition", "החלפת צינור חיבור")} on={swap} onChange={setSwap} />
        <Check label={L("Stacked unit or tight closet", "מייבש מוערם או ארון צר")} on={stacked} onChange={setStacked} />
      </div>
      {parts > 0 ? <Num label={L("Parts markup", "רווח על חלקים")} suffix="%" value={markup} onChange={setMarkup} /> : null}
      <div className={grid3}>
        <Result label={L("On site", "בשטח")} value={hm(r.onSite)} sub={L("plus {d} min driving", "ועוד {d} דק' נסיעה", { d: drive })} tone="plain" />
        <Result label={L("Book a slot of", "לשריין חלון של")} value={hm(r.slot)} tone="plain" />
        <Result label={L("Price to cover it", "מחיר שמכסה")} value={money(r.price)} sub={L("labor {l} + parts {p}", "עבודה {l} + חלקים {p}", { l: money(r.labor), p: money(r.partsPrice) })} />
      </div>
      <div className="divide-y divide-line rounded-xl border border-line px-3">
        {r.parts.map((p) => (
          <Row key={p.key} label={labels[p.key]} value={`${p.min} min`} />
        ))}
      </div>
      <Explain>
        {L(
          "Ballpark minutes from typical field times. Adjust after a few jobs: if you're always faster, lower your rate assumptions, not your price.",
          "הערכה לפי זמני שטח מקובלים. כדאי לכייל אחרי כמה עבודות: אם אתם תמיד מהירים יותר, תעדכנו את ההנחות, לא את המחיר.",
        )}
      </Explain>
      <CopyBtn
        text={L("Estimated time on site: about {t}. Estimated price: {p}.", "זמן משוער בשטח: כ-{t}. מחיר משוער: {p}.", { t: hm(r.onSite), p: money(r.price) })}
        label={L("Copy estimate for the client", "העתק הערכה ללקוח")}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Cleaning interval                                                   */
/* ------------------------------------------------------------------ */

export function IntervalTool() {
  const L = useTx();
  const job = useDvs((s) => s.job);
  const lang = useDvs((s) => s.settings.uiLang);
  const [loads, setLoads] = useState(6);
  const [ductFt, setDuctFt] = useState(job.ductFeet || 15);
  const [pets, setPets] = useState(false);
  const [roof, setRoof] = useState(job.termination === "roof");
  const [foil, setFoil] = useState(false);
  const band: AirBand = job.airAfter > 0 && !job.readingsAreSample ? flowBand(toCfm(job.airAfter, job.unit)) : "unknown";
  const r = cleaningInterval({ loadsPerWeek: loads, ductFt, pets, roof, flexFoil: foil, lastReadingBand: band });
  const next = new Date();
  next.setMonth(next.getMonth() + r.months);
  const why: Record<string, string> = {
    loads: L("heavy use", "שימוש רב"),
    light: L("light use", "שימוש קל"),
    long: L("long run", "צנרת ארוכה"),
    pets: L("pet hair", "שיער חיות"),
    roof: L("roof cap screen", "רשת כובע גג"),
    foil: L("foil transition", "חיבור נייר כסף"),
    air: L("weak airflow today", "זרימה חלשה היום"),
  };
  const text = L("Recommended next cleaning: in {m} months (around {d}).", "ניקוי הבא מומלץ: בעוד {m} חודשים (בסביבות {d}).", {
    m: r.months,
    d: next.toLocaleDateString(localeOf(lang), { month: "long", year: "numeric" }),
  });
  return (
    <div className="space-y-4">
      <div className={grid2}>
        <Num label={L("Loads per week", "כביסות בשבוע")} value={loads} onChange={setLoads} step={1} />
        <Num label={L("Duct length", "אורך צינור")} suffix="ft" value={ductFt} onChange={setDuctFt} />
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        <Check label={L("Pets in the home", "חיות בבית")} on={pets} onChange={setPets} />
        <Check label={L("Roof termination", "יציאה בגג")} on={roof} onChange={setRoof} />
        <Check label={L("Foil / vinyl transition", "חיבור נייר כסף / ויניל")} on={foil} onChange={setFoil} />
      </div>
      <Result
        label={L("Clean every", "לנקות כל")}
        value={L("{m} months", "{m} חודשים", { m: r.months })}
        tone={r.months <= 6 ? "warn" : "ok"}
        sub={r.reasons.length ? r.reasons.map((k) => why[k]).join(" · ") : L("standard yearly cleaning", "ניקוי שנתי רגיל")}
      />
      <Explain>
        {L(
          "Starts from the yearly cleaning fire services recommend, then adjusts. Set the client's reminder to match so they get the text at the right time.",
          "מתחיל מהניקוי השנתי ששירותי הכבאות ממליצים עליו, ומתאים לפי הבית. כדאי לקבוע את התזכורת ללקוח בהתאם.",
        )}
      </Explain>
      <CopyBtn text={text} label={L("Copy for the client", "העתק ללקוח")} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Code reference                                                      */
/* ------------------------------------------------------------------ */

const CODE_ITEMS: { en: [string, string]; he: [string, string]; ref: string }[] = [
  { ref: "M1502.1", en: ["Vent to the outside", "Dryer exhaust must go outdoors, never into an attic, crawl space, chimney or wall cavity."], he: ["יציאה החוצה", "פליטת המייבש חייבת לצאת החוצה, לא לעליית גג, לחלל זחילה, לארובה או לתוך קיר."] },
  { ref: "M1502.2", en: ["Independent system", "The dryer duct runs alone. It can't be tied into other exhaust ducts or a plumbing vent."], he: ["מערכת נפרדת", "צינור המייבש עובר לבד. אסור לחבר אותו לצינורות פליטה אחרים או לאוורור אינסטלציה."] },
  { ref: "M1502.3", en: ["Termination", "Ends outside with a backdraft damper. No screen on the cap. Usually 3 ft from openings into the building."], he: ["סיום", "מסתיים בחוץ עם דש נגד זרימה חוזרת. בלי רשת על המכסה. בדרך כלל 3 רגל מפתחים לבניין."] },
  { ref: "M1502.4.1", en: ["Material", "Rigid metal, at least 0.016 in. (28 gauge) thick, smooth inside, 4 in. diameter."], he: ["חומר", "מתכת קשיחה בעובי 0.016 אינץ' (גייג' 28) לפחות, חלקה מבפנים, קוטר 4 אינץ'."] },
  { ref: "M1502.4.2", en: ["Joints", "Male end points with the airflow. Joints sealed with foil tape or clamps; no screws or fasteners sticking into the duct."], he: ["חיבורים", "הקצה הזכרי בכיוון הזרימה. חיבורים עם סרט אלומיניום או חבקים; בלי ברגים שחודרים לצינור."] },
  { ref: "M1502.4.3", en: ["Transition duct", "Listed transition only (UL 2158A), max 8 ft, one piece, not hidden inside walls, floors or ceilings."], he: ["צינור חיבור", "רק צינור חיבור מאושר (UL 2158A), עד 8 רגל, חתיכה אחת, לא מוסתר בקירות, רצפות או תקרות."] },
  { ref: "M1502.4.4", en: ["Booster fans", "A dryer exhaust power ventilator must be listed (UL 705) and installed per its instructions."], he: ["מאווררי בוסטר", "מאוורר עזר לפליטת מייבש חייב להיות מאושר (UL 705) ומותקן לפי ההוראות שלו."] },
  { ref: "M1502.4.5", en: ["Length", "35 ft max, minus 5 ft per 90° and 2.5 ft per 45° fitting, unless the dryer maker allows longer or a listed booster fan is installed."], he: ["אורך", "עד 35 רגל, פחות 5 רגל לכל זווית 90° ו-2.5 לכל 45°, אלא אם היצרן מתיר יותר או שהותקן מאוורר בוסטר מאושר."] },
  { ref: "M1502.4.6", en: ["Length label", "If the run is concealed, a label within 6 ft of the dryer connection shows the equivalent length."], he: ["תווית אורך", "אם הצינור מוסתר, תווית במרחק 6 רגל מחיבור המייבש מציינת את האורך השקול."] },
  { ref: "M1502.5", en: ["Protection", "Concealed duct within 1¼ in. of a stud or joist face needs a steel shield plate against nails."], he: ["הגנה", "צינור מוסתר במרחק 1¼ אינץ' מקורה צריך פלטת מגן מפלדה נגד מסמרים."] },
  { ref: "M1502.6", en: ["Makeup air", "Closets with a dryer over 200 CFM need an opening for makeup air (often 100 sq in.)."], he: ["אוויר חוזר", "ארון עם מייבש מעל 200 CFM צריך פתח לאוויר חוזר (לרוב 100 אינץ' רבוע)."] },
];

export function CodeTool() {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const [q, setQ] = useState("");
  const items = CODE_ITEMS.filter((i) => !q.trim() || `${i.ref} ${i[lang].join(" ")}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="space-y-3">
      <p className="flex items-start gap-2 rounded-lg bg-warn-soft px-3 py-2 text-xs leading-relaxed text-warn">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" />
        {L(
          "A plain-language field guide to IRC section M1502 (2021), not legal advice and not the code text. NYC and NJ adopt their own editions with local changes; your inspector and the dryer's install manual have the final word.",
          "מדריך שטח בשפה פשוטה לסעיף M1502 של ה-IRC (2021). זה לא ייעוץ משפטי ולא נוסח התקן. ניו יורק וניו ג'רזי מאמצות מהדורות משלהן עם שינויים מקומיים; למפקח ולהוראות ההתקנה של המייבש המילה האחרונה.",
        )}
      </p>
      <input type="search" className="h-11 w-full rounded-lg border border-line bg-bg px-3 text-sm" placeholder={L("Search: length, tape, closet...", "חיפוש: אורך, סרט, ארון...")} value={q} onChange={(e) => setQ(e.target.value)} />
      <ul className="divide-y divide-line rounded-xl border border-line">
        {items.map((i) => (
          <li key={i.ref} className="flex gap-3 px-3 py-2.5">
            <span dir="ltr" className="mt-0.5 shrink-0 rounded-md bg-navy/10 px-1.5 py-0.5 font-mono text-[11px] font-bold text-navy">
              {i.ref}
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-bold">{i[lang][0]}</span>
              <span className="block text-sm text-muted">{i[lang][1]}</span>
            </span>
          </li>
        ))}
        {items.length === 0 ? <li className="px-3 py-4 text-center text-sm text-muted">{L("Nothing matches.", "אין התאמה.")}</li> : null}
      </ul>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Gas dryer safety                                                    */
/* ------------------------------------------------------------------ */

const GAS_STEPS: { id: string; en: [string, string]; he: [string, string] }[] = [
  { id: "smell", en: ["Smell check on arrival", "Any rotten-egg smell: don't touch switches, leave, call the gas company from outside."], he: ["בדיקת ריח בהגעה", "ריח של ביצים סרוחות: לא לגעת במתגים, לצאת, ולהתקשר לחברת הגז מבחוץ."] },
  { id: "co-air", en: ["CO meter on, ambient reading", "Note the room's CO before starting. Above 9 ppm in the room: find out why first."], he: ["מד CO פועל, קריאת רקע", "לרשום את רמת ה-CO בחדר לפני ההתחלה. מעל 9 ppm בחדר: לברר קודם למה."] },
  { id: "valve", en: ["Shut the gas valve", "Quarter-turn valve handle across the pipe = off. Then unplug the dryer."], he: ["סגירת ברז הגז", "ידית הברז ניצבת לצינור = סגור. אחר כך לנתק את המייבש מהחשמל."] },
  { id: "connector", en: ["Inspect the connector", "Flexible connector should be coated stainless, not kinked, not older-style uncoated brass. No connector through a wall."], he: ["בדיקת צינור הגז הגמיש", "צינור גמיש מנירוסטה מצופה, בלי קיפולים, לא פליז ישן לא מצופה. לא דרך קיר."] },
  { id: "move", en: ["Move the dryer gently", "Don't pull on the gas line. Pull straight out, a few inches at a time."], he: ["להזיז בעדינות", "לא למשוך בצינור הגז. למשוך ישר החוצה, כמה סנטימטרים בכל פעם."] },
  { id: "reconnect", en: ["Reconnect and reopen", "Yellow gas-rated thread sealant or tape only on male threads; never on flare fittings."], he: ["חיבור מחדש ופתיחה", "חומר איטום או סרט צהוב מאושר לגז רק על הברגה זכרית; אף פעם לא על חיבורי פלייר."] },
  { id: "leak", en: ["Leak test", "Soap solution on every joint you touched. Bubbles = leak: shut off, redo, test again."], he: ["בדיקת דליפה", "מי סבון על כל חיבור שנגעתם בו. בועות = דליפה: לסגור, לתקן, לבדוק שוב."] },
  { id: "co-exhaust", en: ["CO at the exhaust while running", "Run on high heat 10 minutes. Exhaust CO should settle low; a climbing reading points to a burner or vent problem."], he: ["CO ביציאה בזמן פעולה", "להפעיל על חום גבוה 10 דקות. ה-CO ביציאה אמור להתייצב נמוך; קריאה שעולה מצביעה על בעיה במבער או בצינור."] },
  { id: "flame", en: ["Look at the flame", "Steady blue with small tips. Lazy yellow or orange flame: recommend a gas appliance tech."], he: ["לבדוק את הלהבה", "כחולה ויציבה עם קצוות קטנים. להבה צהובה או כתומה עצלה: להמליץ על טכנאי גז."] },
  { id: "alarm", en: ["CO alarm in the home", "Recommend a working CO alarm near sleeping areas (required in NY and NJ homes with gas appliances)."], he: ["גלאי CO בבית", "להמליץ על גלאי CO תקין ליד חדרי השינה (חובה בבתים עם מכשירי גז בניו יורק וניו ג'רזי)."] },
];

export function GasSafetyTool() {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const logEvent = useDvs((s) => s.logEvent);
  const [done, setDone] = useState<Set<string>>(new Set());
  const all = done.size === GAS_STEPS.length;
  const toggle = (id: string) => {
    const next = new Set(done);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setDone(next);
  };
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-3">
          <div className={cn("h-full rounded-full transition-[width]", all ? "bg-ok" : "bg-accent")} style={{ width: `${(done.size / GAS_STEPS.length) * 100}%` }} />
        </div>
        <span className="font-mono text-sm font-bold" dir="ltr">
          {done.size}/{GAS_STEPS.length}
        </span>
      </div>
      <ol className="space-y-1.5">
        {GAS_STEPS.map((step, i) => {
          const on = done.has(step.id);
          return (
            <li key={step.id}>
              <button
                type="button"
                onClick={() => toggle(step.id)}
                aria-pressed={on}
                className={cn("flex w-full items-start gap-3 rounded-lg border px-3 py-2.5 text-start", on ? "border-ok/40 bg-ok-soft" : "border-line bg-surface-2")}
              >
                {on ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-ok" /> : <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border-2 border-line font-mono text-[10px] font-bold text-faint">{i + 1}</span>}
                <span className="min-w-0">
                  <span className={cn("block text-sm font-bold", on && "text-muted line-through")}>{step[lang][0]}</span>
                  <span className="block text-xs text-muted">{step[lang][1]}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap gap-2">
        <Btn
          tone="accent"
          disabled={done.size === 0}
          onClick={() => {
            logEvent(`Gas safety checks: ${done.size}/${GAS_STEPS.length}${all ? " (all)" : ""}`);
            buzz();
            toast.success(L("Logged on the current visit", "נרשם בביקור הנוכחי"));
          }}
        >
          <ClipboardList className="size-4" />
          {L("Log on current visit", "רשום בביקור הנוכחי")}
        </Btn>
        <Btn tone="ghost" onClick={() => setDone(new Set())} disabled={done.size === 0}>
          <RotateCcw className="size-4" />
          {L("Reset", "איפוס")}
        </Btn>
      </div>
      <Explain>
        {L(
          "A field habit list, not a gas certification. If a leak can't be stopped or CO stays high, shut the appliance off, get people out, and call the utility or 911.",
          "רשימת הרגלים לשטח, לא הסמכת גז. אם אי אפשר לעצור דליפה או שה-CO נשאר גבוה, לכבות את המכשיר, להוציא אנשים ולהתקשר לחברת הגז או ל-911.",
        )}
      </Explain>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Printable job sheet                                                 */
/* ------------------------------------------------------------------ */

export function JobSheetTool() {
  const L = useTx();
  const job = useDvs((s) => s.job);
  const [open, setOpen] = useState(false);
  const [prefill, setPrefill] = useState(Boolean(job.clientName.trim()));
  const [copies, setCopies] = useState<"1" | "2">("1");
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">
        {L(
          "A one-page paper form for jobs where the phone stays in the truck: client, run, readings, checklist, parts, signature.",
          "טופס נייר של עמוד אחד לעבודות שהטלפון נשאר ברכב: לקוח, צנרת, מדידות, צ'קליסט, חלקים, חתימה.",
        )}
      </p>
      <Check label={L("Fill in from the current visit", "למלא מהביקור הנוכחי")} hint={job.clientName.trim() || job.id} on={prefill} onChange={setPrefill} />
      <Segment
        label={L("Per page", "לעמוד")}
        value={copies}
        onChange={setCopies}
        options={[
          { id: "1", label: L("Full page", "עמוד מלא") },
          { id: "2", label: L("Two half sheets", "שני חצאים") },
        ]}
      />
      <Btn tone="accent" onClick={() => setOpen(true)}>
        <Printer className="size-4" />
        {L("Open printable sheet", "פתח טופס להדפסה")}
      </Btn>
      {open ? <JobSheetPrint prefill={prefill} half={copies === "2"} onClose={() => setOpen(false)} /> : null}
    </div>
  );
}

function JobSheetPrint({ prefill, half, onClose }: { prefill: boolean; half: boolean; onClose: () => void }) {
  const L = useTx();
  const settings = useDvs((s) => s.settings);
  const job = useDvs((s) => s.job);
  const safety = settings.safetyItems;
  const locale = localeOf(settings.uiLang);
  const v = (value: string | number) => (prefill && value !== "" && value !== 0 ? String(value) : "");
  const line = "border-b border-paper-line min-h-7 px-1 font-semibold";
  const label = "text-[10px] font-bold tracking-wider text-paper-muted uppercase";
  const sheet = (
    <div className={cn("doc-paper doc-row rounded-xl border border-paper-line bg-white text-paper-ink", half ? "p-4 text-[11px]" : "p-8 text-sm")}>
      <header className="flex items-center justify-between gap-3 border-b-2 border-navy pb-2">
        <img src={logoSrc(settings)} alt="" className={half ? "h-8" : "h-11"} />
        <div className="text-end">
          <p className="font-extrabold text-navy">{L("Job sheet", "דף עבודה")}</p>
          <p className="font-mono text-paper-muted" dir="ltr">
            {prefill ? job.id : "DVS-______"} · {prefill ? formatISODate(job.serviceDate, locale) : formatISODate(todayISO(), locale)}
          </p>
        </div>
      </header>
      <div className={cn("mt-3 grid grid-cols-2", half ? "gap-2" : "gap-3")}>
        {[
          [L("Client", "לקוח"), v(job.clientName)],
          [L("Phone", "טלפון"), v(job.clientPhone)],
          [L("Address", "כתובת"), v(job.clientAddress)],
          [L("Dryer (gas / electric, model)", "מייבש (גז / חשמל, דגם)"), v(job.dryer)],
        ].map(([k, value]) => (
          <div key={k}>
            <p className={label}>{k}</p>
            <p className={line}>{value}</p>
          </div>
        ))}
      </div>
      <div className={cn("mt-3 grid grid-cols-4", half ? "gap-2" : "gap-3")}>
        {[
          [L("Duct ft", "רגל צינור"), v(job.ductFeet)],
          ["90°", v(job.elbows90)],
          ["45°", v(job.elbows45)],
          [L("Exit: wall / roof", "יציאה: קיר / גג"), v(job.termination)],
        ].map(([k, value]) => (
          <div key={k}>
            <p className={label}>{k}</p>
            <p className={line}>{value}</p>
          </div>
        ))}
      </div>
      <table className="mt-3 w-full border-collapse">
        <thead>
          <tr className={label}>
            <th className="border border-paper-line px-1 py-1 text-start">{L("Reading", "מדידה")}</th>
            <th className="border border-paper-line px-1 py-1">{L("Before", "לפני")}</th>
            <th className="border border-paper-line px-1 py-1">{L("After", "אחרי")}</th>
            <th className="border border-paper-line px-1 py-1">{L("Unit", "יחידה")}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="border border-paper-line px-1 py-1.5">{L("Airflow at the cap", "זרימה ביציאה")}</td>
            <td className="border border-paper-line px-1 text-center font-mono">{v(job.airBefore)}</td>
            <td className="border border-paper-line px-1 text-center font-mono">{v(job.airAfter)}</td>
            <td className="border border-paper-line px-1 text-center">{prefill ? job.unit : "CFM / MPH / FPM"}</td>
          </tr>
          <tr>
            <td className="border border-paper-line px-1 py-1.5">{L("CO (gas dryers)", "CO (מייבשי גז)")}</td>
            <td className="border border-paper-line px-1" />
            <td className="border border-paper-line px-1 text-center font-mono">{v(job.coPpm)}</td>
            <td className="border border-paper-line px-1 text-center">ppm</td>
          </tr>
        </tbody>
      </table>
      <div className={cn("mt-3 grid", half ? "grid-cols-2 gap-x-3 gap-y-0.5" : "grid-cols-2 gap-x-4 gap-y-1")}>
        {safety.map((item) => (
          <p key={item.id} className="flex items-start gap-1.5">
            <span className="mt-0.5 size-3 shrink-0 border border-paper-ink" />
            {item.text}
          </p>
        ))}
      </div>
      <div className="mt-3">
        <p className={label}>{L("Work done, parts used, notes", "עבודה שבוצעה, חלקים, הערות")}</p>
        <div className={cn("mt-1 space-y-0", prefill && job.notes ? "" : "")}>
          {prefill && job.notes ? <p className={line}>{job.notes}</p> : null}
          {Array.from({ length: half ? 2 : 5 }, (_, i) => (
            <p key={i} className={line} />
          ))}
        </div>
      </div>
      <div className={cn("mt-4 grid grid-cols-3", half ? "gap-2" : "gap-4")}>
        {[L("Total $", "סה״כ $"), L("Paid by", "שולם ב"), L("Client signature", "חתימת לקוח")].map((k) => (
          <div key={k}>
            <p className={cn(line, "min-h-8")} />
            <p className={label}>{k}</p>
          </div>
        ))}
      </div>
      <p className="mt-3 text-center text-[10px] text-paper-muted" dir="ltr">
        {settings.businessName} · {settings.phone} · {settings.site}
        {settings.licenseNo ? ` · Lic. ${settings.licenseNo}` : ""}
      </p>
    </div>
  );
  return (
    <PrintOverlay title={L("Job sheet", "דף עבודה")} icon={<BookOpen />} onClose={onClose}>
      {half ? (
        <div className="space-y-4">
          {sheet}
          {sheet}
        </div>
      ) : (
        sheet
      )}
    </PrintOverlay>
  );
}
