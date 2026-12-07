import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { addMonthsISO, clientKey, isoFromDate, todayISO, uid } from "./calc";
import { CATALOG, syncCatalog } from "./content";
import { useDvs, withDefaults } from "./store";
import type {
  Appointment,
  ApptStatus,
  ClientNote,
  CustomCatalogItem,
  Expense,
  ExpenseCategory,
  Inspection,
  InspectionAnswer,
  Job,
  Lead,
  LeadSource,
  LeadStatus,
  MessageTemplate,
  SavedJob,
  Settings,
  StockItem,
} from "./types";
import { MAX_PHOTOS_PER_SIDE } from "./types";

/**
 * Crew sync without a server. The owner sends the helper a "day pack" (the
 * day's appointments plus what the helper needs to work them); the helper
 * sends back a "return pack" (saved jobs, status updates, expenses, stock
 * used, new leads). A pack is a gzip'd JSON file with a .dvspack extension,
 * shared through the phone's share sheet or downloaded.
 *
 * Packs come from another device, so everything read from one is treated as
 * untrusted: every field is type-checked, clamped and length-limited, and
 * whatever doesn't pass is dropped before it gets near the store.
 */

export const PACK_APP = "dvs-field-suite";
export const PACK_VERSION = 1;
export const PACK_EXT = ".dvspack";

export type PackKind = "day-pack" | "return-pack";
export type SyncRole = "owner" | "helper";

export type DateRange = { from: string; to: string };

type PackHeader = {
  app: typeof PACK_APP;
  version: typeof PACK_VERSION;
  /** Random id, so applying the same file twice can be spotted. */
  id: string;
  from: string;
  createdAt: string;
  range: DateRange;
};

export type PriceBookBits = Pick<Settings, "priceBook" | "customCatalog" | "hiddenCatalog">;

export const BUSINESS_FIELDS = [
  "businessName",
  "phone",
  "email",
  "site",
  "reviewLink",
  "licenseNo",
  "defaultTax",
  "logo",
  "reminderMonths",
  "mileageRate",
  "dayStart",
  "slotMinutes",
] as const;
export type BusinessField = (typeof BUSINESS_FIELDS)[number];
export type BusinessBits = Pick<Settings, BusinessField>;

export type DayPack = PackHeader & {
  kind: "day-pack";
  appointments: Appointment[];
  clientNotes: ClientNote[];
  /** Each client's last visit, without photos, meter shots or signature. */
  history: SavedJob[];
  priceBook: PriceBookBits;
  templates: MessageTemplate[];
  safetyItems: { id: string; text: string }[];
  business: BusinessBits | null;
};

/** Parts the helper's saved jobs took off the shelf (one per job, like autoStock). */
export type StockUse = { stockId: string; name: string; sku: string; catalogId: string | null; qty: number };

export type ReturnPack = PackHeader & {
  kind: "return-pack";
  photos: boolean;
  jobs: SavedJob[];
  appointments: Appointment[];
  expenses: Expense[];
  stockUsed: StockUse[];
  leads: Lead[];
};

export type Pack = DayPack | ReturnPack;

export class SyncError extends Error {
  code: "too-big" | "unreadable" | "not-a-pack" | "wrong-version" | "empty" | "no-gzip";
  constructor(code: SyncError["code"]) {
    super(code);
    this.code = code;
  }
}

/* ------------------------------------------------------------------ */
/* Crew prefs + sync log (own localStorage key)                         */
/* ------------------------------------------------------------------ */

export type SyncLogEntry = {
  id: string;
  at: string;
  direction: "sent" | "received";
  kind: PackKind;
  /** Who sent it (for received packs) or who it came from (us, for sent). */
  peer: string;
  packId: string;
  /** Short counts, e.g. { appointments: 4, jobs: 3 }. */
  counts: Record<string, number>;
};

type CrewState = {
  role: SyncRole;
  log: SyncLogEntry[];
  /** Jobs that arrived as client history in a day pack: never sent back. */
  historyIds: string[];
  setRole: (role: SyncRole) => void;
  clearLog: () => void;
};

export const useCrew = create<CrewState>()(
  persist(
    (set) => ({
      role: "owner",
      log: [],
      historyIds: [],
      setRole: (role) => set({ role }),
      clearLog: () => set({ log: [] }),
    }),
    {
      name: "dvs-crew-sync-v1",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ role: state.role, log: state.log, historyIds: state.historyIds }),
    },
  ),
);

export function logSync(entry: Omit<SyncLogEntry, "id" | "at">) {
  const full: SyncLogEntry = { ...entry, id: uid("sync"), at: new Date().toISOString() };
  useCrew.setState((state) => ({ log: [full, ...state.log].slice(0, 20) }));
}

function rememberHistory(ids: string[]) {
  if (!ids.length) return;
  useCrew.setState((state) => ({ historyIds: [...new Set([...ids, ...state.historyIds])].slice(0, 1000) }));
}

/** When this pack was applied on this device before, if ever. */
export function appliedBefore(packId: string): string | null {
  return useCrew.getState().log.find((entry) => entry.direction === "received" && entry.packId === packId)?.at ?? null;
}

/* ------------------------------------------------------------------ */
/* Ranges                                                               */
/* ------------------------------------------------------------------ */

export function tomorrowISO() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return isoFromDate(d);
}

/** Day pack default: tomorrow when anything is booked tomorrow, else today. */
export function defaultDayRange(appointments: Appointment[]): DateRange {
  const tomorrow = tomorrowISO();
  const any = appointments.some((appt) => appt.date === tomorrow && appt.status !== "cancelled");
  const day = any ? tomorrow : todayISO();
  return { from: day, to: day };
}

const inRange = (iso: string, range: DateRange) => iso >= range.from && iso <= range.to;
const localDay = (stamp: string) => {
  const t = Date.parse(stamp);
  return Number.isFinite(t) ? isoFromDate(new Date(t)) : "";
};

/* ------------------------------------------------------------------ */
/* Building packs                                                       */
/* ------------------------------------------------------------------ */

type StoreState = ReturnType<typeof useDvs.getState>;

function header(state: StoreState, range: DateRange) {
  return {
    app: PACK_APP,
    version: PACK_VERSION,
    id: uid("pack"),
    from: state.settings.techName.trim().slice(0, 80),
    createdAt: new Date().toISOString(),
    range: { ...range },
  } as const;
}

/** A job with its photos, meter shots and (optionally) signature taken out. */
export function stripMedia(job: Job, signature = true): Job {
  return {
    ...job,
    photoBefore: [],
    photoAfter: [],
    meterBefore: null,
    meterAfter: null,
    signature: signature ? null : job.signature,
  };
}

/** Newest save per job id, newest first. */
function latestSaves(archive: SavedJob[]): SavedJob[] {
  const sorted = [...archive].sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1));
  const seen = new Set<string>();
  return sorted.filter((entry) => {
    if (seen.has(entry.job.id)) return false;
    seen.add(entry.job.id);
    return true;
  });
}

export function dayPackAppointments(appointments: Appointment[], range: DateRange) {
  return appointments
    .filter((appt) => inRange(appt.date, range))
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
}

export type DayPackOptions = {
  range: DateRange;
  /** Appointments to include; undefined means every non-cancelled one in range. */
  apptIds?: string[];
  includeHistory: boolean;
  includeBusiness: boolean;
};

export function buildDayPack(opts: DayPackOptions, state: StoreState = useDvs.getState()): DayPack {
  const inDays = dayPackAppointments(state.appointments, opts.range);
  const picked = opts.apptIds
    ? inDays.filter((appt) => opts.apptIds?.includes(appt.id))
    : inDays.filter((appt) => appt.status !== "cancelled");
  const keys = new Set(picked.map((appt) => clientKey(appt)).filter(Boolean));

  const history: SavedJob[] = [];
  if (opts.includeHistory && keys.size) {
    const found = new Set<string>();
    for (const entry of latestSaves(state.archive)) {
      const key = clientKey(entry.job);
      if (!keys.has(key) || found.has(key)) continue;
      // Newest real visit per client (estimates are not visits).
      if (entry.job.payStatus === "estimate") continue;
      found.add(key);
      history.push({ savedAt: entry.savedAt, job: stripMedia(entry.job) });
    }
  }

  const settings = state.settings;
  let business: BusinessBits | null = null;
  if (opts.includeBusiness) {
    business = {} as BusinessBits;
    for (const field of BUSINESS_FIELDS) (business as Record<string, unknown>)[field] = settings[field];
  }

  return {
    ...header(state, opts.range),
    kind: "day-pack",
    // The helper's jobs get their own ids; the owner's links mean nothing there.
    appointments: picked.map((appt) => ({ ...appt, jobId: null })),
    clientNotes: state.clientNotes.filter((note) => keys.has(note.key)),
    history,
    priceBook: {
      priceBook: { ...settings.priceBook },
      customCatalog: settings.customCatalog.map((item) => ({ ...item, name: { ...item.name } })),
      hiddenCatalog: [...settings.hiddenCatalog],
    },
    templates: state.templates.map((tpl) => ({ ...tpl })),
    safetyItems: settings.safetyItems.map((item) => ({ ...item })),
    business,
  };
}

export type ReturnPackOptions = { range: DateRange; photos: boolean };

export function returnPackJobs(archive: SavedJob[], range: DateRange) {
  const history = new Set(useCrew.getState().historyIds);
  return latestSaves(archive).filter((entry) => !history.has(entry.job.id) && inRange(localDay(entry.savedAt), range));
}

export function buildReturnPack(opts: ReturnPackOptions, state: StoreState = useDvs.getState()): ReturnPack {
  const saves = returnPackJobs(state.archive, opts.range);
  const jobs = saves.map((entry) => ({
    savedAt: entry.savedAt,
    // Signatures are small and are the client's sign-off: they always travel.
    job: opts.photos ? entry.job : stripMedia(entry.job, false),
  }));
  const jobIds = new Set(jobs.map((entry) => entry.job.id));

  // Appointments in range, plus any appointment one of these jobs closed.
  const appointments = state.appointments.filter(
    (appt) => inRange(appt.date, opts.range) || (appt.jobId !== null && jobIds.has(appt.jobId)),
  );

  const expenses = state.expenses
    .filter((item) => inRange(item.date, opts.range))
    .map((item) => (opts.photos ? item : { ...item, receipt: null }));

  const stockUsed: StockUse[] = [];
  for (const item of state.stock) {
    if (!item.catalogId) continue;
    const qty = jobs.filter((entry) => entry.job.catalogOn.includes(item.catalogId as string)).length;
    if (qty > 0) stockUsed.push({ stockId: item.id, name: item.name, sku: item.sku, catalogId: item.catalogId, qty });
  }

  const leads = state.leads.filter((lead) => inRange(localDay(lead.createdAt), opts.range));

  return {
    ...header(state, opts.range),
    kind: "return-pack",
    photos: opts.photos,
    jobs,
    appointments,
    expenses,
    stockUsed,
    leads,
  };
}

/* ------------------------------------------------------------------ */
/* Size estimate                                                        */
/* ------------------------------------------------------------------ */

/**
 * Rough compressed size without serializing: base64 images barely shrink
 * under gzip (about 0.75), the JSON around them shrinks to roughly a quarter.
 */
export function estimatePackSize(pack: Pack) {
  let text = 0;
  let media = 0;
  const walk = (value: unknown) => {
    if (typeof value === "string") {
      if (value.startsWith("data:")) media += value.length;
      else text += value.length + 2;
    } else if (Array.isArray(value)) {
      text += 2;
      for (const item of value) walk(item);
    } else if (value && typeof value === "object") {
      for (const [k, v] of Object.entries(value)) {
        text += k.length + 4;
        walk(v);
      }
    } else {
      text += 6;
    }
  };
  walk(pack);
  return { raw: text + media, media, compressed: Math.round(text * 0.3 + media * 0.76) + 400 };
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / 1024 ** 2).toFixed(1)} MB`;
}

/** Photos in a set of jobs (vent photos, meter shots) plus receipts. */
export function mediaCount(jobs: SavedJob[], expenses: Expense[] = []) {
  let n = 0;
  for (const { job } of jobs) n += job.photoBefore.length + job.photoAfter.length + (job.meterBefore ? 1 : 0) + (job.meterAfter ? 1 : 0);
  return n + expenses.filter((item) => item.receipt).length;
}

/* ------------------------------------------------------------------ */
/* Encode / share / read                                                */
/* ------------------------------------------------------------------ */

const MAX_FILE_BYTES = 120 * 1024 ** 2;
const MAX_TEXT_CHARS = 200 * 1024 ** 2;

function slug(s: string) {
  return s
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24);
}

export function packFileName(pack: Pack) {
  const who = slug(pack.from);
  const day = pack.range.from === pack.range.to ? pack.range.from : `${pack.range.from}_${pack.range.to}`;
  return `dvs-${pack.kind}-${day}${who ? `-${who}` : ""}${PACK_EXT}`;
}

export async function encodePack(pack: Pack): Promise<{ blob: Blob; name: string; compressed: boolean }> {
  const json = JSON.stringify(pack);
  const name = packFileName(pack);
  if (typeof CompressionStream === "function") {
    try {
      const stream = new Blob([json]).stream().pipeThrough(new CompressionStream("gzip"));
      const body = await new Response(stream).arrayBuffer();
      return { blob: new Blob([body], { type: "application/octet-stream" }), name, compressed: true };
    } catch {
      /* fall through to plain JSON */
    }
  }
  return { blob: new Blob([json], { type: "application/octet-stream" }), name, compressed: false };
}

function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** Share sheet when the phone can share files, else a download. */
export async function deliverPack(blob: Blob, name: string, title: string): Promise<"shared" | "downloaded" | "cancelled"> {
  const file = new File([blob], name, { type: blob.type || "application/octet-stream" });
  if (typeof navigator !== "undefined" && typeof navigator.share === "function" && typeof navigator.canShare === "function") {
    let can = false;
    try {
      can = navigator.canShare({ files: [file] });
    } catch {
      can = false;
    }
    if (can) {
      try {
        await navigator.share({ files: [file], title });
        return "shared";
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
        /* share target refused: fall back to a download */
      }
    }
  }
  downloadBlob(blob, name);
  return "downloaded";
}

/** Read a .dvspack (gzip) or plain .json pack into an untrusted value. */
export async function readPackFile(file: Blob): Promise<unknown> {
  if (file.size === 0) throw new SyncError("empty");
  if (file.size > MAX_FILE_BYTES) throw new SyncError("too-big");
  const bytes = new Uint8Array(await file.arrayBuffer());
  let text: string;
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    if (typeof DecompressionStream !== "function") throw new SyncError("no-gzip");
    try {
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
      const reader = stream.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > MAX_TEXT_CHARS) {
          void reader.cancel();
          throw new SyncError("too-big");
        }
        chunks.push(value);
      }
      text = await new Blob(chunks as BlobPart[]).text();
    } catch (error) {
      if (error instanceof SyncError) throw error;
      throw new SyncError("unreadable");
    }
  } else {
    text = new TextDecoder().decode(bytes);
  }
  if (text.length > MAX_TEXT_CHARS) throw new SyncError("too-big");
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new SyncError("not-a-pack");
  }
}

/* ------------------------------------------------------------------ */
/* Validation                                                           */
/* ------------------------------------------------------------------ */

type Raw = Record<string, unknown>;
const isObj = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);
const BAD_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:\-]{0,79}$/;
const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const IMAGE_RE = /^data:image\/(png|jpeg|jpg|webp|gif|avif|heic);base64,[A-Za-z0-9+/=]+$/;
const MAX_IMAGE = 12 * 1024 ** 2;
// Control characters other than tab / newline have no business in user text.
// eslint-disable-next-line no-control-regex
const CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

function str(v: unknown, max: number, fallback = ""): string {
  if (typeof v !== "string") return fallback;
  return v.replace(CONTROL_RE, "").slice(0, max);
}
function num(v: unknown, min: number, max: number, fallback = 0): number {
  return typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
}
function int(v: unknown, min: number, max: number, fallback = 0): number {
  return Math.round(num(v, min, max, fallback));
}
function bool(v: unknown, fallback = false): boolean {
  return typeof v === "boolean" ? v : fallback;
}
function oneOf<T extends string>(v: unknown, list: readonly T[], fallback: T): T {
  return typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T) : fallback;
}
function id(v: unknown): string | null {
  return typeof v === "string" && ID_RE.test(v) ? v : null;
}
function isoDate(v: unknown): string | null {
  return typeof v === "string" && DATE_RE.test(v) ? v : null;
}
function stamp(v: unknown): string | null {
  return typeof v === "string" && v.length <= 40 && Number.isFinite(Date.parse(v)) ? v : null;
}
function image(v: unknown): string | null {
  return typeof v === "string" && v.length <= MAX_IMAGE && IMAGE_RE.test(v) ? v : null;
}
function list<T>(v: unknown, max: number, fn: (item: unknown) => T | null): T[] {
  if (!Array.isArray(v)) return [];
  const out: T[] = [];
  for (const item of v.slice(0, max)) {
    const clean = fn(item);
    if (clean !== null) out.push(clean);
  }
  return out;
}
function strList(v: unknown, max: number, len: number): string[] {
  return list(v, max, (item) => (typeof item === "string" && item.length > 0 ? str(item, len) : null));
}
function record<T>(v: unknown, maxKeys: number, fn: (item: unknown) => T | null): Record<string, T> {
  const out: Record<string, T> = {};
  if (!isObj(v)) return out;
  for (const [k, val] of Object.entries(v).slice(0, maxKeys)) {
    if (BAD_KEYS.has(k) || k.length > 80) continue;
    const clean = fn(val);
    if (clean !== null) out[k] = clean;
  }
  return out;
}

/** Tracks how many items were dropped while cleaning a pack. */
type Counter = { dropped: number };

function counted<T>(counter: Counter, fn: (item: unknown) => T | null) {
  return (item: unknown) => {
    const clean = fn(item);
    if (clean === null) counter.dropped += 1;
    return clean;
  };
}

const APPT_STATUS: readonly ApptStatus[] = ["booked", "confirmed", "enroute", "done", "cancelled", "noshow"];

function cleanAppointment(v: unknown): Appointment | null {
  if (!isObj(v)) return null;
  const apptId = id(v.id);
  const date = isoDate(v.date);
  if (!apptId || !date) return null;
  return {
    id: apptId,
    date,
    time: typeof v.time === "string" && TIME_RE.test(v.time) ? v.time : "09:00",
    durationMin: int(v.durationMin, 5, 24 * 60, 60),
    clientName: str(v.clientName, 200),
    clientPhone: str(v.clientPhone, 40),
    clientAddress: str(v.clientAddress, 300),
    termination: str(v.termination, 40),
    note: str(v.note, 4000),
    status: oneOf(v.status, APPT_STATUS, "booked"),
    jobId: id(v.jobId),
    createdAt: stamp(v.createdAt) ?? new Date().toISOString(),
  };
}

function cleanClientNote(v: unknown): ClientNote | null {
  if (!isObj(v)) return null;
  const key = str(v.key, 300).trim();
  if (!key || !/^[pan]:/.test(key)) return null;
  return {
    key,
    note: str(v.note, 8000),
    tags: strList(v.tags, 40, 40),
    doNotContact: bool(v.doNotContact),
    updatedAt: stamp(v.updatedAt) ?? new Date(0).toISOString(),
  };
}

function cleanTemplate(v: unknown): MessageTemplate | null {
  if (!isObj(v)) return null;
  const tplId = id(v.id);
  const body = str(v.body, 4000);
  if (!tplId || !body.trim()) return null;
  return { id: tplId, name: str(v.name, 120) || tplId, body };
}

function cleanSafety(v: unknown): { id: string; text: string } | null {
  if (!isObj(v)) return null;
  const itemId = id(v.id);
  const text = str(v.text, 300).trim();
  return itemId && text ? { id: itemId, text } : null;
}

function cleanCustomLine(v: unknown): CustomCatalogItem | null {
  if (!isObj(v)) return null;
  const lineId = id(v.id);
  if (!lineId || !isObj(v.name)) return null;
  const name = { en: str(v.name.en, 120), es: str(v.name.es, 120), he: str(v.name.he, 120) };
  if (!name.en && !name.he && !name.es) return null;
  return {
    id: lineId,
    price: num(v.price, 0, 100000),
    group: oneOf(v.group, ["clean", "addon"] as const, "addon"),
    name: { en: name.en || name.he || name.es, es: name.es || name.en || name.he, he: name.he || name.en || name.es },
  };
}

function cleanPriceBook(v: unknown): PriceBookBits {
  const raw = isObj(v) ? v : {};
  return {
    priceBook: record(raw.priceBook, 500, (price) => (typeof price === "number" && Number.isFinite(price) ? num(price, 0, 100000) : null)),
    customCatalog: list(raw.customCatalog, 300, cleanCustomLine),
    hiddenCatalog: list(raw.hiddenCatalog, 500, id),
  };
}

function cleanBusiness(v: unknown): BusinessBits | null {
  if (!isObj(v)) return null;
  const base = useDvs.getState().settings;
  return {
    businessName: str(v.businessName, 120, base.businessName),
    phone: str(v.phone, 40, base.phone),
    email: str(v.email, 120, base.email),
    site: str(v.site, 200, base.site),
    reviewLink: typeof v.reviewLink === "string" && /^https?:\/\/\S{1,500}$/.test(v.reviewLink.trim()) ? v.reviewLink.trim() : base.reviewLink,
    licenseNo: str(v.licenseNo, 60, base.licenseNo),
    defaultTax: num(v.defaultTax, 0, 30, base.defaultTax),
    logo: v.logo === null ? null : (image(v.logo) ?? base.logo),
    reminderMonths: int(v.reminderMonths, 1, 60, base.reminderMonths),
    mileageRate: num(v.mileageRate, 0, 10, base.mileageRate),
    dayStart: typeof v.dayStart === "string" && TIME_RE.test(v.dayStart) ? v.dayStart : base.dayStart,
    slotMinutes: int(v.slotMinutes, 5, 480, base.slotMinutes),
  };
}

const ANSWERS: readonly InspectionAnswer[] = ["pass", "fail", "na"];

function cleanInspection(v: unknown): Inspection | null {
  if (!isObj(v)) return null;
  const run = isObj(v.run) ? v.run : {};
  return {
    at: stamp(v.at) ?? new Date().toISOString(),
    answers: record(v.answers, 100, (a) => (typeof a === "string" && (ANSWERS as readonly string[]).includes(a) ? (a as InspectionAnswer) : null)),
    notes: record(v.notes, 100, (n) => (typeof n === "string" ? str(n, 1000) : null)),
    run: {
      straightFt: num(run.straightFt, 0, 1000),
      elbows90: int(run.elbows90, 0, 100),
      elbows45: int(run.elbows45, 0, 100),
      diameterIn: num(run.diameterIn, 0, 24, 4),
      material: oneOf(run.material, ["rigid", "semi-rigid", "foil", "vinyl", "unknown"] as const, "unknown"),
      manufacturerMaxFt: run.manufacturerMaxFt === null ? null : num(run.manufacturerMaxFt, 0, 1000, 0) || null,
    },
  };
}

function cleanJob(v: unknown): Job | null {
  if (!isObj(v)) return null;
  const jobId = id(v.id);
  const createdAt = stamp(v.createdAt);
  if (!jobId || !createdAt) return null;
  const gps = isObj(v.gps) ? { lat: num(v.gps.lat, -90, 90), lng: num(v.gps.lng, -180, 180) } : null;
  const job: Job = {
    id: jobId,
    createdAt,
    serviceDate: isoDate(v.serviceDate) ?? localDay(createdAt),
    clientName: str(v.clientName, 200),
    clientPhone: str(v.clientPhone, 40),
    clientAddress: str(v.clientAddress, 300),
    termination: str(v.termination, 40, "side1"),
    dryer: str(v.dryer, 40, "gas"),
    unit: oneOf(v.unit, ["CFM", "MPH", "km/h", "FPM"] as const, "CFM"),
    airBefore: num(v.airBefore, 0, 100000),
    airAfter: num(v.airAfter, 0, 100000),
    coPpm: num(v.coPpm, 0, 10000),
    readingsAreSample: bool(v.readingsAreSample),
    ductFeet: num(v.ductFeet, 0, 1000),
    elbows90: int(v.elbows90, 0, 100),
    elbows45: int(v.elbows45, 0, 100),
    hazards: list(v.hazards, 100, id),
    actions: list(v.actions, 100, id),
    catalogOn: list(v.catalogOn, 200, id),
    priceOverrides: record(v.priceOverrides, 200, (p) => (typeof p === "number" && Number.isFinite(p) ? num(p, 0, 100000) : null)),
    customItems: list(v.customItems, 100, (item) => {
      if (!isObj(item)) return null;
      const itemId = id(item.id);
      return itemId ? { id: itemId, name: str(item.name, 200), price: num(item.price, -100000, 100000) } : null;
    }),
    discount: num(v.discount, 0, 1000000),
    discountMode: oneOf(v.discountMode, ["usd", "pct"] as const, "usd"),
    deposit: num(v.deposit, 0, 1000000),
    limitFt: num(v.limitFt, 0, 1000, 35),
    taxRate: num(v.taxRate, 0, 30),
    payStatus: oneOf(v.payStatus, ["paid", "due", "estimate"] as const, "due"),
    payMethod: oneOf(v.payMethod, ["cash", "zelle", "card", "check", "invoice", "other"] as const, "other"),
    showPricing: bool(v.showPricing, true),
    docKind: oneOf(v.docKind, ["certificate", "estimate"] as const, "certificate"),
    notes: str(v.notes, 10000),
    photoBefore: list(v.photoBefore, MAX_PHOTOS_PER_SIDE, image),
    photoAfter: list(v.photoAfter, MAX_PHOTOS_PER_SIDE, image),
    meterBefore: image(v.meterBefore),
    meterAfter: image(v.meterAfter),
    signature: image(v.signature),
    autoPrice: bool(v.autoPrice, true),
    stage: oneOf(v.stage, ["lead", "scheduled", "onsite", "done", "closed"] as const, "done"),
    clock: list(v.clock, 200, (span) => {
      if (!isObj(span)) return null;
      const start = stamp(span.start);
      return start ? { start, end: span.end === null ? null : stamp(span.end) } : null;
    }),
    tags: strList(v.tags, 40, 40).map((tag) => tag.trim().toLowerCase()).filter(Boolean),
    traverse: list(v.traverse, 12, (n) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.min(n, 100000) : null)),
    gps,
    paidAt: stamp(v.paidAt),
    reviewAskedAt: stamp(v.reviewAskedAt),
    apptId: id(v.apptId),
    tip: num(v.tip, 0, 100000),
    checklist: list(v.checklist, 100, id),
    log: list(v.log, 300, (entry) => {
      if (!isObj(entry)) return null;
      const at = stamp(entry.at);
      const text = str(entry.text, 500);
      return at && text ? { at, text } : null;
    }),
    leadId: id(v.leadId),
    inspection: cleanInspection(v.inspection),
    // Sketches stay on the phone that drew them; a pack never carries one.
    diagram: null,
  };
  return withDefaults(job);
}

function cleanSaved(v: unknown): SavedJob | null {
  if (!isObj(v)) return null;
  const savedAt = stamp(v.savedAt);
  const job = cleanJob(v.job);
  return savedAt && job ? { savedAt, job } : null;
}

const EXPENSE_CATS: readonly ExpenseCategory[] = ["fuel", "parts", "tools", "vehicle", "marketing", "insurance", "phone", "meals", "tolls", "other"];

function cleanExpense(v: unknown): Expense | null {
  if (!isObj(v)) return null;
  const expId = id(v.id);
  const date = isoDate(v.date);
  if (!expId || !date) return null;
  return {
    id: expId,
    date,
    category: oneOf(v.category, EXPENSE_CATS, "other"),
    amount: num(v.amount, 0, 1000000),
    vendor: str(v.vendor, 200),
    note: str(v.note, 2000),
    receipt: image(v.receipt),
  };
}

function cleanStockUse(v: unknown): StockUse | null {
  if (!isObj(v)) return null;
  const stockId = id(v.stockId);
  const qty = int(v.qty, 0, 1000);
  if (!stockId || qty <= 0) return null;
  return { stockId, name: str(v.name, 200), sku: str(v.sku, 80), catalogId: id(v.catalogId), qty };
}

const LEAD_SOURCES: readonly LeadSource[] = ["call", "google", "referral", "yelp", "thumbtack", "facebook", "repeat", "other"];
const LEAD_STATUS: readonly LeadStatus[] = ["new", "contacted", "quoted", "won", "lost"];

function cleanLead(v: unknown): Lead | null {
  if (!isObj(v)) return null;
  const leadId = id(v.id);
  const createdAt = stamp(v.createdAt);
  if (!leadId || !createdAt) return null;
  return {
    id: leadId,
    createdAt,
    name: str(v.name, 200),
    phone: str(v.phone, 40),
    address: str(v.address, 300),
    source: oneOf(v.source, LEAD_SOURCES, "other"),
    need: str(v.need, 1000),
    status: oneOf(v.status, LEAD_STATUS, "new"),
    followUpOn: isoDate(v.followUpOn),
    value: num(v.value, 0, 1000000),
    note: str(v.note, 4000),
    jobId: id(v.jobId),
  };
}

export type ValidPack = { pack: Pack; dropped: number };

/** Turn an untrusted parsed value into a clean pack, or throw SyncError. */
export function validatePack(raw: unknown): ValidPack {
  if (!isObj(raw) || raw.app !== PACK_APP) throw new SyncError("not-a-pack");
  if (raw.kind !== "day-pack" && raw.kind !== "return-pack") throw new SyncError("not-a-pack");
  if (typeof raw.version !== "number" || raw.version > PACK_VERSION || raw.version < 1) throw new SyncError("wrong-version");
  const range = isObj(raw.range) ? raw.range : {};
  const from = isoDate(range.from);
  const to = isoDate(range.to);
  const createdAt = stamp(raw.createdAt);
  if (!createdAt) throw new SyncError("not-a-pack");
  const today = todayISO();
  const head = {
    app: PACK_APP,
    version: PACK_VERSION,
    id: id(raw.id) ?? uid("pack"),
    from: str(raw.from, 80).trim(),
    createdAt,
    range: { from: from ?? to ?? today, to: to ?? from ?? today },
  } as const;
  const counter: Counter = { dropped: 0 };

  if (raw.kind === "day-pack") {
    const pack: DayPack = {
      ...head,
      kind: "day-pack",
      appointments: list(raw.appointments, 2000, counted(counter, cleanAppointment)),
      clientNotes: list(raw.clientNotes, 2000, counted(counter, cleanClientNote)),
      history: list(raw.history, 2000, counted(counter, cleanSaved)),
      priceBook: cleanPriceBook(raw.priceBook),
      templates: list(raw.templates, 200, counted(counter, cleanTemplate)),
      safetyItems: list(raw.safetyItems, 100, counted(counter, cleanSafety)),
      business: cleanBusiness(raw.business),
    };
    return { pack, dropped: counter.dropped };
  }
  const pack: ReturnPack = {
    ...head,
    kind: "return-pack",
    photos: bool(raw.photos),
    jobs: list(raw.jobs, 5000, counted(counter, cleanSaved)),
    appointments: list(raw.appointments, 2000, counted(counter, cleanAppointment)),
    expenses: list(raw.expenses, 5000, counted(counter, cleanExpense)),
    stockUsed: list(raw.stockUsed, 500, counted(counter, cleanStockUse)),
    leads: list(raw.leads, 2000, counted(counter, cleanLead)),
  };
  return { pack, dropped: counter.dropped };
}

/* ------------------------------------------------------------------ */
/* Diff + merge                                                         */
/* ------------------------------------------------------------------ */

export type GroupKey =
  | "pricebook"
  | "business"
  | "templates"
  | "safety"
  | "clientNotes"
  | "history"
  | "appointments"
  | "jobs"
  | "expenses"
  | "stock"
  | "leads";

export type FieldChange = { field: string; from: string; to: string };

export type ChangeItem = {
  key: string;
  label: string;
  /** Localized label when the source has one (catalog lines). */
  name?: { en: string; he: string };
  sub?: string;
  changes?: FieldChange[];
  /** The incoming job id was taken by a different job here: it lands under this id. */
  renamedTo?: string;
};

export type JobConflict = {
  jobId: string;
  label: string;
  sub: string;
  localSavedAt: string;
  incomingSavedAt: string;
  incomingNewer: boolean;
};

export type ConflictChoice = "newest" | "both";

export type DiffGroup = {
  key: GroupKey;
  added: ChangeItem[];
  changed: ChangeItem[];
  /** Things in the pack that are not applied (yours is newer, no match). */
  skipped: ChangeItem[];
  unchanged: number;
  conflicts: JobConflict[];
};

export type MergeChoices = {
  groups: Partial<Record<GroupKey, boolean>>;
  conflicts: Record<string, ConflictChoice>;
};

type Draft = {
  archive: SavedJob[];
  appointments: Appointment[];
  clientNotes: ClientNote[];
  settings: Settings;
  templates: MessageTemplate[];
  expenses: Expense[];
  stock: StockItem[];
  leads: Lead[];
};

const emptyGroup = (key: GroupKey): DiffGroup => ({ key, added: [], changed: [], skipped: [], unchanged: 0, conflicts: [] });
const hasWork = (g: DiffGroup) => g.added.length + g.changed.length + g.conflicts.length > 0;

const STATUS_RANK: Record<ApptStatus, number> = { booked: 0, confirmed: 1, enroute: 2, done: 3, cancelled: 3, noshow: 3 };

function apptLabel(appt: Appointment) {
  return `${appt.date} ${appt.time} · ${appt.clientName || appt.clientPhone || appt.clientAddress || appt.id}`;
}
function jobLabel(job: Job) {
  return `${job.id} · ${job.clientName || job.clientPhone || job.clientAddress || "—"}`;
}
const show = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : Array.isArray(v) ? v.join(", ") || "—" : String(v));

function fieldDiff<T extends object>(a: T, b: T, fields: (keyof T & string)[]): FieldChange[] {
  const out: FieldChange[] = [];
  for (const field of fields) {
    const x = a[field];
    const y = b[field];
    if (JSON.stringify(x) !== JSON.stringify(y)) out.push({ field, from: show(x), to: show(y) });
  }
  return out;
}

function uniqueJobId(base: string, taken: Set<string>) {
  for (let n = 2; n < 1000; n++) {
    const next = `${base}-${n}`.slice(0, 80);
    if (!taken.has(next)) return next;
  }
  return uid("job");
}

/** Keep the local photos / signature when the incoming copy travelled without them. */
function keepMedia(incoming: Job, local: Job): Job {
  const bare = !incoming.photoBefore.length && !incoming.photoAfter.length && !incoming.meterBefore && !incoming.meterAfter;
  return {
    ...incoming,
    ...(bare
      ? { photoBefore: local.photoBefore, photoAfter: local.photoAfter, meterBefore: local.meterBefore, meterAfter: local.meterAfter }
      : {}),
    signature: incoming.signature ?? local.signature,
  };
}

function mergeJobs(
  draft: Draft,
  incoming: SavedJob[],
  group: DiffGroup,
  mode: "auto" | "ask",
  on: boolean,
  choices: MergeChoices,
  renames: Map<string, string>,
  from: string,
): string[] {
  const touched: string[] = [];
  const taken = new Set(draft.archive.map((entry) => entry.job.id));
  const now = new Date().toISOString();
  const copyNote = (orig: string) => ({ at: now, text: `Crew sync from ${from || "crew"}: arrived as ${orig}` });

  for (const entry of incoming) {
    const jobId = entry.job.id;
    const locals = draft.archive.filter((item) => item.job.id === jobId).sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1));
    if (!locals.length) {
      group.added.push({ key: jobId, label: jobLabel(entry.job), sub: entry.job.serviceDate });
      if (on) {
        draft.archive.push(entry);
        taken.add(jobId);
        touched.push(jobId);
      }
      continue;
    }
    // Already here, under its own id or as a renamed copy from an earlier sync.
    const copyPrefix = `${jobId}-`;
    if (
      draft.archive.some(
        (item) =>
          item.savedAt === entry.savedAt &&
          (item.job.id === jobId || (item.job.id.startsWith(copyPrefix) && item.job.createdAt === entry.job.createdAt)),
      )
    ) {
      group.unchanged += 1;
      continue;
    }
    const local = locals[0];
    const addCopy = () => {
      const newId = uniqueJobId(jobId, taken);
      taken.add(newId);
      renames.set(jobId, newId);
      touched.push(newId);
      draft.archive.push({
        savedAt: entry.savedAt,
        job: { ...entry.job, id: newId, log: [...entry.job.log, copyNote(jobId)].slice(-300) },
      });
      return newId;
    };
    const replace = () => {
      draft.archive = draft.archive.filter((item) => item.job.id !== jobId);
      draft.archive.push({ savedAt: entry.savedAt, job: keepMedia(entry.job, local.job) });
      touched.push(jobId);
    };

    if (local.job.createdAt !== entry.job.createdAt) {
      // Two different jobs that happen to share a number (each phone counts on its own).
      const newId = on ? addCopy() : uniqueJobId(jobId, taken);
      group.added.push({ key: jobId, label: jobLabel(entry.job), sub: entry.job.serviceDate, renamedTo: newId });
      continue;
    }
    const incomingNewer = entry.savedAt > local.savedAt;
    if (mode === "auto") {
      if (incomingNewer) {
        group.changed.push({ key: jobId, label: jobLabel(entry.job), sub: entry.job.serviceDate });
        if (on) replace();
      } else {
        group.unchanged += 1;
      }
      continue;
    }
    group.conflicts.push({
      jobId,
      label: jobLabel(entry.job),
      sub: entry.job.serviceDate,
      localSavedAt: local.savedAt,
      incomingSavedAt: entry.savedAt,
      incomingNewer,
    });
    if (!on) continue;
    const choice = choices.conflicts[jobId] ?? "newest";
    if (choice === "both") addCopy();
    else if (incomingNewer) replace();
  }
  if (on) draft.archive.sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1));
  return touched;
}

function mergeAppointments(draft: Draft, incoming: Appointment[], group: DiffGroup, on: boolean, mode: "day" | "return", renames: Map<string, string>) {
  const detailFields: (keyof Appointment & string)[] = ["date", "time", "durationMin", "clientName", "clientPhone", "clientAddress", "termination", "note"];
  for (const raw of incoming) {
    const appt = { ...raw, jobId: raw.jobId ? (renames.get(raw.jobId) ?? raw.jobId) : null };
    const index = draft.appointments.findIndex((item) => item.id === appt.id);
    if (index < 0) {
      group.added.push({ key: appt.id, label: apptLabel(appt), changes: [{ field: "status", from: "", to: appt.status }] });
      if (on) draft.appointments.unshift(appt);
      continue;
    }
    const local = draft.appointments[index];
    const statusMoves = appt.status !== local.status && STATUS_RANK[appt.status] >= STATUS_RANK[local.status];
    const next: Appointment = { ...local };
    const changes: FieldChange[] = [];
    if (mode === "day") {
      changes.push(...fieldDiff(local, appt, detailFields));
      for (const field of detailFields) (next as Record<string, unknown>)[field] = appt[field];
    } else if (appt.jobId && appt.jobId !== local.jobId) {
      changes.push({ field: "jobId", from: show(local.jobId), to: appt.jobId });
      next.jobId = appt.jobId;
    }
    if (statusMoves) {
      changes.push({ field: "status", from: local.status, to: appt.status });
      next.status = appt.status;
    } else if (appt.status !== local.status) {
      group.skipped.push({ key: appt.id, label: apptLabel(local), changes: [{ field: "status", from: appt.status, to: local.status }] });
    }
    if (!changes.length) {
      if (appt.status === local.status) group.unchanged += 1;
      continue;
    }
    group.changed.push({ key: appt.id, label: apptLabel(local), changes });
    if (on) draft.appointments[index] = next;
  }
}

function mergeSimple<T extends { id: string }>(
  current: T[],
  incoming: T[],
  group: DiffGroup,
  on: boolean,
  fields: (keyof T & string)[],
  label: (item: T) => string,
  merge: (incoming: T, local: T) => T = (x) => x,
): T[] {
  let out = current;
  for (const item of incoming) {
    const index = out.findIndex((x) => x.id === item.id);
    if (index < 0) {
      group.added.push({ key: item.id, label: label(item) });
      if (on) out = [item, ...out];
      continue;
    }
    const changes = fieldDiff(out[index], item, fields);
    if (!changes.length) {
      group.unchanged += 1;
      continue;
    }
    group.changed.push({ key: item.id, label: label(item), changes });
    if (on) {
      const merged = merge(item, out[index]);
      out = out.map((x, i) => (i === index ? merged : x));
    }
  }
  return out;
}

function catalogName(itemId: string, extra: CustomCatalogItem[]) {
  const found = CATALOG.find((item) => item.id === itemId) ?? extra.find((item) => item.id === itemId);
  return found ? { en: found.name.en, he: found.name.he } : undefined;
}

function mergePriceBook(draft: Draft, bits: PriceBookBits, group: DiffGroup, on: boolean) {
  const s = draft.settings;
  const allCustom = [...bits.customCatalog, ...s.customCatalog];
  const keys = new Set([...Object.keys(s.priceBook), ...Object.keys(bits.priceBook)]);
  for (const key of keys) {
    const a = s.priceBook[key];
    const b = bits.priceBook[key];
    if (a === b) continue;
    const base = CATALOG.find((item) => item.id === key)?.price;
    group.changed.push({
      key: `price:${key}`,
      label: key,
      name: catalogName(key, allCustom),
      changes: [{ field: "price", from: show(a ?? base), to: show(b ?? base) }],
    });
  }
  for (const line of bits.customCatalog) {
    const local = s.customCatalog.find((item) => item.id === line.id);
    if (!local) group.added.push({ key: `line:${line.id}`, label: line.name.en, name: { en: line.name.en, he: line.name.he }, sub: show(line.price) });
    else if (JSON.stringify(local) !== JSON.stringify(line))
      group.changed.push({
        key: `line:${line.id}`,
        label: line.name.en,
        name: { en: line.name.en, he: line.name.he },
        changes: fieldDiff(local, line, ["price", "group"]),
      });
    else group.unchanged += 1;
  }
  const hiddenNow = new Set(s.hiddenCatalog);
  const hiddenNext = new Set(bits.hiddenCatalog);
  for (const key of new Set([...hiddenNow, ...hiddenNext])) {
    if (hiddenNow.has(key) === hiddenNext.has(key)) continue;
    group.changed.push({
      key: `hidden:${key}`,
      label: key,
      name: catalogName(key, allCustom),
      changes: [{ field: "hidden", from: hiddenNow.has(key) ? "yes" : "no", to: hiddenNext.has(key) ? "yes" : "no" }],
    });
  }
  if (on && hasWork(group)) {
    // Owner's lines win; lines only this phone has are kept so old jobs still price.
    const ownIds = new Set(bits.customCatalog.map((item) => item.id));
    draft.settings = {
      ...draft.settings,
      priceBook: { ...bits.priceBook },
      customCatalog: [...bits.customCatalog, ...s.customCatalog.filter((item) => !ownIds.has(item.id))],
      hiddenCatalog: [...bits.hiddenCatalog],
    };
  }
}

function mergeSafety(draft: Draft, items: { id: string; text: string }[], group: DiffGroup, on: boolean) {
  const now = draft.settings.safetyItems;
  if (!items.length) return;
  for (const item of items) {
    const local = now.find((x) => x.id === item.id);
    if (!local) group.added.push({ key: item.id, label: item.text });
    else if (local.text !== item.text) group.changed.push({ key: item.id, label: item.text, changes: [{ field: "text", from: local.text, to: item.text }] });
    else group.unchanged += 1;
  }
  for (const local of now) {
    if (!items.some((x) => x.id === local.id)) group.changed.push({ key: local.id, label: local.text, changes: [{ field: "removed", from: local.text, to: "—" }] });
  }
  if (on && hasWork(group)) draft.settings = { ...draft.settings, safetyItems: items.map((item) => ({ ...item })) };
}

function mergeBusiness(draft: Draft, bits: BusinessBits, group: DiffGroup, on: boolean) {
  const s = draft.settings;
  const changes: FieldChange[] = [];
  for (const field of BUSINESS_FIELDS) {
    if (s[field] === bits[field]) continue;
    if (field === "logo") changes.push({ field, from: s.logo ? "custom" : "built-in", to: bits.logo ? "custom" : "built-in" });
    else changes.push({ field, from: show(s[field]), to: show(bits[field]) });
  }
  if (!changes.length) {
    group.unchanged += 1;
    return;
  }
  group.changed.push({ key: "business", label: bits.businessName, changes });
  if (on) draft.settings = { ...draft.settings, ...bits };
}

function mergeNotes(draft: Draft, notes: ClientNote[], group: DiffGroup, on: boolean) {
  for (const note of notes) {
    const index = draft.clientNotes.findIndex((item) => item.key === note.key);
    const label = note.key.slice(2);
    if (index < 0) {
      group.added.push({ key: note.key, label, sub: note.note.slice(0, 80) });
      if (on) draft.clientNotes = [note, ...draft.clientNotes];
      continue;
    }
    const local = draft.clientNotes[index];
    const changes = fieldDiff(local, note, ["note", "tags", "doNotContact"]);
    if (!changes.length) {
      group.unchanged += 1;
    } else if (note.updatedAt > local.updatedAt) {
      group.changed.push({ key: note.key, label, changes });
      if (on) draft.clientNotes = draft.clientNotes.map((item, i) => (i === index ? note : item));
    } else {
      group.skipped.push({ key: note.key, label, changes });
    }
  }
}

function matchStock(stock: StockItem[], use: StockUse) {
  const sku = use.sku.trim().toLowerCase();
  const name = use.name.trim().toLowerCase();
  return (
    stock.find((item) => item.id === use.stockId) ??
    (sku ? stock.find((item) => item.sku.trim().toLowerCase() === sku) : undefined) ??
    (use.catalogId ? stock.find((item) => item.catalogId === use.catalogId) : undefined) ??
    (name ? stock.find((item) => item.name.trim().toLowerCase() === name) : undefined)
  );
}

function mergeStock(draft: Draft, uses: StockUse[], group: DiffGroup, on: boolean) {
  for (const use of uses) {
    const item = matchStock(draft.stock, use);
    if (!item) {
      group.skipped.push({ key: use.stockId, label: use.name || use.sku || use.stockId, sub: `-${use.qty}` });
      continue;
    }
    const next = Math.max(0, item.qty - use.qty);
    group.changed.push({ key: item.id, label: item.name, changes: [{ field: "qty", from: String(item.qty), to: String(next) }] });
    if (on) draft.stock = draft.stock.map((x) => (x.id === item.id ? { ...x, qty: next } : x));
  }
}

export type PackPreview = {
  pack: Pack;
  dropped: number;
  groups: DiffGroup[];
  /** When this same pack was applied here before (stock would be taken twice). */
  appliedAt: string | null;
};

/** Default group switches: everything on, except stock when the pack was applied before. */
export function defaultChoices(preview: PackPreview): MergeChoices {
  const groups: Partial<Record<GroupKey, boolean>> = {};
  for (const group of preview.groups) groups[group.key] = hasWork(group) && !(group.key === "stock" && preview.appliedAt);
  return { groups, conflicts: {} };
}

function plan(pack: Pack, choices: MergeChoices | null) {
  const state = useDvs.getState();
  const draft: Draft = {
    archive: [...state.archive],
    appointments: [...state.appointments],
    clientNotes: [...state.clientNotes],
    settings: state.settings,
    templates: [...state.templates],
    expenses: [...state.expenses],
    stock: [...state.stock],
    leads: [...state.leads],
  };
  const c: MergeChoices = choices ?? { groups: {}, conflicts: {} };
  const on = (key: GroupKey) => choices !== null && c.groups[key] === true;
  const groups: DiffGroup[] = [];
  const renames = new Map<string, string>();
  const historyIds: string[] = [];

  if (pack.kind === "day-pack") {
    const pb = emptyGroup("pricebook");
    mergePriceBook(draft, pack.priceBook, pb, on("pricebook"));
    groups.push(pb);
    if (pack.business) {
      const g = emptyGroup("business");
      mergeBusiness(draft, pack.business, g, on("business"));
      groups.push(g);
    }
    const tpl = emptyGroup("templates");
    draft.templates = mergeSimple(draft.templates, pack.templates, tpl, on("templates"), ["name", "body"], (t) => t.name);
    groups.push(tpl);
    const safety = emptyGroup("safety");
    mergeSafety(draft, pack.safetyItems, safety, on("safety"));
    groups.push(safety);
    const notes = emptyGroup("clientNotes");
    mergeNotes(draft, pack.clientNotes, notes, on("clientNotes"));
    groups.push(notes);
    const history = emptyGroup("history");
    historyIds.push(...mergeJobs(draft, pack.history, history, "auto", on("history"), c, renames, pack.from));
    groups.push(history);
    const appts = emptyGroup("appointments");
    mergeAppointments(draft, pack.appointments, appts, on("appointments"), "day", renames);
    groups.push(appts);
  } else {
    const jobs = emptyGroup("jobs");
    mergeJobs(draft, pack.jobs, jobs, "ask", on("jobs"), c, renames, pack.from);
    groups.push(jobs);
    const appts = emptyGroup("appointments");
    mergeAppointments(draft, pack.appointments, appts, on("appointments"), "return", renames);
    groups.push(appts);
    const exp = emptyGroup("expenses");
    draft.expenses = mergeSimple(
      draft.expenses,
      pack.expenses,
      exp,
      on("expenses"),
      ["date", "category", "amount", "vendor", "note"],
      (e) => `${e.date} · ${e.vendor || e.category} · $${e.amount.toFixed(2)}`,
      (incoming, local) => ({ ...incoming, receipt: incoming.receipt ?? local.receipt }),
    );
    groups.push(exp);
    const stock = emptyGroup("stock");
    mergeStock(draft, pack.stockUsed, stock, on("stock"));
    groups.push(stock);
    const leads = emptyGroup("leads");
    const remapped = pack.leads.map((lead) => (lead.jobId && renames.has(lead.jobId) ? { ...lead, jobId: renames.get(lead.jobId) ?? null } : lead));
    draft.leads = mergeSimple(
      draft.leads,
      remapped,
      leads,
      on("leads"),
      ["name", "phone", "address", "need", "status", "followUpOn", "value", "note"],
      (l) => `${l.name || l.phone || l.address || l.id}`,
      (incoming, local) => ({ ...incoming, jobId: incoming.jobId ?? local.jobId }),
    );
    groups.push(leads);
  }
  return { groups, draft, historyIds };
}

export function previewPack(valid: ValidPack): PackPreview {
  const { groups } = plan(valid.pack, null);
  return { pack: valid.pack, dropped: valid.dropped, groups, appliedAt: appliedBefore(valid.pack.id) };
}

export type ApplyResult = { added: number; changed: number; groups: Partial<Record<GroupKey, number>> };

/** Merge the chosen groups into the store. Never deletes a job, expense, lead or appointment. */
export function applyPack(pack: Pack, choices: MergeChoices): ApplyResult {
  const { groups, draft, historyIds } = plan(pack, choices);
  const result: ApplyResult = { added: 0, changed: 0, groups: {} };
  for (const group of groups) {
    if (!choices.groups[group.key]) continue;
    const n = group.added.length + group.changed.length + group.conflicts.length;
    if (!n) continue;
    result.groups[group.key] = n;
    result.added += group.added.length;
    result.changed += group.changed.length + group.conflicts.length;
  }
  syncCatalog(draft.settings);
  useDvs.setState({
    archive: draft.archive,
    appointments: draft.appointments,
    clientNotes: draft.clientNotes,
    settings: draft.settings,
    templates: draft.templates,
    expenses: draft.expenses,
    stock: draft.stock,
    leads: draft.leads,
  });
  if (pack.kind === "day-pack") rememberHistory(historyIds);
  logSync({ direction: "received", kind: pack.kind, peer: pack.from, packId: pack.id, counts: result.groups as Record<string, number> });
  return result;
}

/** Counts for the log when a pack is sent. */
export function packCounts(pack: Pack): Record<string, number> {
  if (pack.kind === "day-pack") {
    return { appointments: pack.appointments.length, clientNotes: pack.clientNotes.length, history: pack.history.length };
  }
  return {
    jobs: pack.jobs.length,
    appointments: pack.appointments.length,
    expenses: pack.expenses.length,
    stock: pack.stockUsed.length,
    leads: pack.leads.length,
  };
}

/** Number of days a range covers, inclusive. */
export const rangeDays = (range: DateRange) => {
  const a = Date.parse(`${range.from}T00:00:00`);
  const b = Date.parse(`${range.to}T00:00:00`);
  return Number.isFinite(a) && Number.isFinite(b) ? Math.round((b - a) / 86_400_000) + 1 : 0;
};

/** Keep the range sane: from <= to, and at most a quarter long. */
export function clampRange(range: DateRange): DateRange {
  const from = isoDate(range.from) ?? todayISO();
  let to = isoDate(range.to) ?? from;
  if (to < from) to = from;
  const max = addMonthsISO(from, 3);
  if (to > max) to = max;
  return { from, to };
}
