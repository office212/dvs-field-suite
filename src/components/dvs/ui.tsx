import { useBackLayer } from "@/lib/dvs/backstack";
import { Check, ChevronDown, Copy, Loader2, X } from "lucide-react";
import {
  Component,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ChangeEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";

/** True when the user asked the system for less motion. */
export function prefersReducedMotion() {
  if (typeof document !== "undefined" && document.documentElement.dataset.motion === "reduce") return true;
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function Section({
  title,
  action,
  icon,
  children,
  className,
}: {
  title: string;
  action?: ReactNode;
  /** Optional small icon shown before the title. */
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className={cn("min-w-0 rounded-xl border border-line bg-surface p-4", className)}>
      <div className="mb-3 flex min-h-7 items-center justify-between gap-3">
        <h2 id={headingId} className="flex min-w-0 items-center gap-2 text-[11px] font-bold tracking-[0.14em] text-muted uppercase">
          {icon ? <span className="grid size-6 shrink-0 place-items-center rounded-md bg-accent-soft text-accent [&>svg]:size-3.5">{icon}</span> : null}
          <span className="truncate">{title}</span>
        </h2>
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
    /** Enter closes the phone keyboard; arrow keys nudge by the field's data-step (default 1). */
    onKeyDown: (event: ReactKeyboardEvent<HTMLInputElement>) => {
      if (event.key === "Enter") {
        event.currentTarget.blur();
        return;
      }
      if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
      event.preventDefault();
      const step = Number(event.currentTarget.dataset.step) || 1;
      const dir = event.key === "ArrowUp" ? 1 : -1;
      const base = Number.isFinite(value) ? value : 0;
      const decimals = (String(step).split(".")[1] ?? "").length;
      const next = Number((base + dir * step * (event.shiftKey ? 10 : 1)).toFixed(Math.min(6, decimals)));
      setDraft(String(next));
      onChange(next);
    },
  };
}

/**
 * Press-and-hold repeat for +/− buttons: one step on tap, then faster steps
 * while the finger stays down (a 40 ft run is 40 taps otherwise).
 */
export function useHoldRepeat(onStep: () => void) {
  const step = useRef(onStep);
  step.current = onStep;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const held = useRef(false);
  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => stop, []);
  return {
    onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (event.button !== 0) return;
      held.current = false;
      stop();
      let delay = 420;
      const tick = () => {
        held.current = true;
        step.current();
        delay = Math.max(60, delay * 0.78);
        timer.current = setTimeout(tick, delay);
      };
      timer.current = setTimeout(tick, delay);
    },
    onPointerUp: stop,
    onPointerLeave: stop,
    onPointerCancel: stop,
    onContextMenu: (event: { preventDefault: () => void }) => event.preventDefault(),
    /** The tap itself (or Enter / Space): skipped when a hold already stepped. */
    onClick: () => {
      if (held.current) {
        held.current = false;
        return;
      }
      step.current();
    },
  };
}

export const controlClass =
  "h-12 w-full rounded-lg border border-line bg-bg px-3 text-base text-fg placeholder:text-faint transition-[border-color,box-shadow] duration-150";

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
    accent: "border-accent bg-accent text-ink shadow-sm",
  }[tone];
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cn(
        "press min-h-11 rounded-lg border px-3 py-2 text-start text-sm font-semibold",
        on ? active : "border-line bg-surface-2 text-fg hover:border-faint",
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
            "press min-h-11 rounded-lg border px-3 text-sm font-semibold",
            value === option.id
              ? "border-accent bg-accent text-ink shadow-sm"
              : "border-line bg-surface-2 text-muted hover:text-fg",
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
  const minus = useHoldRepeat(() => onBump(-1));
  const plus = useHoldRepeat(() => onBump(1));
  const he = typeof document !== "undefined" && document.documentElement.lang === "he";
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium text-muted">{label}</span>
        {hint ? <span className="text-xs text-faint">{hint}</span> : null}
      </div>
      <div dir="ltr" className="flex items-center gap-2">
        <button
          type="button"
          className="press grid size-12 shrink-0 place-items-center rounded-lg border border-line bg-surface-2 text-xl text-fg select-none"
          {...minus}
          aria-label={he ? `הפחת ${label}` : `Decrease ${label}`}
        >
          −
        </button>
        <input
          inputMode="decimal"
          enterKeyHint="done"
          aria-label={label}
          className={cn(
            "h-12 w-full rounded-lg border border-line bg-bg text-center font-mono text-xl font-semibold transition-[border-color,box-shadow]",
            color,
          )}
          {...draft}
        />
        <button
          type="button"
          className="press grid size-12 shrink-0 place-items-center rounded-lg border border-line bg-surface-2 text-xl text-fg select-none"
          {...plus}
          aria-label={he ? `הוסף ${label}` : `Increase ${label}`}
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
/* Count-up numbers                                                    */
/* ------------------------------------------------------------------ */

const ONE_NUMBER = /^(\D*?)(-?\d[\d,]*(?:\.\d+)?)(\D*)$/;

type ParsedNumber = { prefix: string; target: number; decimals: number; grouped: boolean; suffix: string };

function parseNumber(value: ReactNode): ParsedNumber | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  const match = ONE_NUMBER.exec(String(value));
  if (!match) return null;
  const [, prefix, digits, suffix] = match;
  const target = Number(digits.replace(/,/g, ""));
  if (!Number.isFinite(target) || target === 0) return null;
  const decimals = digits.includes(".") ? digits.split(".")[1].length : 0;
  return { prefix, target, decimals, grouped: digits.includes(","), suffix };
}

function formatParsed(parsed: ParsedNumber, n: number) {
  let text = Math.abs(n).toFixed(parsed.decimals);
  if (parsed.grouped) {
    const [int, frac] = text.split(".");
    text = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (frac !== undefined ? `.${frac}` : "");
  }
  return `${parsed.prefix}${n < 0 ? "-" : ""}${text}${parsed.suffix}`;
}

/**
 * Shows a number (or a string with exactly one number in it, like "$1,240.00")
 * counting up from zero the first time it scrolls into view. Anything else is
 * rendered as is. Respects reduced motion.
 */
export function CountUp({ value, duration = 750 }: { value: ReactNode; duration?: number }) {
  const parsed = parseNumber(value);
  const ref = useRef<HTMLSpanElement>(null);
  const [progress, setProgress] = useState(() => (parsed && !prefersReducedMotion() ? 0 : 1));
  const animate = progress < 1;

  useEffect(() => {
    if (!animate) return;
    const el = ref.current;
    let raf = 0;
    let observer: IntersectionObserver | null = null;
    const run = () => {
      const t0 = performance.now();
      const tick = (now: number) => {
        const p = Math.min(1, (now - t0) / duration);
        setProgress(p);
        if (p < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    };
    if (el && typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer?.disconnect();
          run();
        }
      });
      observer.observe(el);
    } else run();
    return () => {
      observer?.disconnect();
      cancelAnimationFrame(raf);
    };
    // Mount only: later value changes just show the new number.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!parsed || progress >= 1) return <span ref={ref}>{value}</span>;
  const eased = 1 - Math.pow(1 - progress, 3);
  // Screen readers get the final number once, not every animation frame.
  return (
    <span ref={ref}>
      <span aria-hidden="true">{formatParsed(parsed, parsed.target * eased)}</span>
      <span className="sr-only">{value}</span>
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* v4 primitives shared by the business screens                        */
/* ------------------------------------------------------------------ */

export function PageTitle({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="truncate text-2xl font-extrabold tracking-tight text-fg">{title}</h1>
        {sub ? <p className="mt-0.5 text-sm text-muted">{sub}</p> : null}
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
  const bar = {
    plain: "bg-surface-3",
    accent: "bg-accent",
    ok: "bg-ok",
    danger: "bg-danger",
    warn: "bg-warn",
  }[tone];
  const body = (
    <>
      <span aria-hidden="true" className={cn("absolute inset-y-3 start-0 w-[3px] rounded-e-full", bar)} />
      <p className="truncate text-[11px] font-bold tracking-[0.12em] text-faint uppercase">{label}</p>
      <p className={cn("tabular mt-1 truncate font-mono text-xl leading-tight font-bold", color)}>
        <CountUp value={value} />
      </p>
      {hint ? <p className="mt-0.5 truncate text-xs text-muted">{hint}</p> : null}
    </>
  );
  const cls = "relative flex min-w-0 flex-col justify-start overflow-hidden rounded-xl border border-line bg-surface px-3.5 py-3 text-start";
  return onClick ? (
    <button type="button" className={cn(cls, "press hover:border-accent/60 hover:shadow-lift")} onClick={onClick}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
}

type BadgeTone = "plain" | "accent" | "ok" | "danger" | "warn" | "navy";

export function Badge({ tone = "plain", dot, children }: { tone?: BadgeTone; /** Leading status dot. */ dot?: boolean; children: ReactNode }) {
  const cls = {
    plain: "bg-surface-3 text-muted",
    accent: "bg-accent-soft text-accent",
    ok: "bg-ok-soft text-ok",
    danger: "bg-danger-soft text-danger",
    warn: "bg-warn-soft text-warn",
    navy: "bg-navy/10 text-navy",
  }[tone];
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold whitespace-nowrap", cls)}>
      {dot ? <span aria-hidden="true" className="size-1.5 rounded-full bg-current" /> : null}
      {children}
    </span>
  );
}

/** Brand illustration for empty screens: a dryer vent hood with air moving out of it. */
function EmptyArt({ icon }: { icon?: ReactNode }) {
  return (
    <div className="relative mx-auto mb-3 h-20 w-28" aria-hidden="true">
      <svg viewBox="0 0 112 80" className="absolute inset-0 size-full">
        <defs>
          <linearGradient id="dvs-empty-bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="var(--color-accent)" stopOpacity="0.16" />
            <stop offset="1" stopColor="var(--color-navy)" stopOpacity="0.1" />
          </linearGradient>
        </defs>
        <ellipse cx="56" cy="44" rx="50" ry="32" fill="url(#dvs-empty-bg)" />
        <path d="M8 26c14-6 24 6 38 0" fill="none" stroke="var(--color-navy)" strokeOpacity="0.35" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M66 58c12-6 22 5 38-1" fill="none" stroke="var(--color-accent)" strokeOpacity="0.55" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M72 18c10-4 18 3 30-1" fill="none" stroke="var(--color-navy)" strokeOpacity="0.25" strokeWidth="2" strokeLinecap="round" />
        <circle cx="14" cy="60" r="2.5" fill="var(--color-accent)" fillOpacity="0.5" />
        <circle cx="100" cy="34" r="2" fill="var(--color-navy)" fillOpacity="0.35" />
      </svg>
      <div className="absolute inset-0 grid place-items-center">
        <div className="grid size-14 place-items-center rounded-2xl border border-line bg-surface text-accent shadow-lift [&>svg]:size-7">
          {icon ?? (
            <svg viewBox="0 0 32 32" className="size-8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="6" y="5" width="20" height="22" rx="3" stroke="var(--color-navy)" />
              <path d="M6 10h20" stroke="var(--color-navy)" />
              <circle cx="16" cy="18.5" r="5" />
              <path d="M16 15.5c1.6 1 1.6 3 0 3s-1.6 2 0 3" />
            </svg>
          )}
        </div>
      </div>
    </div>
  );
}

export function EmptyState({ icon, title, body, action }: { icon?: ReactNode; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-line bg-surface/70 px-4 py-8 text-center">
      <EmptyArt icon={icon} />
      <p className="text-base font-bold text-fg">{title}</p>
      {body ? <p className="mx-auto mt-1 max-w-sm text-sm text-muted">{body}</p> : null}
      {action ? <div className="mt-4 flex justify-center">{action}</div> : null}
    </div>
  );
}

/** Loading placeholder with a soft shimmer. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn("skeleton h-4 w-full", className)} />;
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
  loading,
  ariaLabel,
  pressed,
}: {
  children: ReactNode;
  onClick?: () => void;
  tone?: "plain" | "accent" | "danger" | "ghost" | "outline";
  size?: "sm" | "md" | "lg";
  className?: string;
  type?: "button" | "submit";
  disabled?: boolean;
  title?: string;
  /** Shows a spinner and blocks taps while something runs. */
  loading?: boolean;
  /** Spoken name for icon-only buttons. */
  ariaLabel?: string;
  /** Toggle buttons: announces on/off. */
  pressed?: boolean;
}) {
  const toneCls = {
    plain: "border border-line bg-surface-2 text-fg hover:border-faint/60 hover:bg-surface-3",
    accent:
      "bg-accent text-ink shadow-[inset_0_1px_0_rgb(255_255_255/0.22),0_1px_2px_rgb(0_0_0/0.12),0_4px_12px_-4px_color-mix(in_srgb,var(--color-accent)_55%,transparent)] hover:brightness-105",
    danger: "border border-danger bg-danger-soft text-danger hover:brightness-105",
    ghost: "text-muted hover:bg-surface-2 hover:text-fg",
    outline: "border border-accent text-accent hover:bg-accent-soft",
  }[tone];
  const sizeCls = { sm: "h-9 px-3 text-xs", md: "h-11 px-4 text-sm", lg: "h-12 px-5 text-sm" }[size];
  return (
    <button
      type={type}
      title={title}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      aria-label={ariaLabel}
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "press inline-flex items-center justify-center gap-2 rounded-lg font-bold disabled:opacity-40",
        loading && "disabled:opacity-70",
        toneCls,
        sizeCls,
        className,
      )}
    >
      {loading ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : null}
      {children}
    </button>
  );
}

/** "Close" in the app's language, for close buttons in shared components. */
export function closeLabel() {
  return document.documentElement.lang === "he" ? "סגור" : "Close";
}

/** Renders nothing if a closing sheet's frozen content throws on its way out. */
class QuietBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

const SHEET_EXIT_MS = 220;

/**
 * Bottom sheet on phones, centered dialog on wider screens. Closes on backdrop,
 * Escape, the phone's Back button, or a downward drag on the handle (phones).
 * Slides out on close, showing the content it had when it was last open.
 */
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
  const [shown, setShown] = useState(open);
  const [prevOpen, setPrevOpen] = useState(open);
  const [entered, setEntered] = useState(false);
  const frozen = useRef<{ title: string; children: ReactNode; footer?: ReactNode }>({ title, children, footer });
  const panelRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; t: number; dy: number } | null>(null);
  const titleId = useId();
  const opener = useRef<Element | null>(null);

  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setShown(true);
      setEntered(false);
    }
  }
  if (open) frozen.current = { title, children, footer };

  useEffect(() => {
    if (open || !shown) return;
    const id = setTimeout(() => setShown(false), prefersReducedMotion() ? 0 : SHEET_EXIT_MS);
    return () => clearTimeout(id);
  }, [open, shown]);

  useEffect(() => {
    if (open) panelRef.current?.style.removeProperty("--drag");
  }, [open]);

  // Keyboard and screen-reader focus: move into the sheet when it opens (unless
  // a field there already took it), and hand it back to the opener on close.
  useEffect(() => {
    if (!open) return;
    opener.current = document.activeElement;
    const frame = requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (panel && !panel.contains(document.activeElement)) panel.focus({ preventScroll: true });
    });
    return () => {
      cancelAnimationFrame(frame);
      const back = opener.current;
      opener.current = null;
      if (!(back instanceof HTMLElement) || back === document.body) return;
      requestAnimationFrame(() => {
        const active = document.activeElement;
        const lost = !active || active === document.body || Boolean(panelRef.current?.contains(active));
        if (lost && back.isConnected) back.focus({ preventScroll: true });
      });
    };
  }, [open]);

  if (!shown) return null;
  const closing = !open;
  const view = closing ? frozen.current : { title, children, footer };

  /** Escape closes this sheet only; Tab stays inside it. */
  function onPanelKey(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== "Tab") return;
    const panel = panelRef.current;
    if (!panel) return;
    const items = [...panel.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])')].filter(
      (el) => el.offsetParent !== null || el === document.activeElement,
    );
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function onGripDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (closing || event.pointerType === "mouse" || window.matchMedia("(min-width: 640px)").matches) return;
    if ((event.target as HTMLElement).closest("button, a, input, select, textarea")) return;
    drag.current = { y: event.clientY, t: performance.now(), dy: 0 };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* pointer already gone */
    }
    setEntered(true);
  }

  function onGripMove(event: ReactPointerEvent<HTMLDivElement>) {
    const state = drag.current;
    const panel = panelRef.current;
    if (!state || !panel) return;
    // A little resistance upwards, free movement downwards.
    const raw = event.clientY - state.y;
    state.dy = raw > 0 ? raw : raw / 6;
    panel.style.transition = "none";
    panel.style.transform = `translate3d(0, ${state.dy}px, 0)`;
  }

  function onGripUp() {
    const state = drag.current;
    const panel = panelRef.current;
    drag.current = null;
    if (!state || !panel) return;
    const speed = state.dy / Math.max(1, performance.now() - state.t);
    panel.style.transition = "";
    if (state.dy > 110 || (state.dy > 36 && speed > 0.55)) {
      panel.style.setProperty("--drag", `${state.dy}px`);
      panel.style.transform = "";
      onClose();
      return;
    }
    panel.style.transition = "transform 320ms var(--ease-spring)";
    panel.style.transform = "";
    window.setTimeout(() => {
      if (panelRef.current) panelRef.current.style.transition = "";
    }, 340);
  }

  // Portaled to <body> so no transformed ancestor can trap the fixed layer.
  return createPortal(
    <div
      className={cn(
        "sheet-backdrop no-print fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:px-4",
        closing && "sheet-backdrop-out",
      )}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={onPanelKey}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        onAnimationEnd={(event) => {
          if (event.target === event.currentTarget && !closing) setEntered(true);
        }}
        className={cn(
          "flex max-h-[92dvh] w-full flex-col rounded-t-3xl border border-b-0 border-line bg-surface shadow-pop outline-none sm:rounded-2xl sm:border-b",
          wide ? "sm:max-w-2xl" : "sm:max-w-md",
          closing ? "sheet-panel-out" : entered ? null : "sheet-panel",
        )}
      >
        <div
          className="sheet-grip shrink-0 border-b border-line"
          onPointerDown={onGripDown}
          onPointerMove={onGripMove}
          onPointerUp={onGripUp}
          onPointerCancel={onGripUp}
        >
          <div className="flex justify-center pt-2 sm:hidden" aria-hidden="true">
            <span className="h-1.5 w-10 rounded-full bg-line" />
          </div>
          <div className="flex items-center justify-between gap-3 ps-4 pe-2 pt-1 pb-2 sm:py-2">
            <h2 id={titleId} className="min-w-0 truncate text-base font-extrabold tracking-tight">
              {view.title}
            </h2>
            <button
              type="button"
              className="press grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-fg"
              onClick={onClose}
              aria-label={closeLabel()}
            >
              <X className="size-5" />
            </button>
          </div>
        </div>
        <div className={cn("overflow-y-auto overscroll-contain px-4 pt-4", view.footer ? "pb-4" : "pb-[max(1rem,env(safe-area-inset-bottom))]")}>
          {closing ? <QuietBoundary>{view.children}</QuietBoundary> : view.children}
        </div>
        {view.footer ? (
          <div className="nav-safe border-t border-line bg-surface-2/60 px-4 pt-3 sm:rounded-b-2xl">
            {closing ? <QuietBoundary>{view.footer}</QuietBoundary> : view.footer}
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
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

export function Toggle({
  on,
  onChange,
  label,
  hint,
  disabled,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  label: string;
  hint?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg text-start disabled:opacity-45"
    >
      <span>
        <span className="block text-sm font-semibold">{label}</span>
        {hint ? <span className="block text-xs text-faint">{hint}</span> : null}
      </span>
      <span
        className={cn(
          "relative h-7 w-12 shrink-0 rounded-full transition-colors duration-200",
          on ? "bg-accent" : "bg-surface-3 shadow-[inset_0_0_0_1px_var(--color-line)]",
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 size-6 rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/0.25)] transition-[inset-inline-start] duration-300 ease-[var(--ease-spring)]",
            on ? "start-[1.375rem]" : "start-0.5",
          )}
        />
      </span>
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* v7 shared pieces: skeletons, meter, callout, keys, copy              */
/* ------------------------------------------------------------------ */

/** A few lines of placeholder text; the last one is shorter, like a paragraph. */
export function SkeletonText({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <div aria-hidden="true" className={cn("space-y-2", className)}>
      {Array.from({ length: lines }, (_, index) => (
        <div key={index} className={cn("skeleton h-3.5", index === lines - 1 && lines > 1 ? "w-3/5" : "w-full")} />
      ))}
    </div>
  );
}

/** Placeholder for a card: icon, two lines, a value. Announces "Loading" once. */
export function SkeletonCard({ className }: { className?: string }) {
  return (
    <div role="status" className={cn("flex items-center gap-3 rounded-xl border border-line bg-surface p-4", className)}>
      <span className="sr-only">{typeof document !== "undefined" && document.documentElement.lang === "he" ? "טוען…" : "Loading…"}</span>
      <div aria-hidden="true" className="skeleton skeleton-circle size-10 shrink-0" />
      <div aria-hidden="true" className="min-w-0 flex-1 space-y-2">
        <div className="skeleton h-3.5 w-2/3" />
        <div className="skeleton h-3 w-1/3" />
      </div>
      <div aria-hidden="true" className="skeleton h-5 w-14" />
    </div>
  );
}

export function SkeletonList({ rows = 4, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn("space-y-2", className)}>
      {Array.from({ length: rows }, (_, index) => (
        <SkeletonCard key={index} />
      ))}
    </div>
  );
}

/** Small inline spinner with a spoken label. */
export function Spinner({ className, label }: { className?: string; label?: string }) {
  return (
    <span role="status" className="inline-flex items-center">
      <Loader2 aria-hidden="true" className={cn("size-4 animate-spin text-accent", className)} />
      <span className="sr-only">{label ?? "Loading"}</span>
    </span>
  );
}

/** Horizontal usage bar with proper meter semantics. Turns amber, then red, as it fills. */
export function Meter({
  value,
  max = 100,
  label,
  className,
  warnAt = 0.7,
  dangerAt = 0.85,
}: {
  value: number;
  max?: number;
  label: string;
  className?: string;
  warnAt?: number;
  dangerAt?: number;
}) {
  const ratio = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const tone = ratio >= dangerAt ? "bg-danger" : ratio >= warnAt ? "bg-warn" : "bg-accent";
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.round(value)}
      className={cn("h-2 overflow-hidden rounded-full bg-surface-3", className)}
    >
      <div className={cn("h-full rounded-full transition-[width] duration-500", tone)} style={{ width: `${Math.max(ratio * 100, value > 0 ? 1 : 0)}%` }} />
    </div>
  );
}

/** A tinted note inside a section: tips, warnings, "this can't be undone". */
export function Callout({
  tone = "plain",
  icon,
  title,
  children,
  action,
  className,
}: {
  tone?: "plain" | "accent" | "ok" | "warn" | "danger";
  icon?: ReactNode;
  title?: string;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  const cls = {
    plain: "border-line bg-surface-2",
    accent: "border-accent/30 bg-accent-soft",
    ok: "border-ok/30 bg-ok-soft",
    warn: "border-warn/30 bg-warn-soft",
    danger: "border-danger/30 bg-danger-soft",
  }[tone];
  const iconCls = {
    plain: "text-muted",
    accent: "text-accent",
    ok: "text-ok",
    warn: "text-warn",
    danger: "text-danger",
  }[tone];
  return (
    <div role={tone === "danger" || tone === "warn" ? "alert" : undefined} className={cn("flex items-start gap-3 rounded-xl border p-3 text-sm", cls, className)}>
      {icon ? <span className={cn("mt-0.5 shrink-0 [&>svg]:size-4.5", iconCls)}>{icon}</span> : null}
      <div className="min-w-0 flex-1">
        {title ? <p className="font-bold text-fg">{title}</p> : null}
        {children ? <div className={cn("text-muted", title && "mt-0.5")}>{children}</div> : null}
      </div>
      {action ? <div className="shrink-0 self-center">{action}</div> : null}
    </div>
  );
}

/** A keyboard key, e.g. <Kbd>Ctrl K</Kbd>. Always left-to-right. */
export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd dir="ltr" className={cn("kbd", className)}>
      {children}
    </kbd>
  );
}

/** Copies text and shows a tick for a moment. Falls back to a hidden textarea. */
export function CopyButton({ text, label, copiedLabel, className, size = "sm" }: { text: string | (() => string); label: string; copiedLabel?: string; className?: string; size?: "sm" | "md" }) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const id = setTimeout(() => setDone(false), 1600);
    return () => clearTimeout(id);
  }, [done]);
  async function copy() {
    const value = typeof text === "function" ? text() : text;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const area = document.createElement("textarea");
      area.value = value;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand("copy");
      } finally {
        area.remove();
      }
    }
    setDone(true);
  }
  return (
    <Btn size={size} onClick={() => void copy()} className={className}>
      {done ? <Check className="size-4 text-ok" /> : <Copy className="size-4" />}
      <span aria-live="polite">{done ? (copiedLabel ?? label) : label}</span>
    </Btn>
  );
}
