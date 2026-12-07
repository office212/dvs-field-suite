import { ACTIONS, byId, DRYERS, HAZARDS, TERMINATIONS } from "./content";
import {
  addYearsISO,
  ductLimit,
  equivalentLength,
  flowBand,
  flowFromCfm,
  formatISODate,
  formatMonthYear,
  gainPct,
  money,
  pricedLines,
  toCfm,
  totals,
} from "./calc";
import { t } from "./i18n";
import type { Job, ReportLang, Settings } from "./types";

const LOCALES: Record<ReportLang, string> = {
  en: "en-US",
  es: "es-US",
  he: "he-IL",
};

export function jobMetrics(job: Job) {
  const beforeCfm = toCfm(job.airBefore, job.unit);
  const afterCfm = toCfm(job.airAfter, job.unit);
  const after = flowFromCfm(afterCfm);
  const before = flowFromCfm(beforeCfm);
  const ded = equivalentLength(job);
  const pct = gainPct(beforeCfm, afterCfm);
  const band = flowBand(afterCfm);
  const beforeBand = flowBand(beforeCfm);
  let safety: "resolved" | "restricted" | "maintained" = "restricted";
  if (beforeBand === "good" || beforeBand === "excellent") {
    safety = afterCfm >= beforeCfm ? "maintained" : "restricted";
  } else if (band === "good" || band === "excellent" || band === "marginal") {
    safety = "resolved";
  }
  return { beforeCfm, afterCfm, before, after, ded, pct, band, beforeBand, safety };
}

export function narrative(job: Job, lang: ReportLang) {
  const m = jobMetrics(job);
  const limit = m.ded <= ductLimit(job) ? t(lang, "pass") : t(lang, "longRun");
  if (m.beforeCfm <= 0 && m.afterCfm > 0) {
    return t(lang, "fromZero", {
      after: m.after.cfm,
      ded: m.ded,
      limit,
    });
  }
  const gain =
    m.pct === null ? "" : t(lang, "gainBit", { pct: m.pct > 0 ? `+${m.pct}` : String(m.pct) });
  return t(lang, "narrative", {
    before: m.before.cfm,
    after: m.after.cfm,
    gain,
    ded: m.ded,
    limit,
  });
}

function localizedName(
  list: { id: string; name: { en: string; es: string; he: string } }[],
  id: string,
  lang: ReportLang,
) {
  return byId(list, id)?.name[lang] ?? id;
}

export function buildReport(job: Job, lang: ReportLang, settings: Settings) {
  const m = jobMetrics(job);
  const lines = pricedLines(job, lang);
  const sum = totals(job);
  const locale = LOCALES[lang];
  const name = job.clientName.trim() || t(lang, "valued");
  const address = job.clientAddress.trim() || "New York / New Jersey";
  const date = formatISODate(job.serviceDate, locale);
  const next = formatMonthYear(addYearsISO(job.serviceDate, 1), locale);
  const lead = job.docKind === "estimate" ? t(lang, "estimateLead") : t(lang, "certificateLead");
  const out: string[] = [];

  out.push(`*${(settings.businessName || "Dryer Vent Services").toUpperCase()}*`);
  out.push(`*${lead}*`);
  out.push(`${t(lang, "date")}: ${date}  ·  ${t(lang, "ref")} ${job.id}`);
  out.push(`${t(lang, "client")}: ${name}`);
  out.push(`${t(lang, "property")}: ${address}`);
  if (job.clientPhone.trim()) out.push(`${t(lang, "phoneShort")}: ${job.clientPhone.trim()}`);
  out.push(
    `${t(lang, "system")}: ${localizedName(TERMINATIONS, job.termination, lang)} · ${localizedName(DRYERS, job.dryer, lang)}`,
  );
  const makeModel = dryerMakeModel(job);
  if (makeModel) out.push(`${pick(lang, EXTRA.dryerUnit)}: ${makeModel}`);

  if (job.docKind === "certificate" || job.airAfter > 0 || job.airBefore > 0) {
    out.push("");
    out.push(`*${t(lang, "airHead")}*`);
    out.push(`${t(lang, "beforeShort")}: ${job.airBefore} ${job.unit}`);
    out.push(`${t(lang, "afterShort")}: ${job.airAfter} ${job.unit}`);
    out.push(`${m.after.cfm} CFM · ${m.after.fpm} FPM · ${m.after.mph} MPH`);
    if (m.pct === null) out.push(`${t(lang, "recovery")}: ${t(lang, "restored")}`);
    else out.push(`${t(lang, "recovery")}: ${m.pct > 0 ? "+" : ""}${m.pct}%`);
    out.push(
      `${t(lang, "dedLine")}: ${m.ded} ft (${job.ductFeet} ft, ${job.elbows90}×90°, ${job.elbows45}×45°) — ${m.ded <= ductLimit(job) ? t(lang, "pass") : t(lang, "longRun")}`,
    );
    if (job.coPpm > 0) out.push(`${t(lang, "coLine")}: ${job.coPpm} ppm`);
    for (const line of extraAirLines(job, lang)) out.push(line);
    out.push(`${t(lang, "verdict")}: ${t(lang, m.safety)}`);
  }

  const hazards = job.hazards
    .map((id) => HAZARDS.find((h) => h.id === id))
    .filter((h) => h !== undefined);
  out.push("");
  out.push(`*${t(lang, "findingsHead")}*`);
  if (hazards.length === 0) out.push(`• ${t(lang, "routine")}`);
  else for (const hazard of hazards) out.push(`• ${hazard.name[lang]}`);

  const actions = job.actions
    .map((id) => ACTIONS.find((a) => a.id === id))
    .filter((a) => a !== undefined);
  if (actions.length) {
    out.push("");
    out.push(`*${t(lang, "workHead")}*`);
    for (const action of actions) out.push(`• ${action.name[lang]}`);
  }

  if (job.notes.trim()) {
    out.push("");
    out.push(`*${t(lang, "notesHead")}*`);
    out.push(job.notes.trim());
  }

  if (job.showPricing) {
    out.push("");
    out.push(`*${job.docKind === "estimate" ? t(lang, "quoteHead") : t(lang, "summaryHead")} — ${t(lang, job.payStatus)} · ${t(lang, job.payMethod)}*`);
    if (lines.length === 0) out.push(`• ${t(lang, "noLines")}`);
    for (const line of lines) out.push(`• ${line.name}: ${money(line.price)}`);
    if (sum.discount > 0) out.push(`• ${t(lang, "discount")}: -${money(sum.discount)}`);
    if (sum.tax > 0) out.push(`• ${t(lang, "tax")}: ${money(sum.tax)}`);
    out.push(`*${t(lang, "totalHead")}: ${money(sum.total)}*`);
    if (sum.deposit > 0) {
      out.push(`• ${t(lang, "deposit")}: -${money(sum.deposit)}`);
      out.push(`*${t(lang, "balance")}: ${money(sum.balance)}*`);
    }
  }

  out.push("");
  out.push(`${t(lang, "nextHead")}: ${next}`);
  out.push(t(lang, "why"));
  out.push(`${settings.techName} · ${settings.phone} · ${settings.site}`);
  if (settings.reviewLink.trim()) {
    out.push("");
    out.push(`${t(lang, "reviewAsk")}`);
    out.push(settings.reviewLink.trim());
  }
  return out.join("\n");
}

/** Short next-day message asking for a Google review. */
export function buildFollowUp(job: Job, lang: ReportLang, settings: Settings) {
  const locale = LOCALES[lang];
  const next = formatMonthYear(addYearsISO(job.serviceDate, 1), locale);
  return t(lang, "followUpText", {
    name: job.clientName.trim() || t(lang, "valued"),
    tech: settings.techName,
    biz: settings.businessName || "Dryer Vent Services",
    link: settings.reviewLink.trim(),
    next,
  });
}

/**
 * Plain-text job note for pasting into Housecall Pro: no WhatsApp asterisks,
 * no markdown, always English (it is an internal record).
 */
export function buildHcpNote(job: Job, settings: Settings) {
  const m = jobMetrics(job);
  const lines = pricedLines(job, "en");
  const sum = totals(job);
  const out: string[] = [];
  const biz = (settings.businessName || "Dryer Vent Services").toUpperCase();

  out.push(`${biz} — ${job.docKind === "estimate" ? "SERVICE ESTIMATE" : "SERVICE REPORT"}`);
  out.push(`Date: ${formatISODate(job.serviceDate, "en-US")}  ·  Ref ${job.id}`);
  out.push(`Client: ${job.clientName.trim() || "Valued customer"}`);
  out.push(`Property: ${job.clientAddress.trim() || "New York / New Jersey"}`);
  if (job.clientPhone.trim()) out.push(`Phone: ${job.clientPhone.trim()}`);
  out.push(
    `System: ${localizedName(TERMINATIONS, job.termination, "en")} · ${localizedName(DRYERS, job.dryer, "en")}`,
  );

  out.push("");
  out.push("AIRFLOW (digital anemometer, 4 in duct)");
  out.push(`Before: ${job.airBefore} ${job.unit}`);
  out.push(`After: ${job.airAfter} ${job.unit} (${m.after.cfm} CFM · ${m.after.fpm} FPM)`);
  if (m.pct === null) out.push("Recovery: Restored");
  else out.push(`Recovery: ${m.pct > 0 ? "+" : ""}${m.pct}%`);
  out.push(`Equivalent length: ${m.ded} ft (${job.ductFeet} ft, ${job.elbows90}x90, ${job.elbows45}x45)`);
  if (job.coPpm > 0) out.push(`CO reading: ${job.coPpm} ppm`);
  for (const line of extraAirLines(job, "en")) out.push(line);
  out.push(`Result: ${t("en", m.safety)}`);
  const makeModelHcp = dryerMakeModel(job);
  if (makeModelHcp) out.push(`Dryer: ${makeModelHcp}`);

  const hazards = job.hazards
    .map((id) => HAZARDS.find((h) => h.id === id))
    .filter((h) => h !== undefined);
  out.push("");
  out.push("FINDINGS");
  if (hazards.length === 0) out.push("- Routine preventive maintenance, no extra hazard noted");
  else for (const hazard of hazards) out.push(`- ${hazard.name.en}`);

  const actions = job.actions
    .map((id) => ACTIONS.find((a) => a.id === id))
    .filter((a) => a !== undefined);
  if (actions.length) {
    out.push("");
    out.push("WORK COMPLETED");
    for (const action of actions) out.push(`- ${action.name.en}`);
  }

  if (job.notes.trim()) {
    out.push("");
    out.push("NOTES");
    out.push(job.notes.trim());
  }

  const access = [job.gateCode?.trim() ? `Gate/door code: ${job.gateCode.trim()}` : "", job.pets?.trim() ? `Pets: ${job.pets.trim()}` : "", job.accessNotes?.trim() ? `Access: ${job.accessNotes.trim()}` : ""].filter(Boolean);
  if (access.length) {
    out.push("");
    out.push("ACCESS (internal)");
    for (const line of access) out.push(`- ${line}`);
  }

  const parts = job.partsUsed ?? [];
  if (parts.length) {
    out.push("");
    out.push("PARTS USED");
    for (const part of parts) out.push(`- ${part.qty} x ${part.name}`);
  }

  const minutes = Object.entries(job.taskMinutes ?? {}).filter(([, n]) => Number(n) > 0);
  if (minutes.length) {
    out.push("");
    out.push("TIME PER TASK");
    for (const [id, n] of minutes) out.push(`- ${ACTIONS.find((a) => a.id === id)?.name.en ?? id}: ${n} min`);
  }

  if (job.showPricing) {
    out.push("");
    out.push(`CHARGES (${t("en", job.payStatus)} · ${t("en", job.payMethod)})`);
    if (lines.length === 0) out.push("- No charges recorded");
    for (const line of lines) out.push(`- ${line.name}: ${money(line.price)}`);
    if (sum.discount > 0) out.push(`- Discount: -${money(sum.discount)}`);
    if (sum.tax > 0) out.push(`- Tax (${sum.taxRate}%): ${money(sum.tax)}`);
    out.push(`TOTAL: ${money(sum.total)}`);
    if (sum.deposit > 0) {
      out.push(`- Deposit: -${money(sum.deposit)}`);
      out.push(`BALANCE DUE: ${money(sum.balance)}`);
    }
  }

  out.push("");
  out.push(`Next recommended inspection: ${formatMonthYear(addYearsISO(job.serviceDate, 1), "en-US")}`);
  out.push(`${settings.techName} · ${settings.phone} · ${settings.site}`);
  return out.join("\n");
}

/* ------------------------------------------------------------------ */
/* Visit upgrades: extra measurements and the price explanation        */
/* ------------------------------------------------------------------ */

type Tri = { en: string; es: string; he: string };

function pick(lang: ReportLang, text: Tri) {
  return text[lang] ?? text.en;
}

const EXTRA = {
  dryerUnit: { en: "Dryer", es: "Secadora", he: "מייבש" },
  pressure: { en: "Static pressure", es: "Presión estática", he: "לחץ סטטי" },
  exhaust: { en: "Exhaust temperature", es: "Temperatura de escape", he: "טמפרטורת פליטה" },
  rise: { en: "rise", es: "aumento", he: "עלייה" },
  lintTrap: { en: "Lint trap", es: "Filtro de pelusa", he: "מסנן מוך" },
  clean: { en: "clean", es: "limpio", he: "נקי" },
  linty: { en: "full of lint, cleaned", es: "lleno de pelusa, limpiado", he: "מלא מוך, נוקה" },
  clogged: { en: "clogged with residue, washed", es: "tapado con residuos, lavado", he: "סתום בשאריות, נשטף" },
  torn: { en: "torn, replace it", es: "roto, hay que cambiarlo", he: "קרוע, יש להחליף" },
} satisfies Record<string, Tri>;

export function dryerMakeModel(job: Job) {
  return [job.dryerBrand?.trim(), job.dryerModel?.trim()].filter(Boolean).join(" ");
}

/** Static pressure, exhaust temperature and lint trap lines (only those measured). */
export function extraAirLines(job: Job, lang: ReportLang) {
  const out: string[] = [];
  if ((job.staticPressure ?? 0) > 0) out.push(`${pick(lang, EXTRA.pressure)}: ${job.staticPressure} in. w.c.`);
  if ((job.exhaustTempF ?? 0) > 0) {
    const rise = (job.roomTempF ?? 0) > 0 ? ` (${pick(lang, EXTRA.rise)} ${Math.round((job.exhaustTempF ?? 0) - (job.roomTempF ?? 0))}°F)` : "";
    out.push(`${pick(lang, EXTRA.exhaust)}: ${job.exhaustTempF}°F${rise}`);
  }
  if (job.lintTrap) out.push(`${pick(lang, EXTRA.lintTrap)}: ${pick(lang, EXTRA[job.lintTrap])}`);
  return out;
}

/** Why each line costs what it does, in the customer's words. Keyed by catalog id. */
const WHY: Record<string, Tri> = {
  c1: {
    en: "Full brush and vacuum of the run from the dryer to the outside wall, ground floor or basement access.",
    es: "Cepillado y aspirado completo del ducto desde la secadora hasta la pared exterior, acceso a nivel del suelo o sótano.",
    he: "ניקוי מלא במברשת ושאיבה של כל הקו מהמייבש עד הקיר החיצוני, גישה מקומת קרקע או מרתף.",
  },
  c2: {
    en: "Same full cleaning, plus ladder work to reach a 2nd-floor vent safely.",
    es: "La misma limpieza completa, más trabajo con escalera para llegar con seguridad a una salida en el 2do piso.",
    he: "אותו ניקוי מלא, בתוספת עבודה עם סולם כדי להגיע בבטחה ליציאה בקומה 2.",
  },
  c3: {
    en: "Full cleaning with extension ladders and fall protection for a high vent.",
    es: "Limpieza completa con escaleras extensibles y protección contra caídas para una salida alta.",
    he: "ניקוי מלא עם סולמות הארכה והגנה מנפילה ליציאה גבוהה.",
  },
  c11: {
    en: "Full cleaning from the roof cap down, including roof access and safety gear.",
    es: "Limpieza completa desde la salida del techo, incluido el acceso al techo y equipo de seguridad.",
    he: "ניקוי מלא מהיציאה בגג ומטה, כולל גישה לגג וציוד בטיחות.",
  },
  c10: {
    en: "Commercial-length stack cleaned with heavy-duty equipment.",
    es: "Ducto comercial largo limpiado con equipo industrial.",
    he: "ארובה מסחרית ארוכה נוקתה בציוד כבד.",
  },
  c4: {
    en: "Replaces a foil or vinyl hose (a fire risk) with a UL-listed semi-rigid aluminum one. Part and fitting included.",
    es: "Cambia una manguera de foil o vinilo (riesgo de incendio) por una de aluminio semirrígido con certificación UL. Pieza e instalación incluidas.",
    he: "החלפת צינור גמיש דק (סיכון אש) בצינור אלומיניום חצי קשיח בתקן UL. כולל חלק והתקנה.",
  },
  c5: {
    en: "Seals the hole around the vent so drafts, water and pests stay out.",
    es: "Sella el hueco alrededor de la salida para que no entren corrientes, agua ni plagas.",
    he: "איטום הפתח סביב היציאה כדי שרוח, מים ומזיקים לא ייכנסו.",
  },
  c6: {
    en: "New exterior hood with a damper that closes properly and keeps birds out.",
    es: "Nueva capota exterior con compuerta que cierra bien y evita pájaros.",
    he: "מכסה חיצוני חדש עם מדף שנסגר כראוי ומונע כניסת ציפורים.",
  },
  c7: {
    en: "Removes the nest by hand, then sanitizes the duct.",
    es: "Saca el nido a mano y luego desinfecta el ducto.",
    he: "הוצאת הקן ביד ואז חיטוי התעלה.",
  },
  c8: {
    en: "Visit, airflow test and inspection, with a written result.",
    es: "Visita, prueba de flujo de aire e inspección, con resultado por escrito.",
    he: "ביקור, בדיקת זרימה ובדיקה, עם תוצאה בכתב.",
  },
  c9: {
    en: "Same-day or after-hours dispatch.",
    es: "Servicio el mismo día o fuera de horario.",
    he: "הגעה באותו יום או מחוץ לשעות העבודה.",
  },
};

const EXPLAIN = {
  head: { en: "What you're paying for", es: "Qué está pagando", he: "על מה אתם משלמים" },
  custom: { en: "Extra work agreed on site.", es: "Trabajo adicional acordado en el lugar.", he: "עבודה נוספת שסוכמה במקום." },
  discount: { en: "Discount", es: "Descuento", he: "הנחה" },
  tax: { en: "Sales tax", es: "Impuesto", he: "מס" },
  tip: { en: "Tip, thank you", es: "Propina, gracias", he: "טיפ, תודה" },
  total: { en: "Total", es: "Total", he: "סה״כ" },
  includes: {
    en: "Every visit includes before/after airflow readings, photos and a written safety report.",
    es: "Cada visita incluye mediciones de flujo antes/después, fotos y un informe de seguridad por escrito.",
    he: "כל ביקור כולל מדידות זרימה לפני ואחרי, תמונות ודו״ח בטיחות כתוב.",
  },
} satisfies Record<string, Tri>;

/** Customer-facing breakdown: each line with its reason, then the arithmetic. */
export function explainPrice(job: Job, lang: ReportLang) {
  const lines = pricedLines(job, lang).map((line) => ({
    name: line.name,
    price: line.price,
    why: line.catalog ? (WHY[line.id] ? pick(lang, WHY[line.id]) : "") : pick(lang, EXPLAIN.custom),
  }));
  const sum = totals(job);
  return { lines, sum, labels: { head: pick(lang, EXPLAIN.head), discount: pick(lang, EXPLAIN.discount), tax: pick(lang, EXPLAIN.tax), tip: pick(lang, EXPLAIN.tip), total: pick(lang, EXPLAIN.total), includes: pick(lang, EXPLAIN.includes) } };
}

/** The breakdown as plain text, ready to paste into a message. */
export function explainPriceText(job: Job, lang: ReportLang) {
  const { lines, sum, labels } = explainPrice(job, lang);
  const out = [`${labels.head}:`];
  for (const line of lines) {
    out.push(`• ${line.name}: ${money(line.price)}`);
    if (line.why) out.push(`  ${line.why}`);
  }
  if (sum.discount > 0) out.push(`• ${labels.discount}: -${money(sum.discount)}`);
  if (sum.tax > 0) out.push(`• ${labels.tax} (${sum.taxRate}%): ${money(sum.tax)}`);
  if (sum.tip > 0) out.push(`• ${labels.tip}: ${money(sum.tip)}`);
  out.push(`${labels.total}: ${money(sum.total)}`);
  out.push("");
  out.push(labels.includes);
  return out.join("\n");
}
