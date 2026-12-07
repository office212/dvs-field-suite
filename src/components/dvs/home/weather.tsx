import { AlertTriangle, Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";
import { useDvs } from "@/lib/dvs/store";
import { localeOf, useTx } from "@/lib/dvs/tx";
import { Sheet } from "../ui";

/**
 * Weather from Open-Meteo (free, no key, CORS-friendly). Cached for 30
 * minutes in localStorage; offline or on any error the last forecast is
 * shown marked as old, and with no forecast at all the chip just hides.
 */

/** Staten Island: the middle of the service area. */
const HOME_LAT = 40.5795;
const HOME_LNG = -74.1502;
const CACHE_KEY = "dvs-weather-v1";
const FRESH_MS = 30 * 60_000;

export type Forecast = {
  at: number;
  tempF: number;
  code: number;
  windMph: number;
  days: { date: string; hiF: number; loF: number; code: number; rainPct: number; windMph: number }[];
};

function readCache(): Forecast | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as Forecast;
    return typeof data?.tempF === "number" && Array.isArray(data.days) ? data : null;
  } catch {
    return null;
  }
}

let inflight: Promise<Forecast | null> | null = null;

async function fetchForecast(): Promise<Forecast | null> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${HOME_LAT}&longitude=${HOME_LNG}` +
    "&current=temperature_2m,weather_code,wind_speed_10m" +
    "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max" +
    "&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=America%2FNew_York&forecast_days=4";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const json = await res.json();
    const d = json.daily;
    const forecast: Forecast = {
      at: Date.now(),
      tempF: Math.round(json.current.temperature_2m),
      code: json.current.weather_code,
      windMph: Math.round(json.current.wind_speed_10m),
      days: (d.time as string[]).map((date, i) => ({
        date,
        hiF: Math.round(d.temperature_2m_max[i]),
        loF: Math.round(d.temperature_2m_min[i]),
        code: d.weather_code[i],
        rainPct: d.precipitation_probability_max?.[i] ?? 0,
        windMph: Math.round(d.wind_speed_10m_max?.[i] ?? 0),
      })),
    };
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(forecast));
    } catch {
      /* storage full: fine, just not cached */
    }
    return forecast;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function useWeather(enabled: boolean) {
  const [forecast, setForecast] = useState<Forecast | null>(() => (enabled ? readCache() : null));
  const [online, setOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine !== false);
  // Coming back online refreshes a stale forecast without a reload.
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  useEffect(() => {
    if (!enabled || !online) return;
    const cached = readCache();
    if (cached && Date.now() - cached.at < FRESH_MS) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    let alive = true;
    inflight ??= fetchForecast().finally(() => {
      inflight = null;
    });
    void inflight.then((f) => {
      if (alive && f) setForecast(f);
    });
    return () => {
      alive = false;
    };
  }, [enabled, online]);
  const stale = forecast ? Date.now() - forecast.at > 3 * 60 * 60_000 : false;
  return { forecast, stale };
}

/** WMO weather code → icon and words. */
export function describe(code: number, L: (en: string, he: string) => string) {
  if (code === 0) return { Icon: Sun, text: L("Clear", "בהיר") };
  if (code <= 2) return { Icon: CloudSun, text: L("Partly cloudy", "מעונן חלקית") };
  if (code === 3) return { Icon: Cloud, text: L("Cloudy", "מעונן") };
  if (code === 45 || code === 48) return { Icon: CloudFog, text: L("Fog", "ערפל") };
  if (code >= 51 && code <= 57) return { Icon: CloudDrizzle, text: L("Drizzle", "טפטוף") };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { Icon: CloudRain, text: L("Rain", "גשם") };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { Icon: CloudSnow, text: L("Snow", "שלג") };
  if (code >= 95) return { Icon: CloudLightning, text: L("Thunderstorms", "סופות רעמים") };
  return { Icon: Cloud, text: L("Cloudy", "מעונן") };
}

/** A heads-up for roof and ladder work, or null on a fine day. */
export function roofWarning(day: Forecast["days"][number] | undefined, L: (en: string, he: string, v?: Record<string, string | number>) => string) {
  if (!day) return null;
  if (day.code >= 95) return L("Storms today: skip roof work", "סופות היום: לוותר על עבודות גג");
  if ((day.code >= 71 && day.code <= 77) || day.code === 85 || day.code === 86) return L("Snow: icy ladders and roofs", "שלג: סולמות וגגות חלקים");
  if (day.windMph >= 25) return L("Wind {n} mph: careful on ladders", "רוח {n} מקמ\"ש: זהירות בסולמות", { n: day.windMph });
  if (day.rainPct >= 60) return L("{n}% rain: wet roofs", "{n}% גשם: גגות רטובים", { n: day.rainPct });
  if (day.loF <= 28) return L("Freezing: watch for ice", "קפוא: להיזהר מקרח");
  return null;
}

/** Glassy chip for the hero card; tap for the next three days. */
export function WeatherChip() {
  const L = useTx();
  const lang = useDvs((s) => s.settings.uiLang);
  const enabled = useDvs((s) => s.settings.weatherOn !== false);
  const { forecast, stale } = useWeather(enabled);
  const [open, setOpen] = useState(false);
  if (!enabled || !forecast) return null;
  const now = describe(forecast.code, L);
  const today = forecast.days[0];
  const warn = roofWarning(today, L);
  const Icon = now.Icon;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "press inline-flex h-8 max-w-full items-center gap-1.5 rounded-full px-2.5 text-xs font-bold ring-1 ring-inset backdrop-blur-sm",
          warn ? "bg-warn/30 text-white ring-warn/60" : "bg-white/10 text-white ring-white/15",
        )}
        aria-label={L("Weather: {t}°F, {d}. Tap for the forecast.", "מזג אוויר: {t}°F, {d}. הקישו לתחזית.", { t: forecast.tempF, d: now.text })}
      >
        <Icon className="size-4 shrink-0" />
        <span dir="ltr" className="font-mono">
          {forecast.tempF}°
        </span>
        {warn ? <span className="truncate">{warn}</span> : today ? <span className="hidden truncate opacity-75 min-[390px]:inline" dir="ltr">{`${today.hiF}° / ${today.loF}°`}</span> : null}
        {stale ? <span className="opacity-60">· {L("old", "ישן")}</span> : null}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={L("Weather", "מזג אוויר")}>
        <div className="space-y-3 pb-2">
          {warn ? (
            <p className="flex items-center gap-2 rounded-lg bg-warn-soft px-3 py-2 text-sm font-semibold text-warn">
              <AlertTriangle className="size-4 shrink-0" />
              {warn}
            </p>
          ) : null}
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {forecast.days.map((day, i) => {
              const d = describe(day.code, L);
              const DayIcon = d.Icon;
              const label =
                i === 0
                  ? L("Today", "היום")
                  : i === 1
                    ? L("Tomorrow", "מחר")
                    : new Date(`${day.date}T12:00:00`).toLocaleDateString(localeOf(lang), { weekday: "long" });
              return (
                <li key={day.date} className="rounded-xl border border-line bg-surface-2 p-3 text-center">
                  <p className="text-xs font-bold tracking-wider text-faint uppercase">{label}</p>
                  <DayIcon className="mx-auto my-2 size-7 text-accent" />
                  <p className="font-mono text-lg font-bold" dir="ltr">
                    {day.hiF}° <span className="text-sm text-muted">{day.loF}°</span>
                  </p>
                  <p className="text-xs text-muted">{d.text}</p>
                  <p className="mt-1 text-[11px] text-faint" dir="ltr">
                    ☂ {day.rainPct}% · {day.windMph} mph
                  </p>
                </li>
              );
            })}
          </ul>
          <p className="text-xs text-faint">
            {L("Forecast for Staten Island from Open-Meteo, updated {time}.", "תחזית לסטטן איילנד מ-Open-Meteo, עודכנה {time}.", {
              time: new Date(forecast.at).toLocaleTimeString(localeOf(lang), { hour: "numeric", minute: "2-digit" }),
            })}
          </p>
        </div>
      </Sheet>
    </>
  );
}
