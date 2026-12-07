import { toast } from "sonner";
import { todayISO } from "@/lib/dvs/calc";
import { useDvs } from "@/lib/dvs/store";
import { clampRange, deliverPack, encodePack, logSync, packCounts, tomorrowISO, type DateRange, type Pack } from "@/lib/dvs/sync";
import { tx, useTx } from "@/lib/dvs/tx";
import { cn } from "@/lib/cn";
import { controlClass, Field } from "../ui";
import { kindLabel } from "./labels";

/** Date range with Today / Tomorrow shortcuts. */
export function RangePicker({ value, onChange, future }: { value: DateRange; onChange: (range: DateRange) => void; future?: boolean }) {
  const L = useTx();
  const today = todayISO();
  const tomorrow = tomorrowISO();
  const quick: { id: string; label: string; range: DateRange }[] = future
    ? [
        { id: "tomorrow", label: L("Tomorrow", "מחר"), range: { from: tomorrow, to: tomorrow } },
        { id: "today", label: L("Today", "היום"), range: { from: today, to: today } },
      ]
    : [
        { id: "today", label: L("Today", "היום"), range: { from: today, to: today } },
        { id: "week", label: L("Last 7 days", "7 ימים אחרונים"), range: { from: shift(today, -6), to: today } },
      ];
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-1">
        {quick.map((item) => {
          const on = item.range.from === value.from && item.range.to === value.to;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(item.range)}
              className={cn(
                "press min-h-11 rounded-lg border px-3 text-sm font-semibold",
                on ? "border-accent bg-accent text-ink" : "border-line bg-surface-2 text-muted",
              )}
            >
              {item.label}
            </button>
          );
        })}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Field label={L("From", "מתאריך")}>
          <input
            type="date"
            dir="ltr"
            className={cn(controlClass, "min-w-0")}
            value={value.from}
            onChange={(event) => event.target.value && onChange(clampRange({ from: event.target.value, to: value.to < event.target.value ? event.target.value : value.to }))}
          />
        </Field>
        <Field label={L("To", "עד תאריך")}>
          <input
            type="date"
            dir="ltr"
            className={cn(controlClass, "min-w-0")}
            value={value.to}
            min={value.from}
            onChange={(event) => event.target.value && onChange(clampRange({ from: value.from, to: event.target.value }))}
          />
        </Field>
      </div>
    </div>
  );
}

function shift(iso: string, days: number) {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, m - 1, d + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

/** Compress, hand to the share sheet (or download), log it. Returns true when it went out. */
export async function sendPack(pack: Pack): Promise<boolean> {
  const lang = useDvs.getState().settings.uiLang;
  try {
    const { blob, name } = await encodePack(pack);
    const how = await deliverPack(blob, name, kindLabel(lang, pack.kind));
    if (how === "cancelled") return false;
    logSync({ direction: "sent", kind: pack.kind, peer: pack.from, packId: pack.id, counts: packCounts(pack) });
    toast.success(
      how === "shared"
        ? tx(lang, "Pack shared", "החבילה שותפה")
        : tx(lang, "Pack saved to downloads. Send it over WhatsApp, email or AirDrop.", "החבילה נשמרה בהורדות. שלחו אותה בוואטסאפ, במייל או ב-AirDrop."),
    );
    return true;
  } catch {
    toast.error(tx(lang, "Could not make the pack", "לא ניתן ליצור את החבילה"));
    return false;
  }
}

/** One row of "what's in it": label left, number right. */
export function CountRow({ label, value, hint }: { label: string; value: number | string; hint?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <span className="min-w-0">
        <span className="font-medium">{label}</span>
        {hint ? <span className="block text-xs text-faint">{hint}</span> : null}
      </span>
      <span dir="ltr" className="shrink-0 font-mono font-bold">
        {value}
      </span>
    </div>
  );
}
