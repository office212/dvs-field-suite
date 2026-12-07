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
  /** Money (ledger.ts): dated part-payments. Their sum is already inside `deposit`. */
  payments?: JobPayment[];
  /* visit upgrades (all optional so older saves load as-is) */
  /** Gate / door / lockbox code for the property. Internal only, never on the customer report. */
  gateCode?: string;
  /** How to get in: parking, which door, who lets you in. Internal only. */
  accessNotes?: string;
  /** Pets on site ("dog in yard"). Internal only. */
  pets?: string;
  /** Dryer make and model, for the manufacturer's max vent length. */
  dryerBrand?: string;
  dryerModel?: string;
  /** Static pressure at the dryer outlet, inches of water column. */
  staticPressure?: number;
  /** Exhaust air temperature at the termination, °F. */
  exhaustTempF?: number;
  /** Room (intake) air temperature, °F, for the temperature rise. */
  roomTempF?: number;
  /** Condition of the lint trap / screen. */
  lintTrap?: "" | "clean" | "linty" | "clogged" | "torn";
  /** Van-stock parts put into this job (stock already adjusted when added). */
  partsUsed?: { stockId: string; name: string; qty: number; unitCost: number }[];
  /** Minutes spent per work action id. */
  taskMinutes?: Record<string, number>;
  /** Photo captions keyed by photoKey(dataUrl), so reordering keeps them attached. */
  photoNotes?: Record<string, string>;
  /** When the tech wants to be reminded to send the review ask. */
  reviewRemindAt?: string | null;
  /** Language this customer reads reports in. */
  customerLang?: ReportLang;
  /** First time the visit reached 100% ready and was saved (for the celebration). */
  completedAt?: string | null;
};

/** One part-payment taken after the visit (owned by src/lib/dvs/ledger.ts). */
export type JobPayment = { at: string; amount: number; method: PayMethod };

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
  /** Documents: numbering, terms and footer text for printed paperwork (docs area). */
  docPrefs?: DocPrefs;
  /** Money: share of profit set aside for income tax in the quarterly estimate (%, besides self-employment tax). */
  estTaxPct?: number;
  /** Money: cash kept in the drawer as change, left out of the over/short math. */
  cashFloat?: number;
  /* crm round (optional) */
  /** Minutes kept free between visits for driving. */
  travelBufferMin?: number;
  /** Last bookable minute of the day (HH:MM). */
  dayEnd?: string;
  timeOff?: TimeOff[];
  waitlist?: WaitItem[];
  /* growth (all optional so older saves load untouched) */
  /** Home card ids in the order the owner arranged them. */
  homeOrder?: string[];
  /** Home card ids the owner hid. */
  homeHidden?: string[];
  /** Revenue goal for a single day; 0 or missing = no daily goal. */
  dailyGoal?: number;
  /** Short note pinned to the top of Home (gate codes, "order hoods"...). */
  pinnedNote?: string;
  /** Show the weather chip on Home (free Open-Meteo, no key). Default on. */
  weatherOn?: boolean;
  /** Referral program: codes handed to happy clients. */
  referrals?: ReferralCode[];
  /** Where flyer and door-hanger QR codes point (booking page or site). */
  bookingUrl?: string;
  /** Owner's loaded labor cost per hour, for the margin view on the price step. */
  laborCostHr?: number;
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
  /* crm round (all optional so older saves load) */
  /** Why it was cancelled or missed ("Client rescheduled", "No answer at door"...). */
  cancelReason?: string;
  /** Shared by every visit in a repeating series. */
  seriesId?: string | null;
  /** Lead this booking came from; saving it marks the lead won. */
  leadId?: string | null;
  /** When the day-before reminder went out. */
  remindedAt?: string | null;
};

/** Time the tech is not bookable: lunch, a day off, vacation. Stored in settings.timeOff. */
export type TimeOff = {
  id: string;
  /** First and last day, inclusive (YYYY-MM-DD). */
  from: string;
  to: string;
  /** HH:MM window each day; both empty means the whole day. */
  start: string;
  end: string;
  label: string;
};

/** A client who wants an earlier slot if one opens up. Stored in settings.waitlist. */
export type WaitItem = {
  id: string;
  createdAt: string;
  name: string;
  phone: string;
  address: string;
  /** "any" | "morning" | "afternoon" */
  when: "any" | "morning" | "afternoon";
  /** Earliest day they can do (YYYY-MM-DD), or "". */
  after: string;
  note: string;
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
  /** Money: repeat cadence. Only the latest expense of a series carries it. */
  recurring?: "weekly" | "monthly" | "quarterly" | "yearly";
  /** Money: miles driven, for mileage entries. */
  miles?: number;
  /** Money: job id this money was refunded on. Shown as a refund, not an expense. */
  refundOf?: string;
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
  /** Stock: restock up to this many (defaults to twice the minimum). */
  par?: number;
  /** Stock: where to buy it. */
  supplier?: string;
  /** Stock: product page or reorder link. */
  url?: string;
  /** Stock: bin or shelf in the van. */
  location?: string;
  /** Stock: last full count (ISO). */
  countedAt?: string;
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

/** A referral code given to one client; redemptions are found in job / lead notes. */
export type ReferralCode = {
  id: string;
  code: string;
  name: string;
  phone: string;
  createdAt: string;
  /** Reward the referrer gets per new client ("$20 off next cleaning"). */
  reward: string;
  /** Job ids whose referrer reward was already given. */
  rewarded: string[];
};

/** Per-client memory that is not derived from jobs: notes, tags, opt-outs. */
export type ClientNote = {
  key: string; // normalized phone digits, or lowercased address
  note: string;
  tags: string[];
  doNotContact: boolean;
  updatedAt: string;
  /* crm round (optional) */
  /** This client's history is shown under another client key (merged duplicate). */
  mergedInto?: string;
  /** Birthday as MM-DD, for a friendly note. */
  birthday?: string;
  email?: string;
  /** Contact details for a client imported from a vCard / CSV, before any visit. */
  contact?: { name: string; phone: string; address: string };
  /** Display name the tech prefers over the one on the jobs. */
  nameOverride?: string;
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
  /** Plans: when it was cancelled (for churn). */
  cancelledAt?: string;
  /** Plans: when the last renewal reminder was sent. */
  remindedAt?: string;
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
  /* crm round (optional) */
  /** Who referred them, which ad, which neighbour. */
  sourceDetail?: string;
  lostReason?: string;
  /** First time the lead left "new", for speed-to-lead. */
  contactedAt?: string | null;
  /** How many times the follow-up was pushed back. */
  snoozes?: number;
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
  /** Client signature (PNG data URL) captured when accepting on the tech's phone. */
  signature?: string | null;
  /** Name the client typed when signing. */
  signedName?: string;
  /** Show a "pay over time" financing note on the printed proposal. */
  financing?: boolean;
  /** Last time the owner nudged the client about this proposal. */
  nudgedAt?: string | null;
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
  /** A/B test: which message this person got ("a" when missing). */
  variant?: "a" | "b";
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
  /** A/B test: second message, sent to every other recipient. */
  messageB?: string;
};

/* ------------------------------------------------------------------ */
/* Document preferences (docs area)                                    */
/* ------------------------------------------------------------------ */

export type DocPrefs = {
  /** Put in front of the job number on invoices, e.g. "INV-". */
  invoicePrefix?: string;
  /** Default payment terms in days (0 = due on receipt). */
  netDays?: number;
  /** Days an estimate stays valid. */
  estimateDays?: number;
  /** EIN or other tax ID printed under the letterhead. */
  taxId?: string;
  /** Note printed on every invoice ("Thank you for keeping your home safe"). */
  invoiceNote?: string;
  /** Extra terms printed on invoices (late fees, returned checks). */
  invoiceTerms?: string;
  /** Workmanship warranty length in months for the warranty card. */
  warrantyMonths?: number;
};
