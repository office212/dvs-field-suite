import { ShieldCheck } from "lucide-react";
import { cn } from "@/lib/cn";
import { useDvs } from "@/lib/dvs/store";
import { useTx } from "@/lib/dvs/tx";

/** Pre-job safety checklist. Items come from Setup; ticks live on the job. */
export function SafetyChecklist() {
  const L = useTx();
  const items = useDvs((state) => state.settings.safetyItems);
  const done = useDvs((state) => state.job.checklist);
  const toggle = useDvs((state) => state.toggleChecklist);
  const dryer = useDvs((state) => state.job.dryer);
  if (!items.length) return null;
  const count = items.filter((item) => done.includes(item.id)).length;
  const all = count === items.length;
  return (
    <section className="rounded-xl border border-line bg-surface p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-xs font-bold tracking-widest text-muted uppercase">
          <ShieldCheck className={cn("size-4", all ? "text-ok" : "text-warn")} />
          {L("Safety checklist", "רשימת בטיחות")}
        </h2>
        <span className={cn("font-mono text-xs font-bold", all ? "text-ok" : "text-muted")}>
          {count}/{items.length}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-surface-3">
        <div className={cn("h-full rounded-full transition-all", all ? "bg-ok" : "bg-warn")} style={{ width: `${(count / items.length) * 100}%` }} />
      </div>
      <ul className="mt-3 space-y-1">
        {items.map((item) => {
          const on = done.includes(item.id);
          const gasOnly = /gas|co\b|גז/i.test(item.text) && dryer !== "gas";
          return (
            <li key={item.id}>
              <label className={cn("flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 text-sm", on ? "text-muted line-through" : "text-fg", gasOnly && !on && "opacity-60")}>
                <input type="checkbox" className="size-5 shrink-0" checked={on} onChange={() => toggle(item.id)} />
                <span className="flex-1">{item.text}</span>
              </label>
            </li>
          );
        })}
      </ul>
      {all ? <p className="mt-2 text-xs font-semibold text-ok">{L("All clear. Safe to work.", "הכול מסומן. אפשר לעבוד בבטחה.")}</p> : null}
    </section>
  );
}
