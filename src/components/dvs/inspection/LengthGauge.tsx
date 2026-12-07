import { cn } from "@/lib/cn";
import type { LengthCheck } from "@/lib/dvs/inspection";
import { useTx } from "@/lib/dvs/tx";

/**
 * Horizontal bar: developed length against the allowed maximum. The scale runs
 * to 1.5x the limit so an overlong run still shows how far over it is.
 */
export function LengthGauge({ check }: { check: LengthCheck }) {
  const L = useTx();
  const scale = Math.max(check.allowed * 1.5, check.developed, 1);
  const fill = Math.min(100, (check.developed / scale) * 100);
  const limitAt = (check.allowed / scale) * 100;
  const tone = check.pass === null ? "muted" : !check.pass ? "danger" : check.tight ? "warn" : "ok";
  const bar = { muted: "bg-faint", danger: "bg-danger", warn: "bg-warn", ok: "bg-ok" }[tone];
  const text = { muted: "text-muted", danger: "text-danger", warn: "text-warn", ok: "text-ok" }[tone];
  const status =
    check.pass === null
      ? L("Enter the run to check its length", "הזינו את המסלול לבדיקת האורך")
      : !check.pass
        ? L("{n} ft over the limit", "חריגה של {n} רגל", { n: Math.abs(check.margin) })
        : check.tight
          ? L("Passes, but only {n} ft to spare", "עובר, אבל נשארו רק {n} רגל", { n: check.margin })
          : L("Passes with {n} ft to spare", "עובר, עם {n} רגל מרווח", { n: check.margin });

  return (
    <div className="rounded-lg border border-line bg-bg p-3" role="group" aria-label={L("Length check", "בדיקת אורך")}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="text-sm font-semibold">
          <span className={cn("font-mono text-2xl font-extrabold", text)} dir="ltr">
            {check.developed}
          </span>
          <span className="text-muted" dir="ltr">
            {" "}
            / {check.allowed} ft
          </span>
        </p>
        <p className="text-xs text-faint">
          {check.source === "manufacturer"
            ? L("Limit from the dryer's install manual", "מגבלה לפי הוראות ההתקנה של המייבש")
            : L("Code default: 35 ft", "ברירת מחדל לפי התקן: 35 רגל")}
        </p>
      </div>
      <div dir="ltr" className="relative mt-2 h-4 overflow-hidden rounded-full bg-surface-3">
        <div className={cn("h-full rounded-full transition-all", bar)} style={{ width: `${fill}%` }} />
        <div className="absolute inset-y-0 w-0.5 bg-fg" style={{ left: `${limitAt}%` }} aria-hidden="true" />
      </div>
      <div dir="ltr" className="relative mt-1 h-4 text-[11px] text-faint">
        <span className="absolute left-0">0</span>
        <span className="absolute -translate-x-1/2 font-bold text-fg" style={{ left: `${limitAt}%` }}>
          {check.allowed}
        </span>
      </div>
      <p className={cn("mt-1 text-sm font-semibold", text)} role="status">
        {status}
      </p>
    </div>
  );
}
