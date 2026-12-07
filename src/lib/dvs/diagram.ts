import { CODE_LIMIT_FT, equivalentLength, uid } from "./calc";
import { TRANSITION_MAX_FT } from "./inspection";
import type { Inspection, Job, Localized, ReportLang, VentDiagram, VentPiece, VentPieceKind } from "./types";

/**
 * Vent-run sketch: the tech builds the run from the dryer outward by tapping
 * pieces, and this module turns that list into geometry, totals, problems and
 * a self-contained SVG (the same markup is shown on screen, printed on the
 * certificate and rasterized to PNG). Pure: no DOM, no store.
 *
 * Coordinates are SVG coordinates (y grows downward). A heading of 0 points
 * right and 90 points up, so a positive elbow angle turns counterclockwise.
 */

/* ------------------------------------------------------------------ */
/* Pieces                                                              */
/* ------------------------------------------------------------------ */

export type TransitionVariant = "semi" | "foil" | "slinky";
export type CapVariant = "wall" | "roof" | "soffit";

export const PIECE_KINDS: VentPieceKind[] = ["dryer", "transition", "straight", "elbow90", "elbow45", "wall", "rise", "booster", "lintbox", "cap"];
const TRANSITIONS: TransitionVariant[] = ["semi", "foil", "slinky"];
const CAPS: CapVariant[] = ["wall", "roof", "soffit"];

export const PIECE_LABEL: Record<VentPieceKind, Localized> = {
  dryer: { en: "Dryer", es: "Secadora", he: "מייבש" },
  transition: { en: "Transition", es: "Conexión", he: "צינור מעבר" },
  straight: { en: "Rigid duct", es: "Ducto rígido", he: "תעלה קשיחה" },
  elbow90: { en: "90° elbow", es: "Codo 90°", he: "זווית 90°" },
  elbow45: { en: "45° elbow", es: "Codo 45°", he: "זווית 45°" },
  wall: { en: "Wall pass-through", es: "Paso por pared", he: "מעבר קיר" },
  rise: { en: "Roof / attic rise", es: "Subida a techo / ático", he: "עלייה לגג / עליית גג" },
  booster: { en: "Booster fan", es: "Ventilador de refuerzo", he: "מאוורר מגבר" },
  lintbox: { en: "Lint trap box", es: "Caja de pelusa", he: "קופסת מוך" },
  cap: { en: "Termination", es: "Salida", he: "יציאה" },
};

export const TRANSITION_LABEL: Record<TransitionVariant, Localized> = {
  semi: { en: "Semi-rigid", es: "Semirrígido", he: "חצי קשיח" },
  foil: { en: "Foil", es: "Aluminio flexible", he: "פויל" },
  slinky: { en: "Slinky", es: "Flexible tipo resorte", he: "ספירלה רכה" },
};

export const CAP_LABEL: Record<CapVariant, Localized> = {
  wall: { en: "Wall cap", es: "Tapa de pared", he: "מכסה קיר" },
  roof: { en: "Roof cap", es: "Tapa de techo", he: "כובע גג" },
  soffit: { en: "Soffit", es: "Sofito", he: "סופיט" },
};

/** Pieces that carry feet of duct. */
export function hasLength(kind: VentPieceKind) {
  return kind === "transition" || kind === "straight" || kind === "wall" || kind === "rise";
}

export function isElbow(kind: VentPieceKind) {
  return kind === "elbow90" || kind === "elbow45";
}

export function defaultLength(kind: VentPieceKind) {
  return { transition: 4, straight: 5, wall: 1, rise: 8 }[kind as "transition"] ?? 0;
}

export const MAX_PIECE_FT = 60;

function clampFt(kind: VentPieceKind, ft: unknown) {
  if (!hasLength(kind)) return 0;
  const n = Number(ft);
  if (!Number.isFinite(n) || n <= 0) return defaultLength(kind);
  return Math.min(MAX_PIECE_FT, Math.max(0.5, Math.round(n * 2) / 2));
}

function clampAngle(kind: VentPieceKind, angle: unknown) {
  if (!isElbow(kind)) return 0;
  const size = kind === "elbow90" ? 90 : 45;
  return Number(angle) < 0 ? -size : size;
}

function cleanVariant(kind: VentPieceKind, variant: unknown) {
  if (kind === "transition") return TRANSITIONS.includes(variant as TransitionVariant) ? (variant as string) : "semi";
  if (kind === "cap") return CAPS.includes(variant as CapVariant) ? (variant as string) : "wall";
  return "";
}

export function newPiece(kind: VentPieceKind, opts: { angle?: number; variant?: string; lengthFt?: number; note?: string } = {}): VentPiece {
  return {
    id: uid("vp"),
    kind,
    lengthFt: clampFt(kind, opts.lengthFt ?? defaultLength(kind)),
    angle: clampAngle(kind, opts.angle ?? 1),
    note: opts.note ?? "",
    variant: cleanVariant(kind, opts.variant),
  };
}

/**
 * Keep a piece list sane: exactly one dryer and it comes first, at most one
 * cap and it comes last, every field in range.
 */
export function normalizePieces(pieces: VentPiece[]): VentPiece[] {
  const dryer = pieces.find((p) => p.kind === "dryer") ?? newPiece("dryer");
  const cap = [...pieces].reverse().find((p) => p.kind === "cap");
  const middle = pieces.filter((p) => p.kind !== "dryer" && p.kind !== "cap");
  return [dryer, ...middle, ...(cap ? [cap] : [])];
}

export function newDiagram(pieces: VentPiece[] = []): VentDiagram {
  return withPieces(null, pieces);
}

/** A fresh diagram value with these pieces (normalized, timestamped, termination mirrored). */
export function withPieces(_prev: VentDiagram | null, pieces: VentPiece[]): VentDiagram {
  const list = normalizePieces(pieces);
  const cap = list.find((p) => p.kind === "cap");
  return { v: 1, pieces: list, termination: cap ? cap.variant : "", updatedAt: new Date().toISOString() };
}

/** Tolerant reader: any old or half-written shape becomes a valid diagram, or null. */
export function readDiagram(raw: unknown): VentDiagram | null {
  if (!raw || typeof raw !== "object") return null;
  const src = raw as Record<string, unknown>;
  const list = Array.isArray(src.pieces) ? src.pieces : [];
  const pieces: VentPiece[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const p = item as Record<string, unknown>;
    const kind = PIECE_KINDS.includes(p.kind as VentPieceKind) ? (p.kind as VentPieceKind) : null;
    if (!kind) continue;
    pieces.push({
      id: typeof p.id === "string" && p.id ? p.id : uid("vp"),
      kind,
      lengthFt: clampFt(kind, p.lengthFt),
      angle: clampAngle(kind, p.angle),
      note: typeof p.note === "string" ? p.note : "",
      variant: cleanVariant(kind, p.variant ?? (kind === "cap" ? src.termination : undefined)),
    });
  }
  const normalized = normalizePieces(pieces);
  const cap = normalized.find((p) => p.kind === "cap");
  return {
    v: 1,
    pieces: normalized,
    termination: cap ? cap.variant : "",
    updatedAt: typeof src.updatedAt === "string" ? src.updatedAt : new Date().toISOString(),
  };
}

/** True when the sketch has anything past the dryer. */
export function hasPieces(diagram: VentDiagram | null | undefined) {
  return Boolean(diagram && diagram.pieces.some((p) => p.kind !== "dryer"));
}

/* ------------------------------------------------------------------ */
/* Editing                                                             */
/* ------------------------------------------------------------------ */

/** Add a piece at the end of the run (before the cap). A new cap replaces the old one. */
export function addPiece(pieces: VentPiece[], piece: VentPiece): VentPiece[] {
  if (piece.kind === "dryer") return pieces;
  if (piece.kind === "cap") return normalizePieces([...pieces.filter((p) => p.kind !== "cap"), piece]);
  const cap = pieces.find((p) => p.kind === "cap");
  const rest = pieces.filter((p) => p.kind !== "cap");
  return normalizePieces([...rest, piece, ...(cap ? [cap] : [])]);
}

/** Drop the last piece (the cap first, if there is one). Never the dryer. */
export function removeLast(pieces: VentPiece[]): VentPiece[] {
  if (pieces.length <= 1) return pieces;
  return normalizePieces(pieces.slice(0, -1));
}

export function removePiece(pieces: VentPiece[], id: string): VentPiece[] {
  return normalizePieces(pieces.filter((p) => p.id !== id || p.kind === "dryer"));
}

export function updatePiece(pieces: VentPiece[], id: string, change: Partial<Omit<VentPiece, "id" | "kind">>): VentPiece[] {
  return pieces.map((p) =>
    p.id === id
      ? {
          ...p,
          lengthFt: change.lengthFt !== undefined ? clampFt(p.kind, change.lengthFt) : p.lengthFt,
          angle: change.angle !== undefined ? clampAngle(p.kind, change.angle) : p.angle,
          variant: change.variant !== undefined ? cleanVariant(p.kind, change.variant) : p.variant,
          note: change.note !== undefined ? change.note : p.note,
        }
      : p,
  );
}

function norm(deg: number) {
  return ((deg % 360) + 360) % 360;
}

/** Heading (degrees) the run points at after all pieces; 0 = right, 90 = up. */
export function endHeading(pieces: VentPiece[]) {
  let h = 0;
  for (const p of pieces) if (isElbow(p.kind)) h += p.angle;
  return norm(h);
}

/** Wrap a number-with-unit run ("2×90°", "35 ft") so it reads the same inside Hebrew text. */
export function isolate(text: string) {
  return `\u2066${text}\u2069`;
}

/* ------------------------------------------------------------------ */
/* Totals and problems                                                 */
/* ------------------------------------------------------------------ */

export type DiagramCounts = {
  /** Every foot of duct: transition, rigid, wall pass-through and rise. */
  straightFt: number;
  transitionFt: number;
  elbows90: number;
  elbows45: number;
  /** Developed length, the same rule as the visit and the inspection. */
  developed: number;
};

function countsOf(pieces: VentPiece[]): DiagramCounts {
  let straightFt = 0;
  let transitionFt = 0;
  let elbows90 = 0;
  let elbows45 = 0;
  for (const p of pieces) {
    if (hasLength(p.kind)) straightFt += p.lengthFt;
    if (p.kind === "transition") transitionFt += p.lengthFt;
    if (p.kind === "elbow90") elbows90 += 1;
    if (p.kind === "elbow45") elbows45 += 1;
  }
  straightFt = Math.round(straightFt * 10) / 10;
  const developed = equivalentLength({ ductFeet: straightFt, elbows90, elbows45 });
  return { straightFt, transitionFt, elbows90, elbows45, developed };
}

export function diagramCounts(diagram: VentDiagram | null): DiagramCounts {
  return countsOf(diagram?.pieces ?? []);
}

export type DiagramIssue = {
  code: "over" | "foil" | "slinky" | "longTransition" | "booster" | "soffit" | "open";
  severity: "danger" | "warn" | "info";
  pieceId: string | null;
  text: Localized;
};

export function diagramIssues(diagram: VentDiagram | null, limitFt = CODE_LIMIT_FT): DiagramIssue[] {
  const out: DiagramIssue[] = [];
  if (!diagram || !hasPieces(diagram)) return out;
  const counts = diagramCounts(diagram);
  if (counts.developed > limitFt) {
    const over = Math.round((counts.developed - limitFt) * 10) / 10;
    out.push({
      code: "over",
      severity: "danger",
      pieceId: null,
      text: {
        en: `Developed length is ${counts.developed} ft, ${over} ft over the ${limitFt} ft limit.`,
        es: `Longitud desarrollada de ${counts.developed} pies, ${over} pies sobre el límite de ${limitFt}.`,
        he: `אורך שקול ${counts.developed} רגל, ${over} רגל מעל המגבלה של ${limitFt}.`,
      },
    });
  }
  for (const p of diagram.pieces) {
    if (p.kind === "transition" && p.variant === "slinky")
      out.push({
        code: "slinky",
        severity: "danger",
        pieceId: p.id,
        text: {
          en: "Slinky (vinyl / spiral foil) transition: crushes and holds lint. Replace with semi-rigid.",
          es: "Conexión tipo resorte: se aplasta y acumula pelusa. Cambiar por semirrígida.",
          he: "צינור מעבר ספירלה רכה: נמעך ואוגר מוך. להחליף בחצי קשיח.",
        },
      });
    if (p.kind === "transition" && p.variant === "foil")
      out.push({
        code: "foil",
        severity: "warn",
        pieceId: p.id,
        text: {
          en: "Foil transition: tears and sags easily. Semi-rigid aluminum is the better choice.",
          es: "Conexión de aluminio flexible: se rompe y se cuelga. Mejor semirrígida.",
          he: "צינור מעבר פויל: נקרע ונתלה בקלות. עדיף אלומיניום חצי קשיח.",
        },
      });
    if (p.kind === "transition" && p.lengthFt > TRANSITION_MAX_FT)
      out.push({
        code: "longTransition",
        severity: "warn",
        pieceId: p.id,
        text: {
          en: `Transition is ${p.lengthFt} ft; keep it to ${TRANSITION_MAX_FT} ft or less.`,
          es: `La conexión mide ${p.lengthFt} pies; máximo ${TRANSITION_MAX_FT} pies.`,
          he: `צינור המעבר ${p.lengthFt} רגל; מומלץ עד ${TRANSITION_MAX_FT} רגל.`,
        },
      });
    if (p.kind === "booster")
      out.push({
        code: "booster",
        severity: "warn",
        pieceId: p.id,
        text: {
          en: "Booster fan in the run: it must be listed for dryer exhaust, wired to the dryer and cleaned with the duct.",
          es: "Ventilador de refuerzo: debe estar aprobado para secadoras y limpiarse con el ducto.",
          he: "מאוורר מגבר בקו: חייב להיות מאושר לפליטת מייבש, מחובר למייבש ומנוקה יחד עם התעלה.",
        },
      });
    if (p.kind === "cap" && p.variant === "soffit")
      out.push({
        code: "soffit",
        severity: "warn",
        pieceId: p.id,
        text: {
          en: "Soffit termination: moist, linty air can get pulled back into the attic.",
          es: "Salida por sofito: el aire húmedo puede volver al ático.",
          he: "יציאה בסופיט: אוויר לח עם מוך עלול להישאב חזרה לעליית הגג.",
        },
      });
  }
  if (!diagram.pieces.some((p) => p.kind === "cap"))
    out.push({
      code: "open",
      severity: "info",
      pieceId: null,
      text: {
        en: "Finish the run with a wall cap, roof cap or soffit.",
        es: "Termine el recorrido con una tapa de pared, techo o sofito.",
        he: "סיימו את המסלול במכסה קיר, כובע גג או סופיט.",
      },
    });
  return out;
}

/** What "Use this for the visit" writes: the visit's run counts and, if present, the inspection's run. */
export function visitPatch(job: Pick<Job, "inspection">, diagram: VentDiagram): Partial<Job> {
  const c = diagramCounts(diagram);
  const patch: Partial<Job> = {
    ductFeet: Math.round(c.straightFt),
    elbows90: c.elbows90,
    elbows45: c.elbows45,
  };
  if (job.inspection) {
    const run: Inspection["run"] = { ...job.inspection.run, straightFt: c.straightFt, elbows90: c.elbows90, elbows45: c.elbows45 };
    const rigid = diagram.pieces.some((p) => p.kind === "straight" || p.kind === "rise");
    if (run.material === "unknown" && rigid) run.material = "rigid";
    patch.inspection = { ...job.inspection, run };
  }
  return patch;
}

/* ------------------------------------------------------------------ */
/* Templates and demo                                                  */
/* ------------------------------------------------------------------ */

export type DiagramTemplate = { id: string; name: Localized; hint: Localized; build: () => VentPiece[] };

const P = newPiece;

export const DIAGRAM_TEMPLATES: DiagramTemplate[] = [
  {
    id: "back-wall",
    name: { en: "Straight out the back wall", es: "Directo por la pared trasera", he: "ישר החוצה מהקיר האחורי" },
    hint: { en: "Transition, short rigid, wall cap", es: "Conexión, tramo corto, tapa", he: "מעבר, קטע קצר, מכסה קיר" },
    build: () => [P("dryer"), P("transition", { lengthFt: 4 }), P("straight", { lengthFt: 2 }), P("wall", { lengthFt: 1 }), P("cap", { variant: "wall" })],
  },
  {
    id: "basement-rim",
    name: { en: "Basement up to the rim joist", es: "Sótano hasta la viga perimetral", he: "ממרתף למעלה לקורת השפה" },
    hint: { en: "Up the wall, along the joists, out the rim", es: "Sube, corre entre vigas y sale", he: "עולה בקיר, לאורך הקורות ויוצא" },
    build: () => [
      P("dryer"),
      P("transition", { lengthFt: 3 }),
      P("elbow90", { angle: 90 }),
      P("straight", { lengthFt: 6 }),
      P("elbow90", { angle: -90 }),
      P("straight", { lengthFt: 10 }),
      P("wall", { lengthFt: 1 }),
      P("cap", { variant: "wall" }),
    ],
  },
  {
    id: "closet-roof",
    name: { en: "Closet up to the roof", es: "Clóset hasta el techo", he: "מארון כביסה עד הגג" },
    hint: { en: "Short run, then straight up through the attic", es: "Tramo corto y sube por el ático", he: "קטע קצר ואז עלייה דרך עליית הגג" },
    build: () => [
      P("dryer"),
      P("transition", { lengthFt: 4 }),
      P("straight", { lengthFt: 2 }),
      P("elbow90", { angle: 90 }),
      P("rise", { lengthFt: 14 }),
      P("cap", { variant: "roof" }),
    ],
  },
  {
    id: "long-booster",
    name: { en: "Long run with a booster", es: "Recorrido largo con ventilador", he: "מסלול ארוך עם מאוורר מגבר" },
    hint: { en: "Over the limit, fan halfway", es: "Excede el límite, ventilador a mitad", he: "מעל המגבלה, מאוורר באמצע" },
    build: () => [
      P("dryer"),
      P("transition", { lengthFt: 5 }),
      P("straight", { lengthFt: 8 }),
      P("elbow90", { angle: 90 }),
      P("straight", { lengthFt: 8 }),
      P("elbow90", { angle: -90 }),
      P("straight", { lengthFt: 10 }),
      P("booster"),
      P("straight", { lengthFt: 8 }),
      P("elbow45", { angle: -45 }),
      P("straight", { lengthFt: 3 }),
      P("elbow45", { angle: 45 }),
      P("wall", { lengthFt: 1 }),
      P("cap", { variant: "wall" }),
    ],
  },
];

/** A realistic sketch for demo visits: basement laundry, up over the boiler and out the side. */
export function demoDiagram(at = new Date().toISOString()): VentDiagram {
  const pieces = [
    P("dryer"),
    P("transition", { lengthFt: 6, variant: "foil", note: "Crushed behind the dryer" }),
    P("straight", { lengthFt: 3 }),
    P("elbow90", { angle: 90 }),
    P("straight", { lengthFt: 6 }),
    P("elbow90", { angle: -90 }),
    P("straight", { lengthFt: 9 }),
    P("elbow45", { angle: -45 }),
    P("straight", { lengthFt: 2 }),
    P("elbow45", { angle: 45 }),
    P("wall", { lengthFt: 1 }),
    P("cap", { variant: "wall", note: "Flap stuck half open" }),
  ];
  return { ...withPieces(null, pieces), updatedAt: at };
}

/* ------------------------------------------------------------------ */
/* Layout                                                              */
/* ------------------------------------------------------------------ */

export type Pt = { x: number; y: number };

export type LaidPiece = {
  piece: VentPiece;
  index: number;
  start: Pt;
  end: Pt;
  headingIn: number;
  headingOut: number;
  /** Centerline as an SVG path (M ... L / A ...). Empty for the dryer. */
  d: string;
  /** Drawn length along the centerline, in px. */
  drawLen: number;
  mid: Pt;
  /** Developed length before / after this piece. */
  cumBefore: number;
  cumAfter: number;
  /** Where along the piece (0..1) it crosses the limit; null when it does not. 0 = entirely over. */
  overAt: number | null;
  /** +1: put labels on the left of travel, -1: on the right. */
  labelSide: 1 | -1;
};

export type DiagramLayout = {
  pieces: LaidPiece[];
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  counts: DiagramCounts;
  limitFt: number;
  /** Point on the run where the limit is reached, if it is. */
  limitPoint: { at: Pt; heading: number } | null;
};

const RADIUS = 24;
const DEG = Math.PI / 180;

function vec(deg: number): Pt {
  return { x: Math.cos(deg * DEG), y: -Math.sin(deg * DEG) };
}

function add(a: Pt, b: Pt, k = 1): Pt {
  return { x: a.x + b.x * k, y: a.y + b.y * k };
}

function r1(n: number) {
  return Math.round(n * 10) / 10;
}

/** Schematic, not to scale: short pieces stay readable, long runs do not take over the page. */
function drawLength(p: VentPiece) {
  if (p.kind === "booster" || p.kind === "lintbox") return 50;
  if (p.kind === "cap") return 14;
  if (p.kind === "wall") return 22 + 6 * Math.min(p.lengthFt, 3);
  if (!hasLength(p.kind)) return 0;
  const f = Math.max(0.5, p.lengthFt);
  return 20 + 10 * Math.min(f, 6) + 4 * Math.max(0, Math.min(f, 40) - 6);
}

/** Point at fraction t along a laid piece. */
export function pointAlong(lp: LaidPiece, t: number): Pt {
  if (!isElbow(lp.piece.kind)) return add(lp.start, vec(lp.headingIn), lp.drawLen * t);
  const a = lp.piece.angle;
  const side = a > 0 ? 90 : -90;
  const center = add(lp.start, vec(lp.headingIn + side), RADIUS);
  return add(center, vec(lp.headingIn - side + a * t), RADIUS);
}

export function layoutDiagram(diagram: VentDiagram, limitFt = CODE_LIMIT_FT): DiagramLayout {
  const pieces = diagram.pieces;
  const out: LaidPiece[] = [];
  let at: Pt = { x: 0, y: 0 };
  let h = 0;
  let limitPoint: DiagramLayout["limitPoint"] = null;
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    const cumBefore = countsOf(pieces.slice(0, i)).developed;
    const cumAfter = countsOf(pieces.slice(0, i + 1)).developed;
    let end = at;
    let d = "";
    let drawLen = 0;
    let headingOut = h;
    if (isElbow(p.kind)) {
      const side = p.angle > 0 ? 90 : -90;
      const center = add(at, vec(h + side), RADIUS);
      headingOut = norm(h + p.angle);
      end = add(center, vec(h - side + p.angle), RADIUS);
      const sweep = p.angle > 0 ? 0 : 1;
      d = `M${r1(at.x)} ${r1(at.y)} A${RADIUS} ${RADIUS} 0 0 ${sweep} ${r1(end.x)} ${r1(end.y)}`;
      drawLen = (Math.abs(p.angle) * DEG) * RADIUS;
    } else if (p.kind !== "dryer") {
      drawLen = drawLength(p);
      end = add(at, vec(h), drawLen);
      d = `M${r1(at.x)} ${r1(at.y)} L${r1(end.x)} ${r1(end.y)}`;
    }
    let overAt: number | null = null;
    if (cumAfter > limitFt && p.kind !== "dryer") {
      if (cumBefore >= limitFt) overAt = 0;
      else {
        overAt = hasLength(p.kind) ? Math.min(1, Math.max(0, (limitFt - cumBefore) / (cumAfter - cumBefore))) : 0;
      }
    }
    // Labels go on the outside of nearby bends so they never sit in a corner.
    const prevTurn = pieces[i - 1] && isElbow(pieces[i - 1].kind) ? pieces[i - 1].angle : 0;
    const nextTurn = pieces[i + 1] && isElbow(pieces[i + 1].kind) ? pieces[i + 1].angle : 0;
    const labelSide: 1 | -1 = prevTurn + nextTurn > 0 ? -1 : 1;
    const lp: LaidPiece = {
      piece: p,
      index: i,
      start: at,
      end,
      headingIn: h,
      headingOut,
      d,
      drawLen,
      mid: at,
      cumBefore,
      cumAfter,
      overAt,
      labelSide,
    };
    lp.mid = p.kind === "dryer" ? at : pointAlong(lp, 0.5);
    if (overAt !== null && !limitPoint && cumBefore < limitFt) limitPoint = { at: pointAlong(lp, overAt), heading: h };
    out.push(lp);
    at = end;
    h = headingOut;
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const grow = (pt: Pt, r: number) => {
    minX = Math.min(minX, pt.x - r);
    minY = Math.min(minY, pt.y - r);
    maxX = Math.max(maxX, pt.x + r);
    maxY = Math.max(maxY, pt.y + r);
  };
  // Dryer icon and its floor line.
  grow({ x: -48, y: -6 }, 48);
  for (const lp of out) {
    grow(lp.start, 14);
    grow(lp.end, 14);
    if (isElbow(lp.piece.kind)) grow(lp.mid, 14);
    if (hasLength(lp.piece.kind)) grow(add(lp.mid, vec(lp.headingIn + 90 * lp.labelSide), 30), 34);
    if (lp.piece.kind === "wall" || lp.piece.kind === "rise") grow(lp.mid, 36);
    if (lp.piece.kind === "booster" || lp.piece.kind === "lintbox") grow(lp.mid, 30);
    if (lp.piece.kind === "cap") grow(add(lp.end, vec(lp.headingIn), 22), 42);
  }
  return { pieces: out, bounds: { minX, minY, maxX, maxY }, counts: countsOf(pieces), limitFt, limitPoint };
}

/* ------------------------------------------------------------------ */
/* SVG                                                                 */
/* ------------------------------------------------------------------ */

export const DIAGRAM_COLORS = {
  navy: "#1B365D",
  orange: "#C2570B",
  red: "#B42318",
  redSoft: "#FBD9D6",
  amber: "#B45309",
  steel: "#DCE4EE",
  steelDeep: "#9FB0C6",
  foil: "#E9EDF2",
  foilEdge: "#7B8797",
  ok: "#047857",
  ink: "#1A1F2B",
  muted: "#5C6575",
  grid: "#E7ECF3",
  bg: "#FBFCFE",
};

const C = DIAGRAM_COLORS;
const FONT = "Inter, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif";

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function pick(text: Localized, lang: ReportLang) {
  return text[lang] ?? text.en;
}

/** Bidi isolates: SVG text keeps a fixed LTR base, so Hebrew runs and numbers are isolated explicitly. */
const LRI = "\u2066";
const RLI = "\u2067";
const PDI = "\u2069";
function ltr(text: string) {
  return `${LRI}${text}${PDI}`;
}
function para(text: string, lang: ReportLang) {
  return lang === "he" ? `${RLI}${text}${PDI}` : text;
}

const CAPTION: Record<string, Localized> = {
  developed: { en: "DEVELOPED LENGTH", es: "LONGITUD DESARROLLADA", he: "אורך שקול" },
  limit: { en: "limit", es: "límite", he: "מגבלה" },
  duct: { en: "Duct", es: "Ducto", he: "תעלה" },
  total: { en: "total", es: "total", he: "מצטבר" },
  wall: { en: "WALL", es: "PARED", he: "קיר" },
  floor: { en: "CEILING", es: "TECHO", he: "תקרה" },
  over: { en: "over", es: "excede", he: "חריגה" },
  empty: { en: "Tap pieces below to sketch the run", es: "Toque piezas para dibujar el recorrido", he: "הקישו על חלקים למטה כדי לשרטט את המסלול" },
};

export type RenderOptions = {
  lang: ReportLang;
  limitFt?: number;
  selectedId?: string | null;
  /** Add transparent tap targets carrying data-piece="id". */
  interactive?: boolean;
  /** Totals band at the bottom (on for screen and PNG, can be off for tight print). */
  caption?: boolean;
  /** Unique prefix for pattern ids when several diagrams share a page. */
  idPrefix?: string;
};

let renderCount = 0;

/** A complete, self-contained SVG document for the diagram. */
export function renderDiagramSvg(diagram: VentDiagram, opts: RenderOptions): { svg: string; width: number; height: number } {
  const lang = opts.lang;
  const limitFt = opts.limitFt ?? CODE_LIMIT_FT;
  const id = opts.idPrefix ?? `vd${++renderCount}`;
  const layout = layoutDiagram(diagram, limitFt);
  const issues = diagramIssues(diagram, limitFt);
  const issueByPiece = new Map<string, DiagramIssue["severity"]>();
  for (const issue of issues) {
    if (!issue.pieceId) continue;
    if (issueByPiece.get(issue.pieceId) !== "danger") issueByPiece.set(issue.pieceId, issue.severity);
  }
  const showCaption = opts.caption !== false;
  const pad = 22;
  const captionH = showCaption ? 62 : 0;
  const labels = placeLabels(layout, lang, limitFt);
  const b = { ...layout.bounds };
  for (const label of labels) {
    b.minX = Math.min(b.minX, label.box.x - 4);
    b.minY = Math.min(b.minY, label.box.y - 4);
    b.maxX = Math.max(b.maxX, label.box.x + label.box.w + 4);
    b.maxY = Math.max(b.maxY, label.box.y + label.box.h + 4);
  }
  if (hasPieces(diagram) === false) b.maxX = Math.max(b.maxX, lang === "he" ? 300 : 280);
  const contentW = b.maxX - b.minX;
  const minW = showCaption ? 360 : 200;
  const width = Math.ceil(Math.max(minW, contentW + pad * 2));
  const height = Math.ceil(Math.max(150, b.maxY - b.minY + pad * 2) + captionH);
  const ox = pad - b.minX + (width - pad * 2 - contentW) / 2;
  const oy = pad - b.minY + Math.max(0, (height - captionH - pad * 2 - (b.maxY - b.minY)) / 2);
  const over = layout.counts.developed > limitFt;
  const empty = !hasPieces(diagram);

  const parts: string[] = [];
  const push = (s: string) => parts.push(s);

  push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" direction="ltr" font-family="${FONT}" role="img" aria-label="${esc(pick(PIECE_LABEL.dryer, lang))} → ${esc(diagram.termination ? pick(CAP_LABEL[diagram.termination as CapVariant] ?? PIECE_LABEL.cap, lang) : "")}">`,
  );
  push(`<defs>
<pattern id="${id}-g" width="16" height="16" patternUnits="userSpaceOnUse"><path d="M16 0H0V16" fill="none" stroke="${C.grid}" stroke-width="1"/></pattern>
<pattern id="${id}-G" width="80" height="80" patternUnits="userSpaceOnUse"><path d="M80 0H0V80" fill="none" stroke="#D9E1EB" stroke-width="1"/></pattern>
<pattern id="${id}-h" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="7" fill="#EEF1F5"/><path d="M0 0V7" stroke="#A9B4C2" stroke-width="2"/></pattern>
</defs>`);
  push(`<rect width="${width}" height="${height}" fill="${C.bg}"/>`);
  push(`<rect width="${width}" height="${height - captionH}" fill="url(#${id}-g)"/>`);
  push(`<rect width="${width}" height="${height - captionH}" fill="url(#${id}-G)"/>`);
  push(`<g transform="translate(${r1(ox)} ${r1(oy)})">`);

  // Structure behind the duct: walls, ceilings, roof.
  for (const lp of layout.pieces) {
    const k = lp.piece.kind;
    if (k === "wall") {
      push(
        `<g transform="translate(${r1(lp.start.x)} ${r1(lp.start.y)}) rotate(${r1(-lp.headingIn)})"><rect x="0" y="-36" width="${r1(lp.drawLen)}" height="72" fill="url(#${id}-h)" stroke="#8A97A8" stroke-width="1.2"/></g>`,
      );
    }
    if (k === "rise") {
      const m = pointAlong(lp, 0.22);
      push(
        `<g transform="translate(${r1(m.x)} ${r1(m.y)}) rotate(${r1(-lp.headingIn)})"><rect x="-5" y="-38" width="10" height="76" fill="url(#${id}-h)" stroke="#8A97A8" stroke-width="1.2"/></g>`,
      );
    }
  }

  // Dryer: front view, sitting on the floor, its exhaust at the origin.
  push(`<g>
<line x1="-100" y1="34" x2="10" y2="34" stroke="#94A3B8" stroke-width="1.5"/>
<path d="M-100 34 l-6 7 M-88 34 l-6 7 M-76 34 l-6 7 M-64 34 l-6 7 M-52 34 l-6 7 M-40 34 l-6 7 M-28 34 l-6 7 M-16 34 l-6 7 M-4 34 l-6 7" stroke="#B6C1CE" stroke-width="1"/>
<rect x="-74" y="-44" width="62" height="74" rx="7" fill="#FFFFFF" stroke="${C.navy}" stroke-width="2.5"/>
<line x1="-74" y1="-30" x2="-12" y2="-30" stroke="${C.navy}" stroke-width="1.5"/>
<rect x="-66" y="-40" width="20" height="6" rx="2" fill="${C.steel}"/>
<circle cx="-22" cy="-37" r="3.2" fill="${C.orange}"/>
<circle cx="-43" cy="-1" r="17" fill="#E8EEF5" stroke="${C.navy}" stroke-width="2.5"/>
<circle cx="-43" cy="-1" r="10.5" fill="none" stroke="${C.steelDeep}" stroke-width="1.5"/>
<rect x="-70" y="30" width="7" height="4" fill="${C.navy}"/><rect x="-23" y="30" width="7" height="4" fill="${C.navy}"/>
<rect x="-12" y="-6" width="12" height="12" fill="${C.navy}"/>
</g>`);
  if (empty) {
    push(`<text x="18" y="5" text-anchor="start" font-size="13" fill="${C.muted}">${esc(para(pick(CAPTION.empty, lang), lang))}</text>`);
  }

  // Selection glow under the duct.
  const sel = layout.pieces.find((lp) => lp.piece.id === opts.selectedId);
  if (sel && sel.d) push(`<path d="${sel.d}" fill="none" stroke="${C.orange}" stroke-opacity="0.35" stroke-width="28" stroke-linecap="round"/>`);
  if (sel && sel.piece.kind === "dryer") push(`<rect x="-80" y="-50" width="74" height="86" rx="10" fill="none" stroke="${C.orange}" stroke-width="3" stroke-opacity="0.6"/>`);

  // Duct: outer shell, inner wall, highlight. Pieces past the limit turn red.
  const segs: { d: string; lp: LaidPiece; over: boolean }[] = [];
  for (const lp of layout.pieces) {
    if (!lp.d) continue;
    if (lp.overAt === null) segs.push({ d: lp.d, lp, over: false });
    else if (lp.overAt <= 0 || isElbow(lp.piece.kind)) segs.push({ d: lp.d, lp, over: true });
    else {
      const cut = pointAlong(lp, lp.overAt);
      segs.push({ d: `M${r1(lp.start.x)} ${r1(lp.start.y)} L${r1(cut.x)} ${r1(cut.y)}`, lp, over: false });
      segs.push({ d: `M${r1(cut.x)} ${r1(cut.y)} L${r1(lp.end.x)} ${r1(lp.end.y)}`, lp, over: true });
    }
  }
  for (const s of segs) {
    const flex = s.lp.piece.kind === "transition";
    const outer = s.over ? C.red : flex ? C.foilEdge : C.navy;
    push(`<path d="${s.d}" fill="none" stroke="${outer}" stroke-width="15" stroke-linecap="butt"/>`);
  }
  for (const s of segs) {
    const flex = s.lp.piece.kind === "transition";
    const inner = s.over ? C.redSoft : flex ? C.foil : C.steel;
    push(`<path d="${s.d}" fill="none" stroke="${inner}" stroke-width="10" stroke-linecap="butt"/>`);
    if (flex) {
      const rib = s.over ? "#E59A93" : s.lp.piece.variant === "semi" ? "#AEB8C5" : "#98A3B1";
      const dash = s.lp.piece.variant === "slinky" ? "2.5 2.5" : "1.6 3.2";
      push(`<path d="${s.d}" fill="none" stroke="${rib}" stroke-width="10" stroke-dasharray="${dash}" stroke-linecap="butt"/>`);
    } else {
      push(`<path d="${s.d}" fill="none" stroke="#FFFFFF" stroke-opacity="0.75" stroke-width="2.2" stroke-linecap="butt" transform="translate(-1.2 -1.6)"/>`);
    }
  }

  // Joints (collars) between duct pieces and flow chevrons on longer runs.
  for (const lp of layout.pieces) {
    if (!lp.d || lp.index === 0) continue;
    const prev = layout.pieces[lp.index - 1];
    if (prev && prev.piece.kind !== "dryer") {
      const n = vec(lp.headingIn + 90);
      const a = add(lp.start, n, 9);
      const c = add(lp.start, n, -9);
      const hot = lp.overAt !== null && lp.overAt <= 0;
      push(`<line x1="${r1(a.x)}" y1="${r1(a.y)}" x2="${r1(c.x)}" y2="${r1(c.y)}" stroke="${hot ? C.red : C.navy}" stroke-width="3" stroke-linecap="round"/>`);
    }
    if ((lp.piece.kind === "straight" || lp.piece.kind === "rise") && lp.drawLen >= 70) {
      const m = pointAlong(lp, 0.5);
      const hot = lp.overAt !== null && lp.overAt <= 0.5;
      push(
        `<path d="M-3.5 -4 L1.5 0 L-3.5 4" transform="translate(${r1(m.x)} ${r1(m.y)}) rotate(${r1(-lp.headingIn)})" fill="none" stroke="${hot ? C.red : C.orange}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`,
      );
    }
  }

  // Inline devices and the termination.
  for (const lp of layout.pieces) {
    const k = lp.piece.kind;
    const hot = lp.overAt !== null;
    const stroke = hot ? C.red : C.navy;
    if (k === "booster") {
      const m = lp.mid;
      push(`<g transform="translate(${r1(m.x)} ${r1(m.y)}) rotate(${r1(-lp.headingIn)})">
<rect x="-17" y="-17" width="34" height="34" rx="9" fill="#FFFFFF" stroke="${stroke}" stroke-width="2.5"/>
<circle r="11" fill="none" stroke="${C.steelDeep}" stroke-width="1.2"/>
<path d="M0 0 C 2 -7 8 -9 9 -3 Z M0 0 C 7 2 9 8 3 9 Z M0 0 C -2 7 -8 9 -9 3 Z M0 0 C -7 -2 -9 -8 -3 -9 Z" fill="${C.orange}"/>
<circle r="2" fill="${C.navy}"/></g>`);
    }
    if (k === "lintbox") {
      const m = lp.mid;
      push(`<g transform="translate(${r1(m.x)} ${r1(m.y)}) rotate(${r1(-lp.headingIn)})">
<rect x="-19" y="-15" width="38" height="30" rx="4" fill="#FFFFFF" stroke="${stroke}" stroke-width="2.5"/>
<path d="M-12 -6 H12 M-12 0 H12 M-12 6 H12" stroke="${C.steelDeep}" stroke-width="1.6"/>
</g>`);
    }
    if (k === "cap") {
      const e = lp.end;
      const v = lp.piece.variant;
      let body = "";
      if (v === "roof") {
        body = `<rect x="-6" y="-44" width="9" height="88" fill="url(#${id}-h)" stroke="#8A97A8" stroke-width="1.2"/>
<rect x="3" y="-8" width="14" height="16" fill="${C.steel}" stroke="${stroke}" stroke-width="2"/>
<path d="M17 -22 Q 36 0 17 22 Z" fill="#FFFFFF" stroke="${stroke}" stroke-width="2.5" stroke-linejoin="round"/>
<path d="M22 -9 V9" stroke="${C.steelDeep}" stroke-width="1.5"/>`;
      } else if (v === "soffit") {
        body = `<rect x="-6" y="-40" width="9" height="80" fill="url(#${id}-h)" stroke="#8A97A8" stroke-width="1.2"/>
<rect x="3" y="-18" width="6" height="36" rx="1.5" fill="#FFFFFF" stroke="${stroke}" stroke-width="2.2"/>
<path d="M5 -12 H8 M5 -6 H8 M5 0 H8 M5 6 H8 M5 12 H8" stroke="${C.navy}" stroke-width="1.4"/>`;
      } else {
        body = `<line x1="0" y1="-20" x2="0" y2="20" stroke="${stroke}" stroke-width="3.5" stroke-linecap="round"/>
<path d="M0 -15 H15 Q24 -15 24 -6 V17 H0" fill="#FFFFFF" stroke="${stroke}" stroke-width="2.5" stroke-linejoin="round"/>
<path d="M5 -3 H19 M5 3.5 H19 M5 10 H19" stroke="${C.steelDeep}" stroke-width="1.6"/>`;
      }
      const fx = v === "roof" ? 40 : v === "soffit" ? 16 : 31;
      const flow = `<path d="M${fx} -8 l8 -3 M${fx + 1} 1 h11 M${fx} 10 l8 3" stroke="${C.orange}" stroke-width="2" stroke-linecap="round" opacity="0.9"/>`;
      push(`<g transform="translate(${r1(e.x)} ${r1(e.y)}) rotate(${r1(-lp.headingIn)})">${body}${flow}</g>`);
    }
  }

  // Labels, placed earlier (see placeLabels) so they never sit on the duct or each other.
  const labelAttrs = `paint-order="stroke" stroke="${C.bg}" stroke-width="4" stroke-linejoin="round"`;
  for (const label of labels) {
    let y = label.box.y;
    for (const line of label.lines) {
      y += line.size + (line === label.lines[0] ? -1 : 2);
      push(
        `<text x="${r1(label.box.x + label.box.w / 2)}" y="${r1(y)}" text-anchor="middle" font-size="${line.size}" font-weight="${line.weight}" fill="${line.color}" ${labelAttrs}>${esc(para(line.text, lang))}</text>`,
      );
    }
  }

  // Where the run hits the limit.
  if (layout.limitPoint) {
    const { at, heading } = layout.limitPoint;
    const n = vec(heading + 90);
    const a = add(at, n, 15);
    const c = add(at, n, -15);
    push(`<line x1="${r1(a.x)}" y1="${r1(a.y)}" x2="${r1(c.x)}" y2="${r1(c.y)}" stroke="${C.red}" stroke-width="2.5" stroke-dasharray="4 3"/>`);
  }

  // Warning markers on problem pieces.
  for (const lp of layout.pieces) {
    const sev = issueByPiece.get(lp.piece.id);
    if (!sev || sev === "info") continue;
    const color = sev === "danger" ? C.red : C.amber;
    const n = vec(lp.headingIn - 90 * lp.labelSide);
    const base = lp.piece.kind === "cap" ? add(lp.end, vec(lp.headingIn), 14) : lp.mid;
    const m = add(base, n, lp.piece.kind === "cap" ? 34 : 26);
    push(`<g transform="translate(${r1(m.x)} ${r1(m.y)})">
<path d="M0 -11 L10.5 8 H-10.5 Z" fill="${color}" stroke="#FFFFFF" stroke-width="2" stroke-linejoin="round"/>
<path d="M0 -4.5 V2" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round"/><circle cx="0" cy="5.2" r="1.3" fill="#FFFFFF"/></g>`);
  }

  // Tap targets.
  if (opts.interactive) {
    for (const lp of layout.pieces) {
      const pid = esc(lp.piece.id);
      if (lp.piece.kind === "dryer") {
        push(`<rect data-piece="${pid}" x="-80" y="-50" width="80" height="86" fill="transparent" style="cursor:pointer"/>`);
        continue;
      }
      if (lp.d) push(`<path data-piece="${pid}" d="${lp.d}" fill="none" stroke="transparent" stroke-width="34" style="cursor:pointer" pointer-events="stroke"/>`);
      if (lp.piece.kind === "cap") {
        const c = add(lp.end, vec(lp.headingIn), 16);
        push(`<circle data-piece="${pid}" cx="${r1(c.x)}" cy="${r1(c.y)}" r="28" fill="transparent" style="cursor:pointer"/>`);
      }
    }
  }
  push(`</g>`);

  if (showCaption) {
    const y = height - captionH;
    const total = layout.counts.developed;
    const color = empty ? C.muted : over ? C.red : C.ok;
    const he = lang === "he";
    const xa = he ? width - 18 : 18;
    const xb = he ? 18 : width - 18;
    const ta = he ? `text-anchor="end"` : `text-anchor="start"`;
    const tb = he ? `text-anchor="start"` : `text-anchor="end"`;
    const counts = layout.counts;
    const pct = Math.min(1, total / Math.max(1, limitFt));
    const barW = Math.min(150, width * 0.32);
    const barX = he ? width - 18 - barW : 18;
    push(`<rect x="0" y="${y}" width="${width}" height="${captionH}" fill="#FFFFFF"/>`);
    push(`<line x1="0" y1="${y + 0.5}" x2="${width}" y2="${y + 0.5}" stroke="#D9E1EB"/>`);
    push(`<text x="${xa}" y="${y + 18}" ${ta} font-size="9.5" font-weight="800" letter-spacing="1.2" fill="${C.muted}">${esc(para(pick(CAPTION.developed, lang), lang))}</text>`);
    push(
      `<text x="${xa}" y="${y + 39}" ${ta} font-size="19" font-weight="800" fill="${color}">${ltr(`${total} / ${limitFt} ft`)}</text>`,
    );
    push(`<rect x="${r1(barX)}" y="${y + 47}" width="${r1(barW)}" height="5" rx="2.5" fill="#E6EBF2"/>`);
    const fillX = he ? barX + barW - barW * pct : barX;
    push(`<rect x="${r1(fillX)}" y="${y + 47}" width="${r1(barW * pct)}" height="5" rx="2.5" fill="${color}"/>`);
    const line1 = para(`${pick(CAPTION.duct, lang)} ${ltr(`${counts.straightFt} ft`)}`, lang);
    const line2 = `90° × ${counts.elbows90}  ·  45° × ${counts.elbows45}`;
    push(`<text x="${xb}" y="${y + 26}" ${tb} font-size="12" font-weight="700" fill="${C.ink}">${esc(line1)}</text>`);
    push(`<text x="${xb}" y="${y + 44}" ${tb} font-size="12" fill="${C.muted}">${ltr(esc(line2))}</text>`);
  }
  push(`</svg>`);
  return { svg: parts.join(""), width, height };
}

/* ------------------------------------------------------------------ */
/* Label placement                                                     */
/* ------------------------------------------------------------------ */

type Box = { x: number; y: number; w: number; h: number };
type LabelLine = { text: string; size: number; weight: number; color: string };
type Label = { box: Box; lines: LabelLine[] };

function overlap(a: Box, b: Box) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function textWidth(text: string, size: number, weight: number) {
  return text.replace(/[\u2066-\u2069]/g, "").length * size * (weight >= 700 ? 0.6 : 0.55);
}

/** Things labels must stay clear of: the duct, the dryer, devices, caps and walls. */
function obstacles(layout: DiagramLayout): Box[] {
  const out: Box[] = [
    { x: -80, y: -50, w: 82, h: 88 },
    { x: -108, y: 32, w: 120, h: 10 },
  ];
  const dot = (p: Pt, r: number) => out.push({ x: p.x - r, y: p.y - r, w: r * 2, h: r * 2 });
  for (const lp of layout.pieces) {
    if (!lp.d) continue;
    const steps = Math.max(1, Math.ceil(lp.drawLen / 8));
    for (let i = 0; i <= steps; i++) dot(pointAlong(lp, i / steps), 9);
    const k = lp.piece.kind;
    if (k === "booster" || k === "lintbox") dot(lp.mid, 20);
    if (k === "cap") {
      dot(add(lp.end, vec(lp.headingIn), 16), 24);
      for (let t = -40; t <= 40; t += 10) dot(add(lp.end, vec(lp.headingIn + 90), t), 6);
    }
    if (k === "wall" || k === "rise") {
      const m = k === "wall" ? lp.mid : pointAlong(lp, 0.22);
      for (let t = -36; t <= 36; t += 8) dot(add(m, vec(lp.headingIn + 90), t), 6);
    }
  }
  return out;
}

function placeLabels(layout: DiagramLayout, lang: ReportLang, limitFt: number): Label[] {
  const blocked = obstacles(layout);
  const placed: Label[] = [];
  const cost = (box: Box) => {
    let n = 0;
    for (const o of blocked) if (overlap(box, o)) n += 1;
    for (const l of placed) if (overlap(box, l.box)) n += 10;
    return n;
  };
  /** Box whose near edge sits `dist` px from `p` in direction `n`. */
  const boxAt = (p: Pt, n: Pt, dist: number, w: number, h: number): Box => {
    const ext = Math.abs(n.x) * (w / 2) + Math.abs(n.y) * (h / 2);
    const c = add(p, n, dist + ext);
    return { x: c.x - w / 2, y: c.y - h / 2, w, h };
  };
  const place = (lines: LabelLine[], candidates: Box[]) => {
    let best = candidates[0];
    let bestCost = Infinity;
    for (const box of candidates) {
      const c = cost(box);
      if (c < bestCost) {
        best = box;
        bestCost = c;
        if (c === 0) break;
      }
    }
    placed.push({ box: best, lines });
  };

  for (const lp of layout.pieces) {
    const k = lp.piece.kind;
    if (!hasLength(k)) continue;
    const hot = lp.overAt !== null && lp.overAt < 1;
    const tag =
      k === "transition"
        ? `${pick(TRANSITION_LABEL[lp.piece.variant as TransitionVariant] ?? TRANSITION_LABEL.semi, lang)} `
        : k === "wall"
          ? `${pick(CAPTION.wall, lang)} `
          : "";
    const lines: LabelLine[] = [
      { text: `${tag}${ltr(`${lp.piece.lengthFt} ft`)}`, size: 14.5, weight: 700, color: hot ? C.red : C.ink },
      { text: `${pick(CAPTION.total, lang)} ${ltr(String(lp.cumAfter))}`, size: 11.5, weight: 400, color: hot ? C.red : C.muted },
    ];
    const w = Math.max(...lines.map((l) => textWidth(l.text, l.size, l.weight))) + 4;
    const h = 33;
    const candidates: Box[] = [];
    const dists = k === "wall" ? [40, 54] : [14, 30, 48];
    for (const dist of dists)
      for (const side of [lp.labelSide, -lp.labelSide])
        for (const t of [0.5, 0.3, 0.7])
          for (const shift of [0, 0.4, -0.4, 0.8]) {
            const base = add(pointAlong(lp, t), vec(lp.headingIn), shift * w);
            candidates.push(boxAt(base, vec(lp.headingIn + 90 * side), dist, w, h));
          }
    place(lines, candidates);
  }

  for (const lp of layout.pieces) {
    if (!isElbow(lp.piece.kind)) continue;
    const hot = lp.overAt !== null;
    const text = ltr(`${Math.abs(lp.piece.angle)}°`);
    const w = textWidth(text, 12, 700) + 2;
    const outside = lp.headingIn + lp.piece.angle / 2 + (lp.piece.angle > 0 ? -90 : 90);
    const candidates = [8, 16, 26].flatMap((dist) => [outside, outside + 180].map((dir) => boxAt(lp.mid, vec(dir), dist, w, 14)));
    place([{ text, size: 12, weight: 700, color: hot ? C.red : C.navy }], candidates);
  }

  if (layout.limitPoint) {
    const { at, heading } = layout.limitPoint;
    const text = ltr(`${limitFt} ft`);
    const w = textWidth(text, 12, 800) + 2;
    const candidates = [16, 28, 40].flatMap((dist) => [heading - 90, heading + 90].map((dir) => boxAt(at, vec(dir), dist, w, 14)));
    place([{ text, size: 12, weight: 800, color: C.red }], candidates);
  }
  return placed;
}
