import { useBackLayer } from "@/lib/dvs/backstack";
import { ChevronDown } from "lucide-react";
import { useState, type ChangeEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="min-w-0 rounded-xl border border-line bg-surface p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-xs font-bold tracking-widest text-muted uppercase">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-muted">{label}</span>
      {children}
    </label>
  );
}

/**
 * Number fields that let you type like a person: "12." stays "12." until the
 * next digit, a comma works as a decimal point, an empty field stays empty while
 * you type (and counts as 0), and a 0 clears itself when you tap in.
 */
export function useNumberDraft(value: number, onChange: (value: number) => void) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? (Number.isFinite(value) ? String(value) : "");
  return {
    value: shown,
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      const raw = event.target.value.replace(",", ".").replace(/\s/g, "");
      if (!/^-?\d*\.?\d*$/.test(raw)) return;
      setDraft(raw);
      if (raw === "" || raw === "-" || raw === ".") onChange(0);
      else if (Number.isFinite(Number(raw))) onChange(Number(raw));
    },
    onFocus: (event: { currentTarget: HTMLInputElement }) => {
      setDraft(value === 0 ? "" : String(value));
      const input = event.currentTarget;
      requestAnimationFrame(() => input.select());
    },
    onBlur: () => setDraft(null),
  };
}

export const controlClass =
  "h-12 w-full rounded-lg border border-line bg-bg px-3 text-base text-fg placeholder:text-faint";

export function SelectField({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <Field label={label}>
      <div className="relative">
        <select
          className={cn(controlClass, "appearance-none pe-10")}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        >
          {children}
        </select>
        <ChevronDown className="pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
      </div>
    </Field>
  );
}

export function Chip({
  on,
  tone,
  children,
  onClick,
}: {
  on: boolean;
  tone: "danger" | "ok" | "accent";
  children: ReactNode;
  onClick: () => void;
}) {
  const active = {
    danger: "border-danger bg-danger-soft text-fg",
    ok: "border-ok bg-ok-soft text-fg",
    accent: "border-accent bg-accent text-ink",
  }[tone];
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cn(
        "min-h-11 rounded-lg border px-3 py-2 text-start text-sm font-semibold transition-colors",
        on ? active : "border-line bg-surface-2 text-fg",
      )}
    >
      {children}
    </button>
  );
}

export function Segment<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { id: T; label: string }[];
  onChange: (id: T) => void;
  label?: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1">
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          aria-pressed={value === option.id}
          onClick={() => onChange(option.id)}
          className={cn(
            "min-h-11 rounded-lg border px-3 text-sm font-semibold transition-colors",
            value === option.id
              ? "border-accent bg-accent text-ink"
              : "border-line bg-surface-2 text-muted",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Stepper({
  label,
  hint,
  value,
  onChange,
  onBump,
  tone,
}: {
  label: string;
  hint?: string;
  value: number;
  onChange: (value: number) => void;
  onBump: (dir: -1 | 1) => void;
  tone: "danger" | "ok" | "plain";
}) {
  const color = tone === "danger" ? "text-danger" : tone === "ok" ? "text-ok" : "text-fg";
  const draft = useNumberDraft(value, onChange);
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium text-muted">{label}</span>
        {hint ? <span className="text-xs text-faint">{hint}</span> : null}
      </div>
      <div dir="ltr" className="flex items-center gap-2">
        <button
          type="button"
          className="grid size-12 place-items-center rounded-lg border border-line bg-surface-2 text-xl text-fg"
          onClick={() => onBump(-1)}
          aria-label="−1"
        >
          −
        </button>
        <input
          inputMode="decimal"
          enterKeyHint="done"
          aria-label={label}
          className={cn(
            "h-12 w-full rounded-lg border border-line bg-bg text-center font-mono text-xl font-semibold",
            color,
          )}
          {...draft}
        />
        <button
          type="button"
          className="grid size-12 place-items-center rounded-lg border border-line bg-surface-2 text-xl text-fg"
          onClick={() => onBump(1)}
          aria-label="+1"
        >
          +
        </button>
      </div>
    </div>
  );
}

export function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="currentColor">
      <path d="M12.04 3C7.31 3 3.5 6.8 3.5 11.5c0 1.49.39 2.94 1.14 4.22L3.4 21l5.45-1.43a8.6 8.6 0 0 0 4.19 1.07h.01c4.73 0 8.54-3.8 8.54-8.5C21.59 6.8 16.77 3 12.04 3zm4.9 12.02c-.2.58-1.2 1.08-1.67 1.15-.43.06-.97.09-1.56-.1-.36-.11-.82-.27-1.41-.52-2.48-1.07-4.1-3.58-4.22-3.74-.13-.17-1.02-1.36-1.02-2.6s.65-1.84.88-2.09.5-.32.67-.32h.48c.15 0 .36-.06.56.43.21.5.71 1.74.77 1.86.06.13.1.28.02.44-.08.17-.12.27-.23.42-.12.15-.25.33-.35.44-.12.11-.24.24-.1.48.14.23.6.98 1.28 1.58.88.78 1.62 1.02 1.85 1.14.23.11.36.1.49-.06.13-.16.57-.66.72-.89.15-.23.3-.19.51-.11.21.07 1.32.62 1.55.74.23.11.37.17.43.26.06.09.06.55-.15 1.13z" />
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* v4 primitives shared by the business screens                        */
/* ------------------------------------------------------------------ */

export function PageTitle({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="truncate text-2xl font-extrabold tracking-tight">{title}</h1>
        {sub ? <p className="text-sm text-muted">{sub}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  tone = "plain",
  onClick,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: "plain" | "accent" | "ok" | "danger" | "warn";
  onClick?: () => void;
}) {
  const color = {
    plain: "text-fg",
    accent: "text-accent",
    ok: "text-ok",
    danger: "text-danger",
    warn: "text-warn",
  }[tone];
  const body = (
    <>
      <p className="text-[11px] font-bold tracking-widest text-faint uppercase">{label}</p>
      <p className={cn("mt-1 font-mono text-xl leading-tight font-bold", color)}>{value}</p>
      {hint ? <p className="mt-0.5 text-xs text-muted">{hint}</p> : null}
    </>
  );
  const cls = "rounded-xl border border-line bg-surface px-3 py-3 text-start";
  return onClick ? (
    <button type="button" className={cn(cls, "transition-colors hover:border-accent")} onClick={onClick}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
}

export function Badge({ tone = "plain", children }: { tone?: "plain" | "accent" | "ok" | "danger" | "warn"; children: ReactNode }) {
  const cls = {
    plain: "bg-surface-3 text-muted",
    accent: "bg-accent-soft text-accent",
    ok: "bg-ok-soft text-ok",
    danger: "bg-danger-soft text-danger",
    warn: "bg-warn-soft text-warn",
  }[tone];
  return <span className={cn("inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-bold", cls)}>{children}</span>;
}

export function EmptyState({ icon, title, body, action }: { icon?: ReactNode; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-line bg-surface px-4 py-8 text-center">
      {icon ? <div className="mx-auto mb-2 grid size-10 place-items-center text-faint">{icon}</div> : null}
      <p className="font-semibold">{title}</p>
      {body ? <p className="mx-auto mt-1 max-w-sm text-sm text-muted">{body}</p> : null}
      {action ? <div className="mt-4 flex justify-center">{action}</div> : null}
    </div>
  );
}

export function Btn({
  children,
  onClick,
  tone = "plain",
  size = "md",
  className,
  type = "button",
  disabled,
  title,
}: {
  children: ReactNode;
  onClick?: () => void;
  tone?: "plain" | "accent" | "danger" | "ghost" | "outline";
  size?: "sm" | "md" | "lg";
  className?: string;
  type?: "button" | "submit";
  disabled?: boolean;
  title?: string;
}) {
  const toneCls = {
    plain: "border border-line bg-surface-2 text-fg",
    accent: "bg-accent text-ink",
    danger: "border border-danger bg-danger-soft text-danger",
    ghost: "text-muted hover:text-fg",
    outline: "border border-accent text-accent",
  }[tone];
  const sizeCls = { sm: "h-9 px-3 text-xs", md: "h-11 px-4 text-sm", lg: "h-12 px-5 text-sm" }[size];
  return (
    <button
      type={type}
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-lg font-bold transition-opacity disabled:opacity-40",
        toneCls,
        sizeCls,
        className,
      )}
    >
      {children}
    </button>
  );
}

/** Bottom sheet on phones, centered dialog on wider screens. Closes on backdrop / Escape. */
/** "Close" in the app's language, for close buttons in shared components. */
export function closeLabel() {
  return document.documentElement.lang === "he" ? "סגור" : "Close";
}

export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  useBackLayer(open, onClose);
  if (!open) return null;
  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-end justify-center bg-black/55 sm:items-center sm:px-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={cn(
          "sheet-in flex max-h-[92dvh] w-full flex-col rounded-t-2xl border border-line bg-surface sm:rounded-2xl",
          wide ? "sm:max-w-2xl" : "sm:max-w-md",
        )}
      >
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <h2 className="text-base font-extrabold">{title}</h2>
          <button type="button" className="-me-1 grid size-11 shrink-0 place-items-center rounded-lg text-lg text-muted hover:text-fg" onClick={onClose} aria-label={closeLabel()}>
            ✕
          </button>
        </div>
        <div className={cn("overflow-y-auto overscroll-contain px-4 pt-4", footer ? "pb-4" : "pb-[max(1rem,env(safe-area-inset-bottom))]")}>{children}</div>
        {footer ? <div className="nav-safe border-t border-line px-4 pt-3">{footer}</div> : null}
      </div>
    </div>
  );
}

export function NumberInput({
  value,
  onChange,
  className,
  step,
  placeholder,
  ariaLabel,
}: {
  value: number;
  onChange: (value: number) => void;
  className?: string;
  step?: number;
  placeholder?: string;
  ariaLabel?: string;
}) {
  const draft = useNumberDraft(value, onChange);
  return (
    <input
      dir="ltr"
      inputMode="decimal"
      enterKeyHint="done"
      data-step={step}
      aria-label={ariaLabel}
      placeholder={placeholder}
      className={cn(controlClass, "font-mono", className)}
      {...draft}
    />
  );
}

export function Toggle({ on, onChange, label, hint }: { on: boolean; onChange: (on: boolean) => void; label: string; hint?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className="flex min-h-11 w-full items-center justify-between gap-3 text-start"
    >
      <span>
        <span className="block text-sm font-semibold">{label}</span>
        {hint ? <span className="block text-xs text-faint">{hint}</span> : null}
      </span>
      <span className={cn("relative h-6 w-11 shrink-0 rounded-full transition-colors", on ? "bg-accent" : "bg-surface-3")}>
        <span
          className={cn(
            "absolute top-0.5 size-5 rounded-full bg-white shadow transition-all",
            on ? "start-[1.375rem]" : "start-0.5",
          )}
        />
      </span>
    </button>
  );
}
