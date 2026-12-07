// TEMPORARY visual-test harness (diagram agent). Delete when done.
import { createRoot } from "react-dom/client";
import { DiagramPanel } from "@/components/dvs/diagram/DiagramPanel";
export function mount() {
  const host = document.createElement("div");
  host.id = "harness";
  host.style.cssText = "position:fixed;inset:0;z-index:40;overflow:auto;background:var(--color-bg);padding:16px";
  document.body.appendChild(host);
  const inner = document.createElement("div");
  inner.style.cssText = "max-width:48rem;margin:0 auto";
  host.appendChild(inner);
  createRoot(inner).render(<DiagramPanel />);
}
