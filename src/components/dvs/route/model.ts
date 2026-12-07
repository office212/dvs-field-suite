import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { todayISO } from "@/lib/dvs/calc";
import {
  cachedPoint,
  canLookup,
  geocode,
  gpsIndex,
  locateAppointment,
  onGeoChange,
  timeline,
  type DayPlan,
  type LatLng,
  type PlanStop,
  type PointSource,
} from "@/lib/dvs/geo";
import { apptsOn, durationOf, holdsSlot, nowMinutes, startMinutes } from "@/lib/dvs/scheduling";
import { useDvs } from "@/lib/dvs/store";
import type { Appointment } from "@/lib/dvs/types";
import { useRoutePrefs } from "./state";

let geoVersion = 0;
const subscribeGeo = (fn: () => void) =>
  onGeoChange(() => {
    geoVersion++;
    fn();
  });

/** Re-render when a lookup lands in the cache. */
export function useGeoVersion() {
  return useSyncExternalStore(subscribeGeo, () => geoVersion);
}

export type RouteStop = {
  appt: Appointment;
  /** 1-based number on the pin and in the list. */
  n: number;
  point: LatLng | null;
  source: PointSource | null;
};

export type DayRoute = {
  date: string;
  stops: RouteStop[];
  located: RouteStop[];
  /** Stops with an address that isn't on the map yet. */
  unlocated: RouteStop[];
  base: LatLng | null;
  plan: DayPlan;
  /** The next stop still ahead today (first not done, not started yet). */
  nextId: string | null;
};

/** Stops that should be on a route: everything live on the day, in time order. */
export function routeAppts(appointments: Appointment[], date: string) {
  return apptsOn(appointments, date).filter(holdsSlot);
}

export function planStops(stops: RouteStop[], opts: { keepConfirmed: boolean; today: boolean }): PlanStop[] {
  const now = nowMinutes();
  return stops.map(({ appt, point }) => ({
    id: appt.id,
    point,
    start: startMinutes(appt),
    duration: durationOf(appt),
    // Done, started and past visits, and anything without a pin, stay where they are.
    fixed:
      !point ||
      appt.status === "done" ||
      appt.status === "enroute" ||
      (opts.keepConfirmed && appt.status === "confirmed") ||
      (opts.today && startMinutes(appt) <= now),
  }));
}

/** Everything the map and the card need about one day, from what's already known (no lookups). */
export function useDayRoute(date: string): DayRoute {
  const appointments = useDvs((s) => s.appointments);
  const archive = useDvs((s) => s.archive);
  const job = useDvs((s) => s.job);
  const baseAddress = useRoutePrefs((s) => s.base);
  const roundTrip = useRoutePrefs((s) => s.roundTrip);
  const version = useGeoVersion();

  return useMemo(() => {
    void version;
    const index = gpsIndex(archive, job);
    const stops: RouteStop[] = routeAppts(appointments, date).map((appt, i) => {
      const hit = locateAppointment(appt, index);
      return { appt, n: i + 1, point: hit?.point ?? null, source: hit?.source ?? null };
    });
    const base = baseAddress.trim() ? cachedPoint(baseAddress) : null;
    const plan = timeline(
      stops.map((s) => ({ id: s.appt.id, point: s.point, start: startMinutes(s.appt), duration: durationOf(s.appt), fixed: true })),
      base,
      { roundTrip },
    );
    const isToday = date === todayISO();
    const now = nowMinutes();
    const next = stops.find((s) => s.appt.status !== "done" && (!isToday || s.appt.status === "enroute" || startMinutes(s.appt) + durationOf(s.appt) > now));
    return {
      date,
      stops,
      located: stops.filter((s) => s.point),
      unlocated: stops.filter((s) => !s.point && s.appt.clientAddress.trim()),
      base,
      plan,
      nextId: next?.appt.id ?? null,
    };
  }, [appointments, archive, job, date, baseAddress, roundTrip, version]);
}

export type LookupProgress = {
  running: boolean;
  total: number;
  done: number;
  /** Addresses the geocoder had no answer for (cached as such for 7 days). */
  missing: number;
  offline: boolean;
  paused: boolean;
};

const IDLE: LookupProgress = { running: false, total: 0, done: 0, missing: 0, offline: false, paused: false };

/**
 * Looks up the day's unknown addresses (and the home base), one per second,
 * while the map is open. Called only from the open map: that's the explicit
 * action the Nominatim policy asks for. Closing the map stops the queue.
 */
export function useLocateStops(route: DayRoute, active: boolean) {
  const baseAddress = useRoutePrefs((s) => s.base);
  const [progress, setProgress] = useState<LookupProgress>(IDLE);
  const [attempt, setAttempt] = useState(0);
  const pending = route.unlocated
    .map((s) => s.appt.clientAddress.trim())
    .concat(baseAddress.trim() && !route.base ? [baseAddress.trim()] : []);
  const wanted = [...new Set(pending)].filter((address) => canLookup(address));
  const wantedRef = useRef(wanted);
  wantedRef.current = wanted;
  const hasWork = wanted.length > 0;

  useEffect(() => {
    // Snapshot the list once per open/day/retry, so results landing (which
    // shrink the list) don't restart the queue.
    const list = wantedRef.current;
    if (!active || list.length === 0) return;
    const controller = new AbortController();
    let cancelled = false;
    setProgress({ running: true, total: list.length, done: 0, missing: 0, offline: false, paused: false });
    void (async () => {
      let missing = 0;
      let offline = false;
      let paused = false;
      for (let i = 0; i < list.length; i++) {
        const { result } = await geocode(list[i], controller.signal);
        if (cancelled) return;
        if (result === "missing") missing++;
        if (result === "offline") offline = true;
        if (result === "paused") paused = true;
        setProgress({ running: i < list.length - 1 && !paused, total: list.length, done: i + 1, missing, offline, paused });
        if (paused) break;
      }
      if (!cancelled) setProgress((p) => ({ ...p, running: false }));
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [active, route.date, baseAddress, attempt, hasWork]);

  return { progress, retry: () => setAttempt((n) => n + 1), waiting: wanted.length };
}

/** One-shot position from the phone, saved as the last fix. */
export function locateMe(): Promise<LatLng> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) {
      reject(new Error("unsupported"));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const point = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        useRoutePrefs.getState().setPrefs({ lastFix: { ...point, at: Date.now() } });
        resolve(point);
      },
      (error) => reject(error),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  });
}
