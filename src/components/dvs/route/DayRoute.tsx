import {
  AlertTriangle,
  Car,
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  Home,
  Loader2,
  MapPinned,
  Navigation,
  Phone,
  Route as RouteIcon,
  Settings2,
  Sparkles,
  X,
} from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useReducer, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { useBackLayer } from "@/lib/dvs/backstack";
import { todayISO } from "@/lib/dvs/calc";
import { legBetween, NOMINATIM_ATTRIBUTION, NYC_MIN_PER_MILE, optimizeOrder, setManualPoint, SUBURB_MIN_PER_MILE, type LatLng } from "@/lib/dvs/geo";
import { mileageExpense } from "@/lib/dvs/ledger";
import {
  addDaysISO,
  durationOf,
  fromMinutes,
  MAX_ROUTE_WAYPOINTS,
  routeUrl,
  startMinutes,
  telUrl,
  wazeUrl,
} from "@/lib/dvs/scheduling";
import { smsUrl, whatsappUrl } from "@/lib/dvs/share";
import { buzz, useDvs } from "@/lib/dvs/store";
import { useTx } from "@/lib/dvs/tx";
import type { Appointment, UiLang } from "@/lib/dvs/types";
import { onMyWayText } from "../home/OnMyWay";
import { dayLabel, statusLabel, STATUS_DOT, timeLabel } from "../schedule/common";
import { Badge, Btn, controlClass, Toggle } from "../ui";
import { DayMap, type MapPin } from "./DayMap";
import { locateMe, planStops, useDayRoute, useLocateStops, type DayRoute, type RouteStop } from "./model";
import { freshFix, useRoutePrefs, useRouteUi } from "./state";

/* ------------------------------------------------------------------ */
/* Mount point                                                         */
/* ------------------------------------------------------------------ */

// Only one mounted <RouteSheets /> draws, so it's safe to mount it in App and on a screen.
const owners: symbol[] = [];
const ownerSubs = new Set<() => void>();

function useSingleOwner() {
  const [id] = useState(() => Symbol("route-sheets"));
  const [, force] = useReducer((n: number) => n + 1, 0);
  useLayoutEffect(() => {
    ownerSubs.add(force);
    owners.push(id);
    ownerSubs.forEach((fn) => fn());
    return () => {
      ownerSubs.delete(force);
      owners.splice(owners.indexOf(id), 1);
      ownerSubs.forEach((fn) => fn());
    };
  }, [id]);
  return owners[0] === id;
}

/** Mount once (App.tsx). Opens with openRoute(date) from anywhere. */
export function RouteSheets() {
  const owner = useSingleOwner();
  const date = useRouteUi((s) => s.date);
  if (!owner || !date) return null;
  // Portal to <body>: screens animate with transforms, which would trap a fixed overlay.
  return createPortal(<DayRouteSheet date={date} />, document.body);
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

export function clock(lang: UiLang, minutes: number) {
  return timeLabel(lang, fromMinutes(minutes));
}

export function milesText(miles: number) {
  return miles >= 10 ? miles.toFixed(0) : miles.toFixed(1);
}

export function minutesText(lang: UiLang, minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (lang === "he") return h ? `${h} ש׳ ${m ? `${m} ד׳` : ""}`.trim() : `${m} ד׳`;
  return h ? `${h}h ${m ? `${m}m` : ""}`.trim() : `${m} min`;
}

function googleDirections(address: string) {
  const params = new URLSearchParams({ api: "1", destination: address, travelmode: "driving" });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

/** Pins in list order, with the right color for where each visit stands. */
export function routePins(route: DayRoute, lang: UiLang): MapPin[] {
  const late = new Set(route.plan.stops.filter((s) => s.lateBy > 0).map((s) => s.id));
  return route.located.map((stop) => ({
    id: stop.appt.id,
    point: stop.point!,
    label: `${stop.n} ${stop.appt.clientName || stop.appt.clientAddress} ${timeLabel(lang, stop.appt.time)}`,
    tone: stop.appt.status === "done" ? "done" : stop.appt.id === route.nextId ? "next" : late.has(stop.appt.id) ? "late" : "plain",
  }));
}

export function routePath(route: DayRoute, roundTrip: boolean): LatLng[] {
  const pts = route.located.map((s) => s.point!);
  if (!route.base || pts.length === 0) return pts;
  return [route.base, ...pts, ...(roundTrip ? [route.base] : [])];
}

/* ------------------------------------------------------------------ */
/* The sheet                                                           */
/* ------------------------------------------------------------------ */

function DayRouteSheet({ date }: { date: string }) {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const close = useRouteUi((s) => s.closeRoute);
  const openRoute = useRouteUi((s) => s.openRoute);
  const roundTrip = useRoutePrefs((s) => s.roundTrip);
  const lastFix = useRoutePrefs((s) => s.lastFix);
  useBackLayer(true, close);

  const route = useDayRoute(date);
  const { progress, retry, waiting } = useLocateStops(route, true);
  const [selected, setSelected] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [panel, setPanel] = useState<null | "optimize" | "miles" | "settings">(null);
  const me = freshFix(lastFix);

  useEffect(() => {
    setSelected(null);
    setPanel(null);
  }, [date]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  const pins = useMemo(() => routePins(route, lang), [route, lang]);
  const path = useMemo(() => routePath(route, roundTrip), [route, roundTrip]);

  const findMe = async () => {
    setLocating(true);
    try {
      await locateMe();
    } catch {
      toast.error(L("Couldn't get your location. Check location permission.", "לא הצלחתי לקבל מיקום. בדוק הרשאת מיקום."));
    } finally {
      setLocating(false);
    }
  };

  const today = todayISO();
  const tomorrow = addDaysISO(today, 1);
  const isToday = date === today;
  const firstLeave = route.plan.stops[0]?.leaveBy ?? null;
  const firstStart = route.stops[0] ? startMinutes(route.stops[0].appt) : null;
  const lastStop = route.stops[route.stops.length - 1];
  const finish = lastStop ? startMinutes(lastStop.appt) + durationOf(lastStop.appt) : null;

  const remaining = route.stops.filter((s) => s.appt.status !== "done" && s.appt.clientAddress.trim());
  const base = useRoutePrefs((s) => s.base).trim();
  const mapsUrl = (() => {
    const stops = remaining.map((s) => s.appt.clientAddress);
    if (stops.length === 0) return null;
    const tail = base && roundTrip ? [base] : [];
    if (isToday) return routeUrl([...stops, ...tail], true);
    return routeUrl(base ? [base, ...stops, ...tail] : stops, false);
  })();

  return (
    <div className="no-print fixed inset-0 z-[60] flex flex-col bg-bg" role="dialog" aria-modal="true" aria-label={L("Day map", "מפת היום")}>
      {/* Header */}
      <header className="flex flex-wrap items-center gap-2 border-b border-line bg-surface px-3 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] sm:px-4">
        <button type="button" onClick={close} aria-label={L("Close", "סגור")} className="grid size-11 shrink-0 place-items-center rounded-lg text-muted hover:text-fg">
          <X className="size-5" />
        </button>
        <div className="min-w-[11rem] flex-1">
          <h2 className="truncate text-base leading-tight font-extrabold">{L("Day map", "מפת היום")}</h2>
          <p className="truncate text-xs text-muted">{dayLabel(lang, date)}</p>
        </div>
        <div className="flex w-full items-center gap-1 pb-1 sm:w-auto sm:pb-0">
          <button
            type="button"
            aria-label={L("Previous day", "יום קודם")}
            onClick={() => openRoute(addDaysISO(date, -1))}
            className="grid size-10 place-items-center rounded-lg border border-line bg-surface-2"
          >
            <ChevronLeft className="size-4 rtl:rotate-180" />
          </button>
          <div className="flex flex-1 rounded-lg border border-line bg-surface-2 p-0.5 sm:flex-none" role="radiogroup" aria-label={L("Day", "יום")}>
            {[
              { iso: today, label: L("Today", "היום") },
              { iso: tomorrow, label: L("Tomorrow", "מחר") },
            ].map((option) => (
              <button
                key={option.iso}
                type="button"
                role="radio"
                aria-checked={date === option.iso}
                onClick={() => openRoute(option.iso)}
                className={cn("h-9 flex-1 rounded-md px-3 text-xs font-bold sm:flex-none", date === option.iso ? "bg-accent text-ink" : "text-muted")}
              >
                {option.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-label={L("Next day", "יום הבא")}
            onClick={() => openRoute(addDaysISO(date, 1))}
            className="grid size-10 place-items-center rounded-lg border border-line bg-surface-2"
          >
            <ChevronRight className="size-4 rtl:rotate-180" />
          </button>
          <label className="relative grid size-10 place-items-center rounded-lg border border-line bg-surface-2" title={L("Pick a day", "בחר יום")}>
            <CalendarDays className="size-4" />
            <input
              type="date"
              aria-label={L("Pick a day", "בחר יום")}
              className="absolute inset-0 cursor-pointer opacity-0"
              value={date}
              onChange={(event) => event.target.value && openRoute(event.target.value)}
            />
          </label>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_26rem]">
        {/* Map */}
        <div className="relative h-[42dvh] shrink-0 border-b border-line lg:h-auto lg:border-e lg:border-b-0">
          <DayMap
            className="absolute inset-0"
            pins={pins}
            path={path}
            me={me}
            base={route.base}
            selectedId={selected}
            onSelect={(id) => {
              setSelected(id);
              document.getElementById(`route-stop-${id}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
            }}
            onLocate={findMe}
            locating={locating}
          />
          {route.stops.length > 0 && route.located.length === 0 && !progress.running ? (
            <div className="pointer-events-none absolute inset-x-0 top-1/2 flex -translate-y-1/2 justify-center px-6">
              <p className="rounded-xl bg-surface/95 px-4 py-3 text-center text-sm font-semibold shadow-lg">
                {L("None of these addresses are on the map yet.", "אף אחת מהכתובות עוד לא על המפה.")}
              </p>
            </div>
          ) : null}
          {progress.running ? (
            <div className="absolute top-3 left-3 flex items-center gap-2 rounded-full bg-surface/95 px-3 py-1.5 text-xs font-bold shadow-lg" dir="auto">
              <Loader2 className="size-3.5 animate-spin text-accent" />
              {L("Finding addresses {d}/{n}", "מאתר כתובות {d}/{n}", { d: progress.done, n: progress.total })}
            </div>
          ) : null}
        </div>

        {/* List */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-bg">
          <div className="space-y-3 p-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:p-4">
            {route.stops.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line p-6 text-center">
                <p className="font-semibold">{L("Nothing booked this day.", "אין תורים ביום הזה.")}</p>
                <p className="mt-1 text-sm text-muted">{L("Pick another day above.", "בחר יום אחר למעלה.")}</p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-4 gap-1.5">
                  <Stat label={L("Stops", "עצירות")} value={String(route.stops.length)} />
                  <Stat label={L("Miles", "מייל")} value={`~${milesText(route.plan.miles)}`} />
                  <Stat label={L("Driving", "נהיגה")} value={`~${minutesText(lang, route.plan.driveMinutes)}`} />
                  <Stat
                    label={firstLeave !== null ? L("Leave by", "צא עד") : L("Starts", "מתחיל")}
                    value={firstLeave !== null ? clock(lang, Math.max(0, firstLeave)) : firstStart !== null ? clock(lang, firstStart) : "—"}
                    tone="accent"
                  />
                </div>

                <LookupNote route={route} progress={progress} waiting={waiting} onRetry={retry} />

                <div className="grid grid-cols-3 gap-2">
                  {mapsUrl ? (
                    <a
                      href={mapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="col-span-3 inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-accent px-4 text-sm font-bold text-ink"
                    >
                      <MapPinned className="size-4" />
                      {L("Google Maps route", "מסלול בגוגל מפות")}
                    </a>
                  ) : null}
                  <Btn
                    size="lg"
                    tone={panel === "optimize" ? "outline" : "plain"}
                    className="gap-1.5 px-2 text-[13px] whitespace-nowrap"
                    onClick={() => setPanel(panel === "optimize" ? null : "optimize")}
                    disabled={route.located.length < 2}
                  >
                    <Sparkles className="size-4" />
                    {L("Optimize", "סדר חכם")}
                  </Btn>
                  <Btn size="lg" tone={panel === "miles" ? "outline" : "plain"} className="gap-1.5 px-2 text-[13px] whitespace-nowrap" onClick={() => setPanel(panel === "miles" ? null : "miles")} disabled={route.plan.miles <= 0}>
                    <Car className="size-4" />
                    {L("Log miles", "רשום נסיעה")}
                  </Btn>
                  <Btn size="lg" tone={panel === "settings" ? "outline" : "plain"} className="gap-1.5 px-2 text-[13px] whitespace-nowrap" onClick={() => setPanel(panel === "settings" ? null : "settings")}>
                    <Settings2 className="size-4" />
                    {L("Start point", "נקודת יציאה")}
                  </Btn>
                </div>
                {remaining.length - 1 > MAX_ROUTE_WAYPOINTS ? (
                  <p className="text-xs text-warn">
                    {L("Google Maps may drop stops past {n} waypoints on a phone.", "גוגל מפות עלול לדלג על עצירות מעבר ל־{n} בטלפון.", { n: MAX_ROUTE_WAYPOINTS })}
                  </p>
                ) : null}

                {panel === "optimize" ? <OptimizePanel route={route} isToday={isToday} onDone={() => setPanel(null)} /> : null}
                {panel === "miles" ? <MilesPanel route={route} onDone={() => setPanel(null)} /> : null}
                {panel === "settings" ? <StartPanel /> : null}

                <StopList route={route} selected={selected} onSelect={setSelected} me={me} isToday={isToday} finish={finish} />
              </>
            )}

            <p className="pt-2 text-[11px] leading-relaxed text-faint">
              {L(
                "Miles and drive times are estimates: straight-line distance × 1.3 for streets, about {c} min a mile in the city and {s} outside, plus a few minutes to park. {a}.",
                "מיילים וזמני נסיעה הם הערכה: מרחק אווירי × 1.3 לרחובות, בערך {c} דק׳ למייל בעיר ו־{s} מחוצה לה, ועוד כמה דקות לחנייה. {a}.",
                { c: NYC_MIN_PER_MILE, s: SUBURB_MIN_PER_MILE, a: NOMINATIM_ATTRIBUTION },
              )}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "accent" }) {
  return (
    <div className="min-w-0 rounded-xl border border-line bg-surface px-2 py-2 text-center">
      <p className="truncate text-[10px] font-bold tracking-wide text-muted uppercase">{label}</p>
      <p dir="auto" className={cn("font-mono font-extrabold whitespace-nowrap", value.length > 7 ? "text-xs tracking-tight sm:text-sm" : "text-sm sm:text-base", tone === "accent" && "text-accent")}>
        {value}
      </p>
    </div>
  );
}

function LookupNote({
  route,
  progress,
  waiting,
  onRetry,
}: {
  route: DayRoute;
  progress: ReturnType<typeof useLocateStops>["progress"];
  waiting: number;
  onRetry: () => void;
}) {
  const L = useTx();
  const missing = route.unlocated.length;
  const noAddress = route.stops.filter((s) => !s.appt.clientAddress.trim()).length;
  if (progress.running || (missing === 0 && noAddress === 0)) return null;
  return (
    <div className="flex items-start gap-2 rounded-lg border border-warn/40 bg-warn-soft px-3 py-2 text-xs">
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warn" />
      <div className="min-w-0 flex-1 space-y-0.5">
        {missing > 0 ? (
          <p className="font-semibold">
            {progress.offline
              ? L("Offline: {n} addresses will be found next time you open the map online.", "אין רשת: {n} כתובות יאותרו בפעם הבאה שתפתח את המפה עם רשת.", { n: missing })
              : progress.paused
                ? L("The address service asked us to slow down. Try again in a few minutes.", "שירות הכתובות ביקש להאט. נסה שוב בעוד כמה דקות.")
                : L("{n} not on the map. Pin it from your phone when you're there, or check the address.", "{n} לא על המפה. סמן מהטלפון כשאתה שם, או בדוק את הכתובת.", { n: missing })}
          </p>
        ) : null}
        {noAddress > 0 ? <p>{L("{n} without an address, left off the route.", "{n} בלי כתובת, מחוץ למסלול.", { n: noAddress })}</p> : null}
      </div>
      {waiting > 0 && (progress.offline || progress.paused) ? (
        <button type="button" onClick={onRetry} className="shrink-0 font-bold text-accent">
          {L("Retry", "נסה שוב")}
        </button>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Stops                                                               */
/* ------------------------------------------------------------------ */

function StopList({
  route,
  selected,
  onSelect,
  me,
  isToday,
  finish,
}: {
  route: DayRoute;
  selected: string | null;
  onSelect: (id: string) => void;
  me: LatLng | null;
  isToday: boolean;
  finish: number | null;
}) {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const roundTrip = useRoutePrefs((s) => s.roundTrip);
  const timing = new Map(route.plan.stops.map((s) => [s.id, s]));
  return (
    <ol className="relative">
      {route.base ? (
        <li className="flex items-center gap-3 px-1 pb-1 text-xs font-semibold text-muted">
          <span className="grid size-8 place-items-center rounded-lg bg-navy text-white dark:text-ink">
            <Home className="size-4" />
          </span>
          {L("Start from base", "יציאה מהבסיס")}
        </li>
      ) : null}
      {route.stops.map((stop) => (
        <StopRow
          key={stop.appt.id}
          stop={stop}
          timing={timing.get(stop.appt.id)}
          selected={selected === stop.appt.id}
          next={route.nextId === stop.appt.id}
          onSelect={() => onSelect(stop.appt.id)}
          me={me}
          isToday={isToday}
        />
      ))}
      <li className="flex items-center gap-3 px-1 pt-2 text-xs text-muted">
        <span className="grid size-8 place-items-center rounded-lg border border-dashed border-line">
          <RouteIcon className="size-4" />
        </span>
        <span>
          {finish !== null ? L("Last visit ends about {t}", "הביקור האחרון נגמר בערך ב־{t}", { t: clock(lang, finish) }) : null}
          {route.plan.home && roundTrip ? (
            <span className="block">
              {L("Back to base ~{m} · {mi} mi", "חזרה לבסיס ~{m} · {mi} מייל", { m: minutesText(lang, route.plan.home.minutes), mi: milesText(route.plan.home.miles) })}
            </span>
          ) : null}
        </span>
      </li>
    </ol>
  );
}

function LegLine({ children, muted }: { children: ReactNode; muted?: boolean }) {
  return (
    <div className="flex items-center gap-3 px-1 py-1">
      <span className="flex w-8 justify-center">
        <span className={cn("h-6 border-s-2 border-dashed", muted ? "border-line" : "border-accent/60")} />
      </span>
      <span className={cn("text-[11px] font-semibold", muted ? "text-faint" : "text-muted")}>{children}</span>
    </div>
  );
}

function StopRow({
  stop,
  timing,
  selected,
  next,
  onSelect,
  me,
  isToday,
}: {
  stop: RouteStop;
  timing: DayRoute["plan"]["stops"][number] | undefined;
  selected: boolean;
  next: boolean;
  onSelect: () => void;
  me: LatLng | null;
  isToday: boolean;
}) {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const [omw, setOmw] = useState(false);
  const { appt } = stop;
  const done = appt.status === "done";
  const address = appt.clientAddress.trim();
  const tel = telUrl(appt.clientPhone);
  const fromMe = isToday && me && stop.point ? legBetween(me, stop.point) : null;
  const canOmw = isToday && !done && appt.clientPhone.replace(/\D/g, "").length >= 7;

  const pinHere = async () => {
    try {
      const point = await locateMe();
      setManualPoint(address, point);
      toast.success(L("Pinned {a} here", "{a} סומן כאן", { a: address }));
    } catch {
      toast.error(L("Couldn't get your location.", "לא הצלחתי לקבל מיקום."));
    }
  };

  return (
    <li id={`route-stop-${appt.id}`} className="scroll-mt-3">
      {timing?.leg ? (
        <LegLine>
          {L("~{m} drive · {mi} mi", "~{m} נסיעה · {mi} מייל", { m: minutesText(lang, timing.leg.minutes), mi: milesText(timing.leg.miles) })}
        </LegLine>
      ) : stop.point ? null : (
        <LegLine muted>{address ? L("Not on the map yet", "עוד לא על המפה") : L("No address", "אין כתובת")}</LegLine>
      )}
      <div
        className={cn(
          "rounded-xl border bg-surface p-3 transition-colors",
          selected ? "border-accent ring-2 ring-accent/30" : next ? "border-accent/50" : "border-line",
          done && "opacity-70",
        )}
      >
        <button type="button" onClick={onSelect} className="flex w-full items-start gap-3 text-start">
          <span
            className={cn(
              "grid size-8 shrink-0 place-items-center rounded-full font-mono text-sm font-extrabold text-white",
              done ? "bg-faint" : next ? "bg-[#C2570B]" : timing && timing.lateBy > 0 ? "bg-danger" : "bg-[#1B365D]",
              !stop.point && "opacity-50",
            )}
          >
            {stop.n}
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span dir="ltr" className="font-mono text-sm font-extrabold">
                {timeLabel(lang, appt.time)}
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted">
                <span className={cn("size-1.5 rounded-full", STATUS_DOT[appt.status])} />
                {statusLabel(lang, appt.status)}
              </span>
              {next ? <Badge tone="accent">{L("Next", "הבא")}</Badge> : null}
            </span>
            <span className="block truncate text-sm font-bold">{appt.clientName || "—"}</span>
            <span className={cn("block truncate text-xs", address ? "text-muted" : "text-warn")}>{address || L("No address", "אין כתובת")}</span>
            {!done && timing ? (
              <span className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs">
                {timing.leaveBy !== null ? (
                  <span className="font-semibold text-fg">
                    {L("Leave by {t}", "צא עד {t}", { t: clock(lang, Math.max(0, timing.leaveBy)) })}
                  </span>
                ) : null}
                {fromMe ? (
                  <span className="text-muted">{L("From here ~{m}", "מכאן ~{m}", { m: minutesText(lang, fromMe.minutes) })}</span>
                ) : null}
                {timing.lateBy > 0 ? (
                  <span className="font-semibold text-danger">
                    {L("Tight: ~{m} late after the last visit", "צפוף: ~{m} איחור אחרי הביקור הקודם", { m: minutesText(lang, timing.lateBy) })}
                  </span>
                ) : null}
              </span>
            ) : null}
          </span>
        </button>

        {!done ? (
          <div className="mt-2.5 flex flex-wrap gap-1.5 ps-11">
            {address ? (
              <>
                <ActionLink href={wazeUrl(address)}>
                  <Navigation className="size-3.5" />
                  Waze
                </ActionLink>
                <ActionLink href={googleDirections(address)}>
                  <MapPinned className="size-3.5" />
                  {L("Google", "גוגל")}
                </ActionLink>
              </>
            ) : null}
            {tel ? (
              <ActionLink href={tel} self>
                <Phone className="size-3.5" />
                {L("Call", "חייג")}
              </ActionLink>
            ) : null}
            {canOmw ? (
              <button
                type="button"
                onClick={() => setOmw((v) => !v)}
                className={cn(
                  "inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-bold",
                  omw ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface-2",
                )}
              >
                <Car className="size-3.5" />
                {L("On my way", "אני בדרך")}
              </button>
            ) : null}
            {isToday && address && !stop.point ? (
              <button type="button" onClick={pinHere} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-dashed border-line px-3 text-xs font-bold text-muted">
                <MapPinned className="size-3.5" />
                {L("I'm here, pin it", "אני כאן, סמן")}
              </button>
            ) : null}
          </div>
        ) : null}
        {omw ? <OnMyWayInline appt={appt} suggested={fromMe?.minutes ?? timing?.leg?.minutes ?? 20} onSent={() => setOmw(false)} /> : null}
      </div>
    </li>
  );
}

function ActionLink({ href, children, self }: { href: string; children: ReactNode; self?: boolean }) {
  return (
    <a
      href={href}
      target={self ? undefined : "_blank"}
      rel="noopener noreferrer"
      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-surface-2 px-3 text-xs font-bold text-fg"
    >
      {children}
    </a>
  );
}

const ETA_CHOICES = [10, 15, 20, 30, 45, 60];

function OnMyWayInline({ appt, suggested, onSent }: { appt: Appointment; suggested: number; onSent: () => void }) {
  const L = useTx();
  const upsert = useDvs((s) => s.upsert);
  const estimate = Math.max(5, Math.ceil(suggested / 5) * 5);
  const [eta, setEta] = useState(estimate);
  const choices = [...new Set([...ETA_CHOICES, estimate])].sort((a, b) => a - b);

  const send = (channel: "wa" | "sms") => {
    const text = onMyWayText(appt, eta);
    const url = channel === "wa" ? whatsappUrl(appt.clientPhone, text) : smsUrl(appt.clientPhone, text);
    window.open(url, channel === "wa" ? "_blank" : "_self", "noopener,noreferrer");
    if (appt.status !== "enroute") upsert("appointments", { ...appt, status: "enroute" });
    buzz();
    toast.success(L("Marked en route · ETA {n} min", "סומן בדרך · הגעה בעוד {n} דק׳", { n: eta }));
    onSent();
  };

  return (
    <div className="mt-2.5 ms-11 rounded-lg border border-line bg-surface-2 p-2.5">
      <p className="mb-1.5 text-xs font-semibold text-muted">{L("Arriving in (minutes)", "מגיע בעוד (דקות)")}</p>
      <div className="flex flex-wrap gap-1" role="radiogroup" aria-label={L("ETA in minutes", "זמן הגעה בדקות")}>
        {choices.map((value) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={eta === value}
            onClick={() => setEta(value)}
            className={cn(
              "relative h-9 min-w-10 rounded-md border px-2 font-mono text-xs font-bold",
              eta === value ? "border-accent bg-accent text-ink" : "border-line bg-surface text-muted",
            )}
          >
            {value}
            {value === estimate ? <span className="absolute -top-1 -right-1 size-2 rounded-full bg-[#1B365D] ring-2 ring-surface-2" /> : null}
          </button>
        ))}
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button type="button" onClick={() => send("wa")} className="h-10 rounded-lg bg-ok text-sm font-bold text-white">
          WhatsApp
        </button>
        <button type="button" onClick={() => send("sms")} className="h-10 rounded-lg border border-line bg-surface text-sm font-bold">
          SMS
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Optimize                                                            */
/* ------------------------------------------------------------------ */

function OptimizePanel({ route, isToday, onDone }: { route: DayRoute; isToday: boolean; onDone: () => void }) {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const upsert = useDvs((s) => s.upsert);
  const [keepConfirmed, setKeepConfirmed] = useState(true);

  const result = useMemo(
    // Stops without a pin can't be placed on a route; they keep their time and stay out of it.
    () => optimizeOrder(planStops(route.located, { keepConfirmed, today: isToday }), route.base),
    [route, keepConfirmed, isToday],
  );
  const byId = new Map(route.stops.map((s) => [s.appt.id, s]));
  const changes = result.order
    .map((id) => byId.get(id)!)
    .filter((s) => result.times[s.appt.id] !== startMinutes(s.appt))
    .map((s) => ({ stop: s, from: startMinutes(s.appt), to: result.times[s.appt.id] }));
  const savedMiles = result.before.miles - result.after.miles;
  const savedMinutes = result.before.driveMinutes - result.after.driveMinutes;
  const worthIt = result.improved && changes.length > 0;

  const apply = () => {
    for (const change of changes) upsert("appointments", { ...change.stop.appt, time: fromMinutes(change.to) });
    buzz();
    toast.success(L("{n} times moved. Let those clients know.", "{n} שעות הוזזו. עדכן את הלקוחות.", { n: changes.length }));
    onDone();
  };

  return (
    <section className="space-y-3 rounded-xl border border-accent/40 bg-surface p-3">
      <div className="flex items-start gap-2">
        <Sparkles className="mt-0.5 size-4 shrink-0 text-accent" />
        <p className="text-sm">
          {L(
            "Suggests an order with less driving. Visits that are done, started or already past stay put.",
            "מציע סדר עם פחות נהיגה. ביקורים שהסתיימו, התחילו או שעברו נשארים במקום.",
          )}
        </p>
      </div>
      <div className="rounded-lg border border-line px-3">
        <Toggle
          on={keepConfirmed}
          onChange={setKeepConfirmed}
          label={L("Keep confirmed times", "שמור שעות שאושרו")}
          hint={L("Clients who confirmed keep their slot", "לקוחות שאישרו שומרים על השעה")}
        />
      </div>
      {worthIt ? (
        <>
          <p className="text-sm font-bold text-ok">
            {savedMiles > 0.3
              ? L("Saves about {mi} mi and {m} of driving", "חוסך בערך {mi} מייל ו־{m} נהיגה", {
                  mi: milesText(savedMiles),
                  m: minutesText(lang, Math.max(0, savedMinutes)),
                })
              : L("Same driving, about {m} less running late", "אותה נהיגה, בערך {m} פחות איחור", {
                  m: minutesText(lang, Math.max(0, result.before.late - result.after.late)),
                })}
          </p>
          <ul className="space-y-1">
            {changes.map(({ stop, from, to }) => (
              <li key={stop.appt.id} className="flex items-center gap-2 rounded-lg bg-surface-2 px-2.5 py-1.5 text-sm">
                <span className="grid size-6 place-items-center rounded-full bg-[#1B365D] font-mono text-[11px] font-bold text-white">{stop.n}</span>
                <span className="min-w-0 flex-1 truncate font-semibold">{stop.appt.clientName || stop.appt.clientAddress}</span>
                <span dir="ltr" className="font-mono text-xs text-muted line-through">
                  {clock(lang, from)}
                </span>
                <span dir="ltr" className="font-mono text-xs font-bold text-accent">
                  {clock(lang, to)}
                </span>
              </li>
            ))}
          </ul>
          {result.after.late > 0 ? (
            <p className="text-xs text-warn">{L("Some fixed times stay tight even in this order.", "חלק מהשעות הקבועות נשארות צפופות גם בסדר הזה.")}</p>
          ) : null}
          <p className="text-xs text-muted">{L("These clients were told a time. Send them a note after you move it.", "ללקוחות האלה נמסרה שעה. שלח להם הודעה אחרי ההזזה.")}</p>
          <div className="grid grid-cols-2 gap-2">
            <Btn onClick={onDone}>{L("Keep as is", "השאר כך")}</Btn>
            <Btn tone="accent" onClick={apply}>
              {L("Move times ({n})", "הזז שעות ({n})", { n: changes.length })}
            </Btn>
          </div>
        </>
      ) : (
        <p className="text-sm font-semibold text-muted">
          {L("This order is already about as short as it gets.", "הסדר הזה כבר כמעט הכי קצר שאפשר.")}
        </p>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Mileage                                                             */
/* ------------------------------------------------------------------ */

function MilesPanel({ route, onDone }: { route: DayRoute; onDone: () => void }) {
  const L = useTx();
  const rate = useDvs((s) => s.settings.mileageRate);
  const expenses = useDvs((s) => s.expenses);
  const upsert = useDvs((s) => s.upsert);
  const [miles, setMiles] = useState(milesText(route.plan.miles));
  const n = Number(miles.replace(",", "."));
  const valid = Number.isFinite(n) && n > 0;
  const already = expenses.filter((e) => e.date === route.date && e.vendor === "Mileage");

  const log = () => {
    if (!valid) return;
    const rounded = Math.round(n * 10) / 10;
    upsert("expenses", mileageExpense(rounded, rate, route.date, `Route, ${route.stops.length} stops`));
    buzz();
    toast.success(L("Logged {n} mi", "נרשמו {n} מייל", { n: rounded }));
    onDone();
  };

  return (
    <section className="space-y-3 rounded-xl border border-line bg-surface p-3">
      <p className="text-sm">
        {L("Adds a vehicle expense to Money at {r}/mi. Fix the number if your odometer says otherwise.", "מוסיף הוצאת רכב בכסף לפי {r} למייל. תקן את המספר אם מד הקילומטרים אומר אחרת.", {
          r: `$${rate}`,
        })}
      </p>
      {already.length ? (
        <p className="text-xs font-semibold text-warn">
          {L("Already logged for this day: {d}", "כבר נרשם ליום הזה: {d}", { d: already.map((e) => e.note.split(" · ")[0]).join(", ") })}
        </p>
      ) : null}
      <div className="flex items-center gap-2">
        <input
          dir="ltr"
          inputMode="decimal"
          aria-label={L("Miles driven", "מיילים")}
          className={cn(controlClass, "flex-1 font-mono text-lg font-bold")}
          value={miles}
          onChange={(event) => setMiles(event.target.value)}
        />
        <span className="text-sm font-semibold text-muted">mi</span>
        <span dir="ltr" className="font-mono text-sm font-bold">
          ${valid ? (n * rate).toFixed(2) : "0.00"}
        </span>
      </div>
      <Btn tone="accent" className="w-full" onClick={log} disabled={!valid}>
        <Car className="size-4" />
        {L("Log mileage", "רשום נסיעה")}
      </Btn>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Start point                                                         */
/* ------------------------------------------------------------------ */

function StartPanel() {
  const L = useTx();
  const base = useRoutePrefs((s) => s.base);
  const roundTrip = useRoutePrefs((s) => s.roundTrip);
  const setPrefs = useRoutePrefs((s) => s.setPrefs);
  const [draft, setDraft] = useState(base);
  const changed = draft.trim() !== base.trim();

  return (
    <section className="space-y-3 rounded-xl border border-line bg-surface p-3">
      <p className="text-sm">
        {L(
          "Where the day starts: home, the shop, the storage unit. Used for leave-by times and miles. Leave it empty to start at the first stop.",
          "מאיפה היום מתחיל: הבית, החנות, המחסן. משמש לשעות יציאה ולמיילים. השאר ריק כדי להתחיל בעצירה הראשונה.",
        )}
      </p>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          setPrefs({ base: draft.trim() });
        }}
      >
        <input
          className={cn(controlClass, "flex-1")}
          value={draft}
          placeholder={L("Start address", "כתובת התחלה")}
          aria-label={L("Start address", "כתובת התחלה")}
          onChange={(event) => setDraft(event.target.value)}
        />
        <Btn type="submit" tone={changed ? "accent" : "plain"} disabled={!changed}>
          {L("Save", "שמור")}
        </Btn>
      </form>
      <div className="rounded-lg border border-line px-3">
        <Toggle on={roundTrip} onChange={(on) => setPrefs({ roundTrip: on })} label={L("Drive back at the end", "חזרה בסוף היום")} hint={L("Counts the trip home in the miles", "סופר את הדרך הביתה במיילים")} />
      </div>
    </section>
  );
}

