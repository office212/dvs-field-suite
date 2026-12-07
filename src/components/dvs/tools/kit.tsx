import { Copy } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { copyText } from "@/lib/dvs/share";
import { useTx } from "@/lib/dvs/tx";
import { Btn, controlClass } from "../ui";

/**
 * Number box that lets the field be cleared while typing (the shared
 * NumberInput snaps an empty box back to 0), and still follows the value
 * when something outside changes it, such as "Fill from visit".
 */
export function Num({
  label,
  value,
  onChange,
  suffix,
  step,
  min = 0,
  className,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  suffix?: string;
  step?: number;
  min?: number | null;
  className?: string;
}) {
  const [text, setText] = useState(String(value));
  useEffect(() => {
    if (Number(text) !== value) setText(String(value));
    // Only react to outside changes of the number, not to each keystroke.
  }, [value]);
  return (
    <label className={cn("block min-w-0", className)}>
      <span className="mb-1.5 block truncate text-sm font-medium text-muted">{label}</span>
      <span className="relative block">
        <input
          dir="ltr"
          type="number"
          inputMode="decimal"
          step={step ?? "any"}
          min={min ?? undefined}
          className={cn(controlClass, "font-mono", suffix ? "pe-14" : "")}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            const n = Number(event.target.value);
            if (event.target.value === "") onChange(0);
            else if (Number.isFinite(n)) onChange(min === null ? n : Math.max(min, n));
          }}
        />
        {suffix ? (
          <span dir="ltr" className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-faint">
            {suffix}
          </span>
        ) : null}
      </span>
    </label>
  );
}

/** Small labelled check box row, sized for a thumb. */
export function Check({ label, on, onChange, hint }: { label: string; on: boolean; onChange: (on: boolean) => void; hint?: string }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-line bg-surface-2 px-3 py-2">
      <input type="checkbox" className="size-5 shrink-0" checked={on} onChange={(event) => onChange(event.target.checked)} />
      <span className="min-w-0">
        <span className="block text-sm font-semibold">{label}</span>
        {hint ? <span className="block text-xs text-faint">{hint}</span> : null}
      </span>
    </label>
  );
}

/** The big answer of a tool. */
export function Result({
  label,
  value,
  sub,
  tone = "accent",
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: "accent" | "ok" | "warn" | "danger" | "plain";
}) {
  const color = { accent: "text-accent", ok: "text-ok", warn: "text-warn", danger: "text-danger", plain: "text-fg" }[tone];
  return (
    <div className="rounded-xl border border-line bg-surface-2 px-3 py-3">
      <p className="text-[11px] font-bold tracking-widest text-faint uppercase">{label}</p>
      <p dir="ltr" className={cn("mt-1 text-start font-mono text-2xl leading-tight font-extrabold", color)}>
        {value}
      </p>
      {sub ? <p className="mt-0.5 text-xs text-muted">{sub}</p> : null}
    </div>
  );
}

/** Label / value line for breakdowns. */
export function Row({ label, value, strong }: { label: string; value: ReactNode; strong?: boolean }) {
  return (
    <div className={cn("flex items-baseline justify-between gap-3 py-1 text-sm", strong ? "font-bold" : "")}>
      <span className="text-muted">{label}</span>
      <span dir="ltr" className="font-mono">
        {value}
      </span>
    </div>
  );
}

export function Explain({ children }: { children: ReactNode }) {
  return <p className="rounded-lg bg-surface-2 px-3 py-2 text-xs leading-relaxed text-muted">{children}</p>;
}

export function CopyBtn({ text, label }: { text: string; label?: string }) {
  const L = useTx();
  return (
    <Btn
      onClick={() => {
        void copyText(text).then((ok) => {
          if (ok) toast.success(L("Copied", "הועתק"));
          else toast.error(L("Couldn't copy", "ההעתקה נכשלה"));
        });
      }}
    >
      <Copy className="size-4" />
      {label ?? L("Copy text", "העתק טקסט")}
    </Btn>
  );
}

export const grid2 = "grid grid-cols-2 gap-3";
export const grid3 = "grid grid-cols-2 gap-3 sm:grid-cols-3";
