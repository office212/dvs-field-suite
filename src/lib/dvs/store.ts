import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { isCleanId, SUGGEST_FOR_HAZARD, syncCatalog, TIER_FOR_TERMINATION } from "./content";
import { clampReading, fromCfm, sequentialJobId, todayISO, toCfm, uid, unitStep } from "./calc";
import { idbStorage } from "./idb";
import type {
  Lead,
  Proposal,
  Campaign,
  ServicePlan,
  Appointment,
  ClientNote,
  DocKind,
  Expense,
  Job,
  JobStage,
  MessageTemplate,
  PayMethod,
  PayStatus,
  ReportLang,
  SavedJob,
  Screen,
  Settings,
  StockItem,
  Unit,
} from "./types";
import { MAX_PHOTOS_PER_SIDE } from "./types";

export const REVIEW_LINK_DEFAULT = "https://g.page/r/CSb74Pe3W9RVEBE/review";

export const DEFAULT_SETTINGS: Settings = {
  businessName: "Dryer Vent Services",
  techName: "Chanoch",
  phone: "347-244-9382",
  email: "office@dryer-ventservices.com",
  site: "dryer-ventservices.com",
  reviewLink: REVIEW_LINK_DEFAULT,
  defaultTax: 0,
  uiLang: "en",
  theme: "light",
  accent: "brand",
  logo: null,
  payZelle: "",
  payVenmo: "",
  payCashApp: "",
  payPaypal: "",
  payLink: "",
  payCheckTo: "",
  cardFeePct: 0,
  fontScale: "md",
  haptics: true,
  monthlyGoal: 8000,
  mileageRate: 0.7,
  reminderMonths: 12,
  licenseNo: "",
  autoStock: true,
  priceBook: {},
  hiddenCatalog: [],
  customCatalog: [],
  dayStart: "08:00",
  slotMinutes: 60,
  lastBackupAt: null,
  backupEveryDays: 7,
  onboarded: false,
  notifyAppts: false,
  safetyItems: [
    { id: "sf-gas", text: "Gas valve located and dryer gas shut off before moving it" },
    { id: "sf-power", text: "Dryer unplugged / breaker off" },
    { id: "sf-drop", text: "Drop cloth down, floor and walls protected" },
    { id: "sf-ladder", text: "Ladder footed at 4:1, extends 3 ft past the roof edge" },
    { id: "sf-hood", text: "Exterior hood checked for nests before brushing" },
    { id: "sf-co", text: "CO meter on for gas appliances" },
    { id: "sf-test", text: "Dryer reconnected, gas leak-tested, test cycle run" },
  ],
};

export const DEFAULT_TEMPLATES: MessageTemplate[] = [
  {
    id: "tpl-onway",
    name: "On my way",
    body: "Hi {name}, this is {tech} from {biz}. I'm on my way and should be there in about {eta} minutes.",
  },
  {
    id: "tpl-confirm",
    name: "Booking confirmation",
    body: "Hi {name}, you're booked with {biz} on {date} at {time} for a dryer vent service at {address}. Reply here if anything changes. — {tech}",
  },
  {
    id: "tpl-remind",
    name: "Day-before reminder",
    body: "Hi {name}, friendly reminder: {biz} is scheduled for tomorrow ({date}) at {time}. Please keep the dryer area clear. Thanks!",
  },
  {
    id: "tpl-pay",
    name: "Payment reminder",
    body: "Hi {name}, thanks again for choosing {biz}. A balance of {balance} is still open for job {job}. Zelle: {phone}. Thank you!",
  },
  {
    id: "tpl-annual",
    name: "Annual cleaning due",
    body: "Hi {name}, it's {tech} from {biz}. It's been about a year since we cleaned your dryer vent. Want me to pencil you in this month?",
  },
  {
    id: "tpl-estimate",
    name: "Estimate follow-up",
    body: "Hi {name}, just following up on the estimate for {address} ({total}). Happy to answer any questions or get you on the schedule.",
  },
];

/** Field defaults used to normalize jobs saved by older builds. */
const JOB_DEFAULTS: Omit<Job, "id" | "createdAt"> = {
  serviceDate: todayISO(),
  clientName: "",
  clientPhone: "",
  clientAddress: "",
  termination: "side1",
  dryer: "gas",
  unit: "CFM",
  airBefore: 0,
  airAfter: 0,
  coPpm: 0,
  readingsAreSample: false,
  ductFeet: 0,
  elbows90: 0,
  elbows45: 0,
  hazards: [],
  actions: [],
  catalogOn: [],
  priceOverrides: {},
  customItems: [],
  discount: 0,
  discountMode: "usd",
  deposit: 0,
  limitFt: 35,
  taxRate: 0,
  payStatus: "due",
  payMethod: "zelle",
  showPricing: true,
  docKind: "certificate",
  notes: "",
  photoBefore: [],
  photoAfter: [],
  meterBefore: null,
  meterAfter: null,
  signature: null,
  autoPrice: true,
  stage: "onsite",
  clock: [],
  tags: [],
  traverse: [],
  gps: null,
  paidAt: null,
  reviewAskedAt: null,
  apptId: null,
  tip: 0,
  checklist: [],
  log: [],
  leadId: null,
  inspection: null,
  diagram: null,
};

/**
 * Normalize a vent-photo field from any saved build: older jobs stored a
 * single data URL (or null); current jobs store an array. Anything unusable
 * is dropped and the result is capped, so no saved photo is ever lost in the
 * upgrade and nothing downstream has to care which shape was on disk.
 */
function toPhotoList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .filter((item): item is string => typeof item === "string" && item.length > 0)
      .slice(0, MAX_PHOTOS_PER_SIDE);
  }
  if (typeof value === "string" && value.length > 0) return [value];
  return [];
}

export function withDefaults(job: Job): Job {
  const merged = { ...JOB_DEFAULTS, ...job };
  return {
    ...merged,
    photoBefore: toPhotoList(merged.photoBefore),
    photoAfter: toPhotoList(merged.photoAfter),
    clock: Array.isArray(merged.clock) ? merged.clock : [],
    tags: Array.isArray(merged.tags) ? merged.tags : [],
    traverse: Array.isArray(merged.traverse) ? merged.traverse : [],
    checklist: Array.isArray(merged.checklist) ? merged.checklist : [],
    log: Array.isArray(merged.log) ? merged.log : [],
    // Jobs from v3 and earlier never had a stage: a saved, paid one is closed.
    stage: job.stage ?? (job.payStatus === "paid" ? "closed" : job.payStatus === "estimate" ? "lead" : "done"),
  };
}

export function freshJob(id: string): Job {
  return {
    ...JOB_DEFAULTS,
    id,
    createdAt: new Date().toISOString(),
    serviceDate: todayISO(),
    catalogOn: ["c1"],
  };
}

type Confirm =
  | null
  | { kind: "new" }
  | { kind: "clear" }
  | { kind: "delete"; id: string }
  | { kind: "load"; id: string }
  | { kind: "fromAppt"; id: string };

type VentPhotoKey = "photoBefore" | "photoAfter";
type MeterPhotoKey = "meterBefore" | "meterAfter";

/** Collections that share the generic upsert/remove helpers. */
export type CollectionKey = "appointments" | "expenses" | "stock" | "templates" | "plans" | "leads" | "proposals" | "campaigns";
type CollectionItem = {
  plans: ServicePlan;
  leads: Lead;
  proposals: Proposal;
  campaigns: Campaign;
  appointments: Appointment;
  expenses: Expense;
  stock: StockItem;
  templates: MessageTemplate;
};

export type Overlay = null | "jobs" | "settings" | "palette" | "shortcuts" | "more";

type DvsState = {
  hydrated: boolean;
  counter: number;
  job: Job;
  archive: SavedJob[];
  settings: Settings;
  reportLang: ReportLang;
  screen: Screen;
  overlay: Overlay;
  confirm: Confirm;
  appointments: Appointment[];
  expenses: Expense[];
  stock: StockItem[];
  templates: MessageTemplate[];
  clientNotes: ClientNote[];
  pinnedTools: string[];
  plans: ServicePlan[];
  leads: Lead[];
  proposals: Proposal[];
  campaigns: Campaign[];
  /** Undo history for the job on screen. Not persisted. */
  past: Job[];
  future: Job[];
  setHydrated: (v: boolean) => void;
  patch: (partial: Partial<Job>) => void;
  setScreen: (screen: Screen) => void;
  setOverlay: (overlay: Overlay) => void;
  setConfirm: (confirm: Confirm) => void;
  setReportLang: (reportLang: ReportLang) => void;
  patchSettings: (partial: Partial<Settings>) => void;
  setUnit: (unit: Unit) => void;
  setReading: (which: "airBefore" | "airAfter", value: number) => void;
  bumpReading: (which: "airBefore" | "airAfter", dir: -1 | 1) => void;
  setCount: (key: "ductFeet" | "elbows90" | "elbows45", value: number) => void;
  setTermination: (termination: string) => void;
  toggleHazard: (id: string) => void;
  toggleAction: (id: string) => void;
  toggleCatalog: (id: string) => void;
  addSuggestion: (id: string) => void;
  setPrice: (id: string, price: number) => void;
  addCustom: (name: string, price: number) => void;
  removeLine: (id: string) => void;
  setDiscount: (discount: number) => void;
  setPayStatus: (payStatus: PayStatus) => void;
  setPayMethod: (payMethod: PayMethod) => void;
  setDocKind: (docKind: DocKind) => void;
  setPhoto: (which: MeterPhotoKey, data: string | null) => void;
  addPhotos: (which: VentPhotoKey, dataUrls: string[]) => number;
  removePhoto: (which: VentPhotoKey, index: number) => void;
  movePhoto: (which: VentPhotoKey, index: number, dir: -1 | 1) => void;
  setSignature: (signature: string | null) => void;
  loadSample: (notes: string) => void;
  newJob: () => void;
  saveJob: () => void;
  loadJob: (id: string) => void;
  deleteJob: (id: string) => void;
  clearArchive: () => void;
  /* v4 */
  setStage: (stage: JobStage) => void;
  toggleClock: () => void;
  resetClock: () => void;
  toggleTag: (tag: string) => void;
  addTraverse: (value: number) => void;
  removeTraverse: (index: number) => void;
  duplicateJob: (id?: string) => void;
  patchArchived: (id: string, partial: Partial<Job>) => void;
  markArchivedPaid: (id: string, method?: PayMethod) => void;
  jobFromAppointment: (apptId: string) => void;
  upsert: <K extends CollectionKey>(key: K, item: CollectionItem[K]) => void;
  removeFrom: (key: CollectionKey, id: string) => void;
  adjustStock: (id: string, delta: number) => void;
  setClientNote: (key: string, partial: Partial<Omit<ClientNote, "key">>) => void;
  togglePinnedTool: (id: string) => void;
  toggleChecklist: (id: string) => void;
  logEvent: (text: string) => void;
  jobFromLead: (leadId: string) => void;
  /** Open a new visit from an accepted proposal: client, priced lines, tax and deposit. */
  jobFromProposal: (proposalId: string) => void;
  undo: () => void;
  redo: () => void;
};

function withTier(job: Job, termination: string): Job {
  const tier = TIER_FOR_TERMINATION[termination];
  if (!job.autoPrice || !tier) return { ...job, termination };
  const catalogOn = [...job.catalogOn.filter((id) => !isCleanId(id)), tier];
  return { ...job, termination, catalogOn };
}

type PersistedState = {
  job: Job;
  archive: SavedJob[];
  settings: Settings;
  reportLang: ReportLang;
  counter: number;
  appointments: Appointment[];
  expenses: Expense[];
  stock: StockItem[];
  templates: MessageTemplate[];
  clientNotes: ClientNote[];
  pinnedTools: string[];
  plans: ServicePlan[];
  leads: Lead[];
  proposals: Proposal[];
  campaigns: Campaign[];
  screen: Screen;
};

const DEFAULT_STOCK: StockItem[] = [
  { id: "st-transition", name: "4 in semi-rigid transition (8 ft)", sku: "SR-408", qty: 6, min: 3, unitCost: 18, catalogId: "c4" },
  { id: "st-hood", name: "Louvered vent hood w/ pest guard", sku: "HD-4LV", qty: 4, min: 2, unitCost: 22, catalogId: "c6" },
  { id: "st-foam", name: "Fireblock foam can", sku: "FB-12", qty: 5, min: 2, unitCost: 9, catalogId: "c5" },
  { id: "st-mesh", name: "Copper mesh roll", sku: "CM-20", qty: 3, min: 1, unitCost: 14, catalogId: null },
  { id: "st-clamps", name: "4 in worm clamps (pair)", sku: "WC-4", qty: 20, min: 8, unitCost: 2.5, catalogId: null },
  { id: "st-tape", name: "UL-181 foil tape roll", sku: "FT-181", qty: 4, min: 2, unitCost: 11, catalogId: null },
];

/** Move a ready visit forward so a saved, paid job doesn't sit as "on site". */
function settleStage(job: Job): JobStage {
  if (job.payStatus === "estimate") return job.stage === "onsite" ? "lead" : job.stage;
  if (job.payStatus === "paid" && job.signature) return "closed";
  if (job.stage === "onsite" && job.airAfter > 0 && job.actions.length > 0) return "done";
  return job.stage;
}

let applyingHistory = false;

export const useDvs = create<DvsState>()(
  persist(
    (set, get) => ({
      hydrated: false,
      counter: 1,
      job: freshJob(sequentialJobId(1)),
      archive: [],
      settings: DEFAULT_SETTINGS,
      reportLang: "en",
      screen: "home",
      overlay: null,
      confirm: null,
      appointments: [],
      expenses: [],
      stock: DEFAULT_STOCK,
      templates: DEFAULT_TEMPLATES,
      clientNotes: [],
      pinnedTools: ["ded", "convert", "energy"],
      plans: [],
      leads: [],
      proposals: [],
      campaigns: [],
      past: [],
      future: [],
      setHydrated: (hydrated) => set({ hydrated }),
      patch: (partial) => set({ job: { ...get().job, ...partial } }),
      setScreen: (screen) => set({ screen, overlay: null }),
      setOverlay: (overlay) => set({ overlay }),
      setConfirm: (confirm) => set({ confirm }),
      setReportLang: (reportLang) => set({ reportLang }),
      patchSettings: (partial) => {
        const settings = { ...get().settings, ...partial };
        syncCatalog(settings);
        set({ settings });
      },
      setUnit: (unit) => {
        const job = get().job;
        if (unit === job.unit) return;
        set({
          job: {
            ...job,
            unit,
            airBefore: fromCfm(toCfm(job.airBefore, job.unit), unit),
            airAfter: fromCfm(toCfm(job.airAfter, job.unit), unit),
            traverse: job.traverse.map((value) => fromCfm(toCfm(value, job.unit), unit)),
            readingsAreSample: false,
          },
        });
      },
      setReading: (which, value) =>
        set({
          job: {
            ...get().job,
            [which]: clampReading(value, unitStep(get().job.unit)),
            readingsAreSample: false,
          },
        }),
      bumpReading: (which, dir) => {
        const job = get().job;
        const step = unitStep(job.unit);
        const next = clampReading(job[which] + dir * step, step);
        set({ job: { ...job, [which]: next, readingsAreSample: false } });
      },
      setCount: (key, value) => {
        const n = Math.max(0, Math.round(Number(value) || 0));
        set({ job: { ...get().job, [key]: n } });
      },
      setTermination: (termination) => set({ job: withTier(get().job, termination) }),
      toggleHazard: (id) => {
        const job = get().job;
        const hazards = job.hazards.includes(id)
          ? job.hazards.filter((item) => item !== id)
          : [...job.hazards, id];
        set({ job: { ...job, hazards } });
      },
      toggleAction: (id) => {
        const job = get().job;
        const actions = job.actions.includes(id)
          ? job.actions.filter((item) => item !== id)
          : [...job.actions, id];
        set({ job: { ...job, actions } });
      },
      toggleCatalog: (id) => {
        const job = get().job;
        const isClean = isCleanId(id);
        const on = job.catalogOn.includes(id);
        let catalogOn = job.catalogOn;
        if (isClean) {
          catalogOn = catalogOn.filter((item) => !isCleanId(item));
          if (!on) catalogOn = [...catalogOn, id];
        } else {
          catalogOn = on ? catalogOn.filter((item) => item !== id) : [...catalogOn, id];
        }
        set({ job: { ...job, catalogOn, autoPrice: isClean ? false : job.autoPrice } });
      },
      addSuggestion: (id) => {
        const job = get().job;
        if (job.catalogOn.includes(id)) return;
        set({ job: { ...job, catalogOn: [...job.catalogOn, id] } });
      },
      setPrice: (id, price) => {
        const job = get().job;
        const custom = job.customItems.find((item) => item.id === id);
        if (custom) {
          set({
            job: {
              ...job,
              customItems: job.customItems.map((item) =>
                item.id === id ? { ...item, price: Math.max(0, price) } : item,
              ),
            },
          });
          return;
        }
        set({ job: { ...job, priceOverrides: { ...job.priceOverrides, [id]: Math.max(0, price) } } });
      },
      addCustom: (name, price) => {
        const trimmed = name.trim();
        if (!trimmed) return;
        const job = get().job;
        set({
          job: {
            ...job,
            customItems: [...job.customItems, { id: `cu-${Date.now()}`, name: trimmed, price: Math.max(0, price) }],
          },
        });
      },
      removeLine: (id) => {
        const job = get().job;
        set({
          job: {
            ...job,
            catalogOn: job.catalogOn.filter((item) => item !== id),
            customItems: job.customItems.filter((item) => item.id !== id),
          },
        });
      },
      setDiscount: (discount) => set({ job: { ...get().job, discount: Math.max(0, discount) } }),
      setPayStatus: (payStatus) => {
        const job = get().job;
        set({
          job: {
            ...job,
            payStatus,
            paidAt: payStatus === "paid" ? (job.paidAt ?? new Date().toISOString()) : null,
            docKind: payStatus === "estimate" ? "estimate" : job.docKind === "estimate" ? "certificate" : job.docKind,
          },
        });
      },
      setPayMethod: (payMethod) => set({ job: { ...get().job, payMethod } }),
      setDocKind: (docKind) =>
        set({
          job: {
            ...get().job,
            docKind,
            payStatus: docKind === "estimate" ? "estimate" : get().job.payStatus === "estimate" ? "due" : get().job.payStatus,
          },
        }),
      setPhoto: (which, data) => set({ job: { ...get().job, [which]: data } }),
      addPhotos: (which, dataUrls) => {
        const job = get().job;
        const room = Math.max(0, MAX_PHOTOS_PER_SIDE - job[which].length);
        const added = dataUrls.slice(0, room);
        if (added.length > 0) set({ job: { ...job, [which]: [...job[which], ...added] } });
        return added.length;
      },
      removePhoto: (which, index) => {
        const job = get().job;
        set({ job: { ...job, [which]: job[which].filter((_, i) => i !== index) } });
      },
      movePhoto: (which, index, dir) => {
        const job = get().job;
        const list = [...job[which]];
        const to = index + dir;
        if (to < 0 || to >= list.length) return;
        [list[index], list[to]] = [list[to], list[index]];
        set({ job: { ...job, [which]: list } });
      },
      setSignature: (signature) => set({ job: { ...get().job, signature } }),
      loadSample: (notes) =>
        set({
          job: {
            ...freshJob(get().job.id),
            airBefore: 38,
            airAfter: 152,
            traverse: [148, 156],
            ductFeet: 15,
            elbows90: 2,
            hazards: ["h1", "h2"],
            actions: ["a1", "a2", "a5"],
            payStatus: "paid",
            paidAt: new Date().toISOString(),
            clientName: "Jordan Miller",
            clientPhone: "718-555-0199",
            clientAddress: "184 Howard Avenue, Staten Island, NY",
            notes,
            tags: ["repeat"],
            readingsAreSample: false,
            signature: null,
          },
        }),
      newJob: () => {
        const counter = get().counter + 1;
        set({
          counter,
          job: { ...freshJob(sequentialJobId(counter)), taxRate: Math.max(0, get().settings.defaultTax || 0) },
          confirm: null,
          screen: "intake",
          overlay: null,
          past: [],
          future: [],
        });
      },
      saveJob: () => {
        const state = get();
        let job = structuredClone(state.job);
        job = { ...job, stage: settleStage(job) };
        // Parts usage: first save of a job takes its stocked parts off the shelf.
        let stock = state.stock;
        const alreadyTaken = state.archive.some((entry) => entry.job.id === job.id);
        if (state.settings.autoStock && !alreadyTaken) {
          stock = stock.map((item) =>
            item.catalogId && job.catalogOn.includes(item.catalogId) ? { ...item, qty: Math.max(0, item.qty - 1) } : item,
          );
        }
        // A job created from an appointment closes that appointment.
        const appointments = job.apptId
          ? state.appointments.map((appt) =>
              appt.id === job.apptId ? { ...appt, status: "done" as const, jobId: job.id } : appt,
            )
          : state.appointments;
        const archive = [{ savedAt: new Date().toISOString(), job }, ...state.archive.filter((item) => item.job.id !== job.id)];
        set({ archive, stock, appointments, job: { ...state.job, stage: job.stage } });
      },
      loadJob: (id) => {
        const found = get().archive.find((item) => item.job.id === id);
        if (!found) return;
        set({
          job: withDefaults(structuredClone(found.job)),
          confirm: null,
          overlay: null,
          screen: "intake",
          past: [],
          future: [],
        });
      },
      deleteJob: (id) => set({ archive: get().archive.filter((item) => item.job.id !== id), confirm: null }),
      clearArchive: () => set({ archive: [], confirm: null }),

      setStage: (stage) => set({ job: { ...get().job, stage } }),
      toggleClock: () => {
        const job = get().job;
        const now = new Date().toISOString();
        const running = job.clock.some((span) => span.end === null);
        const clock = running
          ? job.clock.map((span) => (span.end === null ? { ...span, end: now } : span))
          : [...job.clock, { start: now, end: null }];
        set({ job: { ...job, clock, stage: running ? job.stage : "onsite" } });
      },
      resetClock: () => set({ job: { ...get().job, clock: [] } }),
      toggleTag: (tag) => {
        const clean = tag.trim().toLowerCase();
        if (!clean) return;
        const job = get().job;
        const tags = job.tags.includes(clean) ? job.tags.filter((item) => item !== clean) : [...job.tags, clean];
        set({ job: { ...job, tags } });
      },
      addTraverse: (value) => {
        const job = get().job;
        const n = clampReading(value, unitStep(job.unit));
        if (!(n > 0) || job.traverse.length >= 12) return;
        set({ job: { ...job, traverse: [...job.traverse, n] } });
      },
      removeTraverse: (index) => {
        const job = get().job;
        set({ job: { ...job, traverse: job.traverse.filter((_, i) => i !== index) } });
      },
      duplicateJob: (id) => {
        const state = get();
        const source = id ? state.archive.find((entry) => entry.job.id === id)?.job : state.job;
        if (!source) return;
        const counter = state.counter + 1;
        const base = freshJob(sequentialJobId(counter));
        // Carry the client and the system over; a new visit gets fresh readings,
        // photos, signature and payment.
        set({
          counter,
          job: {
            ...base,
            clientName: source.clientName,
            clientPhone: source.clientPhone,
            clientAddress: source.clientAddress,
            termination: source.termination,
            dryer: source.dryer,
            unit: source.unit,
            ductFeet: source.ductFeet,
            elbows90: source.elbows90,
            elbows45: source.elbows45,
            limitFt: source.limitFt,
            catalogOn: source.catalogOn.filter((item) => isCleanId(item)),
            taxRate: source.taxRate,
            tags: [...source.tags],
            gps: source.gps,
            notes: "",
          },
          screen: "intake",
          overlay: null,
          confirm: null,
          past: [],
          future: [],
        });
      },
      patchArchived: (id, partial) => {
        const state = get();
        const archive = state.archive.map((entry) =>
          entry.job.id === id ? { ...entry, job: { ...entry.job, ...partial } } : entry,
        );
        const job = state.job.id === id ? { ...state.job, ...partial } : state.job;
        set({ archive, job });
      },
      markArchivedPaid: (id, method) => {
        const entry = get().archive.find((item) => item.job.id === id);
        if (!entry) return;
        get().patchArchived(id, {
          payStatus: "paid",
          payMethod: method ?? entry.job.payMethod,
          paidAt: new Date().toISOString(),
          docKind: "certificate",
          stage: "closed",
        });
      },
      jobFromAppointment: (apptId) => {
        const state = get();
        const appt = state.appointments.find((item) => item.id === apptId);
        if (!appt) return;
        const counter = state.counter + 1;
        const job = withTier(
          {
            ...freshJob(sequentialJobId(counter)),
            clientName: appt.clientName,
            clientPhone: appt.clientPhone,
            clientAddress: appt.clientAddress,
            serviceDate: appt.date,
            notes: appt.note,
            apptId: appt.id,
            stage: "onsite",
            taxRate: Math.max(0, state.settings.defaultTax || 0),
          },
          appt.termination || "side1",
        );
        set({
          counter,
          job,
          appointments: state.appointments.map((item) =>
            item.id === apptId ? { ...item, jobId: job.id, status: item.status === "done" ? "done" : "enroute" } : item,
          ),
          screen: "intake",
          overlay: null,
          confirm: null,
          past: [],
          future: [],
        });
      },
      upsert: (key, item) => {
        const list = get()[key] as { id: string }[];
        const exists = list.some((entry) => entry.id === item.id);
        const next = exists ? list.map((entry) => (entry.id === item.id ? item : entry)) : [item, ...list];
        set({ [key]: next } as Partial<DvsState>);
      },
      removeFrom: (key, id) => {
        const list = get()[key] as { id: string }[];
        set({ [key]: list.filter((entry) => entry.id !== id) } as Partial<DvsState>);
      },
      adjustStock: (id, delta) =>
        set({
          stock: get().stock.map((item) =>
            item.id === id ? { ...item, qty: Math.max(0, Math.round((item.qty + delta) * 100) / 100) } : item,
          ),
        }),
      setClientNote: (key, partial) => {
        if (!key) return;
        const list = get().clientNotes;
        const current = list.find((item) => item.key === key) ?? {
          key,
          note: "",
          tags: [],
          doNotContact: false,
          updatedAt: "",
        };
        const next = { ...current, ...partial, updatedAt: new Date().toISOString() };
        set({ clientNotes: [next, ...list.filter((item) => item.key !== key)] });
      },
      togglePinnedTool: (id) => {
        const pins = get().pinnedTools;
        set({ pinnedTools: pins.includes(id) ? pins.filter((item) => item !== id) : [...pins, id] });
      },
      toggleChecklist: (id) => {
        const job = get().job;
        const checklist = job.checklist.includes(id) ? job.checklist.filter((item) => item !== id) : [...job.checklist, id];
        set({ job: { ...job, checklist } });
      },
      logEvent: (text) => {
        const job = get().job;
        set({ job: { ...job, log: [...job.log, { at: new Date().toISOString(), text }].slice(-80) } });
      },
      jobFromLead: (leadId) => {
        const state = get();
        const lead = state.leads.find((item) => item.id === leadId);
        if (!lead) return;
        const counter = state.counter + 1;
        const job: Job = {
          ...freshJob(sequentialJobId(counter)),
          clientName: lead.name,
          clientPhone: lead.phone,
          clientAddress: lead.address,
          notes: lead.need,
          leadId: lead.id,
          stage: "lead",
          taxRate: Math.max(0, state.settings.defaultTax || 0),
        };
        set({
          counter,
          job,
          leads: state.leads.map((item) => (item.id === leadId ? { ...item, jobId: job.id, status: item.status === "new" ? "contacted" : item.status } : item)),
          screen: "intake",
          overlay: null,
          confirm: null,
          past: [],
          future: [],
        });
      },
      jobFromProposal: (proposalId) => {
        const state = get();
        const proposal = state.proposals.find((item) => item.id === proposalId);
        if (!proposal) return;
        const option = proposal.options.find((item) => item.id === proposal.chosenOptionId) ?? proposal.options[0];
        if (!option) return;
        const counter = state.counter + 1;
        const customItems = option.lines
          .filter((line) => line.text.trim() || line.unitPrice)
          .map((line) => ({
            id: uid("pl"),
            name: Number(line.qty) === 1 ? line.text.trim() : `${line.text.trim()} × ${Number(line.qty) || 0}`,
            price: Math.round((Number(line.qty) || 0) * (Number(line.unitPrice) || 0) * 100) / 100,
          }));
        const subtotal = customItems.reduce((sum, item) => sum + item.price, 0);
        const taxRate = Math.max(0, Number(proposal.taxPct) || 0);
        const total = Math.round(subtotal * (1 + taxRate / 100) * 100) / 100;
        const deposit = Math.round(total * (Math.min(100, Math.max(0, Number(proposal.depositPct) || 0)) / 100) * 100) / 100;
        const notes = [`Proposal ${proposal.number}: ${proposal.title} (${option.name})`, option.summary.trim(), proposal.note.trim()]
          .filter(Boolean)
          .join("\n");
        const job: Job = {
          ...freshJob(sequentialJobId(counter)),
          clientName: proposal.clientName,
          clientPhone: proposal.clientPhone,
          clientAddress: proposal.clientAddress,
          catalogOn: [],
          customItems,
          autoPrice: false,
          taxRate,
          deposit,
          notes,
          leadId: proposal.leadId,
          stage: "scheduled",
          tags: ["proposal"],
        };
        set({
          counter,
          job,
          proposals: state.proposals.map((item) => (item.id === proposalId ? { ...item, jobId: job.id, chosenOptionId: option.id } : item)),
          leads: proposal.leadId
            ? state.leads.map((item) => (item.id === proposal.leadId ? { ...item, jobId: job.id, status: "won" } : item))
            : state.leads,
          screen: "intake",
          overlay: null,
          confirm: null,
          past: [],
          future: [],
        });
      },
      undo: () => {
        const { past, job, future } = get();
        const previous = past[past.length - 1];
        if (!previous) return;
        applyingHistory = true;
        set({ job: previous, past: past.slice(0, -1), future: [job, ...future].slice(0, 60) });
        applyingHistory = false;
      },
      redo: () => {
        const { past, job, future } = get();
        const next = future[0];
        if (!next) return;
        applyingHistory = true;
        set({ job: next, future: future.slice(1), past: [...past, job].slice(-60) });
        applyingHistory = false;
      },
    }),
    {
      name: "dvs-field-command-v1",
      skipHydration: true,
      // v3: vent photos became arrays.
      // v6: real brand (logo, navy/orange palette becomes the default accent).
      // v5: maintenance plans, leads, safety checklist, job log.
      // v4: business layer (schedule, expenses, stock, templates, client notes)
      //     plus new job fields; migrate fills every gap with defaults.
      version: 6,
      partialize: (state): PersistedState => ({
        job: state.job,
        archive: state.archive,
        settings: state.settings,
        reportLang: state.reportLang,
        counter: state.counter,
        appointments: state.appointments,
        expenses: state.expenses,
        stock: state.stock,
        templates: state.templates,
        clientNotes: state.clientNotes,
        pinnedTools: state.pinnedTools,
        plans: state.plans,
        leads: state.leads,
        proposals: state.proposals,
        campaigns: state.campaigns,
        screen: state.screen,
      }),
      migrate: (persisted) => {
        const state = persisted as Partial<PersistedState>;
        const archive = (state.archive ?? []).map((entry) => ({
          savedAt: entry.savedAt,
          job: withDefaults(entry.job),
        }));
        return {
          job: state.job ? withDefaults(state.job) : freshJob(sequentialJobId(1)),
          archive,
          settings: (() => {
            const merged = { ...DEFAULT_SETTINGS, ...(state.settings ?? {}) };
            // The old default orange becomes the real brand palette.
            if (merged.accent === "orange") merged.accent = "brand";
            return merged;
          })(),
          reportLang: state.reportLang ?? "en",
          counter: typeof state.counter === "number" && state.counter > 0 ? state.counter : archive.length + 1,
          appointments: state.appointments ?? [],
          expenses: state.expenses ?? [],
          stock: state.stock ?? DEFAULT_STOCK,
          templates: state.templates ?? DEFAULT_TEMPLATES,
          clientNotes: state.clientNotes ?? [],
          pinnedTools: state.pinnedTools ?? ["ded", "convert", "energy"],
          plans: state.plans ?? [],
          leads: state.leads ?? [],
          proposals: state.proposals ?? [],
          campaigns: state.campaigns ?? [],
          screen: state.screen ?? "home",
        };
      },
      merge: (persisted, current) => {
        const incoming = (persisted ?? {}) as Partial<PersistedState>;
        const settings = { ...DEFAULT_SETTINGS, ...(incoming.settings ?? {}) };
        syncCatalog(settings);
        return {
          ...current,
          ...incoming,
          settings,
          job: incoming.job ? withDefaults(incoming.job) : current.job,
        };
      },
      storage: createJSONStorage(() => idbStorage),
    },
  ),
);

/*
 * Undo/redo for the visit on screen. Every change to `job` that did not come
 * from undo/redo itself is recorded; rapid edits (typing a name, dragging a
 * reading) within 800 ms fold into one step so undo jumps back meaningfully.
 */
let lastRecord = 0;
useDvs.subscribe((state, prev) => {
  if (applyingHistory || !state.hydrated || !prev.hydrated) return;
  if (state.job === prev.job) return;
  if (state.job.id !== prev.job.id) return; // a different job was loaded: history was reset
  const now = Date.now();
  if (now - lastRecord < 800 && state.past.length > 0) {
    lastRecord = now;
    if (state.future.length) useDvs.setState({ future: [] });
    return;
  }
  lastRecord = now;
  useDvs.setState({ past: [...state.past, prev.job].slice(-60), future: [] });
});

export function pendingSuggestions(job: Job) {
  const ids = new Set<string>();
  for (const hazard of job.hazards) {
    const addon = SUGGEST_FOR_HAZARD[hazard];
    if (addon && !job.catalogOn.includes(addon)) ids.add(addon);
  }
  return [...ids];
}

/** Serialize everything worth keeping for a backup file. */
export function exportBackup(): string {
  const state = useDvs.getState();
  return JSON.stringify(
    {
      app: "dvs-field-suite",
      version: 6,
      exportedAt: new Date().toISOString(),
      settings: state.settings,
      counter: state.counter,
      archive: state.archive,
      appointments: state.appointments,
      expenses: state.expenses,
      stock: state.stock,
      templates: state.templates,
      clientNotes: state.clientNotes,
      plans: state.plans,
      leads: state.leads,
      proposals: state.proposals,
      campaigns: state.campaigns,
    },
    null,
    2,
  );
}

function mergeById<T extends { id: string }>(current: T[], incoming: unknown): T[] {
  if (!Array.isArray(incoming)) return current;
  const known = new Set(current.map((item) => item.id));
  const fresh = (incoming as T[]).filter((item) => item && typeof item.id === "string" && !known.has(item.id));
  return [...fresh, ...current];
}

/** Restore a backup produced by exportBackup (v2 files work too). Returns jobs imported. */
export function importBackup(json: string): number {
  const data = JSON.parse(json) as {
    settings?: Partial<Settings>;
    counter?: number;
    archive?: SavedJob[];
    appointments?: Appointment[];
    expenses?: Expense[];
    stock?: StockItem[];
    templates?: MessageTemplate[];
    clientNotes?: ClientNote[];
    plans?: ServicePlan[];
    leads?: Lead[];
    proposals?: Proposal[];
    campaigns?: Campaign[];
  };
  if (!data || !Array.isArray(data.archive)) throw new Error("invalid backup");
  const state = useDvs.getState();
  const known = new Set(state.archive.map((entry) => `${entry.job.id}|${entry.savedAt}`));
  const incoming = data.archive
    .filter((entry) => entry && entry.job && typeof entry.job.id === "string")
    .map((entry) => ({ savedAt: entry.savedAt || new Date().toISOString(), job: withDefaults(entry.job) }))
    .filter((entry) => !known.has(`${entry.job.id}|${entry.savedAt}`));
  const archive = [...incoming, ...state.archive].sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1));
  const settings = data.settings ? { ...state.settings, ...data.settings } : state.settings;
  syncCatalog(settings);
  const notes = Array.isArray(data.clientNotes) ? data.clientNotes : [];
  const noteKeys = new Set(state.clientNotes.map((item) => item.key));
  useDvs.setState({
    archive,
    settings,
    counter: typeof data.counter === "number" && data.counter > state.counter ? data.counter : state.counter,
    appointments: mergeById(state.appointments, data.appointments),
    expenses: mergeById(state.expenses, data.expenses),
    stock: mergeById(state.stock, data.stock),
    templates: mergeById(state.templates, data.templates),
    plans: mergeById(state.plans, data.plans),
    leads: mergeById(state.leads, data.leads),
    proposals: mergeById(state.proposals, data.proposals),
    campaigns: mergeById(state.campaigns, data.campaigns),
    clientNotes: [...notes.filter((item) => item && !noteKeys.has(item.key)), ...state.clientNotes],
  });
  return incoming.length;
}

/** Short vibration on supporting phones, if the tech left haptics on. */
export function buzz(pattern: number | number[] = 12) {
  if (!useDvs.getState().settings.haptics) return;
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* not supported */
  }
}
