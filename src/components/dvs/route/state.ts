import { create } from "zustand";
import type { LatLng } from "@/lib/dvs/geo";

/**
 * Which day the route map is showing (null = closed), plus a few route
 * preferences kept on this device only: a home base to start and end the
 * day from, and the last position the phone reported.
 */
type RouteUi = {
  date: string | null;
  openRoute: (date: string) => void;
  closeRoute: () => void;
};

export const useRouteUi = create<RouteUi>()((set) => ({
  date: null,
  openRoute: (date) => set({ date }),
  closeRoute: () => set({ date: null }),
}));

/** Open the full-screen day map on `date` (YYYY-MM-DD) from anywhere. */
export function openRoute(date: string) {
  useRouteUi.getState().openRoute(date);
}

export type RoutePrefs = {
  /** Where the day starts (home, shop, storage unit). Empty = start at the first stop. */
  base: string;
  /** Count the drive back to base in miles and on the map. */
  roundTrip: boolean;
  /** Last fix from the phone, for "leave by" and ETAs while it's fresh. */
  lastFix: (LatLng & { at: number }) | null;
};

const PREFS_KEY = "dvs.route.v1";
const DEFAULT_PREFS: RoutePrefs = { base: "", roundTrip: true, lastFix: null };

function loadPrefs(): RoutePrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<RoutePrefs>;
    return {
      base: typeof parsed.base === "string" ? parsed.base : "",
      roundTrip: parsed.roundTrip !== false,
      lastFix:
        parsed.lastFix && Number.isFinite(parsed.lastFix.lat) && Number.isFinite(parsed.lastFix.lng) && Number.isFinite(parsed.lastFix.at)
          ? parsed.lastFix
          : null,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

type PrefsStore = RoutePrefs & { setPrefs: (partial: Partial<RoutePrefs>) => void };

export const useRoutePrefs = create<PrefsStore>()((set, get) => ({
  ...loadPrefs(),
  setPrefs: (partial) => {
    set(partial);
    const { base, roundTrip, lastFix } = get();
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({ base, roundTrip, lastFix }));
    } catch {
      /* private mode: prefs last for this session */
    }
  },
}));

/** A position this old still counts as "where I am" for ETAs. */
export const FIX_FRESH_MS = 30 * 60 * 1000;

export function freshFix(fix: RoutePrefs["lastFix"], now = Date.now()): LatLng | null {
  return fix && now - fix.at < FIX_FRESH_MS ? { lat: fix.lat, lng: fix.lng } : null;
}
