import { daysBetweenISO, formatISODate, isoFromDate, money, todayISO, uid } from "./calc";
import type { Proposal, ProposalLine, ProposalOption, ProposalStatus, ReportLang, Settings, StockItem } from "./types";

/**
 * Proposals for work bigger than a cleaning: re-routes, booster fans, new
 * vent runs through a wall or roof, transitions, roof caps, whole buildings.
 * Every template gives three options (Good / Better / Best) so the client
 * picks a level instead of saying yes or no to one number.
 */

export type ProposalKind = "reroute" | "booster" | "wall" | "roof" | "transition" | "roofcap" | "multiunit" | "custom";

export const PROPOSAL_KINDS: ProposalKind[] = ["reroute", "booster", "wall", "roof", "transition", "roofcap", "multiunit", "custom"];

export const PROPOSAL_STATUSES: ProposalStatus[] = ["draft", "sent", "accepted", "declined"];

/** Default shop labor rate, per hour. */
export const LABOR_RATE = 95;

export const DEFAULT_VALID_DAYS = 30;
export const DEFAULT_DEPOSIT_PCT = 30;

type Words = { en: string; he: string; es: string };

export const KIND_INFO: Record<ProposalKind, { name: Words; title: string; blurb: Words }> = {
  reroute: {
    name: { en: "Vent re-route", he: "הסטת צינור", es: "Cambio de ruta del ducto" },
    title: "Dryer vent re-route",
    blurb: {
      en: "Shorter, straighter run with fewer elbows",
      he: "מסלול קצר וישר יותר עם פחות זוויות",
      es: "Ruta más corta y recta, con menos codos",
    },
  },
  booster: {
    name: { en: "Booster fan", he: "מאוורר בוסטר", es: "Ventilador de refuerzo" },
    title: "Dryer booster fan install",
    blurb: {
      en: "For long runs past the code limit",
      he: "לצנרת ארוכה מעבר למגבלת התקן",
      es: "Para ductos largos que pasan el límite del código",
    },
  },
  wall: {
    name: { en: "New vent through wall", he: "יציאה חדשה בקיר", es: "Salida nueva por la pared" },
    title: "New dryer vent through the wall",
    blurb: {
      en: "Core drill, rigid pipe and a damper cap",
      he: "קידוח, צינור קשיח וכיסוי עם דמפר",
      es: "Perforación, tubo rígido y tapa con compuerta",
    },
  },
  roof: {
    name: { en: "New vent through roof", he: "יציאה חדשה בגג", es: "Salida nueva por el techo" },
    title: "New dryer vent through the roof",
    blurb: {
      en: "Roof penetration, flashing and a roof cap",
      he: "חדירה לגג, איטום ופלאשינג וכיסוי גג",
      es: "Perforación del techo, tapajuntas y tapa de techo",
    },
  },
  transition: {
    name: { en: "Transition replacement", he: "החלפת צינור חיבור", es: "Cambio de la conexión" },
    title: "Dryer transition replacement",
    blurb: {
      en: "Swap foil or vinyl hose for code-correct duct",
      he: "החלפת צינור פויל או פלסטיק בחיבור לפי התקן",
      es: "Cambiar manguera de aluminio o vinilo por ducto aprobado",
    },
  },
  roofcap: {
    name: { en: "Cap / bird guard", he: "כיסוי / הגנה מציפורים", es: "Tapa / protector de aves" },
    title: "Vent cap and bird guard",
    blurb: {
      en: "Nests out, guard on, damper that closes",
      he: "הוצאת קינים, הגנה ודמפר שנסגר כמו שצריך",
      es: "Sacar nidos, poner protector y una compuerta que cierre",
    },
  },
  multiunit: {
    name: { en: "Multi-unit building", he: "בניין רב-דירתי", es: "Edificio de varias unidades" },
    title: "Building dryer vent service",
    blurb: {
      en: "Priced per unit for landlords and boards",
      he: "תמחור לפי דירה לבעלי בניינים וועדים",
      es: "Precio por unidad para dueños y administradores",
    },
  },
  custom: {
    name: { en: "Custom", he: "מותאם אישית", es: "Personalizado" },
    title: "Dryer vent work",
    blurb: {
      en: "Start from a blank option",
      he: "מתחילים מאפשרות ריקה",
      es: "Empezar con una opción en blanco",
    },
  },
};

export function kindOf(value: string): ProposalKind {
  return (PROPOSAL_KINDS as string[]).includes(value) ? (value as ProposalKind) : "custom";
}

/* ------------------------------------------------------------------ */
/* Templates                                                           */
/* ------------------------------------------------------------------ */

/**
 * A template line. `stock` lists name fragments to look for in the van
 * stock; the first item whose name contains every word of a fragment gets
 * linked through stockId.
 */
type Spec = [kind: ProposalLine["kind"], text: string, qty: number, unitPrice: number, stock?: string[]];
type OptionSpec = { name: string; summary: string; lines: Spec[] };

const PIPE: Spec = ["part", '4" rigid galvanized pipe, 5 ft section', 1, 28, ["rigid pipe", "galvanized"]];
const ELBOW: Spec = ["part", '4" 90° elbow, rigid', 1, 14, ["elbow"]];
const ELBOW_LR: Spec = ["part", '4" 90° long-radius elbow', 1, 22, ["long radius", "elbow"]];
const TAPE: Spec = ["part", "UL-181 foil tape (no screws in the run)", 1, 12, ["foil tape", "tape"]];
const CLAMPS: Spec = ["part", '4" worm clamps (pair)', 1, 6, ["clamp"]];
const FOAM: Spec = ["part", "Fire-block foam seal at the penetration", 1, 18, ["fireblock", "fire block", "foam"]];
const WALL_CAP: Spec = ["part", "Wall cap with gravity damper and guard", 1, 55, ["wall cap", "hood", "vent hood"]];
const HOOD: Spec = ["part", "Louvered vent hood with pest guard", 1, 45, ["hood"]];
const ROOF_CAP: Spec = ["part", "Roof cap with damper (no screen)", 1, 95, ["roof cap"]];
const PERISCOPE: Spec = ["part", "Rigid periscope behind the dryer", 1, 55, ["periscope"]];
const TRANSITION: Spec = ["part", '4" semi-rigid transition, 8 ft (UL 2158A)', 1, 35, ["semi-rigid transition", "transition"]];
const VENT_BOX: Spec = ["part", "Recessed dryer vent box", 1, 85, ["vent box"]];
const BIRD_GUARD: Spec = ["part", "Bird guard, lint-safe (no fine screen)", 1, 35, ["bird guard", "guard"]];
const MESH: Spec = ["part", "Copper mesh around the wall opening", 1, 12, ["copper mesh", "mesh"]];
const FAN: Spec = ["part", "UL 705 listed dryer booster fan, 4 in", 1, 395, ["booster"]];
const FAN_PRO: Spec = ["part", "UL 705 listed booster fan with pressure switch", 1, 545, ["booster"]];
const INDICATOR: Spec = ["part", "Remote status light / pressure indicator", 1, 65, ["indicator", "status light"]];
const ACCESS: Spec = ["part", "Access panel at the fan", 1, 45, ["access panel"]];
const CLEAN: Spec = ["other", "Full vent cleaning and airflow test", 1, 149];
const labor = (hours: number, text = "Labor"): Spec => ["labor", text, hours, LABOR_RATE];
const qty = (spec: Spec, n: number): Spec => [spec[0], spec[1], n, spec[3], spec[4]];

const TEMPLATES: Record<ProposalKind, OptionSpec[]> = {
  reroute: [
    {
      name: "Good",
      summary: "Shorten the existing run and replace the worst sections with rigid pipe.",
      lines: [qty(PIPE, 2), qty(ELBOW, 2), TAPE, qty(CLAMPS, 2), labor(3)],
    },
    {
      name: "Better",
      summary: "New all-rigid run to the closest outside wall, new damper cap, sealed penetration.",
      lines: [qty(PIPE, 3), qty(ELBOW_LR, 2), TAPE, WALL_CAP, FOAM, ["other", "Core drill 4-1/4 in through the wall", 1, 120], labor(5)],
    },
    {
      name: "Best",
      summary: "Everything in Better, plus a periscope so the dryer sits close to the wall without crushing the duct.",
      lines: [
        qty(PIPE, 3),
        qty(ELBOW_LR, 2),
        TAPE,
        WALL_CAP,
        FOAM,
        ["other", "Core drill 4-1/4 in through the wall", 1, 120],
        PERISCOPE,
        labor(6),
      ],
    },
  ],
  booster: [
    {
      name: "Good",
      summary: "Listed booster fan on the existing run, mounted at least 15 ft from the dryer per the maker's install guide.",
      lines: [FAN, qty(CLAMPS, 2), TAPE, labor(3)],
    },
    {
      name: "Better",
      summary: "Booster fan with a pressure switch so it starts with the dryer, and a status light in the laundry room.",
      lines: [FAN_PRO, INDICATOR, ACCESS, qty(CLAMPS, 2), TAPE, labor(4)],
    },
    {
      name: "Best",
      summary: "Everything in Better, plus a full cleaning and two new rigid sections so the fan isn't pushing through lint.",
      lines: [FAN_PRO, INDICATOR, ACCESS, qty(PIPE, 2), qty(CLAMPS, 2), TAPE, CLEAN, labor(4.5)],
    },
  ],
  wall: [
    {
      name: "Good",
      summary: "New opening through a frame wall, short rigid run and a louvered hood.",
      lines: [["other", "Core drill 4-1/4 in through frame wall", 1, 150], qty(PIPE, 2), ELBOW, TAPE, HOOD, FOAM, labor(3)],
    },
    {
      name: "Better",
      summary: "Through brick or block, rigid run with long-radius elbows and a damper cap with guard.",
      lines: [["other", "Core drill through brick / masonry", 1, 250], qty(PIPE, 3), qty(ELBOW_LR, 2), TAPE, WALL_CAP, FOAM, MESH, labor(4)],
    },
    {
      name: "Best",
      summary: "Everything in Better, plus a recessed vent box so the dryer can go flat against the wall.",
      lines: [
        ["other", "Core drill through brick / masonry", 1, 250],
        qty(PIPE, 3),
        qty(ELBOW_LR, 2),
        TAPE,
        WALL_CAP,
        FOAM,
        MESH,
        VENT_BOX,
        labor(5),
      ],
    },
  ],
  roof: [
    {
      name: "Good",
      summary: "New roof penetration with flashing, rigid run up through the attic, roof cap with damper.",
      lines: [["other", "Roof penetration and flashing", 1, 220], qty(PIPE, 3), qty(ELBOW, 2), TAPE, ROOF_CAP, labor(5)],
    },
    {
      name: "Better",
      summary: "Same run with long-radius elbows, insulated sleeve in the attic and the roof patched and sealed.",
      lines: [
        ["other", "Roof penetration and flashing", 1, 220],
        qty(PIPE, 3),
        qty(ELBOW_LR, 2),
        TAPE,
        ROOF_CAP,
        ["part", "Insulated duct sleeve through the attic", 1, 60],
        ["other", "Membrane patch and sealant", 1, 60],
        labor(6),
      ],
    },
    {
      name: "Best",
      summary: "Everything in Better, plus a booster fan for long vertical runs.",
      lines: [
        ["other", "Roof penetration and flashing", 1, 220],
        qty(PIPE, 4),
        qty(ELBOW_LR, 2),
        TAPE,
        ROOF_CAP,
        ["part", "Insulated duct sleeve through the attic", 1, 60],
        ["other", "Membrane patch and sealant", 1, 60],
        FAN_PRO,
        labor(7.5),
      ],
    },
  ],
  transition: [
    {
      name: "Good",
      summary: "Replace the foil or vinyl hose with listed semi-rigid duct.",
      lines: [TRANSITION, CLAMPS, labor(0.75)],
    },
    {
      name: "Better",
      summary: "Rigid periscope behind the dryer: no sagging, no crushing when the dryer is pushed back.",
      lines: [PERISCOPE, CLAMPS, TAPE, labor(1)],
    },
    {
      name: "Best",
      summary: "Recessed vent box plus periscope, so the dryer sits flush and the duct stays open.",
      lines: [VENT_BOX, PERISCOPE, CLAMPS, TAPE, labor(1.5)],
    },
  ],
  roofcap: [
    {
      name: "Good",
      summary: "Remove the nest, clear the cap and put a lint-safe bird guard on.",
      lines: [["other", "Remove nest and clear the cap", 1, 95], BIRD_GUARD, labor(1)],
    },
    {
      name: "Better",
      summary: "New cap with a damper that actually closes, plus the bird guard.",
      lines: [["other", "Remove nest and clear the cap", 1, 95], WALL_CAP, BIRD_GUARD, FOAM, labor(1.5)],
    },
    {
      name: "Best",
      summary: "Everything in Better, plus a full cleaning of the run behind it.",
      lines: [["other", "Remove nest and clear the cap", 1, 95], WALL_CAP, BIRD_GUARD, FOAM, CLEAN, labor(1.5)],
    },
  ],
  multiunit: [
    {
      name: "Good",
      summary: "Cleaning and airflow reading in every unit, one visit.",
      lines: [["other", "Per-unit vent cleaning", 6, 119]],
    },
    {
      name: "Better",
      summary: "Cleaning in every unit plus new transitions where the old ones are foil or crushed.",
      lines: [["other", "Per-unit vent cleaning", 6, 119], qty(TRANSITION, 6), labor(3)],
    },
    {
      name: "Best",
      summary: "Everything in Better, plus roof or wall caps checked and guarded, and a certificate per unit for the insurer.",
      lines: [
        ["other", "Per-unit vent cleaning", 6, 119],
        qty(TRANSITION, 6),
        qty(BIRD_GUARD, 6),
        ["other", "Airflow certificate per unit", 6, 20],
        labor(5),
      ],
    },
  ],
  custom: [{ name: "Option A", summary: "", lines: [labor(2)] }],
};

function findStock(stock: StockItem[], hints: string[] | undefined): StockItem | null {
  if (!hints) return null;
  for (const hint of hints) {
    const words = hint.toLowerCase().split(/\s+/).filter(Boolean);
    const hit = stock.find((item) => {
      const name = item.name.toLowerCase();
      return words.every((word) => name.includes(word));
    });
    if (hit) return hit;
  }
  return null;
}

function lineFrom(spec: Spec, stock: StockItem[]): ProposalLine {
  const [kind, text, n, price, hints] = spec;
  const item = kind === "part" ? findStock(stock, hints) : null;
  return { id: uid("pl"), kind, text, qty: n, unitPrice: price, stockId: item?.id ?? null };
}

export function templateOptions(kind: ProposalKind, stock: StockItem[] = []): ProposalOption[] {
  return TEMPLATES[kind].map((spec) => ({
    id: uid("po"),
    name: spec.name,
    summary: spec.summary,
    lines: spec.lines.map((line) => lineFrom(line, stock)),
  }));
}

export function blankLine(kind: ProposalLine["kind"]): ProposalLine {
  if (kind === "labor") return { id: uid("pl"), kind, text: "Labor", qty: 1, unitPrice: LABOR_RATE, stockId: null };
  return { id: uid("pl"), kind, text: "", qty: 1, unitPrice: 0, stockId: null };
}

/**
 * A part line from a stock item. Stock holds what the part costs us; the
 * client price is cost with a markup, rounded to the dollar.
 */
export function lineFromStock(item: StockItem, markup = 2.2): ProposalLine {
  const price = item.unitCost > 0 ? Math.max(1, Math.round(item.unitCost * markup)) : 0;
  return { id: uid("pl"), kind: "part", text: item.name, qty: 1, unitPrice: price, stockId: item.id };
}

export function copyOption(option: ProposalOption, name?: string): ProposalOption {
  return {
    ...option,
    id: uid("po"),
    name: name ?? option.name,
    lines: option.lines.map((line) => ({ ...line, id: uid("pl") })),
  };
}

/* ------------------------------------------------------------------ */
/* Numbers                                                             */
/* ------------------------------------------------------------------ */

const round2 = (n: number) => Math.round(n * 100) / 100;

export function lineTotal(line: Pick<ProposalLine, "qty" | "unitPrice">) {
  return round2((Number(line.qty) || 0) * (Number(line.unitPrice) || 0));
}

export type OptionTotals = {
  parts: number;
  labor: number;
  other: number;
  subtotal: number;
  tax: number;
  total: number;
  deposit: number;
  balance: number;
  hours: number;
};

export function optionTotals(option: Pick<ProposalOption, "lines">, taxPct: number, depositPct: number): OptionTotals {
  let parts = 0;
  let laborSum = 0;
  let other = 0;
  let hours = 0;
  for (const line of option.lines) {
    const amount = lineTotal(line);
    if (line.kind === "part") parts += amount;
    else if (line.kind === "labor") {
      laborSum += amount;
      hours += Number(line.qty) || 0;
    } else other += amount;
  }
  const subtotal = round2(parts + laborSum + other);
  const tax = round2(subtotal * (Math.max(0, Number(taxPct) || 0) / 100));
  const total = round2(subtotal + tax);
  const deposit = round2(total * (Math.min(100, Math.max(0, Number(depositPct) || 0)) / 100));
  return { parts: round2(parts), labor: round2(laborSum), other: round2(other), subtotal, tax, total, deposit, balance: round2(total - deposit), hours };
}

/** The option we'd point the client to: the middle one of three, else the first. */
export function recommendedOption(proposal: Pick<Proposal, "options">): ProposalOption | null {
  const { options } = proposal;
  if (options.length === 0) return null;
  return options.length >= 3 ? options[1] : options[0];
}

export function chosenOption(proposal: Pick<Proposal, "options" | "chosenOptionId">): ProposalOption | null {
  return proposal.options.find((option) => option.id === proposal.chosenOptionId) ?? null;
}

/** What a proposal is worth: the picked option once accepted, otherwise the recommended one. */
export function proposalValue(proposal: Proposal) {
  const option = chosenOption(proposal) ?? recommendedOption(proposal);
  return option ? optionTotals(option, proposal.taxPct, proposal.depositPct).total : 0;
}

/** Low and high totals across the options. */
export function proposalRange(proposal: Proposal) {
  const totals = proposal.options.map((option) => optionTotals(option, proposal.taxPct, proposal.depositPct).total);
  if (totals.length === 0) return { low: 0, high: 0 };
  return { low: Math.min(...totals), high: Math.max(...totals) };
}

/* ------------------------------------------------------------------ */
/* Numbering, dates                                                    */
/* ------------------------------------------------------------------ */

/** P-2026-001, P-2026-002, ... restarting every year. */
export function nextProposalNumber(proposals: Pick<Proposal, "number">[], today = todayISO()) {
  const year = today.slice(0, 4);
  const prefix = `P-${year}-`;
  let max = 0;
  for (const item of proposals) {
    if (!item.number.startsWith(prefix)) continue;
    const n = Number(item.number.slice(prefix.length));
    if (Number.isFinite(n) && n > max) max = n;
  }
  return `${prefix}${String(max + 1).padStart(3, "0")}`;
}

export function createdOn(proposal: Pick<Proposal, "createdAt">) {
  const t = Date.parse(proposal.createdAt);
  return Number.isFinite(t) ? isoFromDate(new Date(t)) : todayISO();
}

function addDaysISO(iso: string, days: number) {
  const [y, m, d] = iso.split("-").map(Number);
  return isoFromDate(new Date(y || 2026, (m || 1) - 1, (d || 1) + days));
}

/** Last day the prices hold. Counted from when it was sent, or created if it hasn't gone out. */
export function expiresOn(proposal: Pick<Proposal, "createdAt" | "sentAt" | "validDays">) {
  const sent = proposal.sentAt ? Date.parse(proposal.sentAt) : NaN;
  const start = Number.isFinite(sent) ? isoFromDate(new Date(sent)) : createdOn(proposal);
  return addDaysISO(start, Math.max(1, Math.round(proposal.validDays) || DEFAULT_VALID_DAYS));
}

export function daysLeft(proposal: Proposal, today = todayISO()) {
  return daysBetweenISO(today, expiresOn(proposal));
}

export function isOpen(proposal: Pick<Proposal, "status">) {
  return proposal.status === "draft" || proposal.status === "sent";
}

export function isExpired(proposal: Proposal, today = todayISO()) {
  return isOpen(proposal) && daysLeft(proposal, today) < 0;
}

/* ------------------------------------------------------------------ */
/* Create, change                                                      */
/* ------------------------------------------------------------------ */

export function newProposal(
  kind: ProposalKind,
  ctx: { settings: Pick<Settings, "defaultTax">; stock: StockItem[]; proposals: Pick<Proposal, "number">[] },
  partial: Partial<Proposal> = {},
): Proposal {
  return {
    id: uid("prop"),
    createdAt: new Date().toISOString(),
    number: nextProposalNumber(ctx.proposals),
    clientName: "",
    clientPhone: "",
    clientAddress: "",
    title: KIND_INFO[kind].title,
    kind,
    options: templateOptions(kind, ctx.stock),
    chosenOptionId: null,
    taxPct: Math.max(0, ctx.settings.defaultTax || 0),
    validDays: DEFAULT_VALID_DAYS,
    depositPct: kind === "transition" || kind === "roofcap" ? 0 : DEFAULT_DEPOSIT_PCT,
    status: "draft",
    note: "",
    sentAt: null,
    decidedAt: null,
    jobId: null,
    leadId: null,
    ...partial,
  };
}

/** Swap the options for a template's, keeping the client and terms. */
export function withTemplate(proposal: Proposal, kind: ProposalKind, stock: StockItem[]): Proposal {
  const wasDefaultTitle = PROPOSAL_KINDS.some((k) => KIND_INFO[k].title === proposal.title) || !proposal.title.trim();
  return {
    ...proposal,
    kind,
    title: wasDefaultTitle ? KIND_INFO[kind].title : proposal.title,
    options: templateOptions(kind, stock),
    chosenOptionId: null,
  };
}

/** A fresh draft copy with a new number; client and options stay. */
export function duplicateProposal(proposal: Proposal, proposals: Pick<Proposal, "number">[]): Proposal {
  return {
    ...proposal,
    id: uid("prop"),
    createdAt: new Date().toISOString(),
    number: nextProposalNumber(proposals),
    options: proposal.options.map((option) => copyOption(option)),
    chosenOptionId: null,
    status: "draft",
    sentAt: null,
    decidedAt: null,
    jobId: null,
  };
}

export function markSent(proposal: Proposal): Proposal {
  return { ...proposal, status: proposal.status === "draft" ? "sent" : proposal.status, sentAt: proposal.sentAt ?? new Date().toISOString() };
}

export function markAccepted(proposal: Proposal, optionId: string): Proposal {
  return { ...proposal, status: "accepted", chosenOptionId: optionId, decidedAt: new Date().toISOString() };
}

export function markDeclined(proposal: Proposal): Proposal {
  return { ...proposal, status: "declined", chosenOptionId: null, decidedAt: new Date().toISOString() };
}

export function reopen(proposal: Proposal): Proposal {
  return { ...proposal, status: proposal.sentAt ? "sent" : "draft", chosenOptionId: null, decidedAt: null };
}

export function matchesProposal(proposal: Proposal, query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const digits = q.replace(/\D/g, "");
  if (digits.length >= 3 && proposal.clientPhone.replace(/\D/g, "").includes(digits)) return true;
  return [proposal.clientName, proposal.clientAddress, proposal.title, proposal.number, proposal.note].some((field) => field.toLowerCase().includes(q));
}

/* ------------------------------------------------------------------ */
/* Stats                                                               */
/* ------------------------------------------------------------------ */

export type ProposalStats = {
  open: number;
  openValue: number;
  sent: number;
  drafts: number;
  accepted: number;
  declined: number;
  /** Accepted out of decided, 0..100; null until something is decided. */
  winRate: number | null;
  acceptedThisMonth: number;
  acceptedThisMonthValue: number;
  expiringSoon: number;
  expired: number;
};

export function proposalStats(proposals: Proposal[], today = todayISO()): ProposalStats {
  const month = today.slice(0, 7);
  const open = proposals.filter(isOpen);
  const accepted = proposals.filter((p) => p.status === "accepted");
  const declined = proposals.filter((p) => p.status === "declined");
  const decided = accepted.length + declined.length;
  const thisMonth = accepted.filter((p) => {
    const t = p.decidedAt ? Date.parse(p.decidedAt) : NaN;
    return Number.isFinite(t) && isoFromDate(new Date(t)).slice(0, 7) === month;
  });
  return {
    open: open.length,
    openValue: round2(open.reduce((sum, p) => sum + proposalValue(p), 0)),
    sent: proposals.filter((p) => p.status === "sent").length,
    drafts: proposals.filter((p) => p.status === "draft").length,
    accepted: accepted.length,
    declined: declined.length,
    winRate: decided ? Math.round((accepted.length / decided) * 100) : null,
    acceptedThisMonth: thisMonth.length,
    acceptedThisMonthValue: round2(thisMonth.reduce((sum, p) => sum + proposalValue(p), 0)),
    expiringSoon: open.filter((p) => {
      const left = daysLeft(p, today);
      return p.status === "sent" && left >= 0 && left <= 7;
    }).length,
    expired: open.filter((p) => isExpired(p, today)).length,
  };
}

/* ------------------------------------------------------------------ */
/* Text out                                                            */
/* ------------------------------------------------------------------ */

const MSG: Record<
  ReportLang,
  {
    hi: (name: string, tech: string, biz: string) => string;
    intro: (title: string, number: string) => string;
    option: string;
    depositAny: (pct: number) => string;
    deposit: (amount: string, pct: number) => string;
    valid: (date: string) => string;
    tax: string;
    pick: string;
    accepted: (option: string, total: string) => string;
    thanks: string;
  }
> = {
  en: {
    hi: (name, tech, biz) => `Hi ${name}, it's ${tech} from ${biz}.`,
    intro: (title, number) => `Here's the proposal for the ${title.toLowerCase()} (${number}):`,
    option: "Option",
    depositAny: (pct) => `Deposit to book: ${pct}% of the option you pick.`,
    deposit: (amount, pct) => `Deposit to book: ${amount} (${pct}%).`,
    valid: (date) => `Prices hold until ${date}.`,
    tax: "incl. tax",
    pick: "Just reply with the option you want and I'll get you on the schedule.",
    accepted: (option, total) => `You picked ${option}: ${total} total. I'll reach out to set the date.`,
    thanks: "Thanks,",
  },
  es: {
    hi: (name, tech, biz) => `Hola ${name}, le escribe ${tech} de ${biz}.`,
    intro: (title, number) => `Aquí está la propuesta para: ${title} (${number}):`,
    option: "Opción",
    depositAny: (pct) => `Depósito para reservar: ${pct}% de la opción que elija.`,
    deposit: (amount, pct) => `Depósito para reservar: ${amount} (${pct}%).`,
    valid: (date) => `Los precios valen hasta el ${date}.`,
    tax: "con impuesto",
    pick: "Respóndame con la opción que prefiere y le doy fecha.",
    accepted: (option, total) => `Eligió ${option}: ${total} en total. Le escribo para coordinar la fecha.`,
    thanks: "Gracias,",
  },
  he: {
    hi: (name, tech, biz) => `שלום ${name}, כאן ${tech} מ-${biz}.`,
    intro: (title, number) => `מצורפת הצעת העבודה עבור ${title} (${number}):`,
    option: "אפשרות",
    depositAny: (pct) => `מקדמה לשריון מועד: ${pct}% מהאפשרות שתבחרו.`,
    deposit: (amount, pct) => `מקדמה לשריון מועד: ${amount} (${pct}%).`,
    valid: (date) => `המחירים בתוקף עד ${date}.`,
    tax: "כולל מס",
    pick: "פשוט תשיבו עם האפשרות שבחרתם ואקבע לכם מועד.",
    accepted: (option, total) => `בחרתם ${option}: ${total} בסך הכל. אחזור אליכם לתיאום מועד.`,
    thanks: "תודה,",
  },
};

const LOCALE: Record<ReportLang, string> = { en: "en-US", es: "es-US", he: "he-IL" };

/** Plain text for WhatsApp / SMS: every option with its total, deposit, validity. */
export function proposalMessage(proposal: Proposal, settings: Pick<Settings, "businessName" | "techName" | "phone">, lang: ReportLang) {
  const m = MSG[lang];
  const first = proposal.clientName.trim().split(/\s+/)[0] || (lang === "en" ? "there" : "");
  const biz = settings.businessName.trim() || "Dryer Vent Services";
  const tech = settings.techName.trim() || biz;
  const lines: string[] = [m.hi(first, tech, biz).replace(/\s+,/, ","), "", m.intro(proposal.title, proposal.number)];
  const chosen = proposal.status === "accepted" ? chosenOption(proposal) : null;
  if (chosen) {
    const t = optionTotals(chosen, proposal.taxPct, proposal.depositPct);
    lines.push("", m.accepted(chosen.name, money(t.total)));
  } else {
    proposal.options.forEach((option, index) => {
      const t = optionTotals(option, proposal.taxPct, proposal.depositPct);
      const label = proposal.options.length > 1 ? `${index + 1}. ${option.name}` : option.name;
      lines.push("", `${label}: ${money(t.total)}${proposal.taxPct > 0 ? ` (${m.tax})` : ""}`);
      if (option.summary.trim()) lines.push(option.summary.trim());
    });
    const only = proposal.options.length === 1 ? proposal.options[0] : null;
    lines.push("");
    if (proposal.depositPct > 0) {
      lines.push(
        only
          ? m.deposit(money(optionTotals(only, proposal.taxPct, proposal.depositPct).deposit), proposal.depositPct)
          : m.depositAny(proposal.depositPct),
      );
    }
    lines.push(m.valid(formatISODate(expiresOn(proposal), LOCALE[lang])));
    if (proposal.options.length > 1) lines.push("", m.pick);
  }
  lines.push("", m.thanks, tech + (settings.phone.trim() ? ` · ${settings.phone.trim()}` : ""));
  return lines.join("\n");
}

/** Best guess at a template from a lead's free-text need ("booster fan", "bird nest"...). */
export function kindFromText(text: string): ProposalKind {
  const t = text.toLowerCase();
  if (/booster|fan|בוסטר|מאוורר/.test(t)) return "booster";
  if (/re-?route|move|relocat|shorten|הסט|העבר/.test(t)) return "reroute";
  if (/bird|nest|cap|guard|ציפור|קן|כיסוי/.test(t)) return "roofcap";
  if (/transition|hose|foil|periscope|חיבור|צינור גמיש/.test(t)) return "transition";
  if (/building|units|landlord|super|בניין|דירות/.test(t)) return "multiunit";
  if (/roof|גג/.test(t)) return "roof";
  if (/install|new vent|wall|קיר|התקנה/.test(t)) return "wall";
  return "custom";
}

/* ------------------------------------------------------------------ */
/* Owner list helpers: pipeline, follow-ups, sorting, export            */
/* ------------------------------------------------------------------ */

export type PipelineStage = { status: ProposalStatus; count: number; value: number };

/** Count and value at each stage, in pipeline order. */
export function pipeline(proposals: Proposal[]): PipelineStage[] {
  return PROPOSAL_STATUSES.map((status) => {
    const list = proposals.filter((p) => p.status === status);
    return { status, count: list.length, value: Math.round(list.reduce((sum, p) => sum + proposalValue(p), 0) * 100) / 100 };
  });
}

/** Days since the proposal went out (null for drafts). */
export function daysSinceSent(proposal: Pick<Proposal, "sentAt">, today = todayISO()) {
  if (!proposal.sentAt) return null;
  const t = Date.parse(proposal.sentAt);
  return Number.isFinite(t) ? daysBetweenISO(isoFromDate(new Date(t)), today) : null;
}

export type FollowUp = { proposal: Proposal; reason: "expiring" | "waiting" | "expired"; days: number };

/**
 * Sent proposals that deserve a nudge: expiring within a week, expired in the
 * last two weeks, or waiting 3+ days. Skipped when nudged in the last 2 days.
 */
export function followUps(proposals: Proposal[], today = todayISO()): FollowUp[] {
  const out: FollowUp[] = [];
  for (const p of proposals) {
    if (p.status !== "sent") continue;
    const nudged = p.nudgedAt ? daysBetweenISO(isoFromDate(new Date(Date.parse(p.nudgedAt))), today) : null;
    if (nudged !== null && nudged < 2) continue;
    const left = daysLeft(p, today);
    const since = daysSinceSent(p, today) ?? 0;
    if (left < 0 && left >= -14) out.push({ proposal: p, reason: "expired", days: -left });
    else if (left >= 0 && left <= 7) out.push({ proposal: p, reason: "expiring", days: left });
    else if (left > 7 && since >= 3) out.push({ proposal: p, reason: "waiting", days: since });
  }
  const order = { expiring: 0, expired: 1, waiting: 2 };
  return out.sort((a, b) => order[a.reason] - order[b.reason] || (a.reason === "waiting" ? b.days - a.days : a.days - b.days));
}

/** A friendly nudge for WhatsApp / SMS. */
export function nudgeMessage(proposal: Proposal, settings: Pick<Settings, "businessName" | "techName">, lang: ReportLang, today = todayISO()) {
  const first = proposal.clientName.trim().split(/\s+/)[0] || (lang === "en" ? "there" : "");
  const biz = settings.businessName.trim() || "Dryer Vent Services";
  const tech = settings.techName.trim() || biz;
  const left = daysLeft(proposal, today);
  const until = formatISODate(expiresOn(proposal), lang === "he" ? "he-IL" : lang === "es" ? "es-US" : "en-US");
  const t: Record<ReportLang, string> = {
    en:
      left >= 0
        ? `Hi ${first}, it's ${tech} from ${biz}. Just checking in on the proposal for the ${proposal.title.toLowerCase()} (${proposal.number}). The prices hold until ${until}. Any questions I can answer?`
        : `Hi ${first}, it's ${tech} from ${biz}. The proposal for the ${proposal.title.toLowerCase()} (${proposal.number}) just expired, but I can still honor it this week if you'd like to go ahead.`,
    es:
      left >= 0
        ? `Hola ${first}, le escribe ${tech} de ${biz}. Solo quería saber si tiene preguntas sobre la propuesta (${proposal.number}). Los precios valen hasta el ${until}.`
        : `Hola ${first}, le escribe ${tech} de ${biz}. La propuesta (${proposal.number}) venció, pero puedo mantener el precio esta semana si desea seguir adelante.`,
    he:
      left >= 0
        ? `שלום ${first}, כאן ${tech} מ-${biz}. רציתי לבדוק לגבי הצעת העבודה (${proposal.number}). המחירים בתוקף עד ${until}. יש שאלות?`
        : `שלום ${first}, כאן ${tech} מ-${biz}. תוקף ההצעה (${proposal.number}) פג, אבל אשמח לכבד אותה עוד השבוע אם תרצו להתקדם.`,
  };
  return t[lang];
}

export type ProposalSort = "newest" | "value" | "expiring" | "name";

export function sortProposals(list: Proposal[], sort: ProposalSort, today = todayISO()) {
  const copy = [...list];
  if (sort === "value") return copy.sort((a, b) => proposalValue(b) - proposalValue(a));
  if (sort === "name") return copy.sort((a, b) => (a.clientName || a.clientPhone).localeCompare(b.clientName || b.clientPhone));
  if (sort === "expiring")
    return copy.sort((a, b) => {
      const ao = isOpen(a) ? daysLeft(a, today) : Infinity;
      const bo = isOpen(b) ? daysLeft(b, today) : Infinity;
      return ao - bo || b.createdAt.localeCompare(a.createdAt);
    });
  return copy.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Search that also looks at option names and line items ("booster", "roof cap"). */
export function matchesProposalDeep(proposal: Proposal, query: string) {
  if (matchesProposal(proposal, query)) return true;
  const q = query.trim().toLowerCase();
  return proposal.options.some((o) => o.name.toLowerCase().includes(q) || o.lines.some((l) => l.text.toLowerCase().includes(q)));
}

/** Average days from sent to decided, and average accepted deal. */
export function decisionStats(proposals: Proposal[]) {
  const decided = proposals.filter((p) => (p.status === "accepted" || p.status === "declined") && p.sentAt && p.decidedAt);
  const days = decided.map((p) => Math.max(0, (Date.parse(p.decidedAt!) - Date.parse(p.sentAt!)) / 86_400_000)).filter(Number.isFinite);
  const won = proposals.filter((p) => p.status === "accepted");
  return {
    avgDaysToDecide: days.length ? Math.round((days.reduce((a, b) => a + b, 0) / days.length) * 10) / 10 : null,
    avgWon: won.length ? Math.round(won.reduce((s, p) => s + proposalValue(p), 0) / won.length) : null,
  };
}

/** Win rate per template kind, for kinds with at least one decision. */
export function winRateByKind(proposals: Proposal[]) {
  const rows = new Map<string, { kind: string; won: number; lost: number }>();
  for (const p of proposals) {
    if (p.status !== "accepted" && p.status !== "declined") continue;
    const kind = kindOf(p.kind);
    const row = rows.get(kind) ?? { kind, won: 0, lost: 0 };
    if (p.status === "accepted") row.won += 1;
    else row.lost += 1;
    rows.set(kind, row);
  }
  return [...rows.values()].map((r) => ({ ...r, rate: Math.round((r.won / (r.won + r.lost)) * 100) })).sort((a, b) => b.won + b.lost - (a.won + a.lost));
}

export function proposalsCsv(proposals: Proposal[]) {
  const esc = (v: string | number) => {
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = ["Number", "Created", "Client", "Phone", "Address", "Title", "Status", "Value", "Sent", "Decided", "Expires"];
  const rows = proposals.map((p) => [
    p.number,
    createdOn(p),
    p.clientName,
    p.clientPhone,
    p.clientAddress,
    p.title,
    p.status,
    proposalValue(p).toFixed(2),
    p.sentAt?.slice(0, 10) ?? "",
    p.decidedAt?.slice(0, 10) ?? "",
    expiresOn(p),
  ]);
  return [head, ...rows].map((r) => r.map(esc).join(",")).join("\n");
}
