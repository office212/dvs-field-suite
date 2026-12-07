import { Banknote, RotateCcw } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { latestJobs } from "@/lib/dvs/book";
import { money, todayISO } from "@/lib/dvs/calc";
import { CASH_DENOMS, cashOn } from "@/lib/dvs/ledger";
import { useDvs } from "@/lib/dvs/store";
import { useTx } from "@/lib/dvs/tx";
import { Btn, NumberInput, Sheet } from "../ui";

const KEY = "dvs-cash-count";

type Saved = { date: string; counts: Record<string, number>; float: number };

function load(): Saved | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Saved) : null;
  } catch {
    return null;
  }
}

function denomLabel(d: number) {
  return d >= 1 ? `$${d}` : `${Math.round(d * 100)}¢`;
}

/**
 * End-of-day cash drawer count: tap in how many of each bill and coin, see the
 * total against the cash jobs taken today (plus the float), and the over/short.
 * The count is kept on this device for the day so it survives closing the sheet.
 */
export function CashCountSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const L = useTx();
  return (
    <Sheet open={open} onClose={onClose} title={L("Cash drawer count", "ספירת קופה")}>
      {open ? <CashCount onClose={onClose} /> : null}
    </Sheet>
  );
}

function CashCount({ onClose }: { onClose: () => void }) {
  const L = useTx();
  const archive = useDvs((state) => state.archive);
  const settingsFloat = useDvs((state) => state.settings.cashFloat ?? 0);
  const patchSettings = useDvs((state) => state.patchSettings);
  const today = todayISO();
  const saved = load();
  const fresh = saved && saved.date === today ? saved : null;
  const [counts, setCounts] = useState<Record<string, number>>(fresh?.counts ?? {});
  const [float, setFloat] = useState(fresh?.float ?? settingsFloat);
  const expected = useMemo(() => cashOn(latestJobs(archive), today), [archive, today]);

  const counted = Math.round(CASH_DENOMS.reduce((sum, d) => sum + d * (counts[String(d)] ?? 0), 0) * 100) / 100;
  const diff = Math.round((counted - float - expected) * 100) / 100;

  const set = (d: number, n: number) => {
    const next = { ...counts, [String(d)]: Math.max(0, Math.round(n)) };
    setCounts(next);
    try {
      localStorage.setItem(KEY, JSON.stringify({ date: today, counts: next, float }));
    } catch {
      /* private mode: the count just won't survive a reload */
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2 text-center">
        <Box label={L("Counted", "נספר")} value={money(counted)} />
        <Box label={L("Expected", "צפוי")} value={money(expected + float)} hint={L("cash jobs + float", "מזומן מעבודות + עודף")} />
        <Box
          label={diff === 0 ? L("Balanced", "מאוזן") : diff > 0 ? L("Over", "עודף") : L("Short", "חוסר")}
          value={`${diff > 0 ? "+" : diff < 0 ? "−" : ""}${money(Math.abs(diff))}`}
          tone={diff === 0 ? "ok" : Math.abs(diff) < 1 ? "warn" : "danger"}
        />
      </div>

      <ul className="grid grid-cols-2 gap-2">
        {CASH_DENOMS.map((d) => {
          const n = counts[String(d)] ?? 0;
          return (
            <li key={d} className="flex items-center gap-2 rounded-lg border border-line bg-bg p-2">
              <span className="w-12 shrink-0 font-mono text-sm font-bold" dir="ltr">
                {denomLabel(d)}
              </span>
              <span dir="ltr" className="flex flex-1 items-center gap-1">
                <button type="button" className="press grid size-9 place-items-center rounded-md border border-line bg-surface font-bold" aria-label={L("One less {d}", "אחד פחות {d}", { d: denomLabel(d) })} onClick={() => set(d, n - 1)}>
                  −
                </button>
                <NumberInput className="h-9 min-w-0 flex-1 px-1 text-center" value={n} step={1} ariaLabel={L("How many {d}", "כמה {d}", { d: denomLabel(d) })} onChange={(v) => set(d, v)} />
                <button type="button" className="press grid size-9 place-items-center rounded-md border border-line bg-surface font-bold" aria-label={L("One more {d}", "אחד יותר {d}", { d: denomLabel(d) })} onClick={() => set(d, n + 1)}>
                  +
                </button>
              </span>
            </li>
          );
        })}
      </ul>

      <label className="flex items-center justify-between gap-3">
        <span className="text-sm text-muted">{L("Float (change you started with)", "עודף התחלתי בקופה")}</span>
        <NumberInput
          className="w-28"
          value={float}
          step={5}
          ariaLabel={L("Float", "עודף")}
          onChange={(v) => {
            setFloat(Math.max(0, v));
            patchSettings({ cashFloat: Math.max(0, v) });
          }}
        />
      </label>

      <div className="flex gap-2">
        <Btn
          tone="ghost"
          onClick={() => {
            setCounts({});
            try {
              localStorage.removeItem(KEY);
            } catch {
              /* ignore */
            }
          }}
        >
          <RotateCcw className="size-4" /> {L("Clear", "נקה")}
        </Btn>
        <Btn
          tone="accent"
          className="flex-1"
          onClick={() => {
            toast.success(
              diff === 0
                ? L("Drawer balanced: {a}", "הקופה מאוזנת: {a}", { a: money(counted) })
                : L("Counted {a} · {d} {w}", "נספר {a} · {d} {w}", { a: money(counted), d: money(Math.abs(diff)), w: diff > 0 ? L("over", "עודף") : L("short", "חוסר") }),
            );
            onClose();
          }}
        >
          <Banknote className="size-4" /> {L("Done", "סיום")}
        </Btn>
      </div>
    </div>
  );
}

function Box({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "ok" | "warn" | "danger" }) {
  return (
    <div className={cn("rounded-lg border px-2 py-2", tone === "ok" ? "border-ok bg-ok-soft" : tone === "warn" ? "border-warn bg-warn-soft" : tone === "danger" ? "border-danger bg-danger-soft" : "border-line bg-bg")}>
      <p className="truncate text-[10px] font-bold tracking-widest text-faint uppercase">{label}</p>
      <p dir="ltr" className="font-mono text-base font-bold">
        {value}
      </p>
      {hint ? <p className="truncate text-[10px] text-muted">{hint}</p> : null}
    </div>
  );
}
