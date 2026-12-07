export type Unit = "CFM" | "MPH" | "km/h" | "FPM";
export type PayStatus = "paid" | "due" | "estimate";
export type PayMethod = "cash" | "zelle" | "card" | "check" | "venmo" | "cashapp" | "paypal" | "invoice" | "other";
export type DocKind = "certificate" | "estimate";
export type UiLang = "en" | "he";
export type Theme = "light" | "dark";
export type ReportLang = "en" | "es" | "he";
/** The five steps of a visit, in field order. */
export type JobStep = "intake" | "air" | "work" | "quote" | "send";
/** Every top-level screen of the app. */
export type Screen = JobStep | "home" | "schedule" | "clients" | "money" | "tools" | "stock" | "insights" | "leads" | "plans" | "proposals" | "marketing";
export type FlowBand = "critical" | "poor" | "marginal" | "good" | "excellent";

export type Localized = { en: string; es: string; he: string };

/** Max vent photos kept per side (before / after) on one job. */
export const MAX_PHOTOS_PER_SIDE = 8;

export type Job = {
  id: string;
  createdAt: string;
  serviceDate: string;
  clientName: string;
  clientPhone: string;
  clientAddress: string;
  termination: string;
  dryer: string;
  unit: Unit;
  airBefore: number;
  airAfter: number;
  coPpm: number;
  readingsAreSample: boolean;
  ductFeet: number;
  elbows90: number;
  elbows45: number;
  hazards: string[];
  actions: string[];
  catalogOn: string[];
  priceOverrides: Record<string, number>;
  customItems: { id: string; name: string; price: number }[];
  discount: number;
  discountMode: "usd" | "pct";
  deposit: number;
  limitFt: number;
  taxRate: number;
  payStatus: PayStatus;
  payMethod: PayMethod;
  showPricing: boolean;
  docKind: DocKind;
  notes: string;
  photoBefore: string[];
  photoAfter: string[];
  meterBefore: string | null;
  meterAfter: string | null;
  signature: string | null;
  autoPrice: boolean;
  /* v4 */
  stage: JobStage;
  clock: ClockSpan[];
  tags: string[];
  /** Extra after-cleaning readings (same unit) for a multi-point average. */
  traverse: number[];
  gps: { lat: number; lng: number } | null;
  paidAt: string | null;
  reviewAskedAt: string | null;
  apptId: string | null;
  tip: number;
  /* v5 */
  /** Ids of the pre-job safety items the tech ticked on this visit. */
  checklist: string[];
  /** Short timestamped history of what happened on the job. */
  log: { at: string; text: string }[];
  leadId: string | null;
  /* v6 */
  /** Code and safety inspection of the vent run, if one was done on this visit. */
  inspection: Inspection | null;
  /* v7 */
  /** Hand-drawn sketch of the vent run (owned by src/lib/dvs/diagram.ts). */
  diagram: VentDiagram | null;
};

/** Owned by src/lib/dvs/diagram.ts. A run from the dryer to the outside, piece by piece. */
export type VentPieceKind =
  | "dryer"
  | "transition"
  | "straight"
  | "elbow90"
  | "elbow45"
  | "wall"
  | "rise"
  | "booster"
  | "lintbox"
  | "cap";

export type VentPiece = {
  id: string;
  kind: VentPieceKind;
  /** Feet of duct (transition, straight, wall, rise); 0 for fittings. */
  lengthFt: number;
  /** Elbows only: signed turn in degrees, + turns counterclockwise on the sketch. */
  angle: number;
  note: string;
  /** Transition: "foil" | "semi" | "slinky". Cap: "wall" | "roof" | "soffit". Else "". */
  variant: string;
};

export type VentDiagram = {
  v: 1;
  /** Ordered pieces from the dryer outward; the first is always the dryer. */
  pieces: VentPiece[];
  /** Mirrors the cap piece: "wall" | "roof" | "soffit", "" while the run is open. */
  termination: string;
  updatedAt: string;
};

export type InspectionAnswer = "pass" | "fail" | "na";

/** Owned by src/lib/dvs/inspection.ts: extend there-adjacent fields here only. */
export type Inspection = {
  at: string;
  /** Checklist item id → answer. */
  answers: Record<string, InspectionAnswer>;
  /** Checklist item id → short note (what failed, where). */
  notes: Record<string, string>;
  /** The run as measured for the length check. */
  run: {
    straightFt: number;
    elbows90: number;
    elbows45: number;
    diameterIn: number;
    material: "rigid" | "semi-rigid" | "foil" | "vinyl" | "unknown";
    /** Dryer manufacturer's own limit from the install manual, when known. */
    manufacturerMaxFt: number | null;
  };
};

export type SavedJob = {
  savedAt: string;
  job: Job;
};

export type Settings = {
  businessName: string;
  techName: string;
  phone: string;
  email: string;
  site: string;
  reviewLink: string;
  defaultTax: number;
  uiLang: UiLang;
  theme: Theme;
  /* v4 */
  accent: Accent;
  /** Custom logo as a data URL; null means the built-in Dryer Vent Services logo. */
  logo: string | null;
  /* v6: how clients can pay (all optional; empty means not offered) */
  payZelle: string;
  payVenmo: string;
  payCashApp: string;
  payPaypal: string;
  /** Any hosted payment link (Stripe, Square, Housecall-style pay page). */
  payLink: string;
  payCheckTo: string;
  /** Card surcharge %, shown when a card link is offered. */
  cardFeePct: number;
  fontScale: "sm" | "md" | "lg";
  haptics: boolean;
  monthlyGoal: number;
  mileageRate: number;
  reminderMonths: number;
  licenseNo: string;
  autoStock: boolean;
  priceBook: Record<string, number>;
  hiddenCatalog: string[];
  customCatalog: CustomCatalogItem[];
  dayStart: string;
  slotMinutes: number;
  /* v5 */
  lastBackupAt: string | null;
  backupEveryDays: number;
  onboarded: boolean;
  notifyAppts: boolean;
  /** Pre-job safety checklist, editable in Setup. */
  safetyItems: { id: string; text: string }[];
};

/* ------------------------------------------------------------------ */
/* Business layer (v4): everything around the visit itself.            */
/* ------------------------------------------------------------------ */

/** Where a job sits in the pipeline, independent of how it was paid. */
export type JobStage = "lead" | "scheduled" | "onsite" | "done" | "closed";

/** One clock-in / clock-out pair on a job. `end` is null while running. */
export type ClockSpan = { start: string; end: string | null };

export type ApptStatus = "booked" | "confirmed" | "enroute" | "done" | "cancelled" | "noshow";

export type Appointment = {
  id: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM (24h)
  durationMin: number;
  clientName: string;
  clientPhone: string;
  clientAddress: string;
  termination: string;
  note: string;
  status: ApptStatus;
  jobId: string | null;
  createdAt: string;
};

export type ExpenseCategory =
  | "fuel"
  | "parts"
  | "tools"
  | "vehicle"
  | "marketing"
  | "insurance"
  | "phone"
  | "meals"
  | "tolls"
  | "other";

export type Expense = {
  id: string;
  date: string;
  category: ExpenseCategory;
  amount: number;
  vendor: string;
  note: string;
  receipt: string | null;
};

export type StockItem = {
  id: string;
  name: string;
  sku: string;
  qty: number;
  min: number;
  unitCost: number;
  /** Catalog line that consumes one of these each time a job using it is saved. */
  catalogId: string | null;
};

export type MessageTemplate = {
  id: string;
  name: string;
  body: string;
};

/** A user-defined price-book line, on top of the built-in catalog. */
export type CustomCatalogItem = {
  id: string;
  price: number;
  group: "clean" | "addon";
  name: Localized;
};

/** Per-client memory that is not derived from jobs: notes, tags, opt-outs. */
export type ClientNote = {
  key: string; // normalized phone digits, or lowercased address
  note: string;
  tags: string[];
  doNotContact: boolean;
  updatedAt: string;
};

export type Accent = "brand" | "orange" | "blue" | "green" | "violet" | "red" | "teal";

/* ------------------------------------------------------------------ */
/* v5: plans, leads                                                    */
/* ------------------------------------------------------------------ */

export type PlanTier = "basic" | "plus" | "landlord";
export type PlanStatus = "active" | "paused" | "cancelled";

/** A maintenance plan: the client pays per year, visits are scheduled ahead. */
export type ServicePlan = {
  id: string;
  clientName: string;
  clientPhone: string;
  clientAddress: string;
  tier: PlanTier;
  /** Price per year for the whole plan. */
  price: number;
  visitsPerYear: number;
  /** Dryers / units covered (landlord plans cover a building). */
  units: number;
  startDate: string;
  renewDate: string;
  status: PlanStatus;
  autoRenew: boolean;
  note: string;
  createdAt: string;
};

export type LeadSource = "call" | "google" | "referral" | "yelp" | "thumbtack" | "facebook" | "repeat" | "other";
export type LeadStatus = "new" | "contacted" | "quoted" | "won" | "lost";

export type Lead = {
  id: string;
  createdAt: string;
  name: string;
  phone: string;
  address: string;
  source: LeadSource;
  need: string;
  status: LeadStatus;
  followUpOn: string | null;
  value: number;
  note: string;
  jobId: string | null;
};

/* ------------------------------------------------------------------ */
/* v6: proposals for bigger work (re-routes, booster fans, installs)   */
/* ------------------------------------------------------------------ */

export type ProposalStatus = "draft" | "sent" | "accepted" | "declined";

export type ProposalLine = {
  id: string;
  /** "part" lines can draw down van stock when the job is done. */
  kind: "part" | "labor" | "other";
  text: string;
  qty: number;
  unitPrice: number;
  /** Optional stock item this part comes from. */
  stockId: string | null;
};

export type ProposalOption = {
  id: string;
  /** e.g. "Good / Better / Best" or "Re-route through the side wall". */
  name: string;
  summary: string;
  lines: ProposalLine[];
};

export type Proposal = {
  id: string;
  createdAt: string;
  number: string;
  clientName: string;
  clientPhone: string;
  clientAddress: string;
  title: string;
  /** Template the proposal started from (reroute, booster, install, custom). */
  kind: string;
  options: ProposalOption[];
  /** Option the client picked, once accepted. */
  chosenOptionId: string | null;
  taxPct: number;
  validDays: number;
  depositPct: number;
  status: ProposalStatus;
  note: string;
  sentAt: string | null;
  decidedAt: string | null;
  jobId: string | null;
  leadId: string | null;
};

/* ------------------------------------------------------------------ */
/* v6: marketing campaigns (owned by src/lib/dvs/campaigns.ts)          */
/* ------------------------------------------------------------------ */

export type CampaignChannel = "whatsapp" | "sms" | "email";

export type CampaignRecipient = {
  key: string;
  name: string;
  phone: string;
  email: string;
  /** null until the tech sends it from the queue. */
  sentAt: string | null;
  skipped: boolean;
  /** clientKey-style key ("p:digits", "a:address") used for attribution and opt-outs. */
  clientKey?: string;
  /** Per-recipient template values captured at creation ({firstName}, {lastVisit}...). */
  vars?: Record<string, string>;
};

export type Campaign = {
  id: string;
  createdAt: string;
  name: string;
  /** Segment id the audience was built from (due, lapsed, plan members, all...). */
  segment: string;
  channel: CampaignChannel;
  message: string;
  recipients: CampaignRecipient[];
  /** Jobs booked from this campaign's recipients after it started (filled by attribution). */
  bookedJobIds: string[];
  status: "draft" | "sending" | "done";
  /** Language the message is written in (drives date formatting in variables). */
  lang?: ReportLang;
  /** Message preset the campaign started from (fall, spring, winback...). */
  presetId?: string;
  /** When the first message went out; attribution counts jobs from here on. */
  startedAt?: string | null;
  /** Email subject line, for email campaigns. */
  subject?: string;
};
