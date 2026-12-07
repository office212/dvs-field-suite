import { Check, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/cn";
import { useDvs } from "@/lib/dvs/store";
import { useTx } from "@/lib/dvs/tx";
import { workProgress } from "./visit/logic";
import { Meter } from "./visit/shared";

/** Pre-job safety checklist. Items come from Setup; ticks live on the job. Heads the work step with the visit's overall progress. */
export function SafetyChecklist() {
  const L = useTx();
  const items = useDvs((state) => state.settings.safetyItems);
  const settings = useDvs((state) => state.settings);
  const job = useDvs((state) => state.job);
  const done = job.checklist;
  const toggle = useDvs((state) => state.toggleChecklist);
  const patch = useDvs((state) => state.patch);
  const dryer = job.dryer;
  const progress = workProgress(job, settings);
  const labels: Record<string, string> = {
    safety: L("Safety", "בטיחות"),
    work: L("Work ticked", "עבודה"),
    before: L("Before photo", "תמונת לפני"),
    after: L("After photo", "תמונת אחרי"),
    hazardPhotos: L("Hazard photos", "תמונות מפגעים"),
    signature: L("Signature", "חתימה"),
  };
  const count = items.filter((item) => done.includes(item.id)).length;
  const all = items.length > 0 && count === items.length;
  // Gas-only items don't apply to electric dryers; "tick all" skips them.
  const applicable = items.filter((item) => !(/gas|co\b|גז/i.test(item.text) && dryer !== "gas"));
  return (
    <section className="rounded-xl border border-line bg-surface p-4">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="text-[11px] font-bold tracking-[0.14em] text-muted uppercase">{L("Visit progress", "התקדמות הביקור")}</h2>
        <span className={cn("tabular font-mono text-sm font-bold", progress.pct === 100 ? "text-ok" : "text-accent")}>{progress.pct}%</span>
      </div>
      <Meter pct={progress.pct} tone={progress.pct === 100 ? "ok" : "accent"} label={L("Visit progress", "התקדמות הביקור")} />
      <ul className="mt-2 flex flex-wrap gap-1.5">
        {progress.parts.map((part) => (
          <li
            key={part.key}
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold",
              part.done >= 1 ? "bg-ok-soft text-ok" : part.done > 0 ? "bg-warn-soft text-warn" : "bg-surface-3 text-muted",
            )}
          >
            {part.done >= 1 ? <Check className="size-3" /> : null}
            {labels[part.key]}
          </li>
        ))}
      </ul>
      {progress.pct === 100 ? <p className="mt-2 text-xs font-semibold text-ok">{L("Everything for the report is here. Head to Price.", "כל מה שצריך לדו״ח כאן. המשך למחיר.")}</p> : null}

      {items.length ? (
        <>
          <div className="mt-4 mb-3 flex items-center justify-between gap-3 border-t border-line pt-3">
            <h3 className="flex items-center gap-2 text-xs font-bold tracking-widest text-muted uppercase">
              <ShieldCheck className={cn("size-4", all ? "text-ok" : "text-warn")} />
              {L("Safety checklist", "רשימת בטיחות")}
            </h3>
            <div className="flex items-center gap-2">
              {!all ? (
                <button
                  type="button"
                  className="min-h-9 rounded-md px-2 text-xs font-semibold text-accent"
                  onClick={() => patch({ checklist: [...new Set([...done, ...applicable.map((item) => item.id)])] })}
                >
                  {L("Tick all", "סמן הכול")}
                </button>
              ) : null}
              <span className={cn("font-mono text-xs font-bold", all ? "text-ok" : "text-muted")}>
                {count}/{items.length}
              </span>
            </div>
          </div>
          <Meter pct={(count / items.length) * 100} tone={all ? "ok" : "warn"} label={L("Safety checklist", "רשימת בטיחות")} />
          <ul className="mt-3 space-y-1">
            {items.map((item) => {
              const on = done.includes(item.id);
              const gasOnly = /gas|co\b|גז/i.test(item.text) && dryer !== "gas";
              return (
                <li key={item.id}>
                  <label className={cn("flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 text-sm hover:bg-surface-2", on ? "text-muted line-through" : "text-fg", gasOnly && !on && "opacity-60")}>
                    <input type="checkbox" className="size-5 shrink-0 accent-[var(--color-ok)]" checked={on} onChange={() => toggle(item.id)} />
                    <span className="flex-1">{item.text}</span>
                    {gasOnly && !on ? <span className="text-[10px] font-bold text-faint uppercase no-underline">{L("gas only", "גז בלבד")}</span> : null}
                  </label>
                </li>
              );
            })}
          </ul>
          {all ? <p className="mt-2 text-xs font-semibold text-ok">{L("All clear. Safe to work.", "הכול מסומן. אפשר לעבוד בבטחה.")}</p> : null}
        </>
      ) : null}
    </section>
  );
}
