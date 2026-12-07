import { payMethodName } from "@/lib/dvs/analytics";
import { bridgeLine, hazardShort, townLabel, VERRAZZANO_FT, type RecapPeriod, type RecapStats } from "@/lib/dvs/recap";
import { localeOf, tx } from "@/lib/dvs/tx";
import type { UiLang } from "@/lib/dvs/types";

/**
 * The story's words, as plain data. The overlay draws them with motion and
 * the share card draws the very same spec on a canvas, so what gets posted
 * always matches what was on screen.
 */

export type SlideKind = "intro" | "jobs" | "air" | "hazards" | "duct" | "money" | "rhythm" | "growth" | "badges" | "outro";
export type SlideTheme = "navy" | "orange" | "air" | "ember" | "cream" | "money" | "map" | "gold";

export type Bar = { label: string; value: number; display: string };
export type Fact = { label: string; value: string };

export type SlideSpec = {
  kind: SlideKind;
  theme: SlideTheme;
  kicker: string;
  title?: string;
  /** The hero number; counts up on screen. */
  big?: number;
  bigPrefix?: string;
  bigSuffix?: string;
  label?: string;
  lines: string[];
  facts?: Fact[];
  bars?: Bar[];
  barsTitle?: string;
  /** Highlighted single moment (best save, worst vent). */
  callout?: { title: string; before?: number; after?: number; unit?: string; body: string };
  /** Badge names, for the achievements slide. */
  badges?: { name: string; hint: string }[];
  /** Closest badge still to earn. */
  nextBadge?: { name: string; hint: string; progress: number; current: string; goal: string };
};

export function nf(n: number, lang: UiLang, digits = 0) {
  return n.toLocaleString(localeOf(lang), { maximumFractionDigits: digits, minimumFractionDigits: digits });
}

export const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

function monthName(key: string, lang: UiLang, withYear = false) {
  const [y, m] = key.split("-").map(Number);
  return new Date(y || 2026, (m || 1) - 1, 1).toLocaleDateString(localeOf(lang), withYear ? { month: "long", year: "numeric" } : { month: "long" });
}

function dayName(iso: string, lang: UiLang) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y || 2026, (m || 1) - 1, d || 1).toLocaleDateString(localeOf(lang), { month: "long", day: "numeric" });
}

function weekdayPlural(day: number, lang: UiLang) {
  // 4 Jan 2026 is a Sunday.
  const name = new Date(2026, 0, 4 + day).toLocaleDateString(localeOf(lang), { weekday: "long" });
  return lang === "he" ? name : `${name}s`;
}

export function periodLabel(stats: Pick<RecapStats, "period" | "end">, lang: UiLang) {
  const year = stats.end.slice(0, 4);
  const month = Number(stats.end.slice(5, 7));
  switch (stats.period) {
    case "month":
      return monthName(stats.end.slice(0, 7), lang, true);
    case "quarter":
      return tx(lang, "Q{q} {y}", "רבעון {q}, {y}", { q: Math.floor((month - 1) / 3) + 1, y: year });
    case "year":
      return year;
    case "all":
      return tx(lang, "All time", "מההתחלה");
  }
}

export function periodChip(period: RecapPeriod, lang: UiLang) {
  return {
    month: tx(lang, "This month", "החודש"),
    quarter: tx(lang, "This quarter", "הרבעון"),
    year: tx(lang, "This year", "השנה"),
    all: tx(lang, "All time", "הכול"),
  }[period];
}

function introTitle(stats: RecapStats, lang: UiLang, business: string) {
  const vars = { biz: business, y: stats.year, m: monthName(stats.end.slice(0, 7), lang) };
  switch (stats.period) {
    case "month":
      return tx(lang, "Your {m} at {biz}", "ה{m} שלך ב-{biz}", vars);
    case "quarter":
      return tx(lang, "Your quarter at {biz}", "הרבעון שלך ב-{biz}", vars);
    case "year":
      return tx(lang, "Your {y} at {biz}", "ה-{y} שלך ב-{biz}", vars);
    case "all":
      return tx(lang, "The whole story at {biz}", "כל הסיפור ב-{biz}", vars);
  }
}

export function buildSlides(stats: RecapStats, lang: UiLang, business: string): SlideSpec[] {
  const L = (en: string, he: string, vars?: Record<string, string | number>) => tx(lang, en, he, vars);
  const n = (v: number, digits = 0) => nf(v, lang, digits);
  const slides: SlideSpec[] = [];
  const hours = stats.minutes / 60;

  slides.push({
    kind: "intro",
    theme: "navy",
    kicker: periodLabel(stats, lang),
    title: introTitle(stats, lang, business),
    lines:
      stats.jobs > 0
        ? [L("{jobs} jobs. {homes} homes. Here's how it went.", "{jobs} עבודות. {homes} בתים. ככה זה הלך.", { jobs: n(stats.jobs), homes: n(stats.clients) })]
        : [L("No finished jobs in this stretch yet. Pick a longer one.", "עדיין אין עבודות שהסתיימו בתקופה הזו. בחרו תקופה ארוכה יותר.")],
  });

  if (stats.jobs === 0) return slides;

  const jobLines: string[] = [];
  if (stats.minutes > 0) {
    jobLines.push(L("Spent in laundry rooms, basements, crawl spaces and up on roofs.", "בחדרי כביסה, במרתפים, בחללים צרים ועל גגות."));
  }
  if (stats.newClients > 0 && stats.period !== "all") {
    jobLines.push(L("{n} of those homes had never called us before.", "{n} מהבתים האלה התקשרו אלינו בפעם הראשונה.", { n: n(stats.newClients) }));
  }
  slides.push({
    kind: "jobs",
    theme: "orange",
    kicker: L("The work", "העבודה"),
    big: stats.jobs,
    label: stats.jobs === 1 ? L("vent cleaned", "תעלה נוקתה") : L("vents cleaned", "תעלות נוקו"),
    lines: jobLines,
    facts: stats.minutes > 0 ? [{ label: L("hours on the clock", "שעות עבודה"), value: n(hours, hours < 10 ? 1 : 0) }] : undefined,
  });

  if (stats.air) {
    const a = stats.air;
    const lines: string[] = [];
    if (a.dryersEquivalent >= 1) {
      lines.push(
        a.dryersEquivalent === 1
          ? L("That's a whole dryer's worth of air, breathing again.", "זה אוויר של מייבש שלם שחזר לנשום.")
          : L("That's like {n} dryers breathing again.", "זה כמו {n} מייבשים שחזרו לנשום.", { n: n(a.dryersEquivalent) }),
      );
    }
    if (a.rescued > 0) lines.push(L("{n} vents came in choking and left clear.", "{n} תעלות הגיעו חנוקות ויצאו נקיות.", { n: n(a.rescued) }));
    slides.push({
      kind: "air",
      theme: "air",
      kicker: L("Air restored", "אוויר שהוחזר"),
      big: a.cfmGained,
      bigPrefix: "+",
      bigSuffix: " CFM",
      label: L("of airflow brought back, measured on {n} jobs", "זרימת אוויר שהוחזרה, נמדדה ב-{n} עבודות", { n: n(a.measured) }),
      lines,
      callout: {
        title: L("Best save", "ההצלה הכי טובה"),
        before: a.best.before,
        after: a.best.after,
        unit: "CFM",
        body: [a.best.firstName ? L("At {name}'s", "אצל {name}", { name: a.best.firstName }) : "", dayName(a.best.date, lang)].filter(Boolean).join(", "),
      },
    });
  }

  if (stats.hazards) {
    const h = stats.hazards;
    const town = townLabel(h.worst.town, lang);
    const where = town ? (lang === "he" ? (/[a-z]/i.test(town) ? ` ב-${town}` : ` ב${town}`) : ` in ${town}`) : "";
    slides.push({
      kind: "hazards",
      theme: "ember",
      kicker: L("Fire risks removed", "סכנות אש שהוסרו"),
      big: h.total,
      label: L("problems found in {n} vents, and dealt with", "בעיות נמצאו ב-{n} תעלות, וטופלו", { n: n(h.jobsWithHazards) }),
      lines: h.nests > 0 ? [h.nests === 1 ? L("Including one nest pulled out by hand.", "כולל קן אחד שהוצא ביד.") : L("Including {n} nests pulled out by hand.", "כולל {n} קינים שהוצאו ביד.", { n: n(h.nests) })] : [],
      barsTitle: L("What we kept finding", "מה מצאנו שוב ושוב"),
      bars: h.byType.slice(0, 4).map((row) => ({ label: hazardShort(row.id, lang), value: row.count, display: n(row.count) })),
      callout:
        h.worst.count > 1
          ? {
              title: L("The worst one", "הכי גרוע"),
              body: L("{n} problems in a single vent{where}, {date}.", "{n} בעיות בתעלה אחת{where}, {date}.", { n: h.worst.count, where, date: dayName(h.worst.date, lang) }),
            }
          : undefined,
    });
  }

  if (stats.duct) {
    const d = stats.duct;
    const b = bridgeLine(d.bridges);
    const lines = [
      b.kind === "times"
        ? L("That's {x} times across the Verrazzano.", "זה {x} פעמים לאורך גשר ורזאנו.", { x: b.value })
        : L("That's {x}% of the way across the Verrazzano.", "זה {x}% מהדרך לאורך גשר ורזאנו.", { x: b.value }),
    ];
    if (d.liberty >= 1) {
      lines.push(L("Or {x} Statues of Liberty, stacked torch to toe.", "או {x} פסלי חירות, אחד על השני.", { x: n(d.liberty, d.liberty < 10 ? 1 : 0) }));
    }
    slides.push({
      kind: "duct",
      theme: "cream",
      kicker: L("Duct cleaned", "תעלות שנוקו"),
      big: d.feet,
      bigSuffix: L(" ft", " רגל"),
      label: L("of vent pipe, brushed and vacuumed end to end", "של צינור, מוברש ושואב מקצה לקצה"),
      lines,
      facts: [
        { label: L("Verrazzano main span", "המפתח הראשי של ורזאנו"), value: L("{n} ft", "{n} רגל", { n: n(VERRAZZANO_FT) }) },
        { label: L("Longest single run", "הריצה הכי ארוכה"), value: L("{n} ft", "{n} רגל", { n: n(d.longest) }) },
      ],
    });
  }

  if (stats.money) {
    const m = stats.money;
    const facts: Fact[] = [{ label: L("Average ticket", "ממוצע לעבודה"), value: usd(m.avgTicket) }];
    if (m.bestMonth) facts.push({ label: L("Best month", "החודש הכי חזק"), value: `${monthName(m.bestMonth.key, lang)} · ${usd(m.bestMonth.revenue)}` });
    if (m.tips > 0) facts.push({ label: L("Tips", "טיפים"), value: L("{amount} from {n} people", "מ-{n} לקוחות · {amount}", { amount: usd(m.tips), n: m.tippedJobs }) });
    const paidTotal = m.methods.reduce((sum, row) => sum + row.value, 0);
    slides.push({
      kind: "money",
      theme: "money",
      kicker: L("The money", "הכסף"),
      big: m.revenue,
      bigPrefix: "$",
      label: L("billed for honest work", "חויבו על עבודה ישרה"),
      lines: [],
      facts,
      barsTitle: L("How people paid", "איך שילמו"),
      bars:
        paidTotal > 0
          ? m.methods.slice(0, 5).map((row) => ({ label: payMethodName(row.id, lang), value: row.value, display: `${Math.round((row.value / paidTotal) * 100)}%` }))
          : undefined,
    });
  }

  if (stats.rhythm) {
    const r = stats.rhythm;
    const facts: Fact[] = [];
    if (r.busiestDay) facts.push({ label: L("Busiest day", "היום הכי עמוס"), value: L("{date}, {n} jobs", "{date}, {n} עבודות", { date: dayName(r.busiestDay.date, lang), n: r.busiestDay.jobs }) });
    if (r.busiestMonth) facts.push({ label: L("Busiest month", "החודש הכי עמוס"), value: L("{m}, {n} jobs", "{m}, {n} עבודות", { m: monthName(r.busiestMonth.key, lang), n: r.busiestMonth.jobs }) });
    if (r.busiestWeekday) facts.push({ label: L("Favorite day to work", "היום האהוב בשבוע"), value: weekdayPlural(r.busiestWeekday.day, lang) });
    if (r.town) facts.push({ label: L("Home turf", "המגרש הביתי"), value: L("{town}, {n} jobs", "{town}, {n} עבודות", { town: r.town.name, n: r.town.jobs }) });
    if (r.loyal) facts.push({ label: L("Most loyal client", "הלקוח הכי נאמן"), value: L("{name}, {n} visits", "{name}, {n} ביקורים", { name: r.loyal.firstName, n: r.loyal.visits }) });
    if (r.earliest && r.earliest.hour < 9) {
      const t = new Date(2026, 0, 1, r.earliest.hour, r.earliest.minute).toLocaleTimeString(localeOf(lang), { hour: "numeric", minute: "2-digit" });
      facts.push({ label: L("Earliest start", "ההתחלה הכי מוקדמת"), value: t });
    }
    if (facts.length >= 2) {
      slides.push({
        kind: "rhythm",
        theme: "map",
        kicker: L("Your rhythm", "הקצב שלך"),
        title: r.town ? L("{town} kept you busy.", "{town} החזיקה אותך עסוק.", { town: r.town.name }) : L("Where the days went.", "לאן הלכו הימים."),
        lines: [],
        facts,
      });
    }
  }

  if (stats.growth) {
    const g = stats.growth;
    const facts: Fact[] = [];
    if (g.leadsWon) facts.push({ label: L("Leads turned into jobs", "פניות שהפכו לעבודות"), value: g.leadsTotal > g.leadsWon ? `${n(g.leadsWon)} / ${n(g.leadsTotal)}` : n(g.leadsWon) });
    if (g.proposalsWon) facts.push({ label: L("Proposals accepted", "הצעות שאושרו"), value: `${n(g.proposalsWon)} · ${usd(g.proposalsValue)}` });
    if (g.plansStarted) facts.push({ label: L("Maintenance plans signed", "תוכניות תחזוקה שנחתמו"), value: `${n(g.plansStarted)} · ${usd(g.plansValue)}${L("/yr", "/שנה")}` });
    if (g.messagesSent) facts.push({ label: L("Customers reminded", "לקוחות שקיבלו תזכורת"), value: n(g.messagesSent) });
    slides.push({
      kind: "growth",
      theme: "orange",
      kicker: L("Building it", "בונים את העסק"),
      title: L("Not just the jobs. The business behind them.", "לא רק העבודות. העסק שמאחוריהן."),
      lines: [],
      facts,
    });
  }

  const nb = stats.nextBadge;
  const nextBadge = nb
    ? { name: lang === "he" ? nb.he : nb.en, hint: lang === "he" ? nb.hintHe : nb.hintEn, progress: nb.progress, current: nb.id === "revenue" ? usd(nb.current) : n(nb.current), goal: nb.id === "revenue" ? usd(nb.goal) : n(nb.goal) }
    : undefined;
  if (stats.achievements.length) {
    slides.push({
      kind: "badges",
      theme: "gold",
      kicker: L("Badges earned", "תגים שהושגו"),
      big: stats.achievements.length,
      label: stats.achievements.length === 1 ? L("badge unlocked", "תג נפתח") : L("badges unlocked", "תגים נפתחו"),
      lines: [],
      badges: stats.achievements.slice(0, 5).map((badge) => ({ name: lang === "he" ? badge.he : badge.en, hint: lang === "he" ? badge.hintHe : badge.hintEn })),
      nextBadge,
    });
  }

  const summary: Fact[] = [{ label: L("Jobs", "עבודות"), value: n(stats.jobs) }];
  if (stats.minutes > 0) summary.push({ label: L("Hours", "שעות"), value: n(hours, 0) });
  if (stats.air) summary.push({ label: L("CFM restored", "CFM שהוחזרו"), value: `+${n(stats.air.cfmGained)}` });
  if (stats.hazards) summary.push({ label: L("Hazards fixed", "סכנות שטופלו"), value: n(stats.hazards.total) });
  if (stats.duct) summary.push({ label: L("Feet of duct", "רגל של תעלה"), value: n(stats.duct.feet) });
  if (stats.money) summary.push({ label: L("Billed", "חויב"), value: usd(stats.money.revenue) });
  if (summary.length < 6 && stats.clients) summary.push({ label: L("Homes", "בתים"), value: n(stats.clients) });

  slides.push({
    kind: "outro",
    theme: "cream",
    kicker: periodLabel(stats, lang),
    title: L("That's a season.", "זו הייתה עונה."),
    lines: [L("Thank you to every customer who let us in.", "תודה לכל לקוח שפתח לנו את הדלת.")],
    facts: summary.slice(0, 6),
  });

  return slides;
}
