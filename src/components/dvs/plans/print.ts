import { download } from "@/lib/dvs/exporters";
import { planCardHtml } from "@/lib/dvs/plans";
import type { ServicePlan, Settings } from "@/lib/dvs/types";

/** Open the printable plan card in a new tab; if pop-ups are blocked, download it instead. */
export function printPlanCard(plan: ServicePlan, settings: Settings) {
  const html = planCardHtml(plan, settings);
  const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
  const win = window.open(url, "_blank", "noopener");
  if (!win) download(`plan-card-${(plan.clientName || plan.id).replace(/\W+/g, "-").toLowerCase()}.html`, html, "text/html");
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
