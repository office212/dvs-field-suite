/**
 * The on-site visit flow: intake → airflow → work → price → send.
 * Each step lives in its own file under ./visit; this module keeps the
 * exports the app shell imports.
 */
import { Gauge, Receipt, Send, UserRound, Wrench } from "lucide-react";
import "./visit/commands";

export { IntakePanel } from "./visit/intake";
export { AirPanel } from "./visit/air";
export { WorkPanel } from "./visit/work";
export { EvidencePanel } from "./visit/evidence";
export { QuotePanel } from "./visit/quote";
export { DispatchPanel } from "./visit/dispatch";
export { JobsOverlay } from "./visit/jobs";

export const NAV = [
  { id: "intake" as const, key: "intake" as const, icon: UserRound },
  { id: "air" as const, key: "air" as const, icon: Gauge },
  { id: "work" as const, key: "work" as const, icon: Wrench },
  { id: "quote" as const, key: "quote" as const, icon: Receipt },
  { id: "send" as const, key: "send" as const, icon: Send },
];
