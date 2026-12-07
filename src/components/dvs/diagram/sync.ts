import { toast } from "sonner";
import { diagramCounts, isolate, visitPatch } from "@/lib/dvs/diagram";
import { buzz, useDvs } from "@/lib/dvs/store";
import { useTx } from "@/lib/dvs/tx";
import type { Job, VentDiagram } from "@/lib/dvs/types";

/** True when the visit's run numbers already match the sketch. */
export function inSync(job: Pick<Job, "ductFeet" | "elbows90" | "elbows45">, diagram: VentDiagram) {
  const c = diagramCounts(diagram);
  return job.ductFeet === Math.round(c.straightFt) && job.elbows90 === c.elbows90 && job.elbows45 === c.elbows45;
}

/** Write the sketch's totals into the visit (and the inspection's run, when there is one). */
export function useApplyToVisit() {
  const L = useTx();
  return (diagram: VentDiagram) => {
    const state = useDvs.getState();
    const c = diagramCounts(diagram);
    state.patch(visitPatch(state.job, diagram));
    buzz();
    toast.success(
      L("Visit updated: {ft} ft of duct, {a}, {b} ({ded} ft developed)", "הביקור עודכן: {ft} רגל תעלה, {a}, {b} ({ded} רגל שקולה)", {
        ft: Math.round(c.straightFt),
        a: isolate(`${c.elbows90}×90°`),
        b: isolate(`${c.elbows45}×45°`),
        ded: c.developed,
      }),
    );
  };
}
