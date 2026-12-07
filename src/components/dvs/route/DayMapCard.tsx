import { ChevronRight, MapPinned } from "lucide-react";
import { useMemo } from "react";
import { cn } from "@/lib/cn";
import { todayISO } from "@/lib/dvs/calc";
import { LEAVE_BUFFER, legBetween } from "@/lib/dvs/geo";
import { startMinutes } from "@/lib/dvs/scheduling";
import { useDvs } from "@/lib/dvs/store";
import { useTx } from "@/lib/dvs/tx";
import { dayLabel } from "../schedule/common";
import { DayMap } from "./DayMap";
import { clock, milesText, routePath, routePins } from "./DayRoute";
import { useDayRoute } from "./model";
import { freshFix, openRoute, useRoutePrefs } from "./state";

/**
 * Small preview of a day's route for the Today screen or a side column:
 * stop count, estimated miles and the first leave-by time over a still map.
 * Uses only what's already known (cached lookups, job GPS pins); tapping it
 * opens the full map, which is where new addresses get looked up.
 */
export function DayMapCard({ date, className }: { date?: string; className?: string }) {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const day = date ?? todayISO();
  const route = useDayRoute(day);
  const roundTrip = useRoutePrefs((s) => s.roundTrip);
  const lastFix = useRoutePrefs((s) => s.lastFix);
  const pins = useMemo(() => routePins(route, lang), [route, lang]);
  const path = useMemo(() => routePath(route, roundTrip), [route, roundTrip]);

  const isToday = day === todayISO();
  const next = route.stops.find((s) => s.appt.id === route.nextId) ?? null;
  // Leave-by for the next stop: from base when the day hasn't started, else from where the phone last was.
  let leaveBy: number | null = null;
  if (next) {
    const timing = route.plan.stops.find((s) => s.id === next.appt.id);
    const me = isToday ? freshFix(lastFix) : null;
    if (me && next.point) leaveBy = startMinutes(next.appt) - legBetween(me, next.point).minutes - LEAVE_BUFFER;
    else if (timing?.leaveBy != null) leaveBy = timing.leaveBy;
  }
  const count = route.stops.length;
  const unknown = count - route.located.length;

  return (
    <button
      type="button"
      onClick={() => openRoute(day)}
      className={cn("group block w-full overflow-hidden rounded-2xl border border-line bg-surface text-start shadow-sm transition hover:border-accent/60", className)}
      aria-label={L("Open the day map", "פתח את מפת היום")}
    >
      <div className="relative h-36">
        {route.located.length ? (
          <DayMap still pins={pins} path={path} base={route.base} className="absolute inset-0" />
        ) : (
          <div className="absolute inset-0 grid place-items-center bg-[linear-gradient(135deg,var(--color-surface-2),var(--color-surface-3))]">
            <div className="flex flex-col items-center gap-1 text-muted">
              <MapPinned className="size-7 text-[#C2570B]" />
              <span className="text-xs font-semibold">
                {count ? L("Open to put the day on the map", "פתח כדי לשים את היום על המפה") : L("Nothing booked", "אין תורים")}
              </span>
            </div>
          </div>
        )}
        <span className="absolute top-2 left-2 rounded-full bg-[#1B365D] px-2.5 py-1 text-[11px] font-bold text-white shadow" dir="auto">
          {isToday ? L("Today's route", "המסלול של היום") : dayLabel(lang, day, "short")}
        </span>
      </div>
      <div className="flex items-center gap-3 px-3 py-2.5">
        <div className="grid min-w-0 flex-1 grid-cols-3 gap-2">
          <Figure label={L("Stops", "עצירות")} value={String(count)} />
          <Figure label={L("Miles", "מייל")} value={route.plan.miles > 0 ? `~${milesText(route.plan.miles)}` : "—"} />
          <Figure
            label={leaveBy !== null ? L("Leave by", "צא עד") : L("Next", "הבא")}
            value={leaveBy !== null ? clock(lang, Math.max(0, leaveBy)) : next ? clock(lang, startMinutes(next.appt)) : "—"}
            accent
          />
        </div>
        <ChevronRight className="size-5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 rtl:rotate-180" />
      </div>
      {unknown > 0 && route.located.length > 0 ? (
        <p className="-mt-1 px-3 pb-2 text-[11px] text-faint">{L("{n} more not on the map yet", "עוד {n} לא על המפה", { n: unknown })}</p>
      ) : null}
    </button>
  );
}

function Figure({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="min-w-0">
      <p className="truncate text-[10px] font-bold tracking-wide text-muted uppercase">{label}</p>
      <p dir="ltr" className={cn("truncate text-start font-mono text-base font-extrabold rtl:text-end", accent && "text-[#C2570B]")}>
        {value}
      </p>
    </div>
  );
}
