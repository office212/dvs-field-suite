import { clientKey } from "./calc";
import type { Appointment, Job, SavedJob } from "./types";

/*
 * Geography for the day map: address lookup through OpenStreetMap Nominatim,
 * straight-line distances, rough drive estimates and a small route optimizer.
 *
 * Nominatim is a free community service with a strict usage policy
 * (https://operations.osmfoundation.org/policies/nominatim/), so lookups here:
 *  - run one at a time, at most one request per second, from a single queue;
 *  - are cached forever in localStorage, keyed by a normalized address;
 *  - never repeat an address that came back empty within 7 days;
 *  - only start from an explicit action (opening the map), never in the background;
 *  - stop for a while if the server says we're asking too much (429 / 403).
 * The map shows "© OpenStreetMap contributors" wherever these results appear.
 */

export type LatLng = { lat: number; lng: number };

export const NOMINATIM_ATTRIBUTION = "Geocoding © OpenStreetMap contributors (Nominatim)";
export const OSM_COPYRIGHT_URL = "https://www.openstreetmap.org/copyright";

const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";
const CACHE_KEY = "dvs.geo.v1";
const MIN_GAP_MS = 1100;
const RETRY_FAILED_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
const BACKOFF_MS = 10 * 60 * 1000;
/** Rough box around NYC and north Jersey, passed as a hint (not a limit) so "Main St" lands nearby. */
const VIEWBOX = "-74.75,40.95,-73.65,39.95";

/* ------------------------------------------------------------------ */
/* Address keys                                                        */
/* ------------------------------------------------------------------ */

const WORDS: Record<string, string> = {
  street: "st",
  avenue: "ave",
  av: "ave",
  road: "rd",
  boulevard: "blvd",
  parkway: "pkwy",
  place: "pl",
  drive: "dr",
  lane: "ln",
  court: "ct",
  terrace: "ter",
  highway: "hwy",
  north: "n",
  south: "s",
  east: "e",
  west: "w",
  "new york": "ny",
  "new jersey": "nj",
};

/** Apartment / unit / floor bits confuse the geocoder and don't move the pin. */
function stripUnit(address: string) {
  return address
    .replace(/(?:\s*,)?\s+(?:apt|apartment|unit|suite|ste|fl|floor)\.?\s+[\w-]+\b/gi, "")
    .replace(/(?:\s*,)?\s*#\s*[\w-]+/g, "")
    .replace(/\s+,/g, ",")
    .trim();
}

/** What a lookup is cached under: lower case, units dropped, common words shortened. */
export function normalizeAddress(address: string) {
  let s = stripUnit(address).toLowerCase();
  s = s.replace(/[.,#]/g, " ").replace(/\s+/g, " ").trim();
  s = s.replace(/\s*\b(usa|united states( of america)?)$/, "");
  for (const [long, short] of Object.entries(WORDS)) s = s.replace(new RegExp(`\\b${long}\\b`, "g"), short);
  return s.trim();
}

/* ------------------------------------------------------------------ */
/* Cache                                                               */
/* ------------------------------------------------------------------ */

export type GeoEntry = {
  /** Last time this address was looked up (ms). */
  at: number;
  ok: boolean;
  lat?: number;
  lng?: number;
  /** "osm" from Nominatim, "manual" when the tech pinned it from the phone's location. */
  src: "osm" | "manual";
  label?: string;
};

type GeoCache = Record<string, GeoEntry>;
let memory: GeoCache | null = null;

function readCache(): GeoCache {
  if (memory) return memory;
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : {};
    memory = parsed && typeof parsed === "object" ? (parsed as GeoCache) : {};
  } catch {
    memory = {};
  }
  return memory;
}

function writeCache(key: string, entry: GeoEntry) {
  const cache = readCache();
  cache[key] = entry;
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    /* storage full or blocked: the in-memory copy still serves this session */
  }
  for (const fn of listeners) fn();
}

const listeners = new Set<() => void>();
/** Fires whenever a lookup lands in the cache, so open maps can redraw. */
export function onGeoChange(fn: () => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

export function cachedEntry(address: string): GeoEntry | null {
  const key = normalizeAddress(address);
  return key ? (readCache()[key] ?? null) : null;
}

export function cachedPoint(address: string): LatLng | null {
  const entry = cachedEntry(address);
  return entry?.ok && Number.isFinite(entry.lat) && Number.isFinite(entry.lng) ? { lat: entry.lat!, lng: entry.lng! } : null;
}

/** Whether a lookup for this address is allowed now (never looked up, or failed over 7 days ago). */
export function canLookup(address: string, now = Date.now()) {
  const key = normalizeAddress(address);
  if (!key) return false;
  const entry = readCache()[key];
  if (!entry) return true;
  return !entry.ok && now - entry.at > RETRY_FAILED_AFTER_MS;
}

/** Pin an address by hand (from the phone's GPS while standing there). */
export function setManualPoint(address: string, point: LatLng) {
  const key = normalizeAddress(address);
  if (!key) return;
  writeCache(key, { at: Date.now(), ok: true, lat: round6(point.lat), lng: round6(point.lng), src: "manual" });
}

/** For tests and the console: put a known point in the cache without asking anyone. */
export function primeGeoCache(entries: Record<string, LatLng | null>) {
  for (const [address, point] of Object.entries(entries)) {
    const key = normalizeAddress(address);
    if (!key) continue;
    writeCache(key, point ? { at: Date.now(), ok: true, lat: point.lat, lng: point.lng, src: "osm" } : { at: Date.now(), ok: false, src: "osm" });
  }
}

const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

/* ------------------------------------------------------------------ */
/* Nominatim queue                                                     */
/* ------------------------------------------------------------------ */

let chain: Promise<unknown> = Promise.resolve();
let lastRequestAt = 0;
let pausedUntil = 0;
const inflight = new Map<string, { job: Promise<LatLng | null>; signal?: AbortSignal }>();

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

class Aborted extends Error {}

/** Runs `fn` after every earlier request, at least MIN_GAP_MS after the last one started. */
function enqueue<T>(fn: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  const run = chain.then(async () => {
    if (signal?.aborted) throw new Aborted();
    const wait = lastRequestAt + MIN_GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    if (signal?.aborted) throw new Aborted();
    lastRequestAt = Date.now();
    return fn();
  });
  chain = run.catch(() => undefined);
  return run;
}

export type LookupResult = "found" | "missing" | "skipped" | "offline" | "paused";

/**
 * Look one address up, honoring the cache and the queue. Network trouble is
 * not cached (so it's retried next time the map opens); "no result" is.
 */
export async function geocode(address: string, signal?: AbortSignal): Promise<{ point: LatLng | null; result: LookupResult }> {
  const key = normalizeAddress(address);
  const cached = cachedPoint(address);
  if (cached) return { point: cached, result: "found" };
  if (!key || !canLookup(address)) return { point: null, result: "skipped" };
  if (Date.now() < pausedUntil) return { point: null, result: "paused" };
  if (typeof navigator !== "undefined" && navigator.onLine === false) return { point: null, result: "offline" };

  // Share a lookup already queued for the same address, unless whoever queued it gave up.
  const shared = inflight.get(key);
  let job = shared && !shared.signal?.aborted ? shared.job : undefined;
  if (!job) {
    job = enqueue(async () => {
      if (Date.now() < pausedUntil) throw new Error("paused");
      const params = new URLSearchParams({
        format: "jsonv2",
        limit: "1",
        countrycodes: "us",
        viewbox: VIEWBOX,
        q: stripUnit(address),
      });
      const res = await fetch(`${NOMINATIM_URL}?${params.toString()}`, {
        headers: { Accept: "application/json", "Accept-Language": "en" },
        signal,
      });
      if (res.status === 429 || res.status === 403) {
        pausedUntil = Date.now() + BACKOFF_MS;
        throw new Error("paused");
      }
      if (!res.ok) throw new Error(`http ${res.status}`);
      const rows = (await res.json()) as { lat?: string; lon?: string; display_name?: string }[];
      const row = Array.isArray(rows) ? rows[0] : undefined;
      const lat = Number(row?.lat);
      const lng = Number(row?.lon);
      if (row && Number.isFinite(lat) && Number.isFinite(lng)) {
        writeCache(key, { at: Date.now(), ok: true, lat: round6(lat), lng: round6(lng), src: "osm", label: row.display_name?.slice(0, 160) });
        return { lat: round6(lat), lng: round6(lng) };
      }
      writeCache(key, { at: Date.now(), ok: false, src: "osm" });
      return null;
    }, signal);
    const entry = { job, signal };
    inflight.set(key, entry);
    void job.finally(() => inflight.get(key) === entry && inflight.delete(key)).catch(() => undefined);
  }

  try {
    const point = await job;
    return { point, result: point ? "found" : "missing" };
  } catch (error) {
    if (error instanceof Aborted || (error instanceof DOMException && error.name === "AbortError")) return { point: null, result: "skipped" };
    if (error instanceof Error && error.message === "paused") return { point: null, result: "paused" };
    return { point: null, result: "offline" };
  }
}

/* ------------------------------------------------------------------ */
/* Where each appointment is                                           */
/* ------------------------------------------------------------------ */

export type PointSource = "gps" | "osm" | "manual";

/**
 * Index of GPS pins the tech saved on past jobs, by appointment link, client
 * and address. A pin taken in the driveway beats any geocoder.
 */
export function gpsIndex(archive: SavedJob[], current?: Job) {
  const byJob = new Map<string, LatLng>();
  const byKey = new Map<string, LatLng>();
  const jobs = [...(current ? [current] : []), ...archive.map((entry) => entry.job)];
  // Oldest first so the newest pin for a client wins.
  for (const job of [...jobs].reverse()) {
    if (!job.gps || !Number.isFinite(job.gps.lat) || !Number.isFinite(job.gps.lng)) continue;
    const point = { lat: job.gps.lat, lng: job.gps.lng };
    byJob.set(job.id, point);
    if (job.apptId) byJob.set(`appt:${job.apptId}`, point);
    const ck = clientKey(job);
    if (ck) byKey.set(ck, point);
    const addr = normalizeAddress(job.clientAddress);
    if (addr) byKey.set(`addr:${addr}`, point);
  }
  return { byJob, byKey };
}

export type GpsIndex = ReturnType<typeof gpsIndex>;

export function locateAppointment(appt: Appointment, index: GpsIndex): { point: LatLng; source: PointSource } | null {
  const fromJob = (appt.jobId && index.byJob.get(appt.jobId)) || index.byJob.get(`appt:${appt.id}`);
  if (fromJob) return { point: fromJob, source: "gps" };
  const addr = normalizeAddress(appt.clientAddress);
  // Same address first: a phone number can follow a landlord across buildings.
  const sameAddress = addr ? index.byKey.get(`addr:${addr}`) : undefined;
  if (sameAddress) return { point: sameAddress, source: "gps" };
  const byClient = index.byKey.get(clientKey(appt));
  if (byClient && !addr) return { point: byClient, source: "gps" };
  const entry = cachedEntry(appt.clientAddress);
  if (entry?.ok && Number.isFinite(entry.lat) && Number.isFinite(entry.lng)) return { point: { lat: entry.lat!, lng: entry.lng! }, source: entry.src };
  return null;
}

/* ------------------------------------------------------------------ */
/* Distance and drive time                                             */
/* ------------------------------------------------------------------ */

const EARTH_MILES = 3958.8;
/** Streets don't go in straight lines; this turns crow-flies into a fair road distance. */
export const ROAD_FACTOR = 1.3;
/** Minutes per road mile: NYC traffic, and the rest of the area (suburban NJ). */
export const NYC_MIN_PER_MILE = 2.2;
export const SUBURB_MIN_PER_MILE = 1.6;
/** Finding parking and walking to the door. */
export const PARK_MINUTES = 3;

export function haversineMiles(a: LatLng, b: LatLng) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_MILES * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The five boroughs, roughly. */
export function inNyc(p: LatLng) {
  return p.lat > 40.49 && p.lat < 40.92 && p.lng > -74.26 && p.lng < -73.69;
}

export type Leg = { miles: number; minutes: number };

/** Estimated road miles and drive minutes between two points. An estimate, not a routing engine. */
export function legBetween(a: LatLng, b: LatLng): Leg {
  const miles = haversineMiles(a, b) * ROAD_FACTOR;
  if (miles < 0.05) return { miles: 0, minutes: 0 };
  const rate = inNyc(a) || inNyc(b) ? NYC_MIN_PER_MILE : SUBURB_MIN_PER_MILE;
  return { miles, minutes: Math.round(miles * rate + PARK_MINUTES) };
}

/* ------------------------------------------------------------------ */
/* Planning a day                                                      */
/* ------------------------------------------------------------------ */

export type PlanStop = {
  id: string;
  point: LatLng | null;
  /** Scheduled start, minutes after midnight. */
  start: number;
  duration: number;
  /** Fixed stops keep their time; the optimizer may move the rest. */
  fixed: boolean;
};

export type TimedStop = {
  id: string;
  /** Leg from the previous located stop (or the origin); null for the first stop with no origin, or no pin. */
  leg: Leg | null;
  /** Start used for this plan (the booked time, or a suggested one). */
  start: number;
  /** When to pull away from the previous place to make `start` (null when unknown). */
  leaveBy: number | null;
  /** Estimated arrival if you leave right when the previous visit ends. */
  arrive: number | null;
  /** Minutes the previous visit plus the drive run past this start. */
  lateBy: number;
};

export type DayPlan = {
  stops: TimedStop[];
  miles: number;
  driveMinutes: number;
  /** Leg back to the origin at the end of the day, when asked for. */
  home: Leg | null;
  lateStops: number;
};

/** Minutes of slack added before each leave-by time. */
export const LEAVE_BUFFER = 5;

const ceil5 = (n: number) => Math.ceil(n / 5) * 5;

/**
 * Times for stops in the given order. Booked times are kept as they are; the
 * plan only adds legs, leave-by times and lateness on top.
 */
export function timeline(order: PlanStop[], origin: LatLng | null, opts: { roundTrip?: boolean } = {}): DayPlan {
  let prevPoint = origin;
  let prevEnd: number | null = null;
  let miles = 0;
  let driveMinutes = 0;
  let lateStops = 0;
  const stops: TimedStop[] = order.map((stop) => {
    const leg = stop.point && prevPoint ? legBetween(prevPoint, stop.point) : null;
    if (leg) {
      miles += leg.miles;
      driveMinutes += leg.minutes;
    }
    const leaveBy = leg ? stop.start - leg.minutes - LEAVE_BUFFER : null;
    const arrive = prevEnd !== null ? prevEnd + (leg?.minutes ?? 0) : null;
    const lateBy = arrive !== null ? Math.max(0, arrive - stop.start) : 0;
    if (lateBy > 0) lateStops++;
    if (stop.point) prevPoint = stop.point;
    prevEnd = stop.start + stop.duration;
    return { id: stop.id, leg, start: stop.start, leaveBy, arrive, lateBy };
  });
  const home = opts.roundTrip && origin && prevPoint && prevPoint !== origin ? legBetween(prevPoint, origin) : null;
  if (home) {
    miles += home.miles;
    driveMinutes += home.minutes;
  }
  return { stops, miles, driveMinutes, home, lateStops };
}

/**
 * Walk an order the way the day would go: fixed stops start at their time
 * (late if the drive doesn't allow it), flexible ones as soon as you arrive,
 * rounded to five minutes and never before the day's first start.
 */
function simulate(order: PlanStop[], origin: LatLng | null, dayStart: number) {
  let t = dayStart;
  let prev = origin;
  let drive = 0;
  let late = 0;
  const starts: number[] = [];
  order.forEach((stop, i) => {
    const leg = stop.point && prev ? legBetween(prev, stop.point) : { miles: 0, minutes: 0 };
    drive += leg.minutes;
    // You leave in time for the first stop, so it starts on time; its drive still counts.
    const arrive = i === 0 ? (stop.fixed ? stop.start : dayStart) : t + leg.minutes;
    let begin: number;
    if (stop.fixed) {
      begin = Math.max(arrive, stop.start);
      late += Math.max(0, arrive - stop.start);
    } else {
      begin = Math.max(dayStart, ceil5(arrive));
    }
    starts.push(begin);
    t = begin + stop.duration;
    if (stop.point) prev = stop.point;
  });
  // Drive time matters most, running late on a promised time a lot more, then finishing earlier.
  const cost = drive + late * 12 + (t - dayStart) * 0.15;
  return { cost, starts, drive, late, finish: t };
}

function fixedOrderOk(order: PlanStop[]) {
  let last = -1;
  for (const stop of order) {
    if (!stop.fixed) continue;
    if (stop.start < last) return false;
    last = stop.start;
  }
  return true;
}

/** Greedy start: always drive to the nearest stop you're allowed to take next. */
function nearestNeighbor(stops: PlanStop[], origin: LatLng | null) {
  const left = [...stops];
  const order: PlanStop[] = [];
  const fixedQueue = stops.filter((s) => s.fixed).sort((a, b) => a.start - b.start);
  let here = origin;
  while (left.length) {
    const nextFixed = fixedQueue.find((s) => left.includes(s));
    const allowed = left.filter((s) => !s.fixed || s === nextFixed);
    let pick = allowed[0];
    if (here) {
      let best = Infinity;
      for (const s of allowed) {
        const d = s.point ? haversineMiles(here, s.point) : Infinity;
        if (d < best) {
          best = d;
          pick = s;
        }
      }
    } else {
      // No starting point: begin with the earliest booking.
      pick = [...allowed].sort((a, b) => a.start - b.start)[0];
    }
    order.push(pick);
    left.splice(left.indexOf(pick), 1);
    if (pick.point) here = pick.point;
  }
  return order;
}

export type Optimized = {
  /** Stop ids in the suggested order. */
  order: string[];
  /** Suggested start for each stop id (unchanged when there's nothing better). */
  times: Record<string, number>;
  /** False when the booked order is already as good as anything found. */
  improved: boolean;
  before: { miles: number; driveMinutes: number; late: number };
  after: { miles: number; driveMinutes: number; late: number };
};

function milesOf(order: PlanStop[], origin: LatLng | null) {
  let prev = origin;
  let miles = 0;
  for (const stop of order) {
    if (stop.point && prev) miles += legBetween(prev, stop.point).miles;
    if (stop.point) prev = stop.point;
  }
  return miles;
}

/**
 * Nearest-neighbor start, then 2-opt and single-stop moves until nothing
 * improves. Fixed stops never trade places with each other, so a promised
 * 9 AM still comes before a promised 1 PM. Flexible stops get new times as
 * the drive allows. `stops` should come in booked (time) order.
 */
export function optimizeOrder(stops: PlanStop[], origin: LatLng | null): Optimized {
  const dayStart = stops.length ? Math.min(...stops.map((s) => s.start)) : 0;
  // The day as booked: every time kept.
  const booked = simulate(
    stops.map((s) => ({ ...s, fixed: true })),
    origin,
    dayStart,
  );
  const evaluate = (order: PlanStop[]) => (fixedOrderOk(order) ? simulate(order, origin, dayStart).cost : Infinity);

  let best = nearestNeighbor(stops, origin);
  let bestCost = evaluate(best);
  const asIs = evaluate(stops);
  if (asIs <= bestCost) {
    best = [...stops];
    bestCost = asIs;
  }

  const n = best.length;
  let improved = true;
  let rounds = 0;
  while (improved && rounds++ < 60) {
    improved = false;
    // 2-opt: reverse a run of stops.
    for (let i = 0; i < n - 1; i++) {
      for (let k = i + 1; k < n; k++) {
        const next = [...best.slice(0, i), ...best.slice(i, k + 1).reverse(), ...best.slice(k + 1)];
        const cost = evaluate(next);
        if (cost < bestCost - 0.01) {
          best = next;
          bestCost = cost;
          improved = true;
        }
      }
    }
    // Or-opt: pick one stop up and drop it somewhere else.
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const next = [...best];
        const [moved] = next.splice(i, 1);
        next.splice(j, 0, moved);
        const cost = evaluate(next);
        if (cost < bestCost - 0.01) {
          best = next;
          bestCost = cost;
          improved = true;
        }
      }
    }
  }

  const result = simulate(best, origin, dayStart);
  const before = { miles: milesOf(stops, origin), driveMinutes: booked.drive, late: booked.late };
  const after = { miles: milesOf(best, origin), driveMinutes: result.drive, late: result.late };
  const sameOrder = best.every((stop, i) => stop.id === stops[i].id);
  // Only worth moving clients for: real miles saved, or fewer late arrivals.
  const better = !sameOrder && (before.driveMinutes - after.driveMinutes >= 3 || after.late + 5 < before.late);
  const times: Record<string, number> = {};
  if (better) best.forEach((stop, i) => (times[stop.id] = stop.fixed ? stop.start : result.starts[i]));
  else stops.forEach((stop) => (times[stop.id] = stop.start));
  return {
    order: (better ? best : stops).map((s) => s.id),
    times,
    improved: better,
    before,
    after: better ? after : before,
  };
}

/* ------------------------------------------------------------------ */
/* Web Mercator, shared by the tile map and the offline schematic      */
/* ------------------------------------------------------------------ */

export const TILE_SIZE = 256;

/** World pixel coordinates at zoom `z`. */
export function project(p: LatLng, z: number) {
  const scale = TILE_SIZE * 2 ** z;
  const sin = Math.sin((Math.max(-85, Math.min(85, p.lat)) * Math.PI) / 180);
  return {
    x: ((p.lng + 180) / 360) * scale,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale,
  };
}

export function unproject(x: number, y: number, z: number): LatLng {
  const scale = TILE_SIZE * 2 ** z;
  const lng = (x / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / scale;
  return { lat: (180 / Math.PI) * Math.atan(Math.sinh(n)), lng };
}

/** Highest zoom (≤ maxZoom) where every point fits in width×height with `pad` pixels to spare. */
export function fitBounds(points: LatLng[], width: number, height: number, pad = 48, maxZoom = 15) {
  if (points.length === 0) return { center: { lat: 40.6, lng: -74.05 }, zoom: 10 };
  const lats = points.map((p) => p.lat);
  const lngs = points.map((p) => p.lng);
  const sw = { lat: Math.min(...lats), lng: Math.min(...lngs) };
  const ne = { lat: Math.max(...lats), lng: Math.max(...lngs) };
  let zoom = maxZoom;
  for (; zoom > 3; zoom--) {
    const a = project(sw, zoom);
    const b = project(ne, zoom);
    if (Math.abs(b.x - a.x) <= Math.max(40, width - pad * 2) && Math.abs(a.y - b.y) <= Math.max(40, height - pad * 2)) break;
  }
  const a = project(sw, zoom);
  const b = project(ne, zoom);
  return { center: unproject((a.x + b.x) / 2, (a.y + b.y) / 2, zoom), zoom };
}

// Dev only: window.__dvsGeo.primeGeoCache({ "12 Main St, Staten Island, NY": { lat: 40.6, lng: -74.1 } })
if (import.meta.env.DEV && typeof window !== "undefined") {
  (window as unknown as { __dvsGeo?: unknown }).__dvsGeo = { primeGeoCache, normalizeAddress, optimizeOrder, legBetween };
}
