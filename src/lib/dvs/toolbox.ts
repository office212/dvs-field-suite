/**
 * Pure math behind the Toolbox screen. No React, no store: every function
 * takes plain numbers and returns plain numbers so it can be reasoned about
 * (and tested) on its own.
 */

const round = (n: number, digits = 1) => {
  if (!Number.isFinite(n)) return 0;
  const f = 10 ** digits;
  return Math.round(n * f) / f;
};

const pos = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);

/* ------------------------------------------------------------------ */
/* Equivalent duct length                                              */
/* ------------------------------------------------------------------ */

export type WallCap = "hood" | "louvered" | "angled" | "none";

/**
 * Fitting allowances in equivalent feet. Elbows match the 5 ft / 2.5 ft values
 * the visit screen already uses; the rest are typical values read off dryer
 * makers' installation tables, where a louvered or angled hood shortens the
 * allowed run compared with an open box hood. Always defer to the dryer's own
 * manual when it is on site.
 */
export const FITTING_FT = {
  elbow90: 5,
  elbow45: 2.5,
  periscope: 5,
  roofCap: 10,
  wallBox: 5,
  cap: { hood: 0, louvered: 6, angled: 10, none: 0 } as Record<WallCap, number>,
};

export type DedInput = {
  straightFt: number;
  elbows90: number;
  elbows45: number;
  periscope: boolean;
  roofCap: boolean;
  wallCap: WallCap;
  wallBox: boolean;
  limitFt: number;
};

export function detailedDed(input: DedInput) {
  const parts = {
    straight: pos(input.straightFt),
    elbows90: Math.round(pos(input.elbows90)) * FITTING_FT.elbow90,
    elbows45: Math.round(pos(input.elbows45)) * FITTING_FT.elbow45,
    periscope: input.periscope ? FITTING_FT.periscope : 0,
    roofCap: input.roofCap ? FITTING_FT.roofCap : 0,
    wallCap: input.roofCap ? 0 : FITTING_FT.cap[input.wallCap],
    wallBox: input.wallBox ? FITTING_FT.wallBox : 0,
  };
  const total = round(Object.values(parts).reduce((a, b) => a + b, 0));
  const limit = pos(input.limitFt) || 35;
  // Fittings the visit record has no field for: folded into straight feet on apply.
  const extras = parts.periscope + parts.roofCap + parts.wallCap + parts.wallBox;
  return {
    parts,
    total,
    limit,
    over: round(Math.max(0, total - limit)),
    left: round(Math.max(0, limit - total)),
    usedPct: Math.round((total / limit) * 100),
    extras,
  };
}

/* ------------------------------------------------------------------ */
/* Airflow                                                             */
/* ------------------------------------------------------------------ */

export type DuctShape = { kind: "round"; diameterIn: number } | { kind: "rect"; widthIn: number; heightIn: number };

export function ductAreaSqft(shape: DuctShape) {
  if (shape.kind === "round") return Math.PI * (pos(shape.diameterIn) / 24) ** 2;
  return (pos(shape.widthIn) * pos(shape.heightIn)) / 144;
}

export type FlowUnit = "CFM" | "FPM" | "MPH" | "km/h" | "m/s";
export const FLOW_UNITS: FlowUnit[] = ["CFM", "FPM", "MPH", "km/h", "m/s"];

const FPM_PER = { MPH: 88, "km/h": 88 / 1.609344, "m/s": 196.850394 } as const;

/** Convert one airflow reading into every unit for a duct of the given area. */
export function convertFlow(value: number, unit: FlowUnit, areaSqft: number) {
  const v = pos(value);
  let fpm = 0;
  if (unit === "CFM") fpm = areaSqft > 0 ? v / areaSqft : 0;
  else if (unit === "FPM") fpm = v;
  else fpm = v * FPM_PER[unit];
  const cfm = fpm * areaSqft;
  return {
    CFM: round(cfm, 0),
    FPM: round(fpm, 0),
    MPH: round(fpm / FPM_PER.MPH, 1),
    "km/h": round(fpm / FPM_PER["km/h"], 1),
    "m/s": round(fpm / FPM_PER["m/s"], 2),
  } satisfies Record<FlowUnit, number>;
}

/* ------------------------------------------------------------------ */
/* Traverse                                                            */
/* ------------------------------------------------------------------ */

export function traverseStats(readings: number[], outlierPct = 20) {
  const points = readings.filter((n) => Number.isFinite(n) && n > 0);
  if (points.length === 0) return null;
  const mean = points.reduce((a, b) => a + b, 0) / points.length;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const outliers = readings.map((n) => Number.isFinite(n) && n > 0 && Math.abs(n - mean) / mean > outlierPct / 100);
  return {
    count: points.length,
    mean: round(mean, 1),
    min,
    max,
    spread: round(max - min, 1),
    spreadPct: Math.round(((max - min) / mean) * 100),
    outliers,
  };
}

/* ------------------------------------------------------------------ */
/* Energy                                                              */
/* ------------------------------------------------------------------ */

export type EnergyInput = {
  fuel: "electric" | "gas";
  loadsPerWeek: number;
  minutesBefore: number;
  minutesAfter: number;
  pricePerKwh: number;
  pricePerTherm: number;
  dryerKw: number;
  burnerBtu: number;
};

/** Drum motor and controls on a gas dryer still draw power; ~0.3 kW is a common figure. */
const GAS_MOTOR_KW = 0.3;

/**
 * Rule of thumb, not physics: drying time falls by roughly half the airflow
 * gain, and never by more than 40%. Used only when no timed loads are known.
 */
export function minutesAfterFromRecovery(minutesBefore: number, recoveryPct: number) {
  const cut = Math.min(0.4, pos(recoveryPct) / 100 / 2);
  return round(pos(minutesBefore) * (1 - cut), 0);
}

export function energySavings(input: EnergyInput) {
  const savedMin = Math.max(0, pos(input.minutesBefore) - pos(input.minutesAfter));
  const loadsYear = pos(input.loadsPerWeek) * 52;
  const hoursYear = (loadsYear * savedMin) / 60;
  let kwh = 0;
  let therms = 0;
  if (input.fuel === "electric") {
    kwh = hoursYear * pos(input.dryerKw);
  } else {
    therms = (hoursYear * pos(input.burnerBtu)) / 100_000;
    kwh = hoursYear * GAS_MOTOR_KW;
  }
  const dollars = kwh * pos(input.pricePerKwh) + therms * pos(input.pricePerTherm);
  return {
    savedMinPerLoad: savedMin,
    savedPct: input.minutesBefore > 0 ? Math.round((savedMin / input.minutesBefore) * 100) : 0,
    hoursYear: round(hoursYear, 1),
    kwh: round(kwh, 0),
    therms: round(therms, 1),
    dollarsYear: round(dollars, 2),
    dollars5Years: round(dollars * 5, 2),
  };
}

/* ------------------------------------------------------------------ */
/* Lint fire risk                                                      */
/* ------------------------------------------------------------------ */

export type HoseKind = "rigid" | "foil" | "vinyl";
export type AirBand = "unknown" | "critical" | "poor" | "marginal" | "good" | "excellent";

export type FireInput = {
  yearsSinceCleaning: number;
  hose: HoseKind;
  overLimitFt: number;
  birdGuard: boolean;
  band: AirBand;
  people: number;
};

export type FireFactor = { key: "years" | "hose" | "length" | "guard" | "air" | "people"; points: number };

const BAND_POINTS: Record<AirBand, number> = { unknown: 0, critical: 25, poor: 18, marginal: 10, good: 3, excellent: 0 };

/**
 * Weighted checklist, not a fire-science model: it ranks the things that make
 * lint pile up (time, ribbed hose, long runs, screens, weak flow, heavy use)
 * so the customer can see why the visit matters.
 */
export function fireRisk(input: FireInput) {
  const factors: FireFactor[] = [
    { key: "years", points: Math.min(32, Math.round(pos(input.yearsSinceCleaning) * 8)) },
    { key: "hose", points: input.hose === "vinyl" ? 22 : input.hose === "foil" ? 14 : 0 },
    { key: "length", points: Math.min(15, Math.round(pos(input.overLimitFt) * 1.5)) },
    { key: "guard", points: input.birdGuard ? 10 : 0 },
    { key: "air", points: BAND_POINTS[input.band] },
    { key: "people", points: Math.min(8, Math.max(0, Math.round(pos(input.people) - 2) * 2)) },
  ];
  const score = Math.min(100, factors.reduce((a, f) => a + f.points, 0));
  const level: "low" | "moderate" | "high" | "severe" =
    score < 25 ? "low" : score < 50 ? "moderate" : score < 75 ? "high" : "severe";
  return { score, level, factors: factors.filter((f) => f.points > 0).sort((a, b) => b.points - a.points) };
}

/* ------------------------------------------------------------------ */
/* Carbon monoxide                                                     */
/* ------------------------------------------------------------------ */

export type CoLevel = "normal" | "elevated" | "high" | "dangerous" | "emergency";

export const CO_BANDS: { level: CoLevel; from: number; to: number | null }[] = [
  { level: "normal", from: 0, to: 9 },
  { level: "elevated", from: 9, to: 35 },
  { level: "high", from: 35, to: 100 },
  { level: "dangerous", from: 100, to: 200 },
  { level: "emergency", from: 200, to: null },
];

export function coLevel(ppm: number): CoLevel {
  const n = pos(ppm);
  if (n < 9) return "normal";
  if (n < 35) return "elevated";
  if (n < 100) return "high";
  if (n < 200) return "dangerous";
  return "emergency";
}

/* ------------------------------------------------------------------ */
/* Static pressure                                                     */
/* ------------------------------------------------------------------ */

export const TYPICAL_MAX_INWC = 0.6;

/**
 * Friction loss of clean, smooth round metal duct, using the common
 * power-law fit of the duct friction chart: in. w.c. per 100 ft ≈
 * 0.109 · CFM^1.9 / D^5.02. Hood, lint screen and the dryer's own cabinet
 * are not included, so treat the result as a floor, not a measurement.
 */
export function staticEstimate(equivalentFt: number, diameterIn: number, cfm: number) {
  const d = pos(diameterIn) || 4;
  const q = pos(cfm);
  const per100 = (0.109136 * q ** 1.9) / d ** 5.02;
  const drop = (per100 * pos(equivalentFt)) / 100;
  return {
    per100: round(per100, 2),
    inwc: round(drop, 2),
    pa: round(drop * 249.089, 0),
    pctOfMax: Math.round((drop / TYPICAL_MAX_INWC) * 100),
    maxFtAtLimit: per100 > 0 ? round((TYPICAL_MAX_INWC / per100) * 100, 0) : 0,
  };
}

/* ------------------------------------------------------------------ */
/* Job price                                                           */
/* ------------------------------------------------------------------ */

export type PriceInput = {
  base: number;
  extraFloors: number;
  perFloor: number;
  addons: number;
  miles: number;
  perMile: number;
  afterHoursPct: number;
  minimum: number;
  partsCost: number;
  /** What a mile really costs you (Settings → mileage rate). */
  costPerMile: number;
  taxPct: number;
};

export function jobPrice(input: PriceInput) {
  const floors = pos(input.extraFloors) * pos(input.perFloor);
  const travel = round(pos(input.miles) * pos(input.perMile), 2);
  const beforeSurcharge = pos(input.base) + floors + pos(input.addons) + travel;
  const surcharge = round(beforeSurcharge * (pos(input.afterHoursPct) / 100), 2);
  const raw = beforeSurcharge + surcharge;
  const price = round(Math.max(raw, pos(input.minimum)), 2);
  const tax = round(price * (pos(input.taxPct) / 100), 2);
  const costs = pos(input.partsCost) + pos(input.miles) * pos(input.costPerMile);
  const profit = round(price - costs, 2);
  return {
    floors,
    travel,
    surcharge,
    minimumApplied: raw < pos(input.minimum),
    price,
    tax,
    total: round(price + tax, 2),
    costs: round(costs, 2),
    profit,
    marginPct: price > 0 ? Math.round((profit / price) * 100) : 0,
  };
}

/* ------------------------------------------------------------------ */
/* Tip / split / change                                                */
/* ------------------------------------------------------------------ */

export function tipSplit(amount: number, taxPct: number, tipPct: number, ways: number, cashGiven: number) {
  const base = pos(amount);
  const tax = round(base * (pos(taxPct) / 100), 2);
  const tip = round(base * (pos(tipPct) / 100), 2);
  const total = round(base + tax + tip, 2);
  const n = Math.max(1, Math.round(pos(ways)) || 1);
  const each = Math.ceil((total / n) * 100) / 100;
  const cash = pos(cashGiven);
  return { tax, tip, total, ways: n, each, change: cash > 0 ? round(cash - total, 2) : null };
}

/* ------------------------------------------------------------------ */
/* Day planner                                                         */
/* ------------------------------------------------------------------ */

export function parseHm(hm: string) {
  const [h, m] = hm.split(":").map(Number);
  return (Number.isFinite(h) ? h : 8) * 60 + (Number.isFinite(m) ? m : 0);
}

export function formatHm(minutes: number) {
  const total = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export function dayPlan(start: string, jobs: number, avgMinutes: number, driveMinutes: number, breakMinutes: number) {
  const n = Math.max(0, Math.round(pos(jobs)));
  const work = n * pos(avgMinutes);
  // Driving to the first stop counts; there is no drive after the last one.
  const drive = n * pos(driveMinutes);
  const total = work + drive + (n > 0 ? pos(breakMinutes) : 0);
  const startMin = parseHm(start);
  const stops: { arrive: string; leave: string }[] = [];
  let clock = startMin;
  for (let i = 0; i < n; i++) {
    clock += pos(driveMinutes);
    const arrive = clock;
    clock += pos(avgMinutes);
    stops.push({ arrive: formatHm(arrive), leave: formatHm(clock) });
    if (i === Math.floor((n - 1) / 2) && n > 1) clock += pos(breakMinutes);
  }
  return {
    workMin: work,
    driveMin: drive,
    totalMin: total,
    finish: formatHm(startMin + total),
    pastMidnight: startMin + total >= 1440,
    stops,
  };
}

/* ------------------------------------------------------------------ */
/* General units                                                       */
/* ------------------------------------------------------------------ */

export type UnitPair = "ft-m" | "in-cm" | "f-c" | "gal-l" | "psi-kpa" | "inwc-pa";

export const UNIT_PAIRS: { id: UnitPair; a: string; b: string }[] = [
  { id: "ft-m", a: "ft", b: "m" },
  { id: "in-cm", a: "in", b: "cm" },
  { id: "f-c", a: "°F", b: "°C" },
  { id: "gal-l", a: "gal", b: "L" },
  { id: "psi-kpa", a: "psi", b: "kPa" },
  { id: "inwc-pa", a: "in. w.c.", b: "Pa" },
];

/** Convert from side A to B (forward) or B to A. US gallons. */
export function convertUnit(pair: UnitPair, value: number, forward: boolean) {
  const v = Number.isFinite(value) ? value : 0;
  switch (pair) {
    case "ft-m":
      return round(forward ? v * 0.3048 : v / 0.3048, 3);
    case "in-cm":
      return round(forward ? v * 2.54 : v / 2.54, 2);
    case "f-c":
      return round(forward ? ((v - 32) * 5) / 9 : (v * 9) / 5 + 32, 1);
    case "gal-l":
      return round(forward ? v * 3.785411784 : v / 3.785411784, 2);
    case "psi-kpa":
      return round(forward ? v * 6.894757 : v / 6.894757, 2);
    case "inwc-pa":
      return round(forward ? v * 249.089 : v / 249.089, 3);
  }
}

/* ------------------------------------------------------------------ */
/* Ladder (4:1 rule)                                                   */
/* ------------------------------------------------------------------ */

const LADDER_SIZES = [16, 20, 24, 28, 32, 36, 40];

/**
 * Base goes out one foot for every four feet of height to the support point
 * (about 75.5°). Stepping onto a roof or landing needs 3 ft of rail above it.
 * Extension sections overlap, so a ladder's working length is shorter than
 * its label: 3 ft up to 32 ft, 4 ft for 36–40 ft.
 */
export function ladder(heightFt: number, toRoof: boolean) {
  const h = pos(heightFt);
  const base = h / 4;
  const rail = Math.sqrt(h * h + base * base);
  const needed = rail + (toRoof ? 3 : 0);
  const size = LADDER_SIZES.find((n) => n - (n > 32 ? 4 : 3) >= needed) ?? null;
  return {
    baseFt: round(base, 1),
    railFt: round(rail, 1),
    neededFt: round(needed, 1),
    angleDeg: 75.5,
    suggestedSize: size,
  };
}
